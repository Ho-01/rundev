//! Explicitly authored local document. Never feed note content into activity or logs.
use serde::Serialize;
use sqlx::SqlitePool;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub markdown: String,
    pub revision: i64,
    pub sticky: bool,
    pub always_on_top: bool,
}

pub async fn load(pool: &SqlitePool) -> Result<Note, String> {
    let row: (String, i64, bool, bool) = sqlx::query_as(
        "SELECT markdown, revision, sticky, always_on_top FROM local_notepad WHERE id = 1",
    )
    .fetch_one(pool)
    .await
    .map_err(|_| "메모를 불러오지 못했어요.".to_string())?;
    Ok(Note {
        markdown: row.0,
        revision: row.1,
        sticky: row.2,
        always_on_top: row.3,
    })
}

pub async fn save(pool: &SqlitePool, markdown: &str, revision: i64) -> Result<i64, String> {
    if markdown.len() > 2_000_000 {
        return Err("메모는 2MB까지 저장할 수 있어요. 내용을 줄여 주세요.".into());
    }
    let result = sqlx::query("UPDATE local_notepad SET markdown = ?, revision = revision + 1 WHERE id = 1 AND revision = ?")
        .bind(markdown).bind(revision).execute(pool).await
        .map_err(|_| "메모를 저장하지 못했어요. 다시 시도해 주세요.".to_string())?;
    if result.rows_affected() != 1 {
        return Err("저장된 메모가 변경됐어요. 현재 내용을 복사한 뒤 다시 열어 주세요.".into());
    }
    Ok(revision + 1)
}

pub async fn set_mode(pool: &SqlitePool, sticky: bool, always_on_top: bool) -> Result<(), String> {
    sqlx::query("UPDATE local_notepad SET sticky = ?, always_on_top = ? WHERE id = 1")
        .bind(sticky)
        .bind(always_on_top)
        .execute(pool)
        .await
        .map_err(|_| "메모장 고정 설정을 저장하지 못했어요.".to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    #[tokio::test]
    async fn content_survives_reconnect_and_settings_never_overwrite_it() {
        let dir = std::env::temp_dir().join(format!("rundev-notes-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let url = format!("sqlite://{}", dir.join("notes.db").display());
        let pool = crate::database::connect(&url).await.unwrap();
        assert_eq!(
            super::save(&pool, "# 한글 메모\n\n- [x] 저장", 0)
                .await
                .unwrap(),
            1
        );
        super::set_mode(&pool, true, false).await.unwrap();
        assert!(super::save(&pool, "stale overwrite", 0).await.is_err());
        pool.close().await;
        let pool = crate::database::connect(&url).await.unwrap();
        let note = super::load(&pool).await.unwrap();
        assert_eq!(note.markdown, "# 한글 메모\n\n- [x] 저장");
        assert!(note.sticky);
        assert!(!note.always_on_top);
        assert_eq!(note.revision, 1);
        assert!(super::save(&pool, &"x".repeat(2_000_001), 1).await.is_err());
        assert_eq!(super::load(&pool).await.unwrap().revision, 1);
        pool.close().await;
        std::fs::remove_dir_all(dir).unwrap();
    }
}
