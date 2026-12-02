//! A single resumable daily bundle. Only the current choice is retained.
use chrono::{Local, NaiveDate};
use serde::{Deserialize, Serialize};
use sqlx::{SqliteConnection, SqlitePool};

const DAILY_COUNT: usize = 3;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub date: String,
    pub question_ids: Vec<String>,
    pub cursor: usize,
    pub answer: Option<i8>,
    #[serde(default)]
    pub completed_date: Option<String>,
    #[serde(default)]
    pub practice: Option<Practice>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Practice {
    pub question_id: String,
    pub answer: Option<i8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub field_id: Option<String>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub catalog: bool,
}

fn is_false(value: &bool) -> bool {
    !*value
}

fn current_ids() -> Vec<&'static str> {
    crate::learning::current_questions()
        .into_iter()
        .map(|question| question.id.as_str())
        .collect()
}

fn validate(session: &Session) -> Result<(), String> {
    let ids = current_ids();
    if NaiveDate::parse_from_str(&session.date, "%Y-%m-%d").is_err()
        || session.question_ids.len() != DAILY_COUNT
        || session
            .question_ids
            .iter()
            .any(|id| !ids.contains(&id.as_str()))
        || session
            .question_ids
            .iter()
            .enumerate()
            .any(|(i, id)| session.question_ids[..i].contains(id))
        || session.cursor > DAILY_COUNT
        || session
            .answer
            .is_some_and(|answer| !(-1..=1).contains(&answer))
        || (session.cursor == DAILY_COUNT && session.answer.is_some())
        || session.completed_date.as_ref().is_some_and(|date| {
            session.cursor != DAILY_COUNT || NaiveDate::parse_from_str(date, "%Y-%m-%d").is_err()
        })
        || session.practice.as_ref().is_some_and(|practice| {
            !ids.contains(&practice.question_id.as_str())
                || practice.field_id.as_ref().is_some_and(|field| {
                    !crate::learning::bank()
                        .questions
                        .iter()
                        .any(|q| q.id == practice.question_id && q.field == *field)
                })
                || practice
                    .answer
                    .is_some_and(|answer| !(-1..=1).contains(&answer))
        })
    {
        return Err("학습 진행 기록을 확인할 수 없습니다.".into());
    }
    Ok(())
}

async fn save(connection: &mut SqliteConnection, session: &Session) -> Result<(), String> {
    let payload = serde_json::to_string(session).map_err(|error| error.to_string())?;
    sqlx::query("INSERT INTO learning_daily_session (id, payload) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload")
        .bind(payload)
        .execute(connection)
        .await
        .map_err(|error| error.to_string())?;
    Ok(())
}

async fn ensure(connection: &mut SqliteConnection, today: &str) -> Result<Session, String> {
    let payload: Option<String> =
        sqlx::query_scalar("SELECT payload FROM learning_daily_session WHERE id = 1")
            .fetch_optional(&mut *connection)
            .await
            .map_err(|error| error.to_string())?;
    let mut carried_practice = None;
    let mut previous_ids = Vec::new();
    if let Some(payload) = payload {
        let session: Session = serde_json::from_str(&payload).map_err(|error| error.to_string())?;
        validate(&session)?;
        // Every local day gets a bundle; a clock rollback must not reset it.
        if session.date.as_str() >= today {
            return Ok(session);
        }
        previous_ids = session.question_ids;
        carried_practice = session.practice;
    }
    let completed: Vec<String> = sqlx::query_scalar("SELECT question_id FROM learning_completions")
        .fetch_all(&mut *connection)
        .await
        .map_err(|error| error.to_string())?;
    let ids = current_ids();
    // After first exposure, rotate the review pool without storing an answer history.
    let day = NaiveDate::parse_from_str(today, "%Y-%m-%d").map_err(|error| error.to_string())?;
    let offset = day
        .signed_duration_since(NaiveDate::from_ymd_opt(2026, 1, 1).unwrap())
        .num_days()
        .rem_euclid(ids.len() as i64) as usize;
    let question_ids =
        crate::learning::select_daily(&completed, offset, DAILY_COUNT, &previous_ids);
    let session = Session {
        date: today.into(),
        question_ids,
        cursor: 0,
        answer: None,
        completed_date: None,
        practice: carried_practice,
    };
    validate(&session)?;
    save(connection, &session).await?;
    Ok(session)
}

