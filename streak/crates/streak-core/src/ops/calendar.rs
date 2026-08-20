use std::collections::HashMap;

use chrono::NaiveDate;
use rusqlite::{Connection, params};

use crate::Result;
use crate::error::validation;
use crate::heatmap::{day_counter, day_level, month_completion_pct, streaks};
use crate::models::{DaySummary, Stats, date_from_sql, date_to_sql};
use crate::ops::{effective_start, tracking_start};

fn month_bounds(year: i32, month: u32) -> Result<(NaiveDate, NaiveDate)> {
    let first = NaiveDate::from_ymd_opt(year, month, 1)
        .ok_or_else(|| validation(format!("invalid month: {year}-{month}")))?;
    let next_first = if month == 12 {
        NaiveDate::from_ymd_opt(year + 1, 1, 1)
    } else {
        NaiveDate::from_ymd_opt(year, month + 1, 1)
    }
    .expect("valid month start");
    Ok((first, next_first.pred_opt().expect("not year zero")))
}

/// Summaries for every date in [from, to] — including dates with no DB row
/// (tech spec §3: absent rows are simply "missed"/empty days).
fn range_summaries(
    conn: &Connection,
    from: NaiveDate,
    to: NaiveDate,
    today: NaiveDate,
) -> Result<Vec<DaySummary>> {
    let start = effective_start(conn, today)?;
    let (from_s, to_s) = (date_to_sql(from), date_to_sql(to));

    let mut completed_map: HashMap<NaiveDate, bool> = HashMap::new();
    {
        let mut stmt =
            conn.prepare("SELECT date, completed FROM days WHERE date BETWEEN ?1 AND ?2")?;
        let mut rows = stmt.query(params![from_s, to_s])?;
        while let Some(r) = rows.next()? {
            completed_map.insert(date_from_sql(&r.get::<_, String>(0)?)?, r.get(1)?);
        }
    }

    let mut counts: HashMap<NaiveDate, (u32, u32, u32)> = HashMap::new();
    {
        let mut stmt = conn.prepare(
            "SELECT day_date,
                    SUM(state = 'done'), SUM(state = 'pending'), SUM(state = 'cancelled')
             FROM tasks WHERE day_date BETWEEN ?1 AND ?2 GROUP BY day_date",
        )?;
        let mut rows = stmt.query(params![from_s, to_s])?;
        while let Some(r) = rows.next()? {
            let date = date_from_sql(&r.get::<_, String>(0)?)?;
            let (d, p, c): (u32, u32, u32) = (r.get(1)?, r.get(2)?, r.get(3)?);
            counts.insert(date, (d, p, c));
        }
    }

    let mut out = Vec::new();
    let mut date = from;
    while date <= to {
        let completed = completed_map.get(&date).copied().unwrap_or(false);
        let (done, pending, cancelled) = counts.get(&date).copied().unwrap_or((0, 0, 0));
        out.push(DaySummary {
            date,
            level: day_level(date, today, start, completed, done, pending),
            done,
            pending,
            cancelled,
            completed,
        });
        match date.succ_opt() {
            Some(next) => date = next,
            None => break,
        }
    }
    Ok(out)
}

pub fn get_month(
    conn: &Connection,
    year: i32,
    month: u32,
    today: NaiveDate,
) -> Result<Vec<DaySummary>> {
    let (first, last) = month_bounds(year, month)?;
    range_summaries(conn, first, last, today)
}

pub fn get_year(conn: &Connection, year: i32, today: NaiveDate) -> Result<Vec<DaySummary>> {
    let first = NaiveDate::from_ymd_opt(year, 1, 1)
        .ok_or_else(|| validation(format!("invalid year: {year}")))?;
    let last = NaiveDate::from_ymd_opt(year, 12, 31).expect("valid year end");
    range_summaries(conn, first, last, today)
}

pub fn get_stats(conn: &Connection, today: NaiveDate) -> Result<Stats> {
    let mut completed: Vec<NaiveDate> = Vec::new();
    {
        let mut stmt =
            conn.prepare("SELECT date FROM days WHERE completed = 1 ORDER BY date")?;
        let mut rows = stmt.query([])?;
        while let Some(r) = rows.next()? {
            completed.push(date_from_sql(&r.get::<_, String>(0)?)?);
        }
    }
    let start_opt = tracking_start(conn)?;
    let start = start_opt.unwrap_or(today);
    let (current_streak, best_streak) = streaks(&completed, start, today);
    Ok(Stats {
        current_streak,
        best_streak,
        month_completion_pct: month_completion_pct(&completed, start, today),
        day_counter: start_opt.map_or(0, |s| day_counter(today, s)),
    })
}
