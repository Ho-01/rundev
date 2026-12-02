CREATE TABLE learning_completions (
    question_id TEXT PRIMARY KEY NOT NULL,
    first_solved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
