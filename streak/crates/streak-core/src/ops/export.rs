//! Diffable JSON snapshot of the whole DB (tech spec §2): stable ordering
//! (days by date, tasks/goals by id, settings by key) so git diffs stay minimal.
//! `import_json` is the disaster-recovery path: wipes and restores everything.

use std::collections::BTreeMap;

use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};

use crate::Result;

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ExportDay {
    pub date: String,
    pub completed: bool,
    pub completed_at: Option<String>,
    pub success_note: String,
    pub failure_note: String,
    pub warning_note: String,
    pub todo_note: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ExportTask {
    pub id: i64,
    pub day_date: String,
    pub title: String,
    pub description: String,
    pub start_time: Option<String>,
    pub end_time: Option<String>,
    pub state: String,
    pub sort_order: i64,
    pub created_at: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ExportGoal {
    pub id: i64,
    pub parent_id: Option<i64>,
    pub title: String,
    pub description: String,
    pub target_date: Option<String>,
    pub status: String,
    pub sort_order: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ExportData {
    pub version: u32,
    pub settings: BTreeMap<String, String>,
    pub days: Vec<ExportDay>,
    pub tasks: Vec<ExportTask>,
    pub goals: Vec<ExportGoal>,
}

pub fn export_data(conn: &Connection) -> Result<ExportData> {
    let mut settings = BTreeMap::new();
    {
        let mut stmt = conn.prepare("SELECT key, value FROM settings ORDER BY key")?;
        let mut rows = stmt.query([])?;
        while let Some(r) = rows.next()? {
            settings.insert(r.get::<_, String>(0)?, r.get::<_, String>(1)?);
        }
    }

    let mut days = Vec::new();
    {
        let mut stmt = conn.prepare(
            "SELECT date, completed, completed_at, success_note, failure_note, warning_note, todo_note
             FROM days ORDER BY date",
        )?;
        let mut rows = stmt.query([])?;
        while let Some(r) = rows.next()? {
            days.push(ExportDay {
                date: r.get(0)?,
                completed: r.get(1)?,
                completed_at: r.get(2)?,
                success_note: r.get(3)?,
                failure_note: r.get(4)?,
                warning_note: r.get(5)?,
                todo_note: r.get(6)?,
            });
        }
    }

    let mut tasks = Vec::new();
    {
        let mut stmt = conn.prepare(
            "SELECT id, day_date, title, description, start_time, end_time, state, sort_order, created_at
             FROM tasks ORDER BY id",
        )?;
        let mut rows = stmt.query([])?;
        while let Some(r) = rows.next()? {
            tasks.push(ExportTask {
                id: r.get(0)?,
                day_date: r.get(1)?,
                title: r.get(2)?,
                description: r.get(3)?,
                start_time: r.get(4)?,
                end_time: r.get(5)?,
                state: r.get(6)?,
                sort_order: r.get(7)?,
                created_at: r.get(8)?,
            });
        }
    }

    let mut goals = Vec::new();
    {
        let mut stmt = conn.prepare(
            "SELECT id, parent_id, title, description, target_date, status, sort_order
             FROM goals ORDER BY id",
        )?;
        let mut rows = stmt.query([])?;
        while let Some(r) = rows.next()? {
            goals.push(ExportGoal {
                id: r.get(0)?,
                parent_id: r.get(1)?,
                title: r.get(2)?,
                description: r.get(3)?,
                target_date: r.get(4)?,
                status: r.get(5)?,
                sort_order: r.get(6)?,
            });
        }
    }

    Ok(ExportData { version: 1, settings, days, tasks, goals })
}

pub fn export_json(conn: &Connection) -> Result<String> {
    Ok(serde_json::to_string_pretty(&export_data(conn)?)?)
}

pub fn import_json(conn: &Connection, json: &str) -> Result<()> {
    let data: ExportData = serde_json::from_str(json)?;
    let tx = conn.unchecked_transaction()?;

    tx.execute("DELETE FROM tasks", [])?;
    tx.execute("DELETE FROM goals", [])?;
    tx.execute("DELETE FROM days", [])?;
    tx.execute("DELETE FROM settings", [])?;
    // Reset AUTOINCREMENT counters; SQLite rebuilds them from max(id) on insert.
    tx.execute(
        "DELETE FROM sqlite_sequence WHERE name IN ('tasks','goals')",
        [],
    )?;

    for (k, v) in &data.settings {
        tx.execute("INSERT INTO settings(key, value) VALUES (?1, ?2)", params![k, v])?;
    }
    for d in &data.days {
        tx.execute(
            "INSERT INTO days(date, completed, completed_at, success_note, failure_note, warning_note, todo_note)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![d.date, d.completed, d.completed_at, d.success_note, d.failure_note, d.warning_note, d.todo_note],
        )?;
    }
    for t in &data.tasks {
        tx.execute(
            "INSERT INTO tasks(id, day_date, title, description, start_time, end_time, state, sort_order, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![t.id, t.day_date, t.title, t.description, t.start_time, t.end_time, t.state, t.sort_order, t.created_at],
        )?;
    }
    // Two passes so parents exist before children (FK enforced).
    for g in data.goals.iter().filter(|g| g.parent_id.is_none()) {
        tx.execute(
            "INSERT INTO goals(id, parent_id, title, description, target_date, status, sort_order)
             VALUES (?1, NULL, ?2, ?3, ?4, ?5, ?6)",
            params![g.id, g.title, g.description, g.target_date, g.status, g.sort_order],
        )?;
    }
    for g in data.goals.iter().filter(|g| g.parent_id.is_some()) {
        tx.execute(
            "INSERT INTO goals(id, parent_id, title, description, target_date, status, sort_order)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![g.id, g.parent_id, g.title, g.description, g.target_date, g.status, g.sort_order],
        )?;
    }

    tx.commit()?;
    Ok(())
}
