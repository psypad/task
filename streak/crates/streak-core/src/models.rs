use chrono::NaiveDate;
use serde::{Deserialize, Serialize};

use crate::error::validation;
use crate::{AppError, Result};

/// Canonical heatmap classification (design spec §6, tech spec §4).
#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "snake_case")]
pub enum DayLevel {
    PreTracking,
    Future,
    TodayOpen,
    Missed,
    Grey,
    Green1,
    Green2,
    Green3,
    Green4,
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "snake_case")]
pub enum TaskState {
    Pending,
    Done,
    Cancelled,
}

impl TaskState {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Done => "done",
            Self::Cancelled => "cancelled",
        }
    }

    pub fn parse(s: &str) -> Result<Self> {
        match s {
            "pending" => Ok(Self::Pending),
            "done" => Ok(Self::Done),
            "cancelled" => Ok(Self::Cancelled),
            other => Err(validation(format!("invalid task state: {other}"))),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "snake_case")]
pub enum JournalField {
    Success,
    Failure,
    Warning,
    Todo,
}

impl JournalField {
    /// Column name — static strings only, safe to interpolate into SQL.
    pub fn column(self) -> &'static str {
        match self {
            Self::Success => "success_note",
            Self::Failure => "failure_note",
            Self::Warning => "warning_note",
            Self::Todo => "todo_note",
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "snake_case")]
pub enum GoalStatus {
    Active,
    Done,
    Dropped,
}

impl GoalStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Active => "active",
            Self::Done => "done",
            Self::Dropped => "dropped",
        }
    }

    pub fn parse(s: &str) -> Result<Self> {
        match s {
            "active" => Ok(Self::Active),
            "done" => Ok(Self::Done),
            "dropped" => Ok(Self::Dropped),
            other => Err(validation(format!("invalid goal status: {other}"))),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Task {
    pub id: i64,
    pub day_date: NaiveDate,
    pub title: String,
    pub description: String,
    pub start_time: Option<String>, // 'HH:MM'
    pub end_time: Option<String>,   // 'HH:MM'
    pub state: TaskState,
    pub sort_order: i64,
    pub created_at: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct DaySummary {
    pub date: NaiveDate,
    pub level: DayLevel,
    pub done: u32,
    pub pending: u32,
    pub cancelled: u32,
    pub completed: bool,
}

#[derive(Serialize, Clone, Debug)]
pub struct DayDetail {
    pub date: NaiveDate,
    pub day_number: i64, // days since tracking start, 1-based; <= 0 before start / when unset
    pub completed: bool,
    pub completed_at: Option<String>,
    pub success_note: String,
    pub failure_note: String,
    pub warning_note: String,
    pub todo_note: String,
    pub carryover_todo: String, // previous day's todo_note, read-only
    pub tasks: Vec<Task>,
    pub level: DayLevel,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Goal {
    pub id: i64,
    pub parent_id: Option<i64>,
    pub title: String,
    pub description: String,
    pub target_date: Option<NaiveDate>,
    pub status: GoalStatus,
    pub sort_order: i64,
    pub children: Vec<Goal>,
}

#[derive(Serialize, Clone, Debug)]
pub struct Stats {
    pub current_streak: u32,
    pub best_streak: u32,
    pub month_completion_pct: u32,
    pub day_counter: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Settings {
    pub tracking_start_date: Option<NaiveDate>, // None => first run not done
    pub week_start: String,                     // "mon" | "sun"
    pub pinned_note: String,
    pub db_path: Option<String>, // filled by the shell layer, not stored in the DB
}

pub const DATE_FMT: &str = "%Y-%m-%d";

pub fn date_to_sql(d: NaiveDate) -> String {
    d.format(DATE_FMT).to_string()
}

pub fn date_from_sql(s: &str) -> Result<NaiveDate> {
    NaiveDate::parse_from_str(s, DATE_FMT)
        .map_err(|_| AppError::Validation(format!("invalid date: {s}")))
}

/// Validate a 'HH:MM' time label. '24:00' is allowed as an end-of-day marker
/// (the timeline ruler runs 06:00–24:00).
pub fn validate_time(t: &str) -> Result<u32> {
    let bad = || validation(format!("invalid time (expected HH:MM): {t}"));
    let (h, m) = t.split_once(':').ok_or_else(bad)?;
    if h.len() != 2 || m.len() != 2 {
        return Err(bad());
    }
    let h: u32 = h.parse().map_err(|_| bad())?;
    let m: u32 = m.parse().map_err(|_| bad())?;
    if h > 24 || m > 59 || (h == 24 && m != 0) {
        return Err(bad());
    }
    Ok(h * 60 + m)
}

/// Validate an optional start/end pair: both must parse; end > start when both set.
pub fn validate_time_range(start: Option<&str>, end: Option<&str>) -> Result<()> {
    let s = start.map(validate_time).transpose()?;
    let e = end.map(validate_time).transpose()?;
    if let (Some(s), Some(e)) = (s, e)
        && e <= s
    {
        return Err(validation("end time must be after start time"));
    }
    Ok(())
}
