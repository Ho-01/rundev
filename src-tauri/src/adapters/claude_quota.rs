//! Read-only Claude account quota transport. Never logs credentials or response bodies.
use super::usage_limits::{parse_claude, UsageWindow};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{ffi::OsString, future::Future, path::PathBuf, time::Duration};
use zeroize::Zeroizing;

const ENDPOINT: &str = "https://api.anthropic.com/api/oauth/usage";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Source {
    File,
    Keychain,
    None,
}
impl Source {
    fn label(self) -> &'static str {
        match self {
            Self::File => "file",
            Self::Keychain => "macos-keychain",
            Self::None => "none",
        }
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Code {
    Missing,
    FileRead,
    Format,
    Expired,
    MissingScope,
    KeychainDenied,
    KeychainTimeout,
    KeychainUnavailable,
    Unauthorized,
    Forbidden,
    Blocked,
    RateLimited,
    Transport,
    Response,
    Http,
}
impl Code {
    fn label(self) -> &'static str {
        match self {
            Self::Missing => "credentials_missing",
            Self::FileRead => "credential_file_read",
            Self::Format => "credential_format",
            Self::Expired => "credential_expired",
            Self::MissingScope => "missing_scope",
            Self::KeychainDenied => "keychain_denied",
            Self::KeychainTimeout => "keychain_timeout",
            Self::KeychainUnavailable => "keychain_unavailable",
            Self::Unauthorized => "unauthorized",
            Self::Forbidden => "forbidden",
            Self::Blocked => "request_blocked",
            Self::RateLimited => "rate_limited",
            Self::Transport => "transport",
            Self::Response => "response_format",
            Self::Http => "http_error",
        }
    }
    fn message(self) -> &'static str {
        match self {
        Self::Missing=>"Claude Code의 구독 계정 로그인 정보를 찾지 못했습니다. Claude Code와 RunDev의 설정 프로필을 확인해 주세요.",
        Self::FileRead=>"Claude 로그인 파일을 읽지 못했습니다. 해당 파일의 접근 권한을 확인해 주세요.",
        Self::Format=>"Claude 로그인 정보 형식을 읽지 못했습니다. Claude Code의 로그인 저장 방식을 확인해 주세요.",
        Self::Expired=>"RunDev가 읽은 Claude 로그인 정보가 만료되었습니다. 현재 Claude Code가 사용하는 설정 프로필을 확인해 주세요.",
        Self::MissingScope=>"Claude 로그인에 계정 한도 조회 권한(user:profile)이 없습니다. Claude Code의 구독 계정 로그인을 확인해 주세요.",
        Self::KeychainDenied=>"Claude 키체인 접근이 허용되지 않았습니다. macOS에서 RunDev의 키체인 접근을 허용한 뒤 확인해 주세요.",
        Self::KeychainTimeout=>"Claude 키체인 조회가 시간 초과되었습니다. macOS 키체인 접근 요청을 확인해 주세요.",
        Self::KeychainUnavailable=>"Claude 키체인을 읽지 못했습니다. macOS 키체인 잠금과 접근 권한을 확인해 주세요.",
        Self::Unauthorized=>"Claude 한도 조회 인증이 거부되었습니다 (HTTP 401). RunDev와 Claude Code가 같은 로그인 정보를 사용하는지 확인해 주세요.",
        Self::Forbidden=>"Claude 한도 조회 접근이 거부되었습니다 (HTTP 403). 계정 권한 또는 서버 접근 정책을 확인해야 합니다.",
        Self::Blocked=>"Claude 한도 서버가 요청을 차단했습니다 (HTTP 403). 로그인 만료로 단정할 수 없습니다.",
        Self::RateLimited=>"요청 제한 · 잠시 후 재시도합니다.",
        Self::Transport=>"Claude 한도 서버에 연결하지 못했습니다.",
        Self::Response=>"Claude 한도 응답 형식을 확인할 수 없습니다.",
        Self::Http=>"Claude 한도 서버가 정상 응답을 반환하지 않았습니다.",
    }
    }
}
#[derive(Clone, Copy, Debug)]
struct Failure {
    code: Code,
    source: Source,
    status: Option<u16>,
}
impl Failure {
    fn new(code: Code, source: Source) -> Self {
        Self {
            code,
            source,
            status: None,
        }
    }
    fn http(code: Code, source: Source, status: u16) -> Self {
        Self {
            code,
            source,
            status: Some(status),
        }
    }
    fn fields(self) -> Vec<(&'static str, String)> {
        let mut fields = vec![
            ("code", self.code.label().into()),
            ("credential_source", self.source.label().into()),
        ];
        if let Some(status) = self.status {
            fields.push(("http_status", status.to_string()));
        }
        fields
    }
}

