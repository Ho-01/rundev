use serde::Serialize;
use sqlx::SqlitePool;

pub const DEFAULT_SKIN_ID: &str = "default";
pub const POOL_PARTY_SKIN_ID: &str = "pool-party";
pub const SANTA_SKIN_ID: &str = "santa";
pub const TEDDY_HOODIE_SKIN_ID: &str = "teddy-hoodie";
pub const CHEESE_CUTLET_SKIN_ID: &str = "cheese-cutlet";
pub const SPACE_CAT_SKIN_ID: &str = "space-cat";
pub const CRISPY_SHRIMP_SKIN_ID: &str = "crispy-shrimp";
const POOL_PARTY_REQUIRED_ACTIVE_SECONDS: i64 = 5 * 60 * 60;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunnerSelection {
    pub runner_id: String,
    pub skin_id: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunnerSkinCollection {
    pub selected: RunnerSelection,
    pub total_development_seconds: i64,
    pub characters: Vec<RunnerCharacter>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunnerCharacter {
    pub runner_id: String,
    pub name: String,
    pub skins: Vec<RunnerSkin>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunnerSkin {
    pub skin_id: String,
    pub name: String,
    pub description: String,
    pub required_active_seconds: i64,
    pub owned: bool,
    pub equipped: bool,
}

#[derive(Clone, Copy)]
struct RunnerDefinition {
    runner_id: &'static str,
    name: &'static str,
}

#[derive(Clone, Copy)]
struct SkinDefinition {
    runner_id: &'static str,
    skin_id: &'static str,
    name: &'static str,
    description: &'static str,
    required_active_seconds: i64,
}

const RUNNERS: &[RunnerDefinition] = &[
    RunnerDefinition {
        runner_id: "coding-cat",
        name: "코딩 고양이",
    },
    RunnerDefinition {
        runner_id: "coding-shrimp",
        name: "코딩 새우",
    },
    RunnerDefinition {
        runner_id: "coding-chubby-cat",
        name: "뚱냥이",
    },
    RunnerDefinition {
        runner_id: "coding-vtuber",
        name: "핑크 버튜버",
    },
    RunnerDefinition {
        runner_id: "coding-hacker",
        name: "블루 해커",
    },
];

// Catalog order follows release order. Append new skins at the end.
const SKINS: &[SkinDefinition] = &[
    SkinDefinition {
        runner_id: "coding-cat",
        skin_id: DEFAULT_SKIN_ID,
        name: "기본 스킨",
        description: "RunDev의 기본 코딩 고양이입니다.",
        required_active_seconds: 0,
    },
    SkinDefinition {
        runner_id: "coding-shrimp",
        skin_id: DEFAULT_SKIN_ID,
        name: "기본 스킨",
        description: "RunDev의 기본 코딩 새우입니다.",
        required_active_seconds: 0,
    },
    SkinDefinition {
        runner_id: "coding-chubby-cat",
        skin_id: DEFAULT_SKIN_ID,
        name: "기본 스킨",
        description: "삐뚤한 낙서선으로 그린 통통하고 하찮은 고양이입니다.",
        required_active_seconds: 0,
    },
    SkinDefinition {
        runner_id: "coding-vtuber",
        skin_id: DEFAULT_SKIN_ID,
        name: "기본 스킨",
        description: "헤드셋을 쓰고 코딩하는 핑크 버튜버입니다.",
        required_active_seconds: 0,
    },
    SkinDefinition {
        runner_id: "coding-hacker",
        skin_id: DEFAULT_SKIN_ID,
        name: "기본 스킨",
        description: "파란 단발머리와 청록색 후드 디테일이 돋보이는 해커입니다.",
        required_active_seconds: 0,
    },
    SkinDefinition {
        runner_id: "coding-vtuber",
        skin_id: POOL_PARTY_SKIN_ID,
        name: "수영장 파티",
        description: "분홍색 포니테일과 파란 도트 수영복으로 여름 코딩을 즐깁니다.",
        required_active_seconds: POOL_PARTY_REQUIRED_ACTIVE_SECONDS,
    },
    SkinDefinition {
        runner_id: "coding-vtuber",
        skin_id: SANTA_SKIN_ID,
        name: "산타",
        description: "산타 모자와 포근한 빨간 재킷으로 겨울 코딩을 즐깁니다.",
        required_active_seconds: 0,
    },
    SkinDefinition {
        runner_id: "coding-chubby-cat",
        skin_id: TEDDY_HOODIE_SKIN_ID,
        name: "곰돌이 후드",
        description: "포근한 갈색 곰 후드로 둥근 몸을 감싼 뚱냥이입니다.",
        required_active_seconds: 0,
    },
    SkinDefinition {
        runner_id: "coding-cat",
        skin_id: SPACE_CAT_SKIN_ID,
        name: "우주냥",
        description: "투명 헬멧과 우주복을 입고 무중력으로 떠다니는 고양이입니다.",
        required_active_seconds: 0,
    },
    SkinDefinition {
        runner_id: "coding-shrimp",
        skin_id: CRISPY_SHRIMP_SKIN_ID,
        name: "바삭새우",
        description: "황금빛 튀김옷과 눈물이 그렁그렁한 눈으로 헤엄치는 새우입니다.",
        required_active_seconds: 0,
    },
    SkinDefinition {
        runner_id: "coding-hacker",
        skin_id: POOL_PARTY_SKIN_ID,
        name: "수영장 파티",
        description: "번 헤어와 조개핀, 따뜻한 색상의 짧은 반바지로 여름 코딩을 즐깁니다.",
        required_active_seconds: 0,
    },
    SkinDefinition {
        runner_id: "coding-chubby-cat",
        skin_id: CHEESE_CUTLET_SKIN_ID,
        name: "뚱뚱치즈까스",
        description: "치즈빛 털과 주황 줄무늬, 더 넓고 말랑한 배를 가진 뚱냥이입니다.",
        required_active_seconds: 0,
    },
];

pub fn is_supported_runner(runner_id: &str) -> bool {
    RUNNERS.iter().any(|runner| runner.runner_id == runner_id)
}

fn normalize_runner_id(runner_id: String) -> String {
    if runner_id == "coding-fish" {
        "coding-chubby-cat".to_string()
    } else if runner_id == "coding-white-cat" {
        "coding-shrimp".to_string()
    } else if !is_supported_runner(&runner_id) {
        "coding-cat".to_string()
    } else {
        runner_id
    }
}

fn skin_definition(runner_id: &str, skin_id: &str) -> Option<SkinDefinition> {
    SKINS
        .iter()
        .find(|skin| skin.runner_id == runner_id && skin.skin_id == skin_id)
        .copied()
}

async fn selected_runner_id(pool: &SqlitePool) -> Result<String, String> {
    let runner_id =
        sqlx::query_scalar("SELECT value FROM app_settings WHERE key = 'runner.selected'")
            .fetch_optional(pool)
            .await
            .map_err(|error| error.to_string())?
            .unwrap_or_else(|| "coding-cat".to_string());
    Ok(normalize_runner_id(runner_id))
}

async fn equipped_skin_id(pool: &SqlitePool, runner_id: &str) -> Result<String, String> {
    let skin_id: Option<String> =
        sqlx::query_scalar("SELECT skin_id FROM character_skin_loadout WHERE runner_id = ?")
            .bind(runner_id)
            .fetch_optional(pool)
            .await
            .map_err(|error| error.to_string())?;
    let skin_id = skin_id.unwrap_or_else(|| DEFAULT_SKIN_ID.to_string());
    Ok(if skin_definition(runner_id, &skin_id).is_some() {
        skin_id
    } else {
        DEFAULT_SKIN_ID.to_string()
    })
}

pub async fn selection(pool: &SqlitePool) -> Result<RunnerSelection, String> {
    let runner_id = selected_runner_id(pool).await?;
    Ok(RunnerSelection {
        skin_id: equipped_skin_id(pool, &runner_id).await?,
        runner_id,
    })
}

async fn total_development_seconds(pool: &SqlitePool) -> Result<i64, String> {
    sqlx::query_scalar(
        "SELECT COALESCE(SUM(active_seconds), 0)
         FROM activity_sessions
         WHERE activity_type = 'development'",
    )
    .fetch_one(pool)
    .await
    .map_err(|error| error.to_string())
}

async fn unlock_available_skins(
    pool: &SqlitePool,
    total_active_seconds: i64,
) -> Result<(), String> {
    let unlocked_at = chrono::Utc::now().to_rfc3339();
    for skin in SKINS.iter().filter(|skin| {
        skin.required_active_seconds > 0 && total_active_seconds >= skin.required_active_seconds
    }) {
        sqlx::query(
            "INSERT OR IGNORE INTO character_skin_ownership
                (runner_id, skin_id, unlocked_at, unlock_source)
             VALUES (?, ?, ?, 'development-active-seconds')",
        )
        .bind(skin.runner_id)
        .bind(skin.skin_id)
        .bind(&unlocked_at)
        .execute(pool)
        .await
        .map_err(|error| error.to_string())?;
    }
    Ok(())
}

async fn owns_skin(pool: &SqlitePool, skin: SkinDefinition) -> Result<bool, String> {
    if skin.required_active_seconds == 0 {
        return Ok(true);
    }
    let owned: Option<String> = sqlx::query_scalar(
        "SELECT skin_id FROM character_skin_ownership WHERE runner_id = ? AND skin_id = ?",
    )
    .bind(skin.runner_id)
    .bind(skin.skin_id)
    .fetch_optional(pool)
    .await
    .map_err(|error| error.to_string())?;
    Ok(owned.is_some())
}

pub async fn collection(pool: &SqlitePool) -> Result<RunnerSkinCollection, String> {
    let total_active_seconds = total_development_seconds(pool).await?;
    unlock_available_skins(pool, total_active_seconds).await?;
    let selected = selection(pool).await?;
    let mut characters = Vec::with_capacity(RUNNERS.len());

    for runner in RUNNERS {
        let equipped_skin = equipped_skin_id(pool, runner.runner_id).await?;
        let mut skins = Vec::new();
        for skin in SKINS
            .iter()
            .filter(|skin| skin.runner_id == runner.runner_id)
        {
            skins.push(RunnerSkin {
                skin_id: skin.skin_id.to_string(),
                name: skin.name.to_string(),
                description: skin.description.to_string(),
                required_active_seconds: skin.required_active_seconds,
                owned: owns_skin(pool, *skin).await?,
                equipped: equipped_skin == skin.skin_id,
            });
        }
        characters.push(RunnerCharacter {
            runner_id: runner.runner_id.to_string(),
            name: runner.name.to_string(),
            skins,
        });
    }

    Ok(RunnerSkinCollection {
        selected,
        total_development_seconds: total_active_seconds,
        characters,
    })
}

pub async fn select_runner(pool: &SqlitePool, runner_id: &str) -> Result<RunnerSelection, String> {
    if !is_supported_runner(runner_id) {
        return Err("지원하지 않는 개발자 캐릭터입니다.".to_string());
    }
    sqlx::query(
        "INSERT INTO app_settings (key, value) VALUES ('runner.selected', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    )
    .bind(runner_id)
    .execute(pool)
    .await
    .map_err(|error| error.to_string())?;
    selection(pool).await
}

pub async fn equip_skin(
    pool: &SqlitePool,
    runner_id: &str,
    skin_id: &str,
) -> Result<RunnerSelection, String> {
    let skin = skin_definition(runner_id, skin_id)
        .ok_or_else(|| "지원하지 않는 캐릭터 스킨입니다.".to_string())?;
    let total_active_seconds = total_development_seconds(pool).await?;
    unlock_available_skins(pool, total_active_seconds).await?;
    if !owns_skin(pool, skin).await? {
        return Err("이 스킨은 누적 집중 시간을 달성한 뒤 사용할 수 있습니다.".to_string());
    }
    let mut tx = pool.begin().await.map_err(|error| error.to_string())?;
    sqlx::query(
        "INSERT INTO character_skin_loadout (runner_id, skin_id, equipped_at)
         VALUES (?, ?, ?)
         ON CONFLICT(runner_id) DO UPDATE SET
             skin_id = excluded.skin_id,
             equipped_at = excluded.equipped_at",
    )
    .bind(runner_id)
    .bind(skin_id)
    .bind(chrono::Utc::now().to_rfc3339())
    .execute(&mut *tx)
    .await
    .map_err(|error| error.to_string())?;
    sqlx::query("INSERT INTO app_settings (key, value) VALUES ('runner.selected', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind(runner_id).execute(&mut *tx).await.map_err(|error| error.to_string())?;
    tx.commit().await.map_err(|error| error.to_string())?;
    selection(pool).await
}

#[cfg(test)]
mod tests {
    use super::{is_supported_runner, skin_definition, DEFAULT_SKIN_ID, POOL_PARTY_SKIN_ID};

    #[tokio::test]
    async fn blue_hacker_pool_party_is_owned_and_equips_persistently() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        let collection = super::collection(&pool).await.unwrap();
        let skin = collection
            .characters
            .iter()
            .find(|item| item.runner_id == "coding-hacker")
            .unwrap()
            .skins
            .iter()
            .find(|item| item.skin_id == POOL_PARTY_SKIN_ID)
            .unwrap();
        assert!(skin.owned);
        assert_eq!(skin.required_active_seconds, 0);
        super::equip_skin(&pool, "coding-hacker", POOL_PARTY_SKIN_ID)
            .await
            .unwrap();
        let selected = super::selection(&pool).await.unwrap();
        assert_eq!(selected.runner_id, "coding-hacker");
        assert_eq!(selected.skin_id, POOL_PARTY_SKIN_ID);
        assert!(
            super::equip_skin(&pool, "coding-vtuber", POOL_PARTY_SKIN_ID)
                .await
                .is_err()
        );
    }

    #[tokio::test]
    async fn floating_skins_are_owned_and_equip_only_on_their_own_characters() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        for (runner, skin) in [
            ("coding-cat", super::SPACE_CAT_SKIN_ID),
            ("coding-shrimp", super::CRISPY_SHRIMP_SKIN_ID),
        ] {
            let collection = super::collection(&pool).await.unwrap();
            let entry = collection
                .characters
                .iter()
                .find(|item| item.runner_id == runner)
                .unwrap()
                .skins
                .iter()
                .find(|item| item.skin_id == skin)
                .unwrap();
            assert!(entry.owned);
            assert_eq!(entry.required_active_seconds, 0);
            super::equip_skin(&pool, runner, skin).await.unwrap();
            let selected = super::selection(&pool).await.unwrap();
            assert_eq!(selected.runner_id, runner);
            assert_eq!(selected.skin_id, skin);
            assert!(super::equip_skin(&pool, "coding-hacker", skin)
                .await
                .is_err());
        }
    }

    #[tokio::test]
    async fn teddy_hoodie_is_owned_and_equips_persistently_for_chubby_cat_only() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        let collection = super::collection(&pool).await.unwrap();
        let teddy = collection
            .characters
            .iter()
            .find(|item| item.runner_id == "coding-chubby-cat")
            .unwrap()
            .skins
            .iter()
            .find(|skin| skin.skin_id == super::TEDDY_HOODIE_SKIN_ID)
            .unwrap();
        assert!(teddy.owned);
        assert_eq!(teddy.required_active_seconds, 0);
        super::equip_skin(&pool, "coding-chubby-cat", super::TEDDY_HOODIE_SKIN_ID)
            .await
            .unwrap();
        let selected = super::selection(&pool).await.unwrap();
        assert_eq!(selected.runner_id, "coding-chubby-cat");
        assert_eq!(selected.skin_id, super::TEDDY_HOODIE_SKIN_ID);
        assert!(
            super::equip_skin(&pool, "coding-cat", super::TEDDY_HOODIE_SKIN_ID)
                .await
                .is_err()
        );
    }

    #[tokio::test]
    async fn catalog_keeps_release_order_when_the_newest_skin_is_equipped() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        super::equip_skin(&pool, "coding-chubby-cat", super::CHEESE_CUTLET_SKIN_ID)
            .await
            .unwrap();
        let collection = super::collection(&pool).await.unwrap();
        for character in &collection.characters {
            assert_eq!(character.skins.first().unwrap().skin_id, DEFAULT_SKIN_ID);
        }
        let cat = collection
            .characters
            .iter()
            .find(|item| item.runner_id == "coding-chubby-cat")
            .unwrap();
        assert_eq!(
            cat.skins
                .iter()
                .map(|skin| skin.skin_id.as_str())
                .collect::<Vec<_>>(),
            [
                DEFAULT_SKIN_ID,
                super::TEDDY_HOODIE_SKIN_ID,
                super::CHEESE_CUTLET_SKIN_ID
            ]
        );
        assert!(cat.skins.last().unwrap().equipped);
    }

    #[tokio::test]
    async fn cheese_cutlet_is_owned_and_equips_persistently_for_chubby_cat_only() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        let collection = super::collection(&pool).await.unwrap();
        let teddy = collection
            .characters
            .iter()
            .find(|item| item.runner_id == "coding-chubby-cat")
            .unwrap()
            .skins
            .iter()
            .find(|skin| skin.skin_id == super::CHEESE_CUTLET_SKIN_ID)
            .unwrap();
        assert!(teddy.owned);
        assert_eq!(teddy.required_active_seconds, 0);
        super::equip_skin(&pool, "coding-chubby-cat", super::CHEESE_CUTLET_SKIN_ID)
            .await
            .unwrap();
        let selected = super::selection(&pool).await.unwrap();
        assert_eq!(selected.runner_id, "coding-chubby-cat");
        assert_eq!(selected.skin_id, super::CHEESE_CUTLET_SKIN_ID);
        assert!(
            super::equip_skin(&pool, "coding-cat", super::CHEESE_CUTLET_SKIN_ID)
                .await
                .is_err()
        );
    }

    #[tokio::test]
    async fn santa_is_owned_and_equips_persistently_without_an_unlock_requirement() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        let collection = super::collection(&pool).await.unwrap();
        let santa = collection
            .characters
            .iter()
            .find(|item| item.runner_id == "coding-vtuber")
            .unwrap()
            .skins
            .iter()
            .find(|skin| skin.skin_id == super::SANTA_SKIN_ID)
            .unwrap();
        assert!(santa.owned);
        assert_eq!(santa.required_active_seconds, 0);
        super::equip_skin(&pool, "coding-vtuber", super::SANTA_SKIN_ID)
            .await
            .unwrap();
        assert_eq!(
            super::selection(&pool).await.unwrap().skin_id,
            super::SANTA_SKIN_ID
        );
        assert!(super::equip_skin(&pool, "coding-cat", super::SANTA_SKIN_ID)
            .await
            .is_err());
    }

    #[tokio::test]
    async fn removed_fish_selection_reopens_as_chubby_cat_in_the_same_list_position() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        sqlx::query(
            "INSERT INTO app_settings (key, value) VALUES ('runner.selected', 'coding-fish')",
        )
        .execute(&pool)
        .await
        .unwrap();
        assert_eq!(
            super::selection(&pool).await.unwrap().runner_id,
            "coding-chubby-cat"
        );
        let collection = super::collection(&pool).await.unwrap();
        assert_eq!(collection.characters[2].runner_id, "coding-chubby-cat");
        assert!(!collection
            .characters
            .iter()
            .any(|item| item.runner_id == "coding-fish"));
        assert!(!is_supported_runner("coding-fish"));
    }

    #[tokio::test]
    async fn equipping_selects_the_character_and_rejects_locked_skins() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        assert!(
            super::equip_skin(&pool, "coding-vtuber", POOL_PARTY_SKIN_ID)
                .await
                .is_err()
        );
        assert_eq!(
            super::selection(&pool).await.unwrap().runner_id,
            "coding-cat"
        );
        let applied = super::equip_skin(&pool, "coding-vtuber", DEFAULT_SKIN_ID)
            .await
            .unwrap();
        assert_eq!(applied.runner_id, "coding-vtuber");
        assert_eq!(applied.skin_id, DEFAULT_SKIN_ID);
        assert_eq!(
            super::collection(&pool).await.unwrap().selected.runner_id,
            "coding-vtuber"
        );
    }

    #[tokio::test]
    async fn failed_character_selection_rolls_back_the_skin_loadout() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        sqlx::query("CREATE TRIGGER reject_runner_selection BEFORE INSERT ON app_settings WHEN NEW.key = 'runner.selected' BEGIN SELECT RAISE(FAIL, 'test save failure'); END").execute(&pool).await.unwrap();
        assert!(super::equip_skin(&pool, "coding-vtuber", DEFAULT_SKIN_ID)
            .await
            .is_err());
        let count: i64 = sqlx::query_scalar("SELECT count(*) FROM character_skin_loadout")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(count, 0);
        assert_eq!(
            super::selection(&pool).await.unwrap().runner_id,
            "coding-cat"
        );
    }

    #[test]
    fn accepts_only_packaged_runner_ids() {
        assert!(is_supported_runner("coding-vtuber"));
        assert!(is_supported_runner("coding-hacker"));
        assert!(is_supported_runner("coding-chubby-cat"));
        assert!(!is_supported_runner("../custom"));
    }

    #[tokio::test]
    async fn hacker_is_available_without_unlock_and_equips_persistently() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        let collection = super::collection(&pool).await.unwrap();
        let hacker = collection
            .characters
            .iter()
            .find(|item| item.runner_id == "coding-hacker")
            .unwrap();
        assert_eq!(hacker.skins.len(), 2);
        let default_skin = hacker
            .skins
            .iter()
            .find(|skin| skin.skin_id == DEFAULT_SKIN_ID)
            .unwrap();
        assert!(default_skin.owned);
        assert_eq!(default_skin.required_active_seconds, 0);
        super::equip_skin(&pool, "coding-hacker", DEFAULT_SKIN_ID)
            .await
            .unwrap();
        assert_eq!(
            super::selection(&pool).await.unwrap().runner_id,
            "coding-hacker"
        );
    }

    #[tokio::test]
    async fn removed_runner_selection_falls_back_to_packaged_cat() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        sqlx::query(
            "INSERT INTO app_settings (key, value) VALUES ('runner.selected', 'coding-orange-cat')",
        )
        .execute(&pool)
        .await
        .unwrap();
        let selected = super::selection(&pool).await.unwrap();
        assert_eq!(selected.runner_id, "coding-cat");
        assert_eq!(selected.skin_id, DEFAULT_SKIN_ID);
    }

    #[test]
    fn pool_party_skin_belongs_only_to_the_pink_vtuber() {
        assert!(skin_definition("coding-vtuber", POOL_PARTY_SKIN_ID).is_some());
        assert!(skin_definition("coding-cat", POOL_PARTY_SKIN_ID).is_none());
        assert!(skin_definition("coding-vtuber", DEFAULT_SKIN_ID).is_some());
    }
}
