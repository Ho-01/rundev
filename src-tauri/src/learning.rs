//! Local completion facts and explicit per-question correct/incorrect counters. No XP.
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;
use std::sync::OnceLock;

#[derive(Deserialize)]
pub(crate) struct Field {
    pub id: String,
}
#[derive(Deserialize)]
pub(crate) struct Source {
    pub url: String,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Question {
    pub id: String,
    pub field: String,
    pub source: Source,
    pub answer: i8,
    pub term_ids: Vec<String>,
}
#[derive(Deserialize)]
pub(crate) struct Term {
    pub id: String,
    pub field: String,
    pub source: Source,
}
#[derive(Deserialize)]
pub(crate) struct Bank {
    pub fields: Vec<Field>,
    pub questions: Vec<Question>,
    pub terms: Vec<Term>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionStats {
    pub question_id: String,
    pub correct: i64,
    pub incorrect: i64,
}

pub async fn statistics(pool: &SqlitePool) -> Result<Vec<QuestionStats>, String> {
    let rows: Vec<(String, i64, i64)> = sqlx::query_as("SELECT question_id, correct_count, incorrect_count FROM learning_question_stats ORDER BY question_id")
        .fetch_all(pool).await.map_err(|e| e.to_string())?;
    Ok(rows
        .into_iter()
        .map(|(question_id, correct, incorrect)| QuestionStats {
            question_id,
            correct,
            incorrect,
        })
        .collect())
}

pub(crate) async fn record_answer(
    connection: &mut sqlx::SqliteConnection,
    question_id: &str,
    choice: i8,
) -> Result<(), String> {
    if choice == -1 {
        return Ok(());
    }
    if !(0..=1).contains(&choice) {
        return Err("O 또는 X를 선택해 주세요.".into());
    }
    let question = bank()
        .questions
        .iter()
        .find(|q| q.id == question_id)
        .ok_or("등록되지 않은 학습 문항입니다.")?;
    let correct = i64::from(question.answer == choice);
    sqlx::query("INSERT INTO learning_question_stats (question_id, correct_count, incorrect_count) VALUES (?, ?, ?) ON CONFLICT(question_id) DO UPDATE SET correct_count = correct_count + excluded.correct_count, incorrect_count = incorrect_count + excluded.incorrect_count")
        .bind(question_id).bind(correct).bind(1 - correct).execute(connection).await.map_err(|e| e.to_string())?;
    Ok(())
}

pub(crate) fn bank() -> &'static Bank {
    static BANK: OnceLock<Bank> = OnceLock::new();
    BANK.get_or_init(|| {
        let bank: Bank = serde_json::from_str(include_str!("../../src/content/learning/bank.json"))
            .expect("packaged learning bank must be valid");
        assert!(bank
            .terms
            .iter()
            .all(|term| bank.fields.iter().any(|field| field.id == term.field)));
        assert!(bank.questions.iter().all(|question| question
            .term_ids
            .iter()
            .all(|id| bank.terms.iter().any(|term| term.id == *id))));
        bank
    })
}

pub(crate) fn current_questions() -> Vec<&'static Question> {
    let bank = bank();
    let groups: Vec<Vec<&Question>> = bank
        .fields
        .iter()
        .map(|field| {
            bank.questions
                .iter()
                .filter(|q| q.field == field.id)
                .collect()
        })
        .collect();
    (0..groups.iter().map(Vec::len).max().unwrap_or(0))
        .flat_map(|index| {
            groups
                .iter()
                .filter_map(move |group| group.get(index).copied())
        })
        .collect()
}

