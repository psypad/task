//! Streak core: all business logic behind the Tauri IPC surface.
//!
//! Everything here is a pure function over `&rusqlite::Connection` plus an explicit
//! `today: NaiveDate`, so the entire backend is testable without a Tauri shell
//! (which needs webkit2gtk to compile on Linux — see defects.md DEF-1).

pub mod config;
pub mod db;
pub mod error;
pub mod heatmap;
pub mod models;
pub mod ops;

pub use error::{AppError, Result};
