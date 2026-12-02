CREATE TABLE learning_question_stats (
    question_id TEXT PRIMARY KEY,
    correct_count INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
    incorrect_count INTEGER NOT NULL DEFAULT 0 CHECK (incorrect_count >= 0)
);
