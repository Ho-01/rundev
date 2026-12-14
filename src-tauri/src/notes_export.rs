//! Write only to a path explicitly chosen in the native Save As dialog.
use std::{io::Write, path::Path};

pub fn suggested_name(title: &str) -> String {
    let clean: String = title
        .chars()
        .take(80)
        .map(|ch| {
            if ch.is_control() || "<>:\"/\\|?*".contains(ch) {
                '_'
            } else {
                ch
            }
        })
        .collect();
    let clean = clean.trim_matches([' ', '.']);
    let mut name = if clean.is_empty() {
        "메모".to_string()
    } else {
        clean.to_string()
    };
    let stem = name.split('.').next().unwrap_or("").to_ascii_uppercase();
    if matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (stem.len() == 4
            && (stem.starts_with("COM") || stem.starts_with("LPT"))
            && matches!(stem.as_bytes()[3], b'1'..=b'9'))
    {
        name.insert(0, '_');
    }
    if !name.to_ascii_lowercase().ends_with(".md") {
        name.push_str(".md");
    }
    name
}

pub fn write_markdown(path: &Path, markdown: &str) -> Result<(), String> {
    if markdown.len() > 2_000_000 {
        return Err("메모는 2MB까지 파일로 저장할 수 있어요.".into());
    }
    // Never add a suffix after the dialog: that could change the destination
    // after the OS has checked whether it needs overwrite confirmation.
    if !path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("md"))
    {
        return Err("파일 확장자를 .md로 지정해 주세요.".into());
    }
    let error = || "파일을 저장하지 못했어요. 폴더 권한과 남은 공간을 확인해 주세요.".to_string();
    let parent = path.parent().ok_or_else(error)?;
    let mut temporary = tempfile::Builder::new()
        .prefix(".rundev-note-")
        .tempfile_in(parent)
        .map_err(|_| error())?;
    temporary
        .write_all(markdown.as_bytes())
        .map_err(|_| error())?;
    temporary.as_file().sync_all().map_err(|_| error())?;
    temporary.persist(path).map_err(|_| error())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn portable_default_names_keep_korean_and_one_markdown_extension() {
        assert_eq!(suggested_name("회의 메모"), "회의 메모.md");
        assert_eq!(suggested_name("정리.MD"), "정리.MD");
        assert_eq!(suggested_name("../회의:메모?"), "_회의_메모_.md");
        assert_eq!(suggested_name("CON"), "_CON.md");
        assert_eq!(suggested_name(" .. "), "메모.md");
    }
    #[test]
    fn writes_exact_utf8_and_replaces_only_after_successful_validation() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("한글 메모.md");
        let markdown = "# 회의\n\n- [x] 완료\n\n```rust\nlet x = 1;\n```\n";
        write_markdown(&path, markdown).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), markdown.as_bytes());
        assert!(write_markdown(&path, &"x".repeat(2_000_001)).is_err());
        assert_eq!(std::fs::read_to_string(&path).unwrap(), markdown);
        write_markdown(&path, "수정된 내용").unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "수정된 내용");
        assert!(write_markdown(&dir.path().join("missing").join("note.md"), "data").is_err());
        assert!(write_markdown(&dir.path().join("note.txt"), "data").is_err());
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
    }
}
