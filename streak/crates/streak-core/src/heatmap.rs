//! Pure heatmap / streak math (tech spec §4, design spec §6). No SQL in here —
//! callers feed plain data so every rule is table-testable.

use chrono::{Datelike, Days, NaiveDate};

use crate::models::DayLevel;

/// Canonical day classification. `done`/`pending` must already exclude
/// cancelled tasks — cancelling 4 of 10 and finishing 6 ⇒ 6/6 ⇒ `Green4`.
#[allow(clippy::cast_precision_loss)]
pub fn day_level(
    date: NaiveDate,
    today: NaiveDate,
    start: NaiveDate,
    completed: bool,
    done: u32,
    pending: u32,
) -> DayLevel {
    if date < start {
        return DayLevel::PreTracking;
    }
    if date > today {
        return DayLevel::Future;
    }
    if !completed {
        return if date == today { DayLevel::TodayOpen } else { DayLevel::Missed };
    }
    let countable = done + pending; // cancelled excluded by caller
    if countable == 0 || done == 0 {
        return DayLevel::Grey;
    }
    match done as f32 / countable as f32 {
        r if r <= 0.25 => DayLevel::Green1,
        r if r <= 0.50 => DayLevel::Green2,
        r if r <= 0.75 => DayLevel::Green3,
        _ => DayLevel::Green4,
    }
}

/// (current, best) streaks from an ascending, de-duplicated list of completed
/// dates. Current: walk back from today (today counts if completed, else start
/// at yesterday). Best: longest consecutive run within [start, today].
pub fn streaks(completed_asc: &[NaiveDate], start: NaiveDate, today: NaiveDate) -> (u32, u32) {
    let dates: Vec<NaiveDate> =
        completed_asc.iter().copied().filter(|d| *d >= start && *d <= today).collect();

    let mut best = 0u32;
    let mut run = 0u32;
    let mut prev: Option<NaiveDate> = None;
    for d in &dates {
        run = match prev {
            Some(p) if Some(*d) == p.checked_add_days(Days::new(1)) => run + 1,
            _ => 1,
        };
        best = best.max(run);
        prev = Some(*d);
    }

    let set: std::collections::HashSet<NaiveDate> = dates.into_iter().collect();
    let mut current = 0u32;
    let mut cursor = if set.contains(&today) {
        Some(today)
    } else {
        today.checked_sub_days(Days::new(1))
    };
    while let Some(d) = cursor {
        if !set.contains(&d) {
            break;
        }
        current += 1;
        cursor = d.checked_sub_days(Days::new(1));
    }
    (current, best)
}

/// Completion % for `today`'s month: completed days ÷ elapsed countable days
/// (from max(month start, tracking start) through today). 0 if none countable.
#[allow(clippy::cast_precision_loss, clippy::cast_possible_truncation, clippy::cast_sign_loss)]
pub fn month_completion_pct(completed_asc: &[NaiveDate], start: NaiveDate, today: NaiveDate) -> u32 {
    let month_start = today.with_day(1).expect("day 1 always valid");
    let window_start = month_start.max(start);
    if window_start > today {
        return 0;
    }
    let countable = (today - window_start).num_days() + 1;
    let done = completed_asc.iter().filter(|d| **d >= window_start && **d <= today).count();
    ((done as f64 / countable as f64) * 100.0).round() as u32
}

/// "Day N" counter: days since tracking start, 1-based (start day itself is Day 1).
pub fn day_counter(date: NaiveDate, start: NaiveDate) -> i64 {
    (date - start).num_days() + 1
}

#[cfg(test)]
mod tests {
    use super::*;
    use DayLevel::{
        Future, Green1, Green2, Green3, Green4, Grey, Missed, PreTracking, TodayOpen,
    };

    fn d(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap()
    }

    const TODAY: &str = "2026-07-24";
    const START: &str = "2026-05-24";

    fn level(date: &str, completed: bool, done: u32, pending: u32) -> DayLevel {
        day_level(d(date), d(TODAY), d(START), completed, done, pending)
    }