pub(crate) fn next_catalog(completed: &[String], after: &str) -> Result<String, String> {
    let bank = bank();
    let current = bank
        .questions
        .iter()
        .find(|q| q.id == after)
        .ok_or("등록되지 않은 학습 문항입니다.")?;
    let start = bank
        .fields
        .iter()
        .position(|f| f.id == current.field)
        .unwrap();
    let ordered: Vec<_> = bank
        .fields
        .iter()
        .cycle()
        .skip(start)
        .take(bank.fields.len())
        .flat_map(|field| bank.questions.iter().filter(move |q| q.field == field.id))
        .collect();
    if let Some(question) = ordered
        .iter()
        .find(|q| q.id != after && !completed.contains(&q.id))
    {
        return Ok(question.id.clone());
    }
    let index = ordered.iter().position(|q| q.id == after).unwrap();
    Ok(ordered[(index + 1) % ordered.len()].id.clone())
}

pub(crate) fn select_daily(
    completed: &[String],
    offset: usize,
    count: usize,
    previous: &[String],
) -> Vec<String> {
    let questions = current_questions();
    let unseen: Vec<_> = questions
        .iter()
        .copied()
        .filter(|q| !completed.contains(&q.id))
        .collect();
    let rotated: Vec<_> = questions
        .iter()
        .cycle()
        .skip(offset)
        .take(questions.len())
        .copied()
        .collect();
    let fresh_unseen: Vec<_> = unseen
        .iter()
        .copied()
        .filter(|q| !previous.contains(&q.id))
        .collect();
    let fresh_review: Vec<_> = rotated
        .iter()
        .copied()
        .filter(|q| !previous.contains(&q.id))
        .collect();
    let mut selected: Vec<&Question> = vec![];
    for (pool, diverse) in [
        (&fresh_unseen, true),
        (&fresh_unseen, false),
        (&fresh_review, true),
        (&fresh_review, false),
        (&unseen, true),
        (&unseen, false),
        (&rotated, true),
        (&rotated, false),
    ] {
        for question in pool {
            if selected.len() == count {
                break;
            }
            if !selected
                .iter()
                .any(|q| q.id == question.id || (diverse && q.field == question.field))
            {
                selected.push(question);
            }
        }
    }
    selected.into_iter().map(|q| q.id.clone()).collect()
}

pub(crate) const QUESTION_IDS: &[&str] = &[
    "tcp.v1.stream.0",
    "tcp.v1.ox.0",
    "tcp.v1.ox.1",
    "tcp.v1.ox.2",
    "tcp.v1.ox.3",
    "tcp.v1.ox.4",
    "tcp.v1.ack.0",
    "tcp.v1.header.0",
    "tcp.v1.gap.0",
    // Content revisions have distinct facts; older completions remain intact.
    "tcp.v2.stream.0",
    "tcp.v2.rules.0",
    "tcp.v2.rules.1",
    "tcp.v2.rules.2",
    "tcp.v2.rules.3",
    "tcp.v2.rules.4",
    "tcp.v2.delivery.0",
    "tcp.v2.flow.0",
    "tcp.v2.close.0",
    "tcp.v2.terms.0",
    "tcp.v2.terms.1",
    "tcp.v2.terms.2",
    "tcp.v2.terms.3",
    "tcp.v2.terms.4",
];

pub async fn completed(pool: &SqlitePool) -> Result<Vec<String>, String> {
    let ids: Vec<String> =
        sqlx::query_scalar("SELECT question_id FROM learning_completions ORDER BY question_id")
            .fetch_all(pool)
            .await
            .map_err(|error| error.to_string())?;
    Ok(ids
        .into_iter()
        .filter(|id| {
            QUESTION_IDS.contains(&id.as_str()) || bank().questions.iter().any(|q| q.id == *id)
        })
        .collect())
}