// No Debug/Serialize implementation: token material must not enter diagnostics.
struct Credential {
    token: Zeroizing<String>,
    source: Source,
    expired_hint: bool,
}
fn parse_credential(text: &str, source: Source, now_ms: i64) -> Result<Credential, Failure> {
    #[derive(Deserialize)]
    struct Envelope<'a> {
        #[serde(rename = "claudeAiOauth", borrow)]
        oauth: OAuth<'a>,
    }
    #[derive(Deserialize)]
    struct OAuth<'a> {
        #[serde(rename = "accessToken", borrow)]
        access_token: &'a str,
        #[serde(rename = "expiresAt")]
        expires_at: Option<i64>,
        #[serde(borrow)]
        scopes: Option<Vec<&'a str>>,
    }
    let parsed: Envelope<'_> =
        serde_json::from_str(text).map_err(|_| Failure::new(Code::Format, source))?;
    if parsed.oauth.access_token.trim().is_empty() {
        return Err(Failure::new(Code::Missing, source));
    }
    let expired_hint = parsed
        .oauth
        .expires_at
        .is_some_and(|expiry| expiry > 0 && expiry <= now_ms);
    if parsed
        .oauth
        .scopes
        .is_some_and(|scopes| !scopes.contains(&"user:profile"))
    {
        return Err(Failure::new(Code::MissingScope, source));
    }
    Ok(Credential {
        token: Zeroizing::new(parsed.oauth.access_token.to_owned()),
        source,
        expired_hint,
    })
}

struct Location {
    directory: PathBuf,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    service: String,
}
fn credential_location(
    home: PathBuf,
    config: Option<OsString>,
    secure: Option<OsString>,
) -> Location {
    // Empty secure-storage override explicitly selects the default store.
    let selected = secure.or(config).filter(|value| !value.is_empty());
    let directory = selected
        .as_ref()
        .map(PathBuf::from)
        .unwrap_or_else(|| home.join(".claude"));
    let service = selected
        .map(|value| {
            format!(
                "Claude Code-credentials-{}",
                &format!("{:x}", Sha256::digest(value.to_string_lossy().as_bytes()))[..8]
            )
        })
        .unwrap_or_else(|| "Claude Code-credentials".into());
    Location { directory, service }
}

#[cfg(target_os = "macos")]
async fn keychain_text(service: &str, account: &str) -> Result<Option<Zeroizing<String>>, Failure> {
    let output = tokio::time::timeout(
        Duration::from_secs(5),
        tokio::process::Command::new("/usr/bin/security")
            .args(["find-generic-password", "-s", service, "-a", account, "-w"])
            .kill_on_drop(true)
            .output(),
    )
    .await
    .map_err(|_| Failure::new(Code::KeychainTimeout, Source::Keychain))?
    .map_err(|_| Failure::new(Code::KeychainUnavailable, Source::Keychain))?;
    let stdout = Zeroizing::new(output.stdout);
    if output.status.success() {
        return std::str::from_utf8(&stdout)
            .map(|text| Some(Zeroizing::new(text.to_owned())))
            .map_err(|_| Failure::new(Code::Format, Source::Keychain));
    }
    // security returns the low eight bits of errSecItemNotFound (-25300).
    if output.status.code() == Some(44) {
        return Ok(None);
    }
    Err(Failure::new(Code::KeychainDenied, Source::Keychain))
}

