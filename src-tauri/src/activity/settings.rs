use super::catalog;
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;
use std::collections::BTreeMap;

const KEY: &str = "activity.app_overrides";

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppRule {
    pub identifier: String,
    pub name: String,
    pub enabled: bool,
    #[serde(default)]
    pub builtin: bool,
}

pub async fn load(pool: &SqlitePool) -> Result<Vec<AppRule>, String> {
    let value: Option<String> = sqlx::query_scalar("SELECT value FROM app_settings WHERE key = ?")
        .bind(KEY)
        .fetch_optional(pool)
        .await
        .map_err(|e| e.to_string())?;
    let mut rules: BTreeMap<String, AppRule> = catalog::defaults()
        .iter()
        .map(|id| {
            (
                id.to_string(),
                AppRule {
                    identifier: id.to_string(),
                    name: catalog::display_name(id),
                    enabled: true,
                    builtin: true,
                },
            )
        })
        .collect();
    if let Some(value) = value {
        let overrides: Vec<AppRule> = serde_json::from_str(&value).map_err(|e| e.to_string())?;
        for mut rule in overrides {
            rule.builtin = catalog::is_developer_app(&rule.identifier);
            rules.insert(rule.identifier.clone(), rule);
        }
    }
    Ok(rules.into_values().collect())
}

pub fn accepts(rules: &[AppRule], identifier: &str) -> bool {
    rules
        .iter()
        .any(|r| r.enabled && r.identifier.eq_ignore_ascii_case(identifier))
}

pub async fn change(
    pool: &SqlitePool,
    identifier: &str,
    name: &str,
    enabled: bool,
) -> Result<Vec<AppRule>, String> {
    let identifier = identifier.trim().to_ascii_lowercase();
    if identifier.is_empty()
        || identifier.len() > 255
        || identifier
            .chars()
            .any(|c| c.is_control() || matches!(c, '/' | '\\' | ':' | '*' | '?'))
        || catalog::is_rundev(&identifier)
    {
        return Err("앱 식별자를 확인해 주세요.".into());
    }
    #[cfg(windows)]
    if !identifier.ends_with(".exe") {
        return Err("실행 파일 이름을 입력해 주세요. 예: code.exe".into());
    }
    let name = name.trim();
    if name.len() > 240 || name.chars().any(char::is_control) {
        return Err("앱 이름을 확인해 주세요.".into());
    }
    let mut transaction = pool.begin().await.map_err(|e| e.to_string())?;
    let value: Option<String> = sqlx::query_scalar("SELECT value FROM app_settings WHERE key = ?")
        .bind(KEY)
        .fetch_optional(&mut *transaction)
        .await
        .map_err(|e| e.to_string())?;
    let mut overrides: Vec<AppRule> = match value {
        Some(v) => serde_json::from_str(&v).map_err(|e| e.to_string())?,
        None => vec![],
    };
    overrides.retain(|r| r.identifier != identifier);
    if enabled || catalog::is_developer_app(&identifier) {
        overrides.push(AppRule {
            name: if name.is_empty() {
                catalog::display_name(&identifier)
            } else {
                name.to_string()
            },
            builtin: catalog::is_developer_app(&identifier),
            identifier,
            enabled,
        });
    }
    sqlx::query("INSERT INTO app_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
        .bind(KEY).bind(serde_json::to_string(&overrides).map_err(|e| e.to_string())?).execute(&mut *transaction).await.map_err(|e| e.to_string())?;
    transaction.commit().await.map_err(|e| e.to_string())?;
    load(pool).await
}

pub async fn reset(pool: &SqlitePool) -> Result<Vec<AppRule>, String> {
    sqlx::query("DELETE FROM app_settings WHERE key = ?")
        .bind(KEY)
        .execute(pool)
        .await
        .map_err(|e| e.to_string())?;
    load(pool).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn overrides_persist_reset_and_do_not_change_history() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        let original = load(&pool).await.unwrap();
        let id = &original[0].identifier;
        assert!(!accepts(
            &change(&pool, id, "test", false).await.unwrap(),
            id
        ));
        #[cfg(windows)]
        let custom = "custom.exe";
        #[cfg(not(windows))]
        let custom = "dev.custom.app";
        change(&pool, custom, "My app", true).await.unwrap();
        assert!(accepts(&load(&pool).await.unwrap(), custom));
        assert!(change(&pool, "../bad.exe", "bad", true).await.is_err());
        assert!(!accepts(
            &change(&pool, custom, "", false).await.unwrap(),
            custom
        ));
        let restored = reset(&pool).await.unwrap();
        assert_eq!(restored.len(), original.len());
        assert!(restored.iter().all(|r| r.enabled && r.builtin));
        let xp: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM xp_events")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(xp, 0);
    }
}
