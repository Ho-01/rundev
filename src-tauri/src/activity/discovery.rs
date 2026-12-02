use super::{catalog, settings::AppRule};

pub async fn discover(source: &str) -> Result<Vec<AppRule>, String> {
    if !matches!(source, "running" | "installed") {
        return Err("지원하지 않는 앱 목록입니다.".into());
    }
    let source = source.to_owned();
    tauri::async_runtime::spawn_blocking(move || scan(&source))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(windows)]
fn scan(source: &str) -> Result<Vec<AppRule>, String> {
    use std::{os::windows::process::CommandExt, process::Command};
    // Fixed scripts only. User input is never interpolated into shell code.
    let script = if source == "running" {
        r#"$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.UTF8Encoding]::new(); $rows=@(Get-Process | Where-Object {$_.MainWindowHandle -ne 0} | ForEach-Object {try { $p=$_.Path; if($p){[pscustomobject]@{identifier=[IO.Path]::GetFileName($p).ToLowerInvariant();name=$_.ProcessName}} }catch{}}); ConvertTo-Json -Compress -InputObject $rows"#
    } else {
        r#"$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.UTF8Encoding]::new(); $shell=New-Object -ComObject WScript.Shell; $roots=@([Environment]::GetFolderPath('StartMenu'),[Environment]::GetFolderPath('CommonStartMenu')); $rows=@(Get-ChildItem -LiteralPath $roots -Filter *.lnk -Recurse -ErrorAction SilentlyContinue | ForEach-Object {try {$p=$shell.CreateShortcut($_.FullName).TargetPath; if($p -and [IO.Path]::GetExtension($p) -ieq '.exe'){[pscustomobject]@{identifier=[IO.Path]::GetFileName($p).ToLowerInvariant();name=$_.BaseName}}}catch{}}); ConvertTo-Json -Compress -InputObject $rows"#
    };
    let output = Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .creation_flags(0x08000000)
        .output()
        .map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err("앱 목록을 가져오지 못했습니다. 다시 시도하거나 직접 추가해 주세요.".into());
    }
    #[derive(serde::Deserialize)]
    struct Entry {
        identifier: String,
        name: String,
    }
    let rows: Vec<Entry> = serde_json::from_slice(&output.stdout).map_err(|e| e.to_string())?;
    Ok(clean(rows.into_iter().map(|r| (r.identifier, r.name))))
}

#[cfg(target_os = "macos")]
fn scan(source: &str) -> Result<Vec<AppRule>, String> {
    use std::{path::PathBuf, process::Command};
    if source == "running" {
        let apps = objc2_app_kit::NSWorkspace::sharedWorkspace().runningApplications();
        return Ok(clean(apps.iter().filter_map(|app| {
            Some((
                app.bundleIdentifier()?.to_string(),
                app.localizedName()?.to_string(),
            ))
        })));
    }
    let mut paths = vec![
        PathBuf::from("/Applications"),
        PathBuf::from("/System/Applications"),
    ];
    if let Some(home) = std::env::var_os("HOME") {
        paths.push(PathBuf::from(home).join("Applications"));
    }
    let mut entries = vec![];
    // Include category folders such as Utilities; do not traverse app contents.
    while let Some(directory) = paths.pop() {
        let Ok(children) = std::fs::read_dir(directory) else {
            continue;
        };
        for child in children.flatten() {
            let path = child.path();
            if path.extension().is_some_and(|ext| ext == "app") {
                let output = Command::new("/usr/bin/plutil")
                    .args(["-extract", "CFBundleIdentifier", "raw", "-o", "-"])
                    .arg(path.join("Contents/Info.plist"))
                    .output();
                if let Ok(output) = output {
                    if output.status.success() {
                        entries.push((
                            String::from_utf8_lossy(&output.stdout).trim().to_string(),
                            path.file_stem()
                                .unwrap_or_default()
                                .to_string_lossy()
                                .to_string(),
                        ));
                    }
                }
            } else if path.is_dir() && !child.file_type().map(|t| t.is_symlink()).unwrap_or(true) {
                paths.push(path);
            }
        }
    }
    Ok(clean(entries))
}

#[cfg(not(any(windows, target_os = "macos")))]
fn scan(_: &str) -> Result<Vec<AppRule>, String> {
    Ok(vec![])
}

fn clean(entries: impl IntoIterator<Item = (String, String)>) -> Vec<AppRule> {
    let mut result = std::collections::BTreeMap::new();
    for (id, name) in entries {
        let identifier = id.to_ascii_lowercase();
        if identifier.is_empty() || catalog::is_rundev(&identifier) {
            continue;
        }
        let name = if catalog::is_developer_app(&identifier) {
            catalog::display_name(&identifier)
        } else {
            name
        };
        result.entry(identifier.clone()).or_insert(AppRule {
            identifier,
            name,
            enabled: false,
            builtin: false,
        });
    }
    result.into_values().collect()
}