#[cfg(target_os = "macos")]
async fn selected_keychain_text(location: &Location) -> Result<Option<Zeroizing<String>>, Failure> {
    let user = std::env::var("USER")
        .ok()
        .filter(|v| !v.is_empty())
        .or_else(|| std::env::var("LOGNAME").ok().filter(|v| !v.is_empty()))
        .ok_or_else(|| Failure::new(Code::KeychainUnavailable, Source::Keychain))?;
    let primary = keychain_text(&location.service, &user).await?;
    let now = chrono::Utc::now().timestamp_millis();
    if user != "claude-code-user"
        && primary
            .as_ref()
            .is_none_or(|text| needs_alternative(text, now))
    {
        let legacy = keychain_text(&location.service, "claude-code-user").await?;
        return Ok(prefer_live_keychain(primary, legacy, now));
    }
    Ok(primary)
}
#[cfg_attr(not(any(target_os = "macos", test)), allow(dead_code))]
fn needs_alternative(text: &str, now: i64) -> bool {
    match parse_credential(text, Source::Keychain, now) {
        Ok(value) => value.expired_hint,
        Err(failure) => failure.code == Code::Missing,
    }
}
#[cfg_attr(not(any(target_os = "macos", test)), allow(dead_code))]
fn prefer_live_keychain(
    primary: Option<Zeroizing<String>>,
    legacy: Option<Zeroizing<String>>,
    now: i64,
) -> Option<Zeroizing<String>> {
    if primary.is_none() {
        return legacy;
    }
    if legacy.as_ref().is_some_and(|text| {
        parse_credential(text, Source::Keychain, now).is_ok_and(|value| !value.expired_hint)
    }) {
        return legacy;
    }
    primary
}
#[cfg(not(target_os = "macos"))]
async fn selected_keychain_text(
    _location: &Location,
) -> Result<Option<Zeroizing<String>>, Failure> {
    Ok(None)
}

async fn select_credentials<K, F>(keychain: K, file: F, now_ms: i64) -> Result<Credential, Failure>
where
    K: Future<Output = Result<Option<Zeroizing<String>>, Failure>>,
    F: FnOnce() -> Result<Zeroizing<String>, Failure>,
{
    if let Some(text) = keychain.await? {
        let primary = parse_credential(&text, Source::Keychain, now_ms);
        // A stale/cleared item can survive a CLI refresh written to the file.
        // Stay within the selected profile; never bypass denied keychain access.
        if matches!(&primary,Ok(value) if value.expired_hint)
            || matches!(&primary,Err(failure) if failure.code==Code::Missing)
        {
            if let Ok(candidate) =
                file().and_then(|text| parse_credential(&text, Source::File, now_ms))
            {
                if !candidate.expired_hint {
                    return Ok(candidate);
                }
            }
        }
        return primary;
    }
    parse_credential(&file()?, Source::File, now_ms)
}

async fn load_credentials() -> Result<Credential, Failure> {
    let home = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
        .map(PathBuf::from)
        .ok_or_else(|| Failure::new(Code::Missing, Source::None))?;
    let location = credential_location(
        home,
        std::env::var_os("CLAUDE_CONFIG_DIR"),
        std::env::var_os("CLAUDE_SECURESTORAGE_CONFIG_DIR"),
    );
    select_credentials(
        selected_keychain_text(&location),
        || {
            std::fs::read_to_string(location.directory.join(".credentials.json"))
                .map(Zeroizing::new)
                .map_err(|error| {
                    Failure::new(
                        if error.kind() == std::io::ErrorKind::NotFound {
                            Code::Missing
                        } else {
                            Code::FileRead
                        },
                        Source::File,
                    )
                })
        },
        chrono::Utc::now().timestamp_millis(),
    )
    .await
}

