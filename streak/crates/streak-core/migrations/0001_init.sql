CREATE TABLE days (
    date          TEXT PRIMARY KEY,            -- 'YYYY-MM-DD', local
    completed     INTEGER NOT NULL DEFAULT 0,  -- Complete Day pressed
    completed_at  TEXT,                        -- 'YYYY-MM-DD HH:MM:SS' local, NULL if not completed
    success_note  TEXT NOT NULL DEFAULT '',
    failure_note  TEXT NOT NULL DEFAULT '',
    warning_note  TEXT NOT NULL DEFAULT '',
    todo_note     TEXT NOT NULL DEFAULT ''     -- shown read-only on the NEXT day as carryover
);

CREATE TABLE tasks (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    day_date    TEXT NOT NULL REFERENCES days(date) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    start_time  TEXT,                          -- 'HH:MM' or NULL (untimed tasks allowed)
    end_time    TEXT,                          -- 'HH:MM' or NULL
    state       TEXT NOT NULL DEFAULT 'pending'
                CHECK (state IN ('pending','done','cancelled')),
    sort_order  INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX idx_tasks_day ON tasks(day_date);

CREATE TABLE goals (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_id   INTEGER REFERENCES goals(id) ON DELETE CASCADE,  -- one level of nesting is enough
    title       TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    target_date TEXT,                          -- 'YYYY-MM-DD' or NULL
    status      TEXT NOT NULL DEFAULT 'active'
                CHECK (status IN ('active','done','dropped')),
    sort_order  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE settings (
    key   TEXT PRIMARY KEY,                    -- 'tracking_start_date', 'week_start', 'pinned_note'
    value TEXT NOT NULL
);
