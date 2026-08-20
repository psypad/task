//! Command-level integration tests (tech spec §10): full daily loop against a
//! real (in-memory) SQLite DB, month summaries, stats, goals, export roundtrip.

use chrono::{NaiveDate, NaiveDateTime};
use streak_core::db;
use streak_core::models::{DayLevel, JournalField, TaskState};
use streak_core::ops::{calendar, day, export, goals, settings, tasks};

fn d(s: &str) -> NaiveDate {
    NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap()
}

fn dt(s: &str) -> NaiveDateTime {
    NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M:%S").unwrap()
}

const TODAY: &str = "2026-07-24";

fn setup() -> rusqlite::Connection {
    let conn = db::open_in_memory().unwrap();
    settings::set_setting(&conn, settings::KEY_TRACKING_START, "2026-05-24").unwrap();
    conn
}

#[test]
fn full_daily_loop() {
    let conn = setup();
    let today = d(TODAY);

    // plan the day
    let t1 = tasks::create_task(&conn, today, "Morning block", "", Some("06:00"), Some("08:00"))
        .unwrap();
    let t2 = tasks::create_task(&conn, today, "DSA — graphs", "leetcode", Some("08:00"), Some("09:00"))
        .unwrap();
    let t3 = tasks::create_task(&conn, today, "Embedded project", "", None, None).unwrap();

    // work
    tasks::set_task_state(&conn, t1.id, TaskState::Done).unwrap();
    tasks::set_task_state(&conn, t2.id, TaskState::Done).unwrap();
    tasks::set_task_state(&conn, t3.id, TaskState::Cancelled).unwrap();

    // journal
    day::update_journal(&conn, today, JournalField::Success, "graphs clicked").unwrap();
    day::update_journal(&conn, today, JournalField::Todo, "finish linked lists").unwrap();

    // before completing: today is open, never red
    let detail = day::get_day(&conn, today, today).unwrap();
    assert_eq!(detail.level, DayLevel::TodayOpen);
    assert_eq!(detail.day_number, 62);
    assert_eq!(detail.tasks.len(), 3);

    // complete: 2 done / 0 pending (cancelled excluded) → Green4
    day::complete_day(&conn, today, dt("2026-07-24 22:41:00")).unwrap();
    let detail = day::get_day(&conn, today, today).unwrap();
    assert!(detail.completed);
    assert_eq!(detail.completed_at.as_deref(), Some("2026-07-24 22:41:00"));
    assert_eq!(detail.level, DayLevel::Green4);

    // tomorrow sees today's todo as read-only carryover
    let tomorrow = d("2026-07-25");
    let next = day::get_day(&conn, tomorrow, today).unwrap();
    assert_eq!(next.carryover_todo, "finish linked lists");
    assert_eq!(next.level, DayLevel::Future);

    // reopen flips back
    day::reopen_day(&conn, today).unwrap();
    let detail = day::get_day(&conn, today, today).unwrap();
    assert!(!detail.completed);
    assert_eq!(detail.level, DayLevel::TodayOpen);
}

#[test]
fn complete_day_rejects_future() {
    let conn = setup();
    let err = day::complete_day(&conn, d("2026-07-25"), dt("2026-07-24 12:00:00")).unwrap_err();
    assert!(err.to_string().contains("future"));
}

#[test]
fn task_validation() {
    let conn = setup();
    let today = d(TODAY);
    assert!(tasks::create_task(&conn, today, "   ", "", None, None).is_err());
    assert!(tasks::create_task(&conn, today, "x", "", Some("9:00"), None).is_err()); // not HH:MM
    assert!(tasks::create_task(&conn, today, "x", "", Some("10:00"), Some("09:00")).is_err());
    assert!(tasks::create_task(&conn, today, "x", "", Some("25:00"), None).is_err());
    // 24:00 allowed as end-of-day; equal times rejected
    assert!(tasks::create_task(&conn, today, "x", "", Some("23:00"), Some("24:00")).is_ok());
    assert!(tasks::create_task(&conn, today, "x", "", Some("10:00"), Some("10:00")).is_err());
    // untimed is fine
    assert!(tasks::create_task(&conn, today, "x", "", None, None).is_ok());
}

#[test]
fn reorder_and_delete_tasks() {
    let conn = setup();
    let today = d(TODAY);
    let a = tasks::create_task(&conn, today, "a", "", None, None).unwrap();
    let b = tasks::create_task(&conn, today, "b", "", None, None).unwrap();
    let c = tasks::create_task(&conn, today, "c", "", None, None).unwrap();

    tasks::reorder_tasks(&conn, today, &[c.id, a.id, b.id]).unwrap();
    let list = tasks::tasks_for_day(&conn, today).unwrap();
    let titles: Vec<&str> = list.iter().map(|t| t.title.as_str()).collect();
    assert_eq!(titles, vec!["c", "a", "b"]);

    tasks::delete_task(&conn, b.id).unwrap();
    assert_eq!(tasks::tasks_for_day(&conn, today).unwrap().len(), 2);
    assert!(tasks::delete_task(&conn, b.id).is_err()); // already gone
}

