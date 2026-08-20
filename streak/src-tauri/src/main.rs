//! Thin Tauri shell: every command is a lock + delegate to `streak-core`.
//! No business logic lives here (see documentation.md AD-1).
//!
//! All commands use `rename_all = "snake_case"` so the JS side passes the same
//! snake_case argument names the browser mock uses (frontend/mock parity).

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
// #[tauri::command] fns must take State and IPC args by value; the pedantic
// pass-by-value lint fires on every command and has no actionable fix here.
#![allow(clippy::needless_pass_by_value)]

use std::path::PathBuf;
use std::sync::Mutex;

use chrono::{Local, NaiveDate, NaiveDateTime};
use rusqlite::Connection;
use streak_core::models::{
    DayDetail, DaySummary, Goal, GoalStatus, JournalField, Settings, Stats, Task, TaskState,
};
use streak_core::{AppError, config, db, ops};
use tauri::{Manager, State};

struct AppState {
    db: Mutex<Connection>,
    config_dir: PathBuf,
}

type CmdResult<T> = Result<T, AppError>;

fn today() -> NaiveDate {
    Local::now().date_naive()
}

fn now() -> NaiveDateTime {
    Local::now().naive_local()
}

fn lock<'a>(state: &'a State<'_, AppState>) -> std::sync::MutexGuard<'a, Connection> {
    state.db.lock().expect("db mutex poisoned")
}

// ---- calendar ----

#[tauri::command(rename_all = "snake_case")]
fn get_month(state: State<AppState>, year: i32, month: u32) -> CmdResult<Vec<DaySummary>> {
    ops::calendar::get_month(&lock(&state), year, month, today())
}

#[tauri::command(rename_all = "snake_case")]
fn get_year(state: State<AppState>, year: i32) -> CmdResult<Vec<DaySummary>> {
    ops::calendar::get_year(&lock(&state), year, today())
}

#[tauri::command(rename_all = "snake_case")]
fn get_stats(state: State<AppState>) -> CmdResult<Stats> {
    ops::calendar::get_stats(&lock(&state), today())
}

// ---- day ----

#[tauri::command(rename_all = "snake_case")]
fn get_day(state: State<AppState>, date: NaiveDate) -> CmdResult<DayDetail> {
    ops::day::get_day(&lock(&state), date, today())
}

#[tauri::command(rename_all = "snake_case")]
fn complete_day(state: State<AppState>, date: NaiveDate) -> CmdResult<()> {
    ops::day::complete_day(&lock(&state), date, now())
}

#[tauri::command(rename_all = "snake_case")]
fn reopen_day(state: State<AppState>, date: NaiveDate) -> CmdResult<()> {
    ops::day::reopen_day(&lock(&state), date)
}

#[tauri::command(rename_all = "snake_case")]
fn update_journal(
    state: State<AppState>,
    date: NaiveDate,
    field: JournalField,
    text: String,
) -> CmdResult<()> {
    ops::day::update_journal(&lock(&state), date, field, &text)
}

// ---- tasks ----

#[tauri::command(rename_all = "snake_case")]
fn create_task(
    state: State<AppState>,
    date: NaiveDate,
    title: String,
    description: String,
    start_time: Option<String>,
    end_time: Option<String>,
) -> CmdResult<Task> {
    ops::tasks::create_task(
        &lock(&state),
        date,
        &title,
        &description,
        start_time.as_deref(),
        end_time.as_deref(),
    )
}

#[tauri::command(rename_all = "snake_case")]
fn update_task(
    state: State<AppState>,
    id: i64,
    title: String,
    description: String,
    start_time: Option<String>,
    end_time: Option<String>,
) -> CmdResult<Task> {
    ops::tasks::update_task(
        &lock(&state),
        id,
        &title,
        &description,
        start_time.as_deref(),
        end_time.as_deref(),
    )
}

#[tauri::command(rename_all = "snake_case")]
fn set_task_state(state: State<AppState>, id: i64, task_state: TaskState) -> CmdResult<()> {
    ops::tasks::set_task_state(&lock(&state), id, task_state)
}

#[tauri::command(rename_all = "snake_case")]
fn reorder_tasks(state: State<AppState>, date: NaiveDate, ordered_ids: Vec<i64>) -> CmdResult<()> {
    ops::tasks::reorder_tasks(&lock(&state), date, &ordered_ids)
}

#[tauri::command(rename_all = "snake_case")]
fn delete_task(state: State<AppState>, id: i64) -> CmdResult<()> {
    ops::tasks::delete_task(&lock(&state), id)
}

#[tauri::command(rename_all = "snake_case")]
fn copy_tasks(state: State<AppState>, from: NaiveDate, to: NaiveDate) -> CmdResult<Vec<Task>> {
    ops::tasks::copy_tasks(&lock(&state), from, to)
}

