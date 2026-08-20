//! IPC-surface operations (tech spec §5). Every function takes `&Connection`
//! plus explicit clock inputs (`today` / `now`) so tests control time.

pub mod calendar;
pub mod day;
pub mod export;
pub mod goals;
pub mod settings;
pub mod tasks;

use chrono::NaiveDate;
use rusqlite::{Connection, params};

use crate::Result;
use crate::models::date_to_sql;

/// Tracking start date, if first-run setup happened.
pub(crate) fn tracking_start(conn: &Connection) -> Result<Option<NaiveDate>> {
    settings::get_value(conn, settings::KEY_TRACKING_START)?
        .map(|s| crate::models::date_from_sql(&s))
        .transpose()
}

/// Start date for heatmap math. Before first-run setup, treat today as the
/// start so all history renders neutral instead of red.
pub(crate) fn effective_start(conn: &Connection, today: NaiveDate) -> Result<NaiveDate> {
    Ok(tracking_start(conn)?.unwrap_or(today))
}

/// Lazy day rows (tech spec §3): create the row on first write only.
pub(crate) fn ensure_day(conn: &Connection, date: NaiveDate) -> Result<()> {
    conn.execute(
        "INSERT INTO days(date) VALUES (?1) ON CONFLICT(date) DO NOTHING",
        params![date_to_sql(date)],
    )?;
    Ok(())
}