#[test]
fn copy_tasks_carries_checklist_forward() {
    let conn = setup();
    let from = d("2026-07-23");
    let to = d("2026-07-24");

    let a = tasks::create_task(&conn, from, "Morning block", "dr, ex", Some("06:00"), Some("08:00"))
        .unwrap();
    tasks::create_task(&conn, from, "DSA", "", None, None).unwrap();
    let c = tasks::create_task(&conn, from, "C++ course", "", Some("13:00"), Some("15:00")).unwrap();
    tasks::set_task_state(&conn, a.id, TaskState::Done).unwrap();
    tasks::set_task_state(&conn, c.id, TaskState::Cancelled).unwrap();

    // target already has a task — copies must append after it
    tasks::create_task(&conn, to, "existing", "", None, None).unwrap();

    let copied = tasks::copy_tasks(&conn, from, to).unwrap();
    assert_eq!(copied.len(), 2, "cancelled tasks are not carried forward");
    assert!(copied.iter().all(|t| t.state == TaskState::Pending && t.day_date == to));

    let list = tasks::tasks_for_day(&conn, to).unwrap();
    let titles: Vec<&str> = list.iter().map(|t| t.title.as_str()).collect();
    assert_eq!(titles, vec!["existing", "Morning block", "DSA"]);
    assert_eq!(list[1].start_time.as_deref(), Some("06:00")); // times preserved
    assert_eq!(list[1].description, "dr, ex");

    // source day untouched
    assert_eq!(tasks::tasks_for_day(&conn, from).unwrap().len(), 3);

    // same-day copy rejected; empty source is a no-op
    assert!(tasks::copy_tasks(&conn, from, from).is_err());
    assert!(tasks::copy_tasks(&conn, d("2026-07-01"), to).unwrap().is_empty());
}

#[test]
fn month_summary_reflects_day_states() {
    let conn = setup();
    let today = d(TODAY);

    // Jul 20: completed with 1/2 done → Green2
    let jul20 = d("2026-07-20");
    let t = tasks::create_task(&conn, jul20, "one", "", None, None).unwrap();
    tasks::create_task(&conn, jul20, "two", "", None, None).unwrap();
    tasks::set_task_state(&conn, t.id, TaskState::Done).unwrap();
    day::complete_day(&conn, jul20, dt("2026-07-20 22:00:00")).unwrap();

    // Jul 21: completed, nothing done → Grey
    day::complete_day(&conn, jul21(), dt("2026-07-21 22:00:00")).unwrap();

    let month = calendar::get_month(&conn, 2026, 7, today).unwrap();
    assert_eq!(month.len(), 31);
    let by_date = |s: &str| month.iter().find(|x| x.date == d(s)).unwrap();

    assert_eq!(by_date("2026-07-20").level, DayLevel::Green2);
    assert_eq!(by_date("2026-07-21").level, DayLevel::Grey);
    assert_eq!(by_date("2026-07-22").level, DayLevel::Missed); // no row at all → missed
    assert_eq!(by_date("2026-07-24").level, DayLevel::TodayOpen);
    assert_eq!(by_date("2026-07-25").level, DayLevel::Future);
    assert_eq!(by_date("2026-07-20").done, 1);
    assert_eq!(by_date("2026-07-20").pending, 1);

    let year = calendar::get_year(&conn, 2026, today).unwrap();
    assert_eq!(year.len(), 365);
    // May 23 (day before tracking start) is neutral
    assert_eq!(
        year.iter().find(|x| x.date == d("2026-05-23")).unwrap().level,
        DayLevel::PreTracking
    );
}

fn jul21() -> NaiveDate {
    d("2026-07-21")
}

#[test]
fn stats_streaks_and_day_counter() {
    let conn = setup();
    let today = d(TODAY);
    for date in ["2026-07-21", "2026-07-22", "2026-07-23"] {
        day::complete_day(&conn, d(date), dt(&format!("{date} 22:00:00"))).unwrap();
    }
    let stats = calendar::get_stats(&conn, today).unwrap();
    assert_eq!(stats.current_streak, 3); // today open → anchored at yesterday
    assert_eq!(stats.best_streak, 3);
    assert_eq!(stats.day_counter, 62);
    assert!(stats.month_completion_pct > 0);
}

