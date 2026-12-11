//! Explicitly authored local document. Never feed note content into activity or logs.
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tab {
    pub id: String,
    pub title: String,
    pub markdown: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Document {
    pub tabs: Vec<Tab>,
    pub active_tab_id: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    #[serde(flatten)]
    pub document: Document,
    pub revision: i64,
    pub sticky: bool,
    pub always_on_top: bool,
}

pub async fn load(pool: &SqlitePool) -> Result<Note, String> {
    let row: (String, Option<String>, i64, bool, bool) = sqlx::query_as(
        "SELECT markdown, document, revision, sticky, always_on_top FROM local_notepad WHERE id = 1",
    )
    .fetch_one(pool)
    .await
    .map_err(|_| "메모를 불러오지 못했어요.".to_string())?;
    let document = match row.1 {
        Some(json) => {
            serde_json::from_str(&json).map_err(|_| "메모를 불러오지 못했어요.".to_string())?
        }
        None => Document {
            tabs: vec![Tab {
                id: "first".into(),
                title: "메모 1".into(),
                markdown: row.0,
            }],
            active_tab_id: "first".into(),
        },
    };
    validate(&document)?;
    Ok(Note {
        document,
        revision: row.2,
        sticky: row.3,
        always_on_top: row.4,
    })
}

fn validate(document: &Document) -> Result<(), String> {
    if document.tabs.is_empty() || document.tabs.len() > 20 {
        return Err("메모 탭은 1개에서 20개까지 사용할 수 있어요.".into());
    }
    let mut ids = std::collections::HashSet::new();
    let mut bytes = 0;
    for tab in &document.tabs {
        if tab.id.is_empty()
            || tab.id.len() > 64
            || !ids.insert(&tab.id)
            || tab.title.trim().is_empty()
            || tab.title.chars().count() > 80
        {
            return Err("메모 탭 정보를 확인해 주세요.".into());
        }
        bytes += tab.markdown.len();
    }
    if !ids.contains(&document.active_tab_id) {
        return Err("선택한 메모 탭을 찾지 못했어요.".into());
    }
    if bytes > 2_000_000 {
        return Err("전체 메모는 2MB까지 저장할 수 있어요. 내용을 줄여 주세요.".into());
    }
    Ok(())
}

pub async fn save(pool: &SqlitePool, document: &Document, revision: i64) -> Result<i64, String> {
    validate(document)?;
    let json =
        serde_json::to_string(document).map_err(|_| "메모를 저장하지 못했어요.".to_string())?;
    let result = sqlx::query("UPDATE local_notepad SET document = ?, revision = revision + 1 WHERE id = 1 AND revision = ?")
        .bind(json).bind(revision).execute(pool).await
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
    use super::*;
    #[tokio::test]
    async fn legacy_note_and_tabs_survive_reconnect_without_stale_overwrites() {
        let dir = std::env::temp_dir().join(format!("rundev-notes-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let url = format!("sqlite://{}", dir.join("notes.db").display());
        let pool = crate::database::connect(&url).await.unwrap();
        sqlx::query("UPDATE local_notepad SET markdown = ?, revision = 7 WHERE id = 1")
            .bind("# 기존 한글 메모")
            .execute(&pool)
            .await
            .unwrap();
        let mut note = load(&pool).await.unwrap();
        assert_eq!(note.document.tabs[0].markdown, "# 기존 한글 메모");
        note.document.tabs.push(Tab {
            id: "second".into(),
            title: "할 일".into(),
            markdown: "- [ ] 두 번째".into(),
        });
        note.document.active_tab_id = "second".into();
        assert_eq!(save(&pool, &note.document, 7).await.unwrap(), 8);
        set_mode(&pool, true, false).await.unwrap();
        assert!(save(&pool, &note.document, 7).await.is_err());
        pool.close().await;
        let pool = crate::database::connect(&url).await.unwrap();
        let note = load(&pool).await.unwrap();
        assert_eq!(note.document.tabs.len(), 2);
        assert_eq!(note.document.tabs[1].markdown, "- [ ] 두 번째");
        assert_eq!(note.document.active_tab_id, "second");
        assert!(note.sticky);
        assert!(!note.always_on_top);
        assert_eq!(note.revision, 8);
        let mut invalid = note.document.clone();
        invalid.tabs[0].markdown = "x".repeat(2_000_001);
        assert!(save(&pool, &invalid, 8).await.is_err());
        invalid = note.document.clone();
        invalid.active_tab_id = "missing".into();
        assert!(save(&pool, &invalid, 8).await.is_err());
        invalid = note.document.clone();
        invalid.tabs[1].id = invalid.tabs[0].id.clone();
        assert!(save(&pool, &invalid, 8).await.is_err());
        assert_eq!(load(&pool).await.unwrap().revision, 8);
        let mut closed = note.document;
        closed.tabs.remove(1);
        closed.active_tab_id = "first".into();
        save(&pool, &closed, 8).await.unwrap();
        assert_eq!(load(&pool).await.unwrap().document.tabs.len(), 1);
        pool.close().await;
        std::fs::remove_dir_all(dir).unwrap();
    }
}