async fn choose_practice(
    connection: &mut SqliteConnection,
    after: Option<&str>,
    field_id: Option<&str>,
) -> Result<String, String> {
    let ids: Vec<_> = crate::learning::current_questions()
        .into_iter()
        .filter(|question| field_id.is_none_or(|field| question.field == field))
        .map(|question| question.id.as_str())
        .collect();
    if ids.is_empty() {
        return Err("해당 분야의 문항이 없습니다.".into());
    }
    let completed: Vec<String> = sqlx::query_scalar("SELECT question_id FROM learning_completions")
        .fetch_all(connection)
        .await
        .map_err(|error| error.to_string())?;
    if let Some(id) = ids
        .iter()
        .find(|id| !completed.iter().any(|done| done == **id))
    {
        return Ok((*id).to_string());
    }
    let index = after
        .and_then(|id| ids.iter().position(|candidate| *candidate == id))
        .map(|index| (index + 1) % ids.len())
        .unwrap_or(0);
    Ok(ids[index].to_string())
}

pub async fn open_practice(
    pool: &SqlitePool,
    question_id: Option<&str>,
) -> Result<Session, String> {
    open_practice_in_field(pool, question_id, None).await
}

pub async fn open_practice_in_field(
    pool: &SqlitePool,
    question_id: Option<&str>,
    requested_field: Option<&str>,
) -> Result<Session, String> {
    let field_id = requested_field.filter(|field| *field != "all");
    if field_id.is_some_and(|field| !crate::learning::bank().fields.iter().any(|f| f.id == field)) {
        return Err("등록되지 않은 학습 분야입니다.".into());
    }
    if question_id.is_some_and(|id| !current_ids().contains(&id)) {
        return Err("등록되지 않은 학습 문항입니다.".into());
    }
    if question_id.is_some_and(|id| {
        field_id.is_some_and(|field| {
            !crate::learning::bank()
                .questions
                .iter()
                .any(|q| q.id == id && q.field == field)
        })
    }) {
        return Err("선택한 분야의 문항이 아닙니다.".into());
    }
    let mut tx = pool.begin().await.map_err(|error| error.to_string())?;
    let mut session = ensure(&mut tx, &Local::now().date_naive().to_string()).await?;
    let resume = session.practice.as_ref().is_some_and(|practice| {
        requested_field.is_none() || (practice.field_id.as_deref() == field_id && !practice.catalog)
    });
    if question_id.is_some() || !resume {
        let id = match question_id {
            Some(id) => id.to_string(),
            None => choose_practice(&mut tx, None, field_id).await?,
        };
        session.practice = Some(Practice {
            question_id: id,
            answer: None,
            field_id: field_id.map(str::to_string),
            catalog: question_id.is_some(),
        });
        save(&mut tx, &session).await?;
    }
    tx.commit().await.map_err(|error| error.to_string())?;
    Ok(session)
}

pub async fn answer_practice(
    pool: &SqlitePool,
    question_id: &str,
    choice: i8,
) -> Result<Session, String> {
    if !(-1..=1).contains(&choice) {
        return Err("O, X 또는 모르겠어요를 선택해 주세요.".into());
    }
    let mut tx = pool.begin().await.map_err(|error| error.to_string())?;
    let mut session = ensure(&mut tx, &Local::now().date_naive().to_string()).await?;
    let practice = session
        .practice
        .as_mut()
        .filter(|practice| practice.question_id == question_id)
        .ok_or("추가 학습 진행이 바뀌었습니다. 다시 불러와 주세요.")?;
    if practice.answer.is_none() {
        practice.answer = Some(choice);
        crate::learning::record_answer(&mut tx, question_id, choice).await?;
        sqlx::query("INSERT INTO learning_completions (question_id) VALUES (?) ON CONFLICT(question_id) DO NOTHING")
            .bind(question_id).execute(&mut *tx).await.map_err(|error| error.to_string())?;
        save(&mut tx, &session).await?;
    }
    tx.commit().await.map_err(|error| error.to_string())?;
    Ok(session)
}