async fn bounded_body(mut response: reqwest::Response, limit: usize) -> Option<Zeroizing<Vec<u8>>> {
    if response
        .content_length()
        .is_some_and(|size| size > limit as u64)
    {
        return None;
    }
    let mut bytes = Zeroizing::new(Vec::new());
    while let Some(chunk) = response.chunk().await.ok()? {
        if bytes.len() + chunk.len() > limit {
            return None;
        }
        bytes.extend_from_slice(&chunk);
    }
    Some(bytes)
}
fn forbidden_code(json_body: Option<&[u8]>) -> Code {
    let Some(body) = json_body else {
        return Code::Blocked;
    };
    #[derive(Deserialize)]
    struct Envelope<'a> {
        #[serde(borrow)]
        error: Option<ApiError<'a>>,
    }
    #[derive(Deserialize)]
    struct ApiError<'a> {
        #[serde(rename = "type", borrow)]
        kind: Option<&'a str>,
        #[serde(borrow)]
        message: Option<&'a str>,
    }
    match serde_json::from_slice::<Envelope<'_>>(body)
        .ok()
        .and_then(|value| value.error)
    {
        Some(error)
            if error.kind == Some("permission_error")
                && error
                    .message
                    .is_some_and(|message| message.contains("user:profile")) =>
        {
            Code::MissingScope
        }
        _ => Code::Forbidden,
    }
}
async fn request_quota(
    client: &reqwest::Client,
    endpoint: &str,
    credential: &Credential,
) -> Result<Vec<UsageWindow>, Failure> {
    let source = credential.source;
    let response = client
        .get(endpoint)
        .bearer_auth(credential.token.as_str())
        .header("anthropic-beta", "oauth-2025-04-20")
        .header("User-Agent", "claude-code/2.1.0")
        .send()
        .await
        .map_err(|_| Failure::new(Code::Transport, source))?;
    let status = response.status().as_u16();
    match status {
        200 => {
            let bytes = bounded_body(response, 64 * 1024)
                .await
                .ok_or_else(|| Failure::http(Code::Response, source, status))?;
            let value: serde_json::Value = serde_json::from_slice(&bytes)
                .map_err(|_| Failure::http(Code::Response, source, status))?;
            parse_claude(&value).map_err(|_| Failure::http(Code::Response, source, status))
        }
        401 => Err(Failure::http(Code::Unauthorized, source, status)),
        403 => {
            let json = response
                .headers()
                .get(reqwest::header::CONTENT_TYPE)
                .and_then(|v| v.to_str().ok())
                .is_some_and(|v| v.starts_with("application/json"));
            let body = if json {
                bounded_body(response, 8 * 1024).await
            } else {
                None
            };
            Err(Failure::http(
                forbidden_code(body.as_deref().map(|value| value.as_slice())),
                source,
                status,
            ))
        }
        429 => Err(Failure::http(Code::RateLimited, source, status)),
        _ => Err(Failure::http(Code::Http, source, status)),
    }
}
async fn fetch_with_credentials<L, F>(
    client: &reqwest::Client,
    endpoint: &str,
    mut load: L,
) -> Result<Vec<UsageWindow>, Failure>
where
    L: FnMut() -> F,
    F: Future<Output = Result<Credential, Failure>>,
{
    let credential = load().await?;
    let result = request_quota(client, endpoint, &credential).await;
    if matches!(&result,Err(failure) if failure.code==Code::Unauthorized) {
        let refreshed = load().await?;
        // Let Claude Code own token rotation. Never refresh or overwrite it ourselves.
        if refreshed.token.as_str() != credential.token.as_str() {
            return confirm_expiration(
                request_quota(client, endpoint, &refreshed).await,
                &refreshed,
            );
        }
    }
    confirm_expiration(result, &credential)
}
fn confirm_expiration(
    result: Result<Vec<UsageWindow>, Failure>,
    credential: &Credential,
) -> Result<Vec<UsageWindow>, Failure> {
    result.map_err(|failure| {
        if failure.code == Code::Unauthorized && credential.expired_hint {
            Failure::http(Code::Expired, credential.source, 401)
        } else {
            failure
        }
    })
}
pub(super) async fn fetch() -> Result<Vec<UsageWindow>, String> {
    let result = async {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(12))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|_| Failure::new(Code::Transport, Source::None))?;
        fetch_with_credentials(&client, ENDPOINT, load_credentials).await
    }
    .await;
    result.map_err(|failure| {
        crate::diagnostics::record("claude_quota_failure", &failure.fields());
        failure.code.message().to_owned()
    })
}

