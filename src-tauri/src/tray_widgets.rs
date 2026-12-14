//! Display preferences only. Never change activity collection or connected accounts.
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

const KEY: &str = "tray.widget_layout.v1";

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Panels {
    pub left: bool,
    pub right: bool,
    pub summary_pinned: bool,
}

pub async fn load_panels(pool: &SqlitePool) -> Result<Option<Panels>, String> {
    let value: Option<String> =
        sqlx::query_scalar("SELECT value FROM app_settings WHERE key = 'tray.panels.v1'")
            .fetch_optional(pool)
            .await
            .map_err(|e| e.to_string())?;
    value
        .map(|json| serde_json::from_str(&json).map_err(|e| e.to_string()))
        .transpose()
}

pub async fn save_panels(pool: &SqlitePool, panels: Panels) -> Result<(), String> {
    let value = serde_json::to_string(&panels).map_err(|e| e.to_string())?;
    sqlx::query("INSERT INTO app_settings (key, value) VALUES ('tray.panels.v1', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind(value).execute(pool).await.map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum WidgetId {
    Growth,
    Activity,
    Keyboard,
    Codex,
    Claude,
    Cursor,
    Salary,
}

const IDS: [WidgetId; 7] = [
    WidgetId::Growth,
    WidgetId::Activity,
    WidgetId::Keyboard,
    WidgetId::Codex,
    WidgetId::Claude,
    WidgetId::Cursor,
    WidgetId::Salary,
];

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Widget {
    pub id: WidgetId,
    pub enabled: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Layout {
    pub widgets: Vec<Widget>,
}

impl Default for Layout {
    fn default() -> Self {
        Self {
            widgets: IDS
                .into_iter()
                .map(|id| Widget { id, enabled: true })
                .collect(),
        }
    }
}

fn normalize(mut layout: Layout) -> Layout {
    let mut seen = std::collections::HashSet::new();
    layout.widgets.retain(|item| seen.insert(item.id));
    for id in IDS {
        if seen.insert(id) {
            layout.widgets.push(Widget { id, enabled: true });
        }
    }
    layout
}

pub async fn load(pool: &SqlitePool) -> Result<Layout, String> {
    let value: Option<String> = sqlx::query_scalar("SELECT value FROM app_settings WHERE key = ?")
        .bind(KEY)
        .fetch_optional(pool)
        .await
        .map_err(|_| "위젯 설정을 불러오지 못했어요.".to_string())?;
    match value {
        None => Ok(Layout::default()),
        Some(json) => serde_json::from_str(&json)
            .map(normalize)
            .map_err(|_| "위젯 설정을 읽지 못했어요.".to_string()),
    }
}

pub async fn save(pool: &SqlitePool, layout: &Layout) -> Result<(), String> {
    if layout.widgets.len() != IDS.len()
        || layout
            .widgets
            .iter()
            .map(|item| item.id)
            .collect::<std::collections::HashSet<_>>()
            .len()
            != IDS.len()
    {
        return Err("위젯 목록을 확인해 주세요.".into());
    }
    let json =
        serde_json::to_string(layout).map_err(|_| "위젯 설정을 저장하지 못했어요.".to_string())?;
    sqlx::query("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind(KEY).bind(json).execute(pool).await.map_err(|_| "위젯 설정을 저장하지 못했어요. 다시 시도해 주세요.".to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn independent_panel_preferences_survive_reopening() {
        let dir = tempfile::tempdir().unwrap();
        let url = format!("sqlite://{}", dir.path().join("panels.db").display());
        let pool = crate::database::connect(&url).await.unwrap();
        assert_eq!(load_panels(&pool).await.unwrap(), None);
        let panels = Panels {
            left: true,
            right: true,
            summary_pinned: true,
        };
        save_panels(&pool, panels).await.unwrap();
        pool.close().await;
        let pool = crate::database::connect(&url).await.unwrap();
        assert_eq!(load_panels(&pool).await.unwrap(), Some(panels));
        let closed_left = Panels {
            left: false,
            ..panels
        };
        save_panels(&pool, closed_left).await.unwrap();
        assert_eq!(load_panels(&pool).await.unwrap(), Some(closed_left));
        pool.close().await;
    }
    #[tokio::test]
    async fn order_visibility_and_all_off_survive_reopening_without_touching_activity() {
        let dir = tempfile::tempdir().unwrap();
        let url = format!("sqlite://{}", dir.path().join("widgets.db").display());
        let pool = crate::database::connect(&url).await.unwrap();
        let mut layout = load(&pool).await.unwrap();
        assert_eq!(layout, Layout::default());
        layout.widgets.reverse();
        layout.widgets[1].enabled = false;
        save(&pool, &layout).await.unwrap();
        pool.close().await;
        let pool = crate::database::connect(&url).await.unwrap();
        assert_eq!(load(&pool).await.unwrap(), layout);
        let mut invalid = layout.clone();
        invalid.widgets[0].id = invalid.widgets[1].id;
        assert!(save(&pool, &invalid).await.is_err());
        assert_eq!(load(&pool).await.unwrap(), layout);
        for widget in &mut layout.widgets {
            widget.enabled = false;
        }
        save(&pool, &layout).await.unwrap();
        assert!(load(&pool)
            .await
            .unwrap()
            .widgets
            .iter()
            .all(|item| !item.enabled));
        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM xp_events")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(count, 0);
        pool.close().await;
    }
    #[test]
    fn new_widgets_append_without_reordering_existing_preferences() {
        let layout = normalize(Layout {
            widgets: vec![Widget {
                id: WidgetId::Salary,
                enabled: false,
            }],
        });
        assert_eq!(
            layout.widgets[0],
            Widget {
                id: WidgetId::Salary,
                enabled: false
            }
        );
        assert_eq!(layout.widgets.len(), IDS.len());
    }
}