#[test]
fn goals_tree_and_validation() {
    let conn = setup();
    let coding = goals::create_goal(&conn, None, "Coding", "", None).unwrap();
    let rust = goals::create_goal(&conn, Some(coding.id), "Rust", "", Some(d("2026-10-01")))
        .unwrap();
    goals::create_goal(&conn, Some(coding.id), "C", "", None).unwrap();

    // two levels of nesting rejected
    assert!(goals::create_goal(&conn, Some(rust.id), "too deep", "", None).is_err());

    let tree = goals::list_goals(&conn).unwrap();
    assert_eq!(tree.len(), 1);
    assert_eq!(tree[0].children.len(), 2);
    assert_eq!(tree[0].children[0].title, "Rust");

    goals::set_goal_status(&conn, rust.id, streak_core::models::GoalStatus::Done).unwrap();
    let tree = goals::list_goals(&conn).unwrap();
    assert_eq!(tree[0].children[0].status, streak_core::models::GoalStatus::Done);

    // a goal with children cannot be re-nested
    let other = goals::create_goal(&conn, None, "Other", "", None).unwrap();
    assert!(goals::move_goal(&conn, coding.id, Some(other.id)).is_err());
    // but a leaf can
    goals::move_goal(&conn, rust.id, Some(other.id)).unwrap();
    let tree = goals::list_goals(&conn).unwrap();
    let other_node = tree.iter().find(|g| g.id == other.id).unwrap();
    assert_eq!(other_node.children.len(), 1);

    // cascade delete
    goals::delete_goal(&conn, coding.id).unwrap();
    let tree = goals::list_goals(&conn).unwrap();
    assert!(tree.iter().all(|g| g.id != coding.id));
}

#[test]
fn export_import_roundtrip() {
    let conn = setup();
    let today = d(TODAY);
    let t = tasks::create_task(&conn, today, "task", "desc", Some("09:00"), Some("10:30")).unwrap();
    tasks::set_task_state(&conn, t.id, TaskState::Done).unwrap();
    day::update_journal(&conn, today, JournalField::Success, "note").unwrap();
    day::complete_day(&conn, today, dt("2026-07-24 22:00:00")).unwrap();
    let g = goals::create_goal(&conn, None, "Goal", "", Some(d("2026-12-01"))).unwrap();
    goals::create_goal(&conn, Some(g.id), "Sub", "", None).unwrap();
    settings::set_setting(&conn, settings::KEY_PINNED_NOTE, "samay simit hai").unwrap();

    let json = export::export_json(&conn).unwrap();

    let fresh = db::open_in_memory().unwrap();
    export::import_json(&fresh, &json).unwrap();
    let json2 = export::export_json(&fresh).unwrap();
    assert_eq!(json, json2, "export → import → export must be byte-identical");

    // restored data behaves
    let detail = day::get_day(&fresh, today, today).unwrap();
    assert!(detail.completed);
    assert_eq!(detail.tasks.len(), 1);
    assert_eq!(detail.success_note, "note");
    let tree = goals::list_goals(&fresh).unwrap();
    assert_eq!(tree[0].children.len(), 1);

    // new inserts after import don't collide with restored ids
    let nt = tasks::create_task(&fresh, today, "new", "", None, None).unwrap();
    assert!(nt.id > t.id);
}

#[test]
fn settings_validation() {
    let conn = db::open_in_memory().unwrap();
    let s = settings::get_settings(&conn).unwrap();
    assert!(s.tracking_start_date.is_none());
    assert_eq!(s.week_start, "mon");

    assert!(settings::set_setting(&conn, "week_start", "tue").is_err());
    assert!(settings::set_setting(&conn, "tracking_start_date", "not-a-date").is_err());
    assert!(settings::set_setting(&conn, "bogus_key", "x").is_err());

    settings::set_setting(&conn, "week_start", "sun").unwrap();
    settings::set_setting(&conn, "tracking_start_date", "2026-05-24").unwrap();
    let s = settings::get_settings(&conn).unwrap();
    assert_eq!(s.week_start, "sun");
    assert_eq!(s.tracking_start_date, Some(d("2026-05-24")));
}

#[test]
fn pre_setup_calendar_is_all_neutral_or_open() {
    // before first-run setup there is no tracking start: history must not be red
    let conn = db::open_in_memory().unwrap();
    let today = d(TODAY);
    let month = calendar::get_month(&conn, 2026, 7, today).unwrap();
    for s in &month {
        match s.date.cmp(&today) {
            std::cmp::Ordering::Less => assert_eq!(s.level, DayLevel::PreTracking),
            std::cmp::Ordering::Equal => assert_eq!(s.level, DayLevel::TodayOpen),
            std::cmp::Ordering::Greater => assert_eq!(s.level, DayLevel::Future),
        }
    }
}