    #[test]
    fn day_level_table() {
        // (date, completed, done, pending) → expected
        let cases: &[(&str, bool, u32, u32, DayLevel)] = &[
            // temporal states beat everything
            ("2026-05-23", true, 5, 0, PreTracking), // day before start, even if "completed"
            ("2026-05-24", true, 4, 0, Green4),      // start day itself counts
            ("2026-07-25", false, 0, 0, Future),
            ("2026-07-24", false, 3, 1, TodayOpen), // today never red mid-day
            ("2026-07-23", false, 9, 0, Missed),    // tasks done but never completed → red
            // completed: grey cases
            ("2026-07-23", true, 0, 0, Grey), // no countable tasks
            ("2026-07-23", true, 0, 5, Grey), // zero done
            // ratio boundaries: r <= .25 → G1, <= .50 → G2, <= .75 → G3, else G4
            ("2026-07-23", true, 1, 3, Green1),  // 0.25 exactly
            ("2026-07-23", true, 1, 2, Green2),  // 0.333
            ("2026-07-23", true, 2, 2, Green2),  // 0.50 exactly
            ("2026-07-23", true, 3, 2, Green3),  // 0.60
            ("2026-07-23", true, 3, 1, Green3),  // 0.75 exactly
            ("2026-07-23", true, 4, 1, Green4),  // 0.80
            ("2026-07-23", true, 6, 0, Green4),  // 1.0
            ("2026-07-23", true, 1, 9, Green1),  // 0.10
            // today completed behaves like any completed day
            ("2026-07-24", true, 2, 0, Green4),
        ];
        for (date, completed, done, pending, expected) in cases {
            assert_eq!(
                level(date, *completed, *done, *pending),
                *expected,
                "case: {date} completed={completed} {done}/{pending}"
            );
        }
    }

    #[test]
    fn cancelled_exclusion_is_callers_job_but_ratio_holds() {
        // 10 tasks, 4 cancelled, 6 done → caller passes done=6 pending=0 → Green4
        assert_eq!(level("2026-07-20", true, 6, 0), Green4);
    }

    #[test]
    fn streaks_basic_run_ending_today() {
        let completed: Vec<_> = ["2026-07-21", "2026-07-22", "2026-07-23", "2026-07-24"]
            .iter()
            .map(|s| d(s))
            .collect();
        assert_eq!(streaks(&completed, d(START), d(TODAY)), (4, 4));
    }

    #[test]
    fn streaks_today_open_counts_from_yesterday() {
        let completed: Vec<_> =
            ["2026-07-22", "2026-07-23"].iter().map(|s| d(s)).collect();
        // today not completed yet → current anchored at yesterday
        assert_eq!(streaks(&completed, d(START), d(TODAY)), (2, 2));
    }

    #[test]
    fn streaks_gap_resets_current_but_best_survives() {
        let completed: Vec<_> = [
            "2026-06-01", "2026-06-02", "2026-06-03", "2026-06-04", "2026-06-05", // best = 5
            "2026-07-23", "2026-07-24",
        ]
        .iter()
        .map(|s| d(s))
        .collect();
        assert_eq!(streaks(&completed, d(START), d(TODAY)), (2, 5));
    }

    #[test]
    fn streaks_broken_yesterday_is_zero() {
        let completed: Vec<_> = ["2026-07-20", "2026-07-21"].iter().map(|s| d(s)).collect();
        assert_eq!(streaks(&completed, d(START), d(TODAY)), (0, 2));
    }

    #[test]
    fn streaks_ignore_pre_tracking_days() {
        let completed: Vec<_> =
            ["2026-05-22", "2026-05-23", "2026-05-24", "2026-05-25"].iter().map(|s| d(s)).collect();
        // only the two dates >= start count
        assert_eq!(streaks(&completed, d(START), d(TODAY)), (0, 2));
    }

    #[test]
    fn streaks_empty() {
        assert_eq!(streaks(&[], d(START), d(TODAY)), (0, 0));
    }

    #[test]
    fn month_pct_counts_elapsed_days_only() {
        // July 1..=24 elapsed = 24 days, 12 completed → 50%
        let completed: Vec<_> =
            (1..=12).map(|i| d(&format!("2026-07-{i:02}"))).collect();
        assert_eq!(month_completion_pct(&completed, d(START), d(TODAY)), 50);
    }

    #[test]
    fn month_pct_respects_tracking_start_mid_month() {
        // start mid-month: window is Jul 20..=24 (5 days), 5 completed → 100%
        let completed: Vec<_> =
            (20..=24).map(|i| d(&format!("2026-07-{i:02}"))).collect();
        assert_eq!(month_completion_pct(&completed, d("2026-07-20"), d(TODAY)), 100);
    }

    #[test]
    fn month_pct_zero_when_tracking_starts_in_future() {
        assert_eq!(month_completion_pct(&[], d("2026-08-01"), d(TODAY)), 0);
    }

    #[test]
    fn day_counter_is_one_based() {
        assert_eq!(day_counter(d(START), d(START)), 1);
        assert_eq!(day_counter(d(TODAY), d(START)), 62); // matches the user's hand-numbered "Day 62"
    }
}