pub async fn next_practice(pool: &SqlitePool, question_id: &str) -> Result<Session, String> {
    let mut tx = pool.begin().await.map_err(|error| error.to_string())?;
    let mut session = ensure(&mut tx, &Local::now().date_naive().to_string()).await?;
    let practice = session
        .practice
        .as_ref()
        .filter(|practice| practice.question_id == question_id && practice.answer.is_some())
        .ok_or("현재 문제의 설명을 먼저 확인해 주세요.")?;
    let catalog = practice.catalog;
    let mut field_id = practice.field_id.clone();
    let next_id = if catalog {
        let completed: Vec<String> =
            sqlx::query_scalar("SELECT question_id FROM learning_completions")
                .fetch_all(&mut *tx)
                .await
                .map_err(|error| error.to_string())?;
        let id = crate::learning::next_catalog(&completed, question_id)?;
        field_id = crate::learning::bank()
            .questions
            .iter()
            .find(|q| q.id == id)
            .map(|q| q.field.clone());
        id
    } else {
        choose_practice(&mut tx, Some(&practice.question_id), field_id.as_deref()).await?
    };
    session.practice = Some(Practice {
        question_id: next_id,
        answer: None,
        field_id,
        catalog,
    });
    save(&mut tx, &session).await?;
    tx.commit().await.map_err(|error| error.to_string())?;
    Ok(session)
}

async fn load_on(pool: &SqlitePool, today: &str) -> Result<Session, String> {
    let mut tx = pool.begin().await.map_err(|error| error.to_string())?;
    let session = ensure(&mut tx, today).await?;
    tx.commit().await.map_err(|error| error.to_string())?;
    Ok(session)
}

pub async fn load(pool: &SqlitePool) -> Result<Session, String> {
    load_on(pool, &Local::now().date_naive().to_string()).await
}

pub async fn answer(
    pool: &SqlitePool,
    date: &str,
    question_id: &str,
    choice: i8,
) -> Result<Session, String> {
    if !(-1..=1).contains(&choice) {
        return Err("O, X 또는 모르겠어요를 선택해 주세요.".into());
    }
    let mut tx = pool.begin().await.map_err(|error| error.to_string())?;
    let mut session = ensure(&mut tx, &Local::now().date_naive().to_string()).await?;
    if session.date != date
        || session.question_ids.get(session.cursor).map(String::as_str) != Some(question_id)
    {
        return Err("학습 진행이 바뀌었습니다. 다시 불러와 주세요.".into());
    }
    if session.answer.is_none() {
        session.answer = Some(choice);
        crate::learning::record_answer(&mut tx, question_id, choice).await?;
        sqlx::query("INSERT INTO learning_completions (question_id) VALUES (?) ON CONFLICT(question_id) DO NOTHING")
            .bind(question_id).execute(&mut *tx).await.map_err(|error| error.to_string())?;
        save(&mut tx, &session).await?;
    }
    tx.commit().await.map_err(|error| error.to_string())?;
    Ok(session)
}

pub async fn next(pool: &SqlitePool, date: &str, question_id: &str) -> Result<Session, String> {
    next_on(
        pool,
        date,
        question_id,
        &Local::now().date_naive().to_string(),
    )
    .await
}

