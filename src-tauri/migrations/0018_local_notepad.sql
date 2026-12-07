CREATE TABLE local_notepad (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    markdown TEXT NOT NULL DEFAULT '',
    revision INTEGER NOT NULL DEFAULT 0,
    sticky INTEGER NOT NULL DEFAULT 0 CHECK (sticky IN (0, 1)),
    always_on_top INTEGER NOT NULL DEFAULT 0 CHECK (always_on_top IN (0, 1))
);
INSERT INTO local_notepad (id) VALUES (1);