pub(super) fn slow_retry(error: &str) -> bool {
    [
        Code::KeychainDenied,
        Code::KeychainTimeout,
        Code::KeychainUnavailable,
    ]
    .iter()
    .any(|code| code.message() == error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        http::{header, HeaderMap, StatusCode},
        response::IntoResponse,
        routing::get,
        Router,
    };
    use std::{
        collections::VecDeque,
        sync::{
            atomic::{AtomicUsize, Ordering},
            Arc, Mutex as StdMutex,
        },
    };

    fn login(token: &str) -> Zeroizing<String> {
        Zeroizing::new(serde_json::json!({"claudeAiOauth":{"accessToken":token,"expiresAt":9999999999999_i64,"scopes":["user:profile","user:inference"]}}).to_string())
    }
    fn credential(token: &str) -> Credential {
        parse_credential(&login(token), Source::Keychain, 1)
            .ok()
            .unwrap()
    }
    const QUOTA: &str = r#"{"five_hour":{"utilization":100,"resets_at":"2026-12-11T00:00:00Z"},"seven_day":{"utilization":34}}"#;

    // Local HTTP stand-in, deliberately fake credentials; no provider or keychain access.
    async fn server(
        replies: Vec<(u16, &'static str, &'static str)>,
    ) -> (String, Arc<AtomicUsize>, tokio::task::JoinHandle<()>) {
        let count = Arc::new(AtomicUsize::new(0));
        let requests = count.clone();
        let replies = Arc::new(StdMutex::new(VecDeque::from(replies)));
        let app = Router::new().route(
            "/api/oauth/usage",
            get(move |headers: HeaderMap| {
                let requests = requests.clone();
                let replies = replies.clone();
                async move {
                    assert!(headers
                        .get(header::AUTHORIZATION)
                        .unwrap()
                        .to_str()
                        .unwrap()
                        .starts_with("Bearer fake-"));
                    assert_eq!(headers.get("anthropic-beta").unwrap(), "oauth-2025-04-20");
                    requests.fetch_add(1, Ordering::SeqCst);
                    let (status, kind, body) = replies.lock().unwrap().pop_front().unwrap_or((
                        500,
                        "text/plain",
                        "unexpected retry",
                    ));
                    (
                        StatusCode::from_u16(status).unwrap(),
                        [(header::CONTENT_TYPE, kind)],
                        body,
                    )
                        .into_response()
                }
            }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let task = tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });
        (format!("http://{address}/api/oauth/usage"), count, task)
    }
    fn client() -> reqwest::Client {
        reqwest::Client::builder()
            .no_proxy()
            .timeout(Duration::from_secs(2))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .unwrap()
    }

    #[test]
    fn profile_selection_uses_explicit_store_and_never_another_account() {
        let home = PathBuf::from("/fake-home");
        let custom = credential_location(home.clone(), Some("abc".into()), None);
        assert_eq!(custom.directory, PathBuf::from("abc"));
        assert_eq!(custom.service, "Claude Code-credentials-ba7816bf");
        let secure = credential_location(
            home.clone(),
            Some("other-profile".into()),
            Some("abc".into()),
        );
        assert_eq!(secure.service, custom.service);
        let pinned = credential_location(home.clone(), Some("abc".into()), Some("".into()));
        assert_eq!(pinned.directory, home.join(".claude"));
        assert_eq!(pinned.service, "Claude Code-credentials");
    }
    #[tokio::test]
    async fn live_keychain_precedes_stale_file_and_denial_never_falls_back() {
        let selected = select_credentials(
            std::future::ready(Ok(Some(login("fake-fresh")))),
            || panic!("must not read stale file"),
            1,
        )
        .await
        .ok()
        .unwrap();
        assert_eq!(selected.source, Source::Keychain);
        assert_eq!(selected.token.as_str(), "fake-fresh");
        let denied = select_credentials(
            std::future::ready(Err(Failure::new(Code::KeychainDenied, Source::Keychain))),
            || panic!("must not hide denied access"),
            1,
        )
        .await
        .err()
        .unwrap();
        assert_eq!(denied.code, Code::KeychainDenied);
        let fallback =
            select_credentials(std::future::ready(Ok(None)), || Ok(login("fake-file")), 1)
                .await
                .ok()
                .unwrap();
        assert_eq!(fallback.source, Source::File);
        let expired = Zeroizing::new(
            r#"{"claudeAiOauth":{"accessToken":"fake-old","expiresAt":1}}"#.to_string(),
        );
        let selected = select_credentials(
            std::future::ready(Ok(Some(expired))),
            || Err(Failure::new(Code::Missing, Source::File)),
            2,
        )
        .await
        .ok()
        .unwrap();
        assert!(selected.expired_hint);
        assert_eq!(selected.source, Source::Keychain);
    }
    #[tokio::test]
    async fn expired_or_cleared_keychain_does_not_shadow_a_live_file_in_the_same_profile() {
        for token in ["fake-old", ""] {
            let old = Zeroizing::new(
                serde_json::json!({"claudeAiOauth":{"accessToken":token,"expiresAt":1}})
                    .to_string(),
            );
            let selected = select_credentials(
                std::future::ready(Ok(Some(old))),
                || Ok(login("fake-current-file")),
                2,
            )
            .await
            .ok()
            .unwrap();
            assert_eq!(selected.source, Source::File);
            assert_eq!(selected.token.as_str(), "fake-current-file");
            assert!(!selected.expired_hint);
        }
        let expired = || {
            Zeroizing::new(
                r#"{"claudeAiOauth":{"accessToken":"fake-stale","expiresAt":1}}"#.to_owned(),
            )
        };
        let selected =
            select_credentials(std::future::ready(Ok(Some(expired()))), || Ok(expired()), 2)
                .await
                .ok()
                .unwrap();
        assert_eq!(selected.source, Source::Keychain);
        assert!(selected.expired_hint);
    }
    #[test]
    fn only_a_live_scoped_legacy_item_replaces_a_stale_current_user_item() {
        let expired = || {
            Zeroizing::new(
                r#"{"claudeAiOauth":{"accessToken":"fake-stale","expiresAt":1}}"#.to_owned(),
            )
        };
        assert!(needs_alternative(&expired(), 2));
        assert!(!needs_alternative(&login("fake-live"), 2));
        let selected =
            prefer_live_keychain(Some(expired()), Some(login("fake-legacy")), 2).unwrap();
        assert_eq!(
            parse_credential(&selected, Source::Keychain, 2)
                .ok()
                .unwrap()
                .token
                .as_str(),
            "fake-legacy"
        );
        let selected = prefer_live_keychain(Some(expired()), Some(expired()), 2).unwrap();
        assert!(
            parse_credential(&selected, Source::Keychain, 2)
                .ok()
                .unwrap()
                .expired_hint
        );
    }
    #[tokio::test]
    async fn stored_expiry_cannot_block_a_server_valid_token_or_hide_other_http_errors() {
        for (status, body, expected) in [
            (200, QUOTA, None),
            (401, "{}", Some(Code::Expired)),
            (429, "{}", Some(Code::RateLimited)),
        ] {
            let (url, count, task) = server(vec![(status, "application/json", body)]).await;
            let result = fetch_with_credentials(&client(), &url, || {
                std::future::ready(parse_credential(
                    r#"{"claudeAiOauth":{"accessToken":"fake-clock-skew","expiresAt":1}}"#,
                    Source::Keychain,
                    2,
                ))
            })
            .await;
            match expected {
                None => assert!(result.is_ok()),
                Some(code) => {
                    let failure = result.err().unwrap();
                    assert_eq!(failure.code, code);
                    assert_eq!(failure.status, Some(status));
                }
            }
            assert_eq!(count.load(Ordering::SeqCst), 1);
            task.abort();
        }
    }
    #[test]
    fn credential_validation_and_diagnostics_never_expose_raw_values() {
        let text = r#"{"claudeAiOauth":{"accessToken":"FAKE_PRIVATE","scopes":["user:inference"]},"email":"PRIVATE_EMAIL"}"#;
        let failure = parse_credential(text, Source::Keychain, 1).err().unwrap();
        assert_eq!(failure.code, Code::MissingScope);
        let fields = serde_json::to_string(&failure.fields()).unwrap();
        assert!(!fields.contains("FAKE_PRIVATE"));
        assert!(!fields.contains("PRIVATE_EMAIL"));
        assert!(!failure.code.message().contains("FAKE_PRIVATE"));
        assert_eq!(
            parse_credential("not-json FAKE_PRIVATE", Source::File, 1)
                .err()
                .unwrap()
                .code,
            Code::Format
        );
    }
    #[tokio::test]
    async fn hundred_percent_usage_is_success_and_token_rotation_retries_once() {
        let (url, count, task) = server(vec![
            (401, "application/json", "{}"),
            (200, "application/json", QUOTA),
        ])
        .await;
        let mut tokens = VecDeque::from(["fake-old", "fake-fresh"]);
        let result = fetch_with_credentials(&client(), &url, || {
            std::future::ready(Ok(credential(tokens.pop_front().unwrap())))
        })
        .await
        .unwrap();
        assert_eq!(count.load(Ordering::SeqCst), 2);
        assert_eq!(
            serde_json::to_value(result).unwrap()[0]["usedPercent"],
            100.0
        );
        task.abort();
    }
    #[tokio::test]
    async fn unchanged_401_is_not_retried_and_does_not_log_response_text() {
        let (url, count, task) = server(vec![(
            401,
            "application/json",
            r#"{"error":{"message":"FAKE_PRIVATE"}}"#,
        )])
        .await;
        let failure = fetch_with_credentials(&client(), &url, || {
            std::future::ready(Ok(credential("fake-same")))
        })
        .await
        .unwrap_err();
        assert_eq!(failure.code, Code::Unauthorized);
        assert_eq!(count.load(Ordering::SeqCst), 1);
        assert_eq!(failure.status, Some(401));
        assert!(!serde_json::to_string(&failure.fields())
            .unwrap()
            .contains("FAKE_PRIVATE"));
        task.abort();
    }
    #[tokio::test]
    async fn forbidden_scope_and_html_block_are_distinct_and_not_retried() {
        for (kind, body, expected) in [
            (
                "application/json",
                r#"{"error":{"type":"permission_error","message":"OAuth token does not meet scope requirement user:profile FAKE_PRIVATE"}}"#,
                Code::MissingScope,
            ),
            (
                "application/json",
                r#"{"error":{"type":"permission_error","message":"not allowed FAKE_PRIVATE"}}"#,
                Code::Forbidden,
            ),
            (
                "text/html",
                "<html>Blocked FAKE_PRIVATE</html>",
                Code::Blocked,
            ),
        ] {
            let (url, count, task) = server(vec![(403, kind, body)]).await;
            let failure = fetch_with_credentials(&client(), &url, || {
                std::future::ready(Ok(credential("fake-token")))
            })
            .await
            .unwrap_err();
            assert_eq!(failure.code, expected);
            assert_eq!(count.load(Ordering::SeqCst), 1);
            assert!(!failure.code.message().contains("FAKE_PRIVATE"));
            task.abort();
        }
    }
    #[tokio::test]
    async fn rate_limit_server_error_and_invalid_payload_stay_distinct() {
        for (status, body, expected) in [
            (429, "{}", Code::RateLimited),
            (503, "{}", Code::Http),
            (200, "not-json FAKE_PRIVATE", Code::Response),
        ] {
            let (url, count, task) = server(vec![(status, "application/json", body)]).await;
            let failure = fetch_with_credentials(&client(), &url, || {
                std::future::ready(Ok(credential("fake-token")))
            })
            .await
            .unwrap_err();
            assert_eq!(failure.code, expected);
            assert_eq!(count.load(Ordering::SeqCst), 1);
            task.abort();
        }
        assert_eq!(
            Code::RateLimited.message(),
            "요청 제한 · 잠시 후 재시도합니다."
        );
        assert!(slow_retry(Code::KeychainTimeout.message()));
    }
}
