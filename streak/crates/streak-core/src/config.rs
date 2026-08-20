//! App config lives *outside* the DB (chicken-and-egg: the DB path can't live in
//! the DB — tech spec §2). A tiny JSON file in the OS config dir points at it.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::Result;

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct AppConfig {
    pub db_path: PathBuf,
}

fn config_file(config_dir: &Path) -> PathBuf {
    config_dir.join("config.json")
}

/// Load config.json, creating it with `default_db_path` on first run.
pub fn load(config_dir: &Path, default_db_path: PathBuf) -> Result<AppConfig> {
    let file = config_file(config_dir);
    if file.exists() {
        let raw = std::fs::read_to_string(&file)?;
        Ok(serde_json::from_str(&raw)?)
    } else {
        let cfg = AppConfig { db_path: default_db_path };
        save(config_dir, &cfg)?;
        Ok(cfg)
    }
}

pub fn save(config_dir: &Path, cfg: &AppConfig) -> Result<()> {
    std::fs::create_dir_all(config_dir)?;
    std::fs::write(config_file(config_dir), serde_json::to_string_pretty(cfg)?)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_then_reloads() {
        let dir = std::env::temp_dir().join(format!("streak-cfg-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let cfg = load(&dir, PathBuf::from("/data/streak.db")).unwrap();
        assert_eq!(cfg.db_path, PathBuf::from("/data/streak.db"));
        // second load reads the file, not the default
        let cfg2 = load(&dir, PathBuf::from("/other.db")).unwrap();
        assert_eq!(cfg2.db_path, PathBuf::from("/data/streak.db"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
