use chrono::{Days, NaiveDate, NaiveDateTime};
use rusqlite::{Connection, OptionalExtension, params};

use crate::Result;
use crate::error::validation;
use crate::heatmap::{day_counter, day_level};
use crate::models::{DayDetail, DayLevel, JournalField, TaskState, date_to_sql};
use crate::ops::{effective_start, ensure_day, tasks, tracking_start};

struct DayRow {
    completed: bool,
    completed_at: Option<String>,
    success_note: String,
    failure_note: String,
    warning_note: String,
    todo_note: String,
}

fn read_day_row(conn: &Connection, date: NaiveDate) -> Result<Option<DayRow>> {
    Ok(conn
        .query_row(
            "SELECT completed, completed_at, success_note, failure_note, warning_note, todo_note
             FROM days WHERE date = ?1",
            params![date_to_sql(date)],
            |r| {
                Ok(DayRow {
                    completed: r.get(0)?,
                    completed_at: r.get(1)?,
                    success_note: r.get(2)?,
                    failure_note: r.get(3)?,
                    warning_note: r.get(4)?,
                    todo_note: r.get(5)?,
                })
            },
        )
        .optional()?)
}

pub fn get_day(conn: &Connection, date: NaiveDate, today: NaiveDate) -> Result<DayDetail> {
    let row = read_day_row(conn, date)?;
    let task_list = tasks::tasks_for_day(conn, date)?;

    let carryover_todo = match date.checked_sub_days(Days::new(1)) {
        Some(prev) => read_day_row(conn, prev)?.map(|r| r.todo_note).unwrap_or_default(),
        None => String::new(),
    };

    let (mut done, mut pending) = (0u32, 0u32);
    for t in &task_list {
        match t.state {
            TaskState::Done => done += 1,
            TaskState::Pending => pending += 1,
            TaskState::Cancelled => {} // excluded from the ratio denominator
        }
    }

    let completed = row.as_ref().is_some_and(|r| r.completed);
    let level: DayLevel =
        day_level(date, today, effective_start(conn, today)?, completed, done, pending);
    let day_number = tracking_start(conn)?.map_or(0, |s| day_counter(date, s));

    let row = row.unwrap_or(DayRow {
        completed: false,
        completed_at: None,
        success_note: String::new(),
        failure_note: String::new(),
        warning_note: String::new(),
        todo_note: String::new(),
    });

    Ok(DayDetail {
        date,
        day_number,
        completed: row.completed,
        completed_at: row.completed_at,
        success_note: row.success_note,
        failure_note: row.failure_note,
        warning_note: row.warning_note,
        todo_note: row.todo_note,
        carryover_todo,
        tasks: task_list,
        level,
    })
}

/// Mark a day completed. Rejects future dates; retroactive completion of past
/// days is allowed by design (design spec §4.3 "Complete retroactively").
pub fn complete_day(conn: &Connection, date: NaiveDate, now: NaiveDateTime) -> Result<()> {
    if date > now.date() {
        return Err(validation("cannot complete a future day"));
    }
    ensure_day(conn, date)?;
    conn.execute(
        "UPDATE days SET completed = 1, completed_at = ?2 WHERE date = ?1",
        params![date_to_sql(date), now.format("%Y-%m-%d %H:%M:%S").to_string()],
    )?;
    Ok(())
}

pub fn reopen_day(conn: &Connection, date: NaiveDate) -> Result<()> {
    ensure_day(conn, date)?;
    conn.execute(
        "UPDATE days SET completed = 0, completed_at = NULL WHERE date = ?1",
        params![date_to_sql(date)],
    )?;
    Ok(())
}

pub fn update_journal(
    conn: &Connection,
    date: NaiveDate,
    field: JournalField,
    text: &str,
) -> Result<()> {
    let col = field.column(); // static string, safe to interpolate
    conn.execute(
        &format!(
            "INSERT INTO days(date, {col}) VALUES (?1, ?2)
             ON CONFLICT(date) DO UPDATE SET {col} = excluded.{col}"
        ),
        params![date_to_sql(date), text],
    )?;
    Ok(())
}