async fn next_on(
    pool: &SqlitePool,
    date: &str,
    question_id: &str,
    today: &str,
) -> Result<Session, String> {
    let mut tx = pool.begin().await.map_err(|error| error.to_string())?;
    let mut session = ensure(&mut tx, today).await?;
    if session.date != date {
        return Err("학습 진행이 바뀌었습니다. 다시 불러와 주세요.".into());
    }
    if session.cursor > 0 && session.question_ids[session.cursor - 1] == question_id {
        return Ok(session); // Retrying an already committed move must not skip a question.
    }
    if session.question_ids.get(session.cursor).map(String::as_str) != Some(question_id)
        || session.answer.is_none()
    {
        return Err("현재 문제의 설명을 먼저 확인해 주세요.".into());
    }
    session.cursor += 1;
    session.answer = None;
    if session.cursor == DAILY_COUNT {
        session.completed_date = Some(today.to_string());
    }
    save(&mut tx, &session).await?;
    tx.commit().await.map_err(|error| error.to_string())?;
    Ok(session)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn catalog_advances_fields_and_keeps_daily_progress_and_answer_counts() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        let daily = load(&pool).await.unwrap();
        let os = crate::learning::bank()
            .questions
            .iter()
            .find(|q| q.field == "os")
            .unwrap();
        let mut session = open_practice_in_field(&pool, Some(&os.id), Some("os"))
            .await
            .unwrap();
        for expected_field in ["db", "algo"] {
            let id = session.practice.as_ref().unwrap().question_id.clone();
            session = answer_practice(&pool, &id, -1).await.unwrap();
            assert_eq!(open_practice(&pool, None).await.unwrap(), session);
            session = next_practice(&pool, &id).await.unwrap();
            let practice = session.practice.as_ref().unwrap();
            assert!(practice.catalog);
            assert_eq!(practice.field_id.as_deref(), Some(expected_field));
            assert_ne!(practice.question_id, id);
            assert_eq!(practice.answer, None);
        }
        assert_eq!(session.question_ids, daily.question_ids);
        assert_eq!(session.cursor, daily.cursor);
        assert!(crate::learning::statistics(&pool).await.unwrap().is_empty());
        assert_eq!(load(&pool).await.unwrap(), session);
        let infinite = open_practice_in_field(&pool, None, Some("algo"))
            .await
            .unwrap();
        assert!(!infinite.practice.unwrap().catalog);
    }

    #[tokio::test]
    async fn scoped_practice_repeats_only_its_field_and_preserves_daily_progress() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        let daily = load(&pool).await.unwrap();
        let mut session = open_practice_in_field(&pool, None, Some("os"))
            .await
            .unwrap();
        let id = session.practice.as_ref().unwrap().question_id.clone();
        for _ in 0..4 {
            session = answer_practice(&pool, &id, 0).await.unwrap();
            assert_eq!(answer_practice(&pool, &id, 0).await.unwrap(), session);
            assert_eq!(open_practice(&pool, None).await.unwrap(), session);
            session = next_practice(&pool, &id).await.unwrap();
            assert_eq!(
                session.practice.as_ref().unwrap().field_id.as_deref(),
                Some("os")
            );
            assert_eq!(session.practice.as_ref().unwrap().question_id, id);
            assert_eq!(session.practice.as_ref().unwrap().answer, None);
        }
        assert_eq!(session.question_ids, daily.question_ids);
        assert_eq!(session.cursor, daily.cursor);
        assert_eq!(
            crate::learning::statistics(&pool).await.unwrap()[0].correct,
            4
        );
        assert!(
            open_practice_in_field(&pool, Some("tcp.v2.stream.0"), Some("os"))
                .await
                .is_err()
        );
        assert!(open_practice_in_field(&pool, None, Some("unknown"))
            .await
            .is_err());
        assert_eq!(load(&pool).await.unwrap(), session);
        let global = open_practice_in_field(&pool, None, Some("all"))
            .await
            .unwrap();
        assert_eq!(global.practice.unwrap().field_id, None);
    }

    #[tokio::test]
    async fn personal_accuracy_counts_real_attempts_once_and_excludes_unknown() {
        let directory =
            std::env::temp_dir().join(format!("rundev-accuracy-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let url = format!("sqlite://{}", directory.join("accuracy.db").display());
        let pool = crate::database::connect(&url).await.unwrap();
        let initial = load(&pool).await.unwrap();
        let id = initial.question_ids[0].clone();
        let correct = crate::learning::bank()
            .questions
            .iter()
            .find(|q| q.id == id)
            .unwrap()
            .answer;
        answer(&pool, &initial.date, &id, correct).await.unwrap();
        answer(&pool, &initial.date, &id, 1 - correct)
            .await
            .unwrap();
        open_practice(&pool, Some(&id)).await.unwrap();
        answer_practice(&pool, &id, 1 - correct).await.unwrap();
        answer_practice(&pool, &id, 1 - correct).await.unwrap();
        open_practice(&pool, Some(&id)).await.unwrap();
        answer_practice(&pool, &id, -1).await.unwrap();
        let stats = crate::learning::statistics(&pool).await.unwrap();
        assert_eq!(stats.len(), 1);
        assert_eq!(stats[0].correct, 1);
        assert_eq!(stats[0].incorrect, 1);
        assert_eq!(stats[0].question_id, id);
        pool.close().await;
        let pool = crate::database::connect(&url).await.unwrap();
        assert_eq!(crate::learning::statistics(&pool).await.unwrap(), stats);
        assert_eq!(
            load(&pool).await.unwrap().practice.unwrap().answer,
            Some(-1)
        );
        let xp: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM xp_events")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(xp, 0);
        pool.close().await;
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[tokio::test]
    async fn practice_resumes_and_never_changes_the_completed_daily_goal() {
        let directory =
            std::env::temp_dir().join(format!("rundev-practice-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let url = format!("sqlite://{}", directory.join("practice.db").display());
        let pool = crate::database::connect(&url).await.unwrap();
        let mut daily = load(&pool).await.unwrap();
        for index in 0..DAILY_COUNT {
            let id = daily.question_ids[index].clone();
            daily = answer(&pool, &daily.date, &id, -1).await.unwrap();
            daily = next(&pool, &daily.date, &id).await.unwrap();
        }
        let opened = open_practice(&pool, None).await.unwrap();
        let id = opened.practice.as_ref().unwrap().question_id.clone();
        assert!(!daily.question_ids.contains(&id));
        assert!(next_practice(&pool, &id).await.is_err());
        let answered = answer_practice(&pool, &id, -1).await.unwrap();
        assert_eq!(answer_practice(&pool, &id, 0).await.unwrap(), answered);
        pool.close().await;
        let pool = crate::database::connect(&url).await.unwrap();
        assert_eq!(open_practice(&pool, None).await.unwrap(), answered);
        let advanced = next_practice(&pool, &id).await.unwrap();
        assert_ne!(advanced.practice.as_ref().unwrap().question_id, id);
        assert_eq!(advanced.practice.as_ref().unwrap().answer, None);
        assert!(next_practice(&pool, &id).await.is_err());
        assert_eq!(advanced.cursor, daily.cursor);
        assert_eq!(advanced.date, daily.date);
        assert_eq!(advanced.completed_date, daily.completed_date);
        assert_eq!(advanced.question_ids, daily.question_ids);
        assert_eq!(advanced.answer, daily.answer);
        let xp: i64 = sqlx::query_scalar("SELECT count(*) FROM xp_events")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(xp, 0);
        pool.close().await;
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[tokio::test]
    async fn catalog_can_revisit_any_current_question_and_practice_has_no_daily_limit() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        let ids = current_ids();
        for id in &ids {
            crate::learning::record(&pool, &[id.to_string()])
                .await
                .unwrap();
        }
        assert!(open_practice(&pool, Some("unknown")).await.is_err());
        let opened = open_practice(&pool, Some(ids[ids.len() - 1]))
            .await
            .unwrap();
        assert_eq!(
            opened.practice.as_ref().unwrap().question_id,
            ids[ids.len() - 1]
        );
        assert!(answer_practice(&pool, "unknown", 0).await.is_err());
        assert!(answer_practice(&pool, ids[ids.len() - 1], 9).await.is_err());
        let mut session = opened;
        for _ in 0..ids.len() + 2 {
            let id = session.practice.as_ref().unwrap().question_id.clone();
            answer_practice(&pool, &id, 0).await.unwrap();
            session = next_practice(&pool, &id).await.unwrap();
            assert_ne!(session.practice.as_ref().unwrap().question_id, id);
            assert_eq!(session.cursor, 0);
        }
        assert_eq!(
            crate::learning::completed(&pool).await.unwrap().len(),
            ids.len()
        );
    }

    #[tokio::test]
    async fn practice_survives_daily_rollover_and_failed_answers_are_atomic() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        let mut session = load_on(&pool, "2026-11-28").await.unwrap();
        session.cursor = DAILY_COUNT;
        session.completed_date = Some("2026-11-28".into());
        session.practice = Some(Practice {
            question_id: "tcp.v2.terms.0".into(),
            answer: None,
            field_id: None,
            catalog: false,
        });
        let mut connection = pool.acquire().await.unwrap();
        save(&mut connection, &session).await.unwrap();
        drop(connection);
        let today = load_on(&pool, "2026-11-29").await.unwrap();
        assert_eq!(today.practice, session.practice);
        assert_eq!(today.cursor, 0);
        // Synchronize to the actual local day before injecting a save failure.
        load(&pool).await.unwrap();
        sqlx::query("CREATE TRIGGER reject_practice_save BEFORE UPDATE ON learning_daily_session BEGIN SELECT RAISE(FAIL, 'test disk failure'); END")
            .execute(&pool).await.unwrap();
        assert!(answer_practice(&pool, "tcp.v2.terms.0", 0).await.is_err());
        assert!(crate::learning::completed(&pool).await.unwrap().is_empty());
        assert!(crate::learning::statistics(&pool).await.unwrap().is_empty());
        assert_eq!(
            load(&pool).await.unwrap().practice.as_ref().unwrap().answer,
            None
        );
    }

    #[tokio::test]
    async fn restores_current_choice_and_moves_once_without_touching_xp() {
        let directory = std::env::temp_dir().join(format!("rundev-daily-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let url = format!("sqlite://{}", directory.join("daily.db").display());
        let pool = crate::database::connect(&url).await.unwrap();
        let session = load(&pool).await.unwrap();
        let question = &session.question_ids[0];
        assert!(next(&pool, &session.date, question).await.is_err());
        let revealed = answer(&pool, &session.date, question, 1).await.unwrap();
        assert_eq!(revealed.answer, Some(1));
        assert_eq!(
            answer(&pool, &session.date, question, 0).await.unwrap(),
            revealed
        );
        pool.close().await;
        let pool = crate::database::connect(&url).await.unwrap();
        assert_eq!(load(&pool).await.unwrap(), revealed);
        let moved = next(&pool, &session.date, question).await.unwrap();
        assert_eq!(moved.cursor, 1);
        assert_eq!(moved.answer, None);
        assert_eq!(next(&pool, &session.date, question).await.unwrap(), moved);
        assert_eq!(
            crate::learning::completed(&pool).await.unwrap(),
            vec![question.clone()]
        );
        let xp: i64 = sqlx::query_scalar("SELECT count(*) FROM xp_events")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(xp, 0);
        pool.close().await;
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[tokio::test]
    async fn midnight_replaces_unfinished_bundle_and_preserves_practice_and_records() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        let mut old = load_on(&pool, "2026-11-28").await.unwrap();
        old.cursor = 1;
        old.answer = Some(-1);
        old.practice = Some(Practice {
            question_id: old.question_ids[0].clone(),
            answer: Some(0),
            field_id: None,
            catalog: false,
        });
        let mut connection = pool.acquire().await.unwrap();
        crate::learning::record_answer(&mut connection, &old.question_ids[0], 0)
            .await
            .unwrap();
        save(&mut connection, &old).await.unwrap();
        drop(connection);
        let stats = crate::learning::statistics(&pool).await.unwrap();
        assert!(
            next_on(&pool, &old.date, &old.question_ids[1], "2026-11-29")
                .await
                .is_err()
        );
        let fresh = load_on(&pool, "2026-11-29").await.unwrap();
        assert_eq!(fresh.date, "2026-11-29");
        assert_eq!(fresh.cursor, 0);
        assert_eq!(fresh.answer, None);
        assert_eq!(fresh.completed_date, None);
        assert_eq!(fresh.practice, old.practice);
        assert!(fresh
            .question_ids
            .iter()
            .all(|id| !old.question_ids.contains(id)));
        assert_eq!(crate::learning::statistics(&pool).await.unwrap(), stats);
        assert!(crate::learning::completed(&pool).await.unwrap().is_empty());
        assert_eq!(load_on(&pool, "2026-11-29").await.unwrap(), fresh);
        assert_eq!(load_on(&pool, "2026-11-28").await.unwrap(), fresh);
        let mut finished = fresh.clone();
        finished.cursor = DAILY_COUNT;
        finished.completed_date = Some(fresh.date.clone());
        let mut connection = pool.acquire().await.unwrap();
        save(&mut connection, &finished).await.unwrap();
        drop(connection);
        assert_eq!(load_on(&pool, "2026-11-29").await.unwrap(), finished);
        assert_eq!(load_on(&pool, "2026-11-30").await.unwrap().cursor, 0);
    }

    #[test]
    fn legacy_payloads_without_a_completion_date_remain_readable() {
        let payload = r#"{"date":"2026-11-28","questionIds":["tcp.v2.stream.0","tcp.v2.rules.0","tcp.v2.rules.1"],"cursor":3,"answer":null}"#;
        let session: Session = serde_json::from_str(payload).unwrap();
        assert_eq!(session.completed_date, None);
        validate(&session).unwrap();
    }

    #[tokio::test]
    async fn invalid_and_stale_actions_never_change_progress() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        let session = load(&pool).await.unwrap();
        assert!(answer(&pool, &session.date, "unknown", 0).await.is_err());
        assert!(answer(&pool, "2020-01-01", &session.question_ids[0], 0)
            .await
            .is_err());
        assert!(answer(&pool, &session.date, &session.question_ids[0], 9)
            .await
            .is_err());
        assert_eq!(load(&pool).await.unwrap(), session);
        assert!(crate::learning::completed(&pool).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn prefers_unseen_questions_and_completes_exactly_three() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        let first = current_ids()[0].to_string();
        crate::learning::record(&pool, &[first.clone()])
            .await
            .unwrap();
        let mut session = load(&pool).await.unwrap();
        assert!(!session.question_ids.contains(&first));
        for cursor in 0..DAILY_COUNT {
            let id = session.question_ids[cursor].clone();
            session = answer(&pool, &session.date, &id, -1).await.unwrap();
            assert_eq!(session.answer, Some(-1));
            session = next(&pool, &session.date, &id).await.unwrap();
        }
        assert_eq!(load(&pool).await.unwrap().cursor, DAILY_COUNT);
        assert_eq!(crate::learning::completed(&pool).await.unwrap().len(), 4);
    }

    #[tokio::test]
    async fn failed_progress_save_rolls_back_the_completion_fact() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        let initial = load(&pool).await.unwrap();
        sqlx::query("CREATE TRIGGER reject_daily_save BEFORE UPDATE ON learning_daily_session BEGIN SELECT RAISE(FAIL, 'test disk failure'); END")
            .execute(&pool).await.unwrap();
        assert!(answer(&pool, &initial.date, &initial.question_ids[0], 0)
            .await
            .is_err());
        assert_eq!(load(&pool).await.unwrap(), initial);
        assert!(crate::learning::completed(&pool).await.unwrap().is_empty());
        assert!(crate::learning::statistics(&pool).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn a_fully_seen_catalog_still_produces_three_distinct_review_questions() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        for id in current_ids() {
            crate::learning::record(&pool, &[id.to_string()])
                .await
                .unwrap();
        }
        let session = load(&pool).await.unwrap();
        assert_eq!(session.question_ids.len(), DAILY_COUNT);
        assert!(session
            .question_ids
            .iter()
            .all(|id| current_ids().contains(&id.as_str())));
        let mut ids = session.question_ids.clone();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), DAILY_COUNT);
    }
}
