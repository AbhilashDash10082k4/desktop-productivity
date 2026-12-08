use rusqlite::Connection;
use std::path::Path;

pub fn open_database(path: &Path) -> Result<Connection, rusqlite::Error> {
    let connection = Connection::open(path)?;
    connection.pragma_update(None, "foreign_keys", "ON")?;
    connection.pragma_update(None, "journal_mode", "WAL")?;
    connection.busy_timeout(std::time::Duration::from_secs(5))?;
    connection.execute_batch(
        "CREATE TABLE IF NOT EXISTS app_meta (
            key TEXT PRIMARY KEY NOT NULL,
            value TEXT NOT NULL,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        INSERT OR IGNORE INTO app_meta (key, value) VALUES ('schema_version', '3');

        CREATE TABLE IF NOT EXISTS goals (
            id TEXT PRIMARY KEY NOT NULL,
            title TEXT NOT NULL,
            description TEXT,
            category TEXT NOT NULL DEFAULT 'Personal',
            status TEXT NOT NULL DEFAULT 'active',
            target_date TEXT,
            progress_mode TEXT NOT NULL DEFAULT 'manual',
            progress_percent INTEGER NOT NULL DEFAULT 0 CHECK(progress_percent BETWEEN 0 AND 100),
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY NOT NULL,
            goal_id TEXT REFERENCES goals(id) ON DELETE SET NULL,
            name TEXT NOT NULL,
            description TEXT,
            status TEXT NOT NULL DEFAULT 'active',
            target_date TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS tasks (
            id TEXT PRIMARY KEY NOT NULL,
            project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
            goal_id TEXT REFERENCES goals(id) ON DELETE SET NULL,
            title TEXT NOT NULL,
            description TEXT,
            category TEXT NOT NULL DEFAULT 'General',
            priority TEXT NOT NULL DEFAULT 'P2' CHECK(priority IN ('P0','P1','P2','P3')),
            estimated_minutes INTEGER NOT NULL DEFAULT 60 CHECK(estimated_minutes > 0),
            planned_minutes INTEGER NOT NULL DEFAULT 0 CHECK(planned_minutes >= 0),
            due_date TEXT,
            completion_criteria TEXT,
            status TEXT NOT NULL DEFAULT 'todo',
            scheduled_date TEXT,
            scheduled_start TEXT,
            scheduled_end TEXT,
            is_locked INTEGER NOT NULL DEFAULT 0,
            completed_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS schedule_settings (
            id INTEGER PRIMARY KEY CHECK(id = 1),
            mode TEXT NOT NULL DEFAULT 'manual',
            day_start TEXT NOT NULL DEFAULT '09:00',
            day_end TEXT NOT NULL DEFAULT '18:00',
            daily_target_minutes INTEGER NOT NULL DEFAULT 360,
            break_minutes INTEGER NOT NULL DEFAULT 10
        );
        INSERT OR IGNORE INTO schedule_settings (id) VALUES (1);

        CREATE TABLE IF NOT EXISTS task_sessions (
            id TEXT PRIMARY KEY NOT NULL,
            task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
            started_at TEXT NOT NULL,
            ended_at TEXT,
            last_resumed_at TEXT,
            status TEXT NOT NULL DEFAULT 'active',
            elapsed_seconds INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_tasks_status_priority ON tasks(status, priority, due_date);
        CREATE INDEX IF NOT EXISTS idx_tasks_schedule ON tasks(scheduled_date, scheduled_start);
        CREATE INDEX IF NOT EXISTS idx_projects_goal ON projects(goal_id);
        CREATE INDEX IF NOT EXISTS idx_sessions_task ON task_sessions(task_id, started_at DESC);
        DROP INDEX IF EXISTS idx_one_running_session;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_one_open_session ON task_sessions ((1)) WHERE status IN ('active','paused');",
    )?;
    connection.execute(
        "UPDATE app_meta SET value = '3', updated_at = CURRENT_TIMESTAMP WHERE key = 'schema_version'",
        [],
    )?;
    Ok(connection)
}

#[cfg(test)]
mod tests {
    use super::open_database;

    #[test]
    fn creates_core_tables_and_metadata() {
        let connection = open_database(std::path::Path::new(":memory:")).expect("open database");
        let version: String = connection
            .query_row("SELECT value FROM app_meta WHERE key = 'schema_version'", [], |row| row.get(0))
            .expect("read schema version");
        assert_eq!(version, "3");
        let count: i64 = connection
            .query_row("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name IN ('goals','projects','tasks','task_sessions')", [], |row| row.get(0))
            .expect("count tables");
        assert_eq!(count, 4);
    }
}
