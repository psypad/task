use chrono::NaiveDate;
use rusqlite::{Connection, params};

use crate::error::validation;
use crate::models::{Task, TaskState, date_from_sql, date_to_sql, validate_time_range};
use crate::ops::ensure_day;
use crate::{AppError, Result};

fn collect_tasks(conn: &Connection, sql: &str, param: &dyn rusqlite::ToSql) -> Result<Vec<Task>> {
    let mut stmt = conn.prepare(sql)?;
    let mut rows = stmt.query(params![param])?;
    let mut out = Vec::new();
    while let Some(r) = rows.next()? {
        out.push(Task {
            id: r.get(0)?,
            day_date: date_from_sql(&r.get::<_, String>(1)?)?,
            title: r.get(2)?,
            description: r.get(3)?,
            start_time: r.get(4)?,
            end_time: r.get(5)?,
            state: TaskState::parse(&r.get::<_, String>(6)?)?,
            sort_order: r.get(7)?,
            created_at: r.get(8)?,
        });
    }
    Ok(out)
}

const TASK_COLS: &str =
    "id, day_date, title, description, start_time, end_time, state, sort_order, created_at";

pub fn tasks_for_day(conn: &Connection, date: NaiveDate) -> Result<Vec<Task>> {
    collect_tasks(
        conn,
        &format!("SELECT {TASK_COLS} FROM tasks WHERE day_date = ?1 ORDER BY sort_order, id"),
        &date_to_sql(date),
    )
}

pub fn get_task(conn: &Connection, id: i64) -> Result<Task> {
    collect_tasks(conn, &format!("SELECT {TASK_COLS} FROM tasks WHERE id = ?1"), &id)?
        .into_iter()
        .next()
        .ok_or_else(|| AppError::NotFound(format!("task {id}")))
}

pub fn create_task(
    conn: &Connection,
    date: NaiveDate,
    title: &str,
    description: &str,
    start_time: Option<&str>,
    end_time: Option<&str>,
) -> Result<Task> {
    let title = title.trim();
    if title.is_empty() {
        return Err(validation("task title cannot be empty"));
    }
    validate_time_range(start_time, end_time)?;
    ensure_day(conn, date)?;
    let date_s = date_to_sql(date);
    let next_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order) + 1, 0) FROM tasks WHERE day_date = ?1",
        params![date_s],
        |r| r.get(0),
    )?;
    conn.execute(
        "INSERT INTO tasks(day_date, title, description, start_time, end_time, sort_order)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![date_s, title, description, start_time, end_time, next_order],
    )?;
    get_task(conn, conn.last_insert_rowid())
}

pub fn update_task(
    conn: &Connection,
    id: i64,
    title: &str,
    description: &str,
    start_time: Option<&str>,
    end_time: Option<&str>,
) -> Result<Task> {
    let title = title.trim();
    if title.is_empty() {
        return Err(validation("task title cannot be empty"));
    }
    validate_time_range(start_time, end_time)?;
    let changed = conn.execute(
        "UPDATE tasks SET title = ?2, description = ?3, start_time = ?4, end_time = ?5 WHERE id = ?1",
        params![id, title, description, start_time, end_time],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("task {id}")));
    }
    get_task(conn, id)
}

pub fn set_task_state(conn: &Connection, id: i64, state: TaskState) -> Result<()> {
    let changed =
        conn.execute("UPDATE tasks SET state = ?2 WHERE id = ?1", params![id, state.as_str()])?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("task {id}")));
    }
    Ok(())
}

pub fn reorder_tasks(conn: &Connection, date: NaiveDate, ordered_ids: &[i64]) -> Result<()> {
    let tx = conn.unchecked_transaction()?;
    let date_s = date_to_sql(date);
    for (i, id) in ordered_ids.iter().enumerate() {
        tx.execute(
            "UPDATE tasks SET sort_order = ?3 WHERE id = ?1 AND day_date = ?2",
            params![id, date_s, i64::try_from(i).expect("sane list size")],
        )?;
    }
    tx.commit()?;
    Ok(())
}

/// Copy one day's tasks onto another day: fresh `pending` state, title/
/// description/times kept, appended after the target day's existing tasks.
/// Cancelled tasks are skipped — they were explicitly discarded, so they are
/// not part of the checklist being carried forward. This is the lightweight
/// version of the spec §9 "day templates" stretch goal.
pub fn copy_tasks(conn: &Connection, from: NaiveDate, to: NaiveDate) -> Result<Vec<Task>> {
    if from == to {
        return Err(validation("cannot copy a day's tasks onto itself"));
    }
    let source: Vec<Task> = tasks_for_day(conn, from)?
        .into_iter()
        .filter(|t| t.state != TaskState::Cancelled)
        .collect();
    if source.is_empty() {
        return Ok(Vec::new());
    }
    ensure_day(conn, to)?;
    let to_s = date_to_sql(to);
    let next_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order) + 1, 0) FROM tasks WHERE day_date = ?1",
        params![to_s],
        |r| r.get(0),
    )?;
    let tx = conn.unchecked_transaction()?;
    let mut copied_ids = Vec::with_capacity(source.len());
    for (i, t) in source.iter().enumerate() {
        let order = next_order + i64::try_from(i).expect("sane list size");
        tx.execute(
            "INSERT INTO tasks(day_date, title, description, start_time, end_time, sort_order)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![to_s, t.title, t.description, t.start_time, t.end_time, order],
        )?;
        copied_ids.push(tx.last_insert_rowid());
    }
    tx.commit()?;
    copied_ids.into_iter().map(|id| get_task(conn, id)).collect()
}

pub fn delete_task(conn: &Connection, id: i64) -> Result<()> {
    let changed = conn.execute("DELETE FROM tasks WHERE id = ?1", params![id])?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("task {id}")));
    }
    Ok(())
}