pub async fn record(pool: &SqlitePool, ids: &[String]) -> Result<Vec<String>, String> {
    if ids.is_empty()
        || ids.len() > 5
        || ids.iter().any(|id| {
            !QUESTION_IDS.contains(&id.as_str()) && !bank().questions.iter().any(|q| q.id == *id)
        })
    {
        return Err("등록되지 않은 학습 문항입니다.".into());
    }
    let mut transaction = pool.begin().await.map_err(|error| error.to_string())?;
    for id in ids {
        sqlx::query("INSERT INTO learning_completions (question_id) VALUES (?) ON CONFLICT(question_id) DO NOTHING")
            .bind(id).execute(&mut *transaction).await.map_err(|error| error.to_string())?;
    }
    transaction
        .commit()
        .await
        .map_err(|error| error.to_string())?;
    completed(pool).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn bank_covers_every_field_and_accepts_current_ids_without_removing_legacy_facts() {
        let bank = bank();
        let ids: std::collections::HashSet<_> = bank.questions.iter().map(|q| &q.id).collect();
        assert_eq!(ids.len(), bank.questions.len());
        for field in &bank.fields {
            assert!(bank.questions.iter().any(|q| q.field == field.id));
        }
        for question in &bank.questions {
            assert!(question.source.url.starts_with("https://"));
        }
        let selected = select_daily(&[], 0, 3, &[]);
        let fields: std::collections::HashSet<_> = selected
            .iter()
            .map(|id| &bank.questions.iter().find(|q| q.id == *id).unwrap().field)
            .collect();
        assert_eq!(fields.len(), 3);
        let completed: Vec<_> = bank.questions.iter().map(|q| q.id.clone()).collect();
        let review = select_daily(&completed, 16, 3, &[]);
        let fields: std::collections::HashSet<_> = review
            .iter()
            .map(|id| &bank.questions.iter().find(|q| q.id == *id).unwrap().field)
            .collect();
        assert_eq!(fields.len(), 3);
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        record(&pool, &["tcp.v1.stream.0".into()]).await.unwrap();
        for question in &bank.questions {
            record(&pool, &[question.id.clone()]).await.unwrap();
        }
        assert_eq!(
            super::completed(&pool).await.unwrap().len(),
            bank.questions.len() + 1
        );
    }

    #[tokio::test]
    async fn completion_survives_reopening_without_duplicating_or_changing_xp() {
        let path =
            std::env::temp_dir().join(format!("rundev-learning-{}.db", uuid::Uuid::new_v4()));
        let url = format!("sqlite://{}", path.display());
        let pool = crate::database::connect(&url).await.unwrap();
        let ids = vec!["tcp.v1.stream.0".to_string()];
        record(&pool, &ids).await.unwrap();
        sqlx::query("UPDATE learning_completions SET first_solved_at = '2026-01-01T00:00:00Z'")
            .execute(&pool)
            .await
            .unwrap();
        record(&pool, &ids).await.unwrap();
        assert_eq!(completed(&pool).await.unwrap(), ids);
        let first: String = sqlx::query_scalar("SELECT first_solved_at FROM learning_completions")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(first, "2026-01-01T00:00:00Z");
        let xp: i64 = sqlx::query_scalar("SELECT count(*) FROM xp_events")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(xp, 0);
        pool.close().await;
        let reopened = crate::database::connect(&url).await.unwrap();
        assert_eq!(completed(&reopened).await.unwrap(), ids);
        reopened.close().await;
        std::fs::remove_file(path).unwrap();
    }

    #[tokio::test]
    async fn invalid_groups_do_not_partially_save_and_ox_is_five_separate_facts() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        assert!(record(&pool, &["tcp.v1.stream.0".into(), "unknown".into()])
            .await
            .is_err());
        assert!(completed(&pool).await.unwrap().is_empty());
        let ox: Vec<String> = (0..5).map(|i| format!("tcp.v1.ox.{i}")).collect();
        assert_eq!(record(&pool, &ox).await.unwrap(), ox);
        assert!(record(&pool, &[]).await.is_err());
    }

    #[tokio::test]
    async fn revised_questions_do_not_inherit_previous_completion() {
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        record(&pool, &["tcp.v1.stream.0".into()]).await.unwrap();
        assert!(!completed(&pool)
            .await
            .unwrap()
            .contains(&"tcp.v2.stream.0".into()));
        for id in QUESTION_IDS.iter().filter(|id| id.starts_with("tcp.v2.")) {
            record(&pool, &[(*id).into()]).await.unwrap();
        }
        assert_eq!(completed(&pool).await.unwrap().len(), 15);
    }
}
