use std::collections::HashMap;

use chrono::NaiveDate;
use rusqlite::{Connection, OptionalExtension, params};

use crate::error::validation;
use crate::models::{Goal, GoalStatus, date_from_sql, date_to_sql};
use crate::{AppError, Result};

fn collect_goals(conn: &Connection, sql: &str) -> Result<Vec<Goal>> {
    let mut stmt = conn.prepare(sql)?;
    let mut rows = stmt.query([])?;
    let mut out = Vec::new();
    while let Some(r) = rows.next()? {
        out.push(Goal {
            id: r.get(0)?,
            parent_id: r.get(1)?,
            title: r.get(2)?,
            description: r.get(3)?,
            target_date: r.get::<_, Option<String>>(4)?.map(|s| date_from_sql(&s)).transpose()?,
            status: GoalStatus::parse(&r.get::<_, String>(5)?)?,
            sort_order: r.get(6)?,
            children: Vec::new(),
        });
    }
    Ok(out)
}

/// Full goal tree, one level deep, ordered by sort_order at each level.
pub fn list_goals(conn: &Connection) -> Result<Vec<Goal>> {
    let flat = collect_goals(
        conn,
        "SELECT id, parent_id, title, description, target_date, status, sort_order
         FROM goals ORDER BY sort_order, id",
    )?;
    let mut children: HashMap<i64, Vec<Goal>> = HashMap::new();
    let mut roots: Vec<Goal> = Vec::new();
    for g in flat {
        match g.parent_id {
            Some(pid) => children.entry(pid).or_default().push(g),
            None => roots.push(g),
        }
    }
    for root in &mut roots {
        root.children = children.remove(&root.id).unwrap_or_default();
    }
    Ok(roots)
}

fn get_goal_row(conn: &Connection, id: i64) -> Result<(Option<i64>, bool)> {
    // (parent_id, has_children)
    let parent: Option<Option<i64>> = conn
        .query_row("SELECT parent_id FROM goals WHERE id = ?1", params![id], |r| r.get(0))
        .optional()?;
    let parent = parent.ok_or_else(|| AppError::NotFound(format!("goal {id}")))?;
    let has_children: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM goals WHERE parent_id = ?1)",
        params![id],
        |r| r.get(0),
    )?;
    Ok((parent, has_children))
}

/// Parent must exist and itself be a root — one level of nesting only (spec §3).
fn assert_valid_parent(conn: &Connection, parent_id: i64) -> Result<()> {
    let (grandparent, _) = get_goal_row(conn, parent_id)
        .map_err(|_| validation(format!("parent goal {parent_id} does not exist")))?;
    if grandparent.is_some() {
        return Err(validation("goals can only be nested one level deep"));
    }
    Ok(())
}

pub fn create_goal(
    conn: &Connection,
    parent_id: Option<i64>,
    title: &str,
    description: &str,
    target_date: Option<NaiveDate>,
) -> Result<Goal> {
    let title = title.trim();
    if title.is_empty() {
        return Err(validation("goal title cannot be empty"));
    }
    if let Some(pid) = parent_id {
        assert_valid_parent(conn, pid)?;
    }
    let next_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order) + 1, 0) FROM goals WHERE parent_id IS ?1",
        params![parent_id],
        |r| r.get(0),
    )?;
    conn.execute(
        "INSERT INTO goals(parent_id, title, description, target_date, sort_order)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![parent_id, title, description, target_date.map(date_to_sql), next_order],
    )?;
    let id = conn.last_insert_rowid();
    let mut goals = collect_goals(
        conn,
        &format!(
            "SELECT id, parent_id, title, description, target_date, status, sort_order
             FROM goals WHERE id = {id}"
        ),
    )?;
    goals.pop().ok_or_else(|| AppError::NotFound(format!("goal {id}")))
}

pub fn update_goal(
    conn: &Connection,
    id: i64,
    title: &str,
    description: &str,
    target_date: Option<NaiveDate>,
) -> Result<()> {
    let title = title.trim();
    if title.is_empty() {
        return Err(validation("goal title cannot be empty"));
    }
    let changed = conn.execute(
        "UPDATE goals SET title = ?2, description = ?3, target_date = ?4 WHERE id = ?1",
        params![id, title, description, target_date.map(date_to_sql)],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("goal {id}")));
    }
    Ok(())
}

pub fn set_goal_status(conn: &Connection, id: i64, status: GoalStatus) -> Result<()> {
    let changed = conn
        .execute("UPDATE goals SET status = ?2 WHERE id = ?1", params![id, status.as_str()])?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("goal {id}")));
    }
    Ok(())
}

/// Re-nest one level: target parent must be a root, and a goal that has
/// children cannot become a child itself.
pub fn move_goal(conn: &Connection, id: i64, new_parent: Option<i64>) -> Result<()> {
    let (_, has_children) = get_goal_row(conn, id)?;
    if let Some(pid) = new_parent {
        if pid == id {
            return Err(validation("a goal cannot be its own parent"));
        }
        if has_children {
            return Err(validation("a goal with sub-goals cannot become a sub-goal"));
        }
        assert_valid_parent(conn, pid)?;
    }
    let next_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order) + 1, 0) FROM goals WHERE parent_id IS ?1",
        params![new_parent],
        |r| r.get(0),
    )?;
    conn.execute(
        "UPDATE goals SET parent_id = ?2, sort_order = ?3 WHERE id = ?1",
        params![id, new_parent, next_order],
    )?;
    Ok(())
}

/// Reorder the siblings under one parent (None = the root level).
pub fn reorder_goals(conn: &Connection, parent_id: Option<i64>, ordered_ids: &[i64]) -> Result<()> {
    let tx = conn.unchecked_transaction()?;
    for (i, id) in ordered_ids.iter().enumerate() {
        tx.execute(
            "UPDATE goals SET sort_order = ?3 WHERE id = ?1 AND parent_id IS ?2",
            params![id, parent_id, i64::try_from(i).expect("sane list size")],
        )?;
    }
    tx.commit()?;
    Ok(())
}

/// Deletes children too (FK cascade — requires foreign_keys=ON, set in db::open).
pub fn delete_goal(conn: &Connection, id: i64) -> Result<()> {
    let changed = conn.execute("DELETE FROM goals WHERE id = ?1", params![id])?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("goal {id}")));
    }
    Ok(())
}
