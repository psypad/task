use rusqlite::{Connection, OptionalExtension, params};

use crate::Result;
use crate::error::validation;
use crate::models::{Settings, date_from_sql};

pub const KEY_TRACKING_START: &str = "tracking_start_date";
pub const KEY_WEEK_START: &str = "week_start";
pub const KEY_PINNED_NOTE: &str = "pinned_note";

pub(crate) fn get_value(conn: &Connection, key: &str) -> Result<Option<String>> {
    Ok(conn
        .query_row("SELECT value FROM settings WHERE key = ?1", params![key], |r| r.get(0))
        .optional()?)
}

pub fn get_settings(conn: &Connection) -> Result<Settings> {
    Ok(Settings {
        tracking_start_date: get_value(conn, KEY_TRACKING_START)?
            .map(|s| date_from_sql(&s))
            .transpose()?,
        week_start: get_value(conn, KEY_WEEK_START)?.unwrap_or_else(|| "mon".into()),
        pinned_note: get_value(conn, KEY_PINNED_NOTE)?.unwrap_or_default(),
        db_path: None, // config-file concern; the shell layer fills it in
    })
}

pub fn set_setting(conn: &Connection, key: &str, value: &str) -> Result<()> {
    match key {
        KEY_TRACKING_START => {
            date_from_sql(value)?; // must parse
        }
        KEY_WEEK_START => {
            if value != "mon" && value != "sun" {
                return Err(validation("week_start must be 'mon' or 'sun'"));
            }
        }
        KEY_PINNED_NOTE => {}
        other => return Err(validation(format!("unknown setting: {other}"))),
    }
    conn.execute(
        "INSERT INTO settings(key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}