// ---- goals ----

#[tauri::command(rename_all = "snake_case")]
fn list_goals(state: State<AppState>) -> CmdResult<Vec<Goal>> {
    ops::goals::list_goals(&lock(&state))
}

#[tauri::command(rename_all = "snake_case")]
fn create_goal(
    state: State<AppState>,
    parent_id: Option<i64>,
    title: String,
    description: String,
    target_date: Option<NaiveDate>,
) -> CmdResult<Goal> {
    ops::goals::create_goal(&lock(&state), parent_id, &title, &description, target_date)
}

#[tauri::command(rename_all = "snake_case")]
fn update_goal(
    state: State<AppState>,
    id: i64,
    title: String,
    description: String,
    target_date: Option<NaiveDate>,
) -> CmdResult<()> {
    ops::goals::update_goal(&lock(&state), id, &title, &description, target_date)
}

#[tauri::command(rename_all = "snake_case")]
fn set_goal_status(state: State<AppState>, id: i64, status: GoalStatus) -> CmdResult<()> {
    ops::goals::set_goal_status(&lock(&state), id, status)
}

#[tauri::command(rename_all = "snake_case")]
fn move_goal(state: State<AppState>, id: i64, new_parent: Option<i64>) -> CmdResult<()> {
    ops::goals::move_goal(&lock(&state), id, new_parent)
}

#[tauri::command(rename_all = "snake_case")]
fn reorder_goals(
    state: State<AppState>,
    parent_id: Option<i64>,
    ordered_ids: Vec<i64>,
) -> CmdResult<()> {
    ops::goals::reorder_goals(&lock(&state), parent_id, &ordered_ids)
}

#[tauri::command(rename_all = "snake_case")]
fn delete_goal(state: State<AppState>, id: i64) -> CmdResult<()> {
    ops::goals::delete_goal(&lock(&state), id)
}

// ---- settings & data ----

#[tauri::command(rename_all = "snake_case")]
fn get_settings(state: State<AppState>) -> CmdResult<Settings> {
    let cfg = config::load(&state.config_dir, default_db_path(&state.config_dir))?;
    let mut settings = ops::settings::get_settings(&lock(&state))?;
    settings.db_path = Some(cfg.db_path.display().to_string());
    Ok(settings)
}

#[tauri::command(rename_all = "snake_case")]
fn set_setting(state: State<AppState>, key: String, value: String) -> CmdResult<()> {
    ops::settings::set_setting(&lock(&state), &key, &value)
}

#[tauri::command(rename_all = "snake_case")]
fn set_db_path(state: State<AppState>, new_path: String, move_file: bool) -> CmdResult<()> {
    let new_path = PathBuf::from(new_path);
    let cfg = config::load(&state.config_dir, default_db_path(&state.config_dir))?;

    // Hold the lock for the whole swap so no command touches either file mid-move.
    let mut guard = lock(&state);
    if move_file && cfg.db_path != new_path && cfg.db_path.exists() {
        if let Some(dir) = new_path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        std::fs::copy(&cfg.db_path, &new_path)?;
    }
    let new_conn = db::open(&new_path)?;
    *guard = new_conn; // drops (cleanly closes) the old connection
    config::save(&state.config_dir, &config::AppConfig { db_path: new_path })?;
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
fn export_json(state: State<AppState>, path: String) -> CmdResult<()> {
    let json = ops::export::export_json(&lock(&state))?;
    std::fs::write(path, json)?;
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
fn import_json(state: State<AppState>, path: String) -> CmdResult<()> {
    let json = std::fs::read_to_string(path)?;
    ops::export::import_json(&lock(&state), &json)
}

fn default_db_path(config_dir: &std::path::Path) -> PathBuf {
    // app_data_dir would be more precise, but keeping data next to config.json
    // is simpler and equally portable; the Settings screen can move it anyway.
    config_dir.join("streak.db")
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let config_dir = app.path().app_config_dir()?;
            let cfg = config::load(&config_dir, default_db_path(&config_dir))?;
            let conn = db::open(&cfg.db_path)?;
            app.manage(AppState { db: Mutex::new(conn), config_dir });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_month,
            get_year,
            get_stats,
            get_day,
            complete_day,
            reopen_day,
            update_journal,
            create_task,
            update_task,
            set_task_state,
            reorder_tasks,
            delete_task,
            copy_tasks,
            list_goals,
            create_goal,
            update_goal,
            set_goal_status,
            move_goal,
            reorder_goals,
            delete_goal,
            get_settings,
            set_setting,
            set_db_path,
            export_json,
            import_json
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
