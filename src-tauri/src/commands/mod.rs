//! Tauri command layer for the desktop UI.
//! Meaning: validates command inputs and runs the local goal/project/task,
//! schedule/session, planning-horizon and calendar operations.
//! Helper map: connection locks AppState's DB; now/new_id create timestamps and
//! IDs; date_time/parse_timestamp/local_date_start_utc handle date conversions;
//! read_goal/read_project/read_task map SQLite rows; get_session_by_id_from_connection
//! and get_active_session_from_connection reload timer state; TASK_SELECT defines
//! the canonical task/project/goal join used by task queries.
//! Command map: get_app_info reads app metadata; list_goals/save_goal/delete_goal,
//! list_projects/save_project/delete_project and list_tasks/save_task/set_task_status/
//! delete_task manage entities; get_schedule_settings/save_schedule_settings and
//! generate_daily_plan manage daily allocation; get_active_session/list_recent_sessions/
//! start_task_session/set_task_session_state manage timers; get_dashboard_stats
//! builds overview counts; list_planner_entries/save_planner_entry/delete_planner_entry
//! manage horizon membership; get_calendar_month_summary returns month aggregates;
//! get_day_analytics returns selected-day detail.
//! Connected files: commands are registered in src-tauri/src/lib.rs and invoked
//! by src/lib/api.ts. They use models/mod.rs, db/mod.rs and scheduler.rs; AppState
//! is defined in src-tauri/src/lib.rs.

use crate::{models::*, AppState};
use chrono::{DateTime, Duration, Local, NaiveDate, NaiveTime, TimeZone, Timelike, Utc};
use rusqlite::{params, Connection, OptionalExtension, Row};
use tauri::State;
use uuid::Uuid;

#[derive(Debug, serde::Serialize)]
pub struct AppInfo {
    name: &'static str,
    version: &'static str,
    database_path: String,
    storage: &'static str,
}

fn connection<'a>(state: &'a State<'_, AppState>) -> Result<std::sync::MutexGuard<'a, Connection>, String> {
    state.db.lock().map_err(|_| "The local database lock is unavailable.".to_string())
}

fn now() -> String {
    Utc::now().to_rfc3339()
}

fn new_id() -> String {
    Uuid::new_v4().to_string()
}

fn date_time(date: &str, time: &str) -> Result<chrono::NaiveDateTime, String> {
    let day = NaiveDate::parse_from_str(date, "%Y-%m-%d")
        .map_err(|_| "Date must use YYYY-MM-DD format.".to_string())?;
    let clock = NaiveTime::parse_from_str(time, "%H:%M")
        .map_err(|_| "Time must use HH:MM format.".to_string())?;
    Ok(day.and_time(clock))
}

fn parse_timestamp(value: &str) -> Result<DateTime<Utc>, String> {
    DateTime::parse_from_rfc3339(value)
        .map(|parsed| parsed.with_timezone(&Utc))
        .map_err(|_| "Stored session timestamp is invalid.".to_string())
}

/// Converts the start of a local calendar date to UTC for indexed timestamp ranges.
fn local_date_start_utc(day: NaiveDate) -> Result<DateTime<Utc>, String> {
    let midnight = day.and_hms_opt(0, 0, 0).ok_or_else(|| "Invalid local date boundary.".to_string())?;
    let local = Local.from_local_datetime(&midnight).single()
        .or_else(|| Local.from_local_datetime(&midnight).earliest())
        .ok_or_else(|| "Could not resolve local date boundary.".to_string())?;
    Ok(local.with_timezone(&Utc))
}

fn read_goal(row: &Row<'_>) -> rusqlite::Result<Goal> {
    Ok(Goal {
        id: row.get(0)?, title: row.get(1)?, description: row.get(2)?, category: row.get(3)?,
        status: row.get(4)?, target_date: row.get(5)?, progress_mode: row.get(6)?,
        progress_percent: row.get(7)?, total_tasks: row.get(8)?, completed_tasks: row.get(9)?,
        created_at: row.get(10)?, updated_at: row.get(11)?,
    })
}

fn read_project(row: &Row<'_>) -> rusqlite::Result<Project> {
    Ok(Project {
        id: row.get(0)?, goal_id: row.get(1)?, goal_title: row.get(2)?, name: row.get(3)?,
        description: row.get(4)?, status: row.get(5)?, target_date: row.get(6)?,
        total_tasks: row.get(7)?, completed_tasks: row.get(8)?, created_at: row.get(9)?, updated_at: row.get(10)?,
    })
}

fn read_task(row: &Row<'_>) -> rusqlite::Result<Task> {
    Ok(Task {
        id: row.get(0)?, project_id: row.get(1)?, project_title: row.get(2)?, goal_id: row.get(3)?,
        goal_title: row.get(4)?, title: row.get(5)?, description: row.get(6)?, category: row.get(7)?,
        priority: row.get(8)?, estimated_minutes: row.get(9)?, planned_minutes: row.get(10)?,
        due_date: row.get(11)?, completion_criteria: row.get(12)?, status: row.get(13)?,
        scheduled_date: row.get(14)?, scheduled_start: row.get(15)?, scheduled_end: row.get(16)?,
        is_locked: row.get::<_, i64>(17)? != 0, completed_at: row.get(18)?, created_at: row.get(19)?, updated_at: row.get(20)?,
    })
}

const TASK_SELECT: &str = "SELECT t.id, t.project_id, p.name, COALESCE(t.goal_id, p.goal_id), g.title, t.title, t.description,
    t.category, t.priority, t.estimated_minutes, t.planned_minutes, t.due_date, t.completion_criteria,
    t.status, t.scheduled_date, t.scheduled_start, t.scheduled_end, t.is_locked, t.completed_at,
    t.created_at, t.updated_at
    FROM tasks t LEFT JOIN projects p ON p.id = t.project_id LEFT JOIN goals g ON g.id = COALESCE(t.goal_id, p.goal_id)";

fn get_session_by_id_from_connection(conn: &Connection, session_id: &str) -> Result<Option<TaskSession>, String> {
    let record = conn.query_row(
        "SELECT s.id, s.task_id, t.title, s.started_at, s.ended_at, s.status, s.elapsed_seconds, s.last_resumed_at
         FROM task_sessions s JOIN tasks t ON t.id = s.task_id
         WHERE s.id = ?1",
        params![session_id],
        |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?, row.get::<_, String>(2)?,
            row.get::<_, String>(3)?, row.get::<_, Option<String>>(4)?, row.get::<_, String>(5)?,
            row.get::<_, i64>(6)?, row.get::<_, Option<String>>(7)?)),
    ).optional().map_err(|error| error.to_string())?;

    let Some((id, task_id, task_title, started_at, ended_at, status, stored_elapsed, last_resumed_at)) = record else {
        return Ok(None);
    };
    let mut elapsed_seconds = stored_elapsed;
    if status == "active" {
        if let Some(resumed_at) = last_resumed_at.as_deref() {
            elapsed_seconds += (Utc::now() - parse_timestamp(resumed_at)?).num_seconds().max(0);
        }
    }
    Ok(Some(TaskSession { id, task_id, task_title, started_at, ended_at, status, elapsed_seconds, last_resumed_at }))
}

fn get_active_session_from_connection(conn: &Connection) -> Result<Option<TaskSession>, String> {
    let id: Option<String> = conn.query_row(
        "SELECT id FROM task_sessions WHERE status IN ('active','paused') ORDER BY created_at DESC LIMIT 1",
        [],
        |row| row.get(0),
    ).optional().map_err(|error| error.to_string())?;
    match id {
        Some(session_id) => get_session_by_id_from_connection(conn, &session_id),
        None => Ok(None),
    }
}

#[tauri::command]
pub fn get_app_info(state: State<'_, AppState>) -> Result<AppInfo, String> {
    let _guard = connection(&state)?;
    Ok(AppInfo { name: "FocusOS", version: env!("CARGO_PKG_VERSION"), database_path: state.database_path.clone(), storage: "local" })
}

#[tauri::command]
pub fn list_goals(state: State<'_, AppState>) -> Result<Vec<Goal>, String> {
    let conn = connection(&state)?;
    let mut statement = conn.prepare(
        "SELECT g.id, g.title, g.description, g.category, g.status, g.target_date, g.progress_mode,
         CASE WHEN g.progress_mode = 'tasks' THEN
            CASE WHEN (SELECT COUNT(*) FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
                       WHERE COALESCE(t.goal_id, p.goal_id) = g.id) = 0 THEN 0
                 ELSE CAST(100.0 * (SELECT COUNT(*) FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
                       WHERE COALESCE(t.goal_id, p.goal_id) = g.id AND t.status = 'completed') /
                       (SELECT COUNT(*) FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
                       WHERE COALESCE(t.goal_id, p.goal_id) = g.id) AS INTEGER) END
         ELSE g.progress_percent END AS calculated_progress,
         (SELECT COUNT(*) FROM tasks t LEFT JOIN projects p ON p.id = t.project_id WHERE COALESCE(t.goal_id, p.goal_id) = g.id),
         (SELECT COUNT(*) FROM tasks t LEFT JOIN projects p ON p.id = t.project_id WHERE COALESCE(t.goal_id, p.goal_id) = g.id AND t.status = 'completed'),
         g.created_at, g.updated_at
         FROM goals g ORDER BY CASE g.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, g.target_date IS NULL, g.target_date ASC, g.created_at DESC"
    ).map_err(|error| error.to_string())?;
    let rows = statement.query_map([], read_goal).map_err(|error| error.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())
}

#[tauri::command]
pub fn save_goal(input: GoalInput, state: State<'_, AppState>) -> Result<Goal, String> {
    let title = input.title.trim();
    if title.is_empty() { return Err("A goal title is required.".to_string()); }
    let id = input.id.unwrap_or_else(new_id);
    let stamp = now();
    let progress = input.progress_percent.clamp(0, 100);
    let progress_mode = if input.progress_mode == "tasks" { "tasks" } else { "manual" };
    let status = if ["active", "paused", "completed", "archived"].contains(&input.status.as_str()) { input.status.as_str() } else { "active" };
    let category = if input.category.trim().is_empty() { "Personal" } else { input.category.trim() };
    let conn = connection(&state)?;
    conn.execute(
        "INSERT INTO goals (id,title,description,category,status,target_date,progress_mode,progress_percent,created_at,updated_at)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?9)
         ON CONFLICT(id) DO UPDATE SET title=excluded.title,description=excluded.description,category=excluded.category,
         status=excluded.status,target_date=excluded.target_date,progress_mode=excluded.progress_mode,
         progress_percent=excluded.progress_percent,updated_at=excluded.updated_at",
        params![id, title, input.description, category, status, input.target_date, progress_mode, progress, stamp],
    ).map_err(|error| error.to_string())?;
    drop(conn);
    list_goals(state)?.into_iter().find(|goal| goal.id == id).ok_or_else(|| "Saved goal could not be reloaded.".to_string())
}

#[tauri::command]
pub fn delete_goal(goal_id: String, state: State<'_, AppState>) -> Result<(), String> {
    let conn = connection(&state)?;
    conn.execute("DELETE FROM goals WHERE id = ?1", params![goal_id]).map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn list_projects(state: State<'_, AppState>) -> Result<Vec<Project>, String> {
    let conn = connection(&state)?;
    let mut statement = conn.prepare(
        "SELECT p.id,p.goal_id,g.title,p.name,p.description,p.status,p.target_date,
         (SELECT COUNT(*) FROM tasks t WHERE t.project_id=p.id),
         (SELECT COUNT(*) FROM tasks t WHERE t.project_id=p.id AND t.status='completed'),p.created_at,p.updated_at
         FROM projects p LEFT JOIN goals g ON g.id=p.goal_id
         ORDER BY CASE p.status WHEN 'active' THEN 0 ELSE 1 END,p.target_date IS NULL,p.target_date ASC,p.created_at DESC"
    ).map_err(|error| error.to_string())?;
    let rows = statement.query_map([], read_project).map_err(|error| error.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())
}

#[tauri::command]
pub fn save_project(input: ProjectInput, state: State<'_, AppState>) -> Result<Project, String> {
    let name = input.name.trim();
    if name.is_empty() { return Err("A project name is required.".to_string()); }
    let id = input.id.unwrap_or_else(new_id);
    let stamp = now();
    let status = if ["active", "paused", "completed", "archived"].contains(&input.status.as_str()) { input.status.as_str() } else { "active" };
    let conn = connection(&state)?;
    conn.execute(
        "INSERT INTO projects (id,goal_id,name,description,status,target_date,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?7)
         ON CONFLICT(id) DO UPDATE SET goal_id=excluded.goal_id,name=excluded.name,description=excluded.description,status=excluded.status,target_date=excluded.target_date,updated_at=excluded.updated_at",
        params![id,input.goal_id,name,input.description,status,input.target_date,stamp],
    ).map_err(|error| error.to_string())?;
    drop(conn);
    list_projects(state)?.into_iter().find(|project| project.id == id).ok_or_else(|| "Saved project could not be reloaded.".to_string())
}

#[tauri::command]
pub fn delete_project(project_id: String, state: State<'_, AppState>) -> Result<(), String> {
    let conn = connection(&state)?;
    conn.execute("DELETE FROM projects WHERE id=?1", params![project_id]).map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn list_tasks(state: State<'_, AppState>) -> Result<Vec<Task>, String> {
    let conn = connection(&state)?;
    let mut statement = conn.prepare(&format!("{TASK_SELECT} ORDER BY CASE t.status WHEN 'in_progress' THEN 0 WHEN 'todo' THEN 1 WHEN 'blocked' THEN 2 ELSE 3 END, CASE t.priority WHEN 'P0' THEN 0 WHEN 'P1' THEN 1 WHEN 'P2' THEN 2 ELSE 3 END, t.due_date IS NULL, t.due_date ASC, t.created_at DESC"))
        .map_err(|error| error.to_string())?;
    let rows = statement.query_map([], read_task).map_err(|error| error.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())
}

#[tauri::command]
pub fn save_task(input: TaskInput, state: State<'_, AppState>) -> Result<Task, String> {
    let title = input.title.trim();
    if title.is_empty() { return Err("A task title is required.".to_string()); }
    let priority = if ["P0", "P1", "P2", "P3"].contains(&input.priority.as_str()) { input.priority.as_str() } else { "P2" };
    let status = if ["todo", "in_progress", "blocked", "completed"].contains(&input.status.as_str()) { input.status.as_str() } else { "todo" };
    let estimated = input.estimated_minutes.clamp(5, 24 * 60);
    let planned = input.planned_minutes.clamp(0, 24 * 60);
    let block_duration = if planned > 0 { planned } else { estimated };
    let scheduled_end = match (&input.scheduled_date, &input.scheduled_start) {
        (Some(day), Some(start)) => {
            let start_dt = date_time(day, start)?;
            let end_dt = start_dt + Duration::minutes(block_duration);
            if end_dt.date() != start_dt.date() {
                return Err("A manually scheduled task must finish on the same day it starts.".to_string());
            }
            Some(end_dt.format("%H:%M").to_string())
        }
        _ => None,
    };
    if input.is_locked && (input.scheduled_date.is_none() || input.scheduled_start.is_none() || block_duration == 0) {
        return Err("A locked task needs a scheduled date, start time and duration.".to_string());
    }
    let id = input.id.unwrap_or_else(new_id);
    let stamp = now();
    let completed_at = if status == "completed" { Some(stamp.clone()) } else { None };
    let conn = connection(&state)?;
    if input.is_locked {
        let day = input.scheduled_date.as_deref().ok_or_else(|| "A locked task needs a scheduled date.".to_string())?;
        let start = input.scheduled_start.as_deref().ok_or_else(|| "A locked task needs a start time.".to_string())?;
        let end = scheduled_end.as_deref().ok_or_else(|| "A locked task needs a planned duration.".to_string())?;
        let overlap_count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM tasks WHERE id<>?1 AND scheduled_date=?2 AND is_locked=1 AND scheduled_start<?3 AND scheduled_end>?4",
            params![id, day, end, start],
            |row| row.get(0),
        ).map_err(|error| error.to_string())?;
        if overlap_count > 0 {
            return Err("This locked time block overlaps another locked task.".to_string());
        }
    }
    conn.execute(
        "INSERT INTO tasks (id,project_id,goal_id,title,description,category,priority,estimated_minutes,planned_minutes,due_date,completion_criteria,status,scheduled_date,scheduled_start,scheduled_end,is_locked,completed_at,created_at,updated_at)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?18)
         ON CONFLICT(id) DO UPDATE SET project_id=excluded.project_id,goal_id=excluded.goal_id,title=excluded.title,description=excluded.description,
         category=excluded.category,priority=excluded.priority,estimated_minutes=excluded.estimated_minutes,planned_minutes=excluded.planned_minutes,
         due_date=excluded.due_date,completion_criteria=excluded.completion_criteria,status=excluded.status,scheduled_date=excluded.scheduled_date,
         scheduled_start=excluded.scheduled_start,scheduled_end=excluded.scheduled_end,is_locked=excluded.is_locked,
         completed_at=CASE WHEN excluded.status='completed' THEN COALESCE(tasks.completed_at,excluded.completed_at) ELSE tasks.completed_at END,
         updated_at=excluded.updated_at",
        params![id,input.project_id,input.goal_id,title,input.description,if input.category.trim().is_empty(){"General"}else{input.category.trim()},priority,estimated,planned,input.due_date,input.completion_criteria,status,input.scheduled_date,input.scheduled_start,scheduled_end,if input.is_locked{1}else{0},completed_at,stamp],
    ).map_err(|error| error.to_string())?;
    drop(conn);
    list_tasks(state)?.into_iter().find(|task| task.id == id).ok_or_else(|| "Saved task could not be reloaded.".to_string())
}

#[tauri::command]
pub fn set_task_status(task_id: String, status: String, state: State<'_, AppState>) -> Result<(), String> {
    if !["todo", "in_progress", "blocked", "completed"].contains(&status.as_str()) {
        return Err("Unsupported task status.".to_string());
    }
    let completed_at = if status == "completed" { Some(now()) } else { None };
    let conn = connection(&state)?;
    conn.execute(
        "UPDATE tasks SET status=?1,
         completed_at=CASE WHEN ?1='completed' THEN COALESCE(completed_at,?2) ELSE completed_at END,
         updated_at=?3 WHERE id=?4",
        params![status,completed_at,now(),task_id],
    )
        .map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn delete_task(task_id: String, state: State<'_, AppState>) -> Result<(), String> {
    let conn = connection(&state)?;
    conn.execute("DELETE FROM tasks WHERE id=?1", params![task_id]).map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn get_schedule_settings(state: State<'_, AppState>) -> Result<ScheduleSettings, String> {
    let conn = connection(&state)?;
    conn.query_row("SELECT mode,day_start,day_end,daily_target_minutes,break_minutes FROM schedule_settings WHERE id=1", [], |row| {
        Ok(ScheduleSettings { mode: row.get(0)?, day_start: row.get(1)?, day_end: row.get(2)?, daily_target_minutes: row.get(3)?, break_minutes: row.get(4)? })
    }).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn save_schedule_settings(input: ScheduleSettings, state: State<'_, AppState>) -> Result<ScheduleSettings, String> {
    let start = NaiveTime::parse_from_str(&input.day_start, "%H:%M").map_err(|_| "Start time must use HH:MM.".to_string())?;
    let end = NaiveTime::parse_from_str(&input.day_end, "%H:%M").map_err(|_| "End time must use HH:MM.".to_string())?;
    if end <= start { return Err("Day end must be later than day start.".to_string()); }
    if input.daily_target_minutes <= 0 { return Err("Daily target must be greater than zero.".to_string()); }
    let settings = ScheduleSettings {
        mode: if input.mode == "automatic" { "automatic".to_string() } else { "manual".to_string() },
        day_start: input.day_start, day_end: input.day_end,
        daily_target_minutes: input.daily_target_minutes.clamp(5, 24 * 60),
        break_minutes: input.break_minutes.clamp(0, 60),
    };
    let conn = connection(&state)?;
    conn.execute("UPDATE schedule_settings SET mode=?1,day_start=?2,day_end=?3,daily_target_minutes=?4,break_minutes=?5 WHERE id=1",
        params![settings.mode,settings.day_start,settings.day_end,settings.daily_target_minutes,settings.break_minutes]).map_err(|error| error.to_string())?;
    Ok(settings)
}

#[tauri::command]
pub fn generate_daily_plan(day: String, state: State<'_, AppState>) -> Result<Vec<Task>, String> {
    NaiveDate::parse_from_str(&day, "%Y-%m-%d").map_err(|_| "Day must use YYYY-MM-DD format.".to_string())?;
    let conn = connection(&state)?;
    let settings = conn.query_row("SELECT mode,day_start,day_end,daily_target_minutes,break_minutes FROM schedule_settings WHERE id=1", [], |row| {
        Ok(ScheduleSettings { mode: row.get(0)?, day_start: row.get(1)?, day_end: row.get(2)?, daily_target_minutes: row.get(3)?, break_minutes: row.get(4)? })
    }).map_err(|error| error.to_string())?;
    if settings.mode != "automatic" { return Err("Switch planning mode to Automatic before generating a plan.".to_string()); }
    let open_sessions: i64 = conn.query_row("SELECT COUNT(*) FROM task_sessions WHERE status IN ('active','paused')", [], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if open_sessions > 0 { return Err("Finish or pause your open task session before regenerating the daily plan.".to_string()); }
    let day_start = NaiveTime::parse_from_str(&settings.day_start, "%H:%M").map_err(|error| error.to_string())?;
    let day_end = NaiveTime::parse_from_str(&settings.day_end, "%H:%M").map_err(|error| error.to_string())?;
    let start_minute = (day_start.hour() as i64) * 60 + day_start.minute() as i64;
    let end_minute = (day_end.hour() as i64) * 60 + day_end.minute() as i64;
    let mut locked_stmt = conn.prepare("SELECT scheduled_start,scheduled_end FROM tasks WHERE scheduled_date=?1 AND is_locked=1 AND scheduled_start IS NOT NULL AND scheduled_end IS NOT NULL")
        .map_err(|error| error.to_string())?;
    let locked_rows = locked_stmt.query_map(params![day], |row| Ok((row.get::<_, String>(0)?,row.get::<_, String>(1)?)))
        .map_err(|error| error.to_string())?;
    let mut occupied = Vec::<(i64,i64)>::new();
    for row in locked_rows {
        let (start,end) = row.map_err(|error| error.to_string())?;
        let s = NaiveTime::parse_from_str(&start,"%H:%M").map_err(|error| error.to_string())?;
        let e = NaiveTime::parse_from_str(&end,"%H:%M").map_err(|error| error.to_string())?;
        occupied.push((s.hour() as i64*60+s.minute() as i64,e.hour() as i64*60+e.minute() as i64));
    }
    drop(locked_stmt);

    // Regenerate only automatic blocks for this day; user-locked blocks remain unchanged.
    conn.execute("UPDATE tasks SET scheduled_date=NULL,scheduled_start=NULL,scheduled_end=NULL WHERE scheduled_date=?1 AND is_locked=0 AND status IN ('todo','in_progress')", params![day])
        .map_err(|error| error.to_string())?;

    let mut task_stmt = conn.prepare(&format!("{TASK_SELECT} WHERE t.status IN ('todo','in_progress') AND t.is_locked=0 AND (t.scheduled_date IS NULL OR t.scheduled_date=?1) ORDER BY CASE t.priority WHEN 'P0' THEN 0 WHEN 'P1' THEN 1 WHEN 'P2' THEN 2 ELSE 3 END, t.due_date IS NULL, t.due_date ASC, t.created_at ASC"))
        .map_err(|error| error.to_string())?;
    let task_rows = task_stmt.query_map(params![day], read_task).map_err(|error| error.to_string())?;
    let tasks = task_rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())?;
    drop(task_stmt);
    let tasks_to_allocate = tasks.iter().map(|task| (
        task.id.clone(),
        if task.planned_minutes > 0 { task.planned_minutes } else { task.estimated_minutes },
    )).collect::<Vec<_>>();
    let allocations = crate::scheduler::allocate_time_blocks(
        &tasks_to_allocate,
        &occupied,
        start_minute,
        end_minute,
        settings.daily_target_minutes,
        settings.break_minutes,
    );

    for allocation in allocations {
        let start_time = NaiveTime::from_num_seconds_from_midnight_opt((allocation.start_minute as u32) * 60, 0)
            .ok_or_else(|| "Generated start time is outside the day.".to_string())?;
        let end_time = NaiveTime::from_num_seconds_from_midnight_opt((allocation.end_minute as u32) * 60, 0)
            .ok_or_else(|| "Generated end time is outside the day.".to_string())?;
        let stamp = now();
        conn.execute("UPDATE tasks SET scheduled_date=?1,scheduled_start=?2,scheduled_end=?3,planned_minutes=?4,updated_at=?5 WHERE id=?6 AND is_locked=0",
            params![day,start_time.format("%H:%M").to_string(),end_time.format("%H:%M").to_string(),allocation.end_minute-allocation.start_minute,stamp,allocation.task_id])
            .map_err(|error| error.to_string())?;
    }
    drop(conn);
    list_tasks(state)
}

#[tauri::command]
pub fn get_active_session(state: State<'_, AppState>) -> Result<Option<TaskSession>, String> {
    let conn = connection(&state)?;
    get_active_session_from_connection(&conn)
}

#[tauri::command]
pub fn list_recent_sessions(state: State<'_, AppState>) -> Result<Vec<TaskSession>, String> {
    let conn = connection(&state)?;
    let mut statement = conn.prepare(
        "SELECT s.id, s.task_id, t.title, s.started_at, s.ended_at, s.status, s.elapsed_seconds, s.last_resumed_at
         FROM task_sessions s JOIN tasks t ON t.id = s.task_id
         WHERE s.status IN ('completed','cancelled')
         ORDER BY s.started_at DESC LIMIT 8"
    ).map_err(|error| error.to_string())?;
    let rows = statement.query_map([], |row| Ok(TaskSession {
        id: row.get(0)?, task_id: row.get(1)?, task_title: row.get(2)?, started_at: row.get(3)?,
        ended_at: row.get(4)?, status: row.get(5)?, elapsed_seconds: row.get(6)?, last_resumed_at: row.get(7)?,
    })).map_err(|error| error.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())
}

#[tauri::command]
pub fn start_task_session(task_id: String, state: State<'_, AppState>) -> Result<TaskSession, String> {
    let conn = connection(&state)?;
    let task_status: Option<String> = conn.query_row("SELECT status FROM tasks WHERE id=?1", params![task_id], |row| row.get(0)).optional().map_err(|error| error.to_string())?;
    let Some(task_status) = task_status else { return Err("Task not found.".to_string()); };
    if task_status == "completed" { return Err("A completed task cannot start a new session.".to_string()); }
    let open_count: i64 = conn.query_row("SELECT COUNT(*) FROM task_sessions WHERE status IN ('active','paused')", [], |row| row.get(0)).map_err(|error| error.to_string())?;
    if open_count > 0 { return Err("Finish or cancel the current session before starting another task.".to_string()); }
    let id = new_id();
    let stamp = now();
    let session_day = Local::now().format("%Y-%m-%d").to_string();
    conn.execute("INSERT INTO task_sessions (id,task_id,started_at,last_resumed_at,status,elapsed_seconds,created_at,session_day) VALUES (?1,?2,?3,?3,'active',0,?3,?4)", params![id,task_id,stamp,session_day])
        .map_err(|error| error.to_string())?;
    conn.execute("UPDATE tasks SET status='in_progress',updated_at=?1 WHERE id=?2 AND status='todo'", params![stamp,task_id]).map_err(|error| error.to_string())?;
    get_active_session_from_connection(&conn)?.ok_or_else(|| "Session started but could not be reloaded.".to_string())
}

#[tauri::command]
pub fn set_task_session_state(session_id: String, action: String, state: State<'_, AppState>) -> Result<TaskSession, String> {
    let conn = connection(&state)?;
    let current = conn.query_row("SELECT status,elapsed_seconds,last_resumed_at FROM task_sessions WHERE id=?1", params![session_id], |row| {
        Ok((row.get::<_,String>(0)?,row.get::<_,i64>(1)?,row.get::<_,Option<String>>(2)?))
    }).optional().map_err(|error| error.to_string())?;
    let Some((status,stored_elapsed,last_resumed_at)) = current else { return Err("Task session not found.".to_string()); };
    let stamp = now();
    match action.as_str() {
        "pause" if status == "active" => {
            let resumed = last_resumed_at.ok_or_else(|| "Active session is missing its resume timestamp.".to_string())?;
            let elapsed = stored_elapsed + (Utc::now() - parse_timestamp(&resumed)?).num_seconds().max(0);
            conn.execute("UPDATE task_sessions SET status='paused',elapsed_seconds=?1,last_resumed_at=NULL WHERE id=?2", params![elapsed,session_id]).map_err(|error| error.to_string())?;
        }
        "resume" if status == "paused" => {
            conn.execute("UPDATE task_sessions SET status='active',last_resumed_at=?1 WHERE id=?2", params![stamp,session_id]).map_err(|error| error.to_string())?;
        }
        "finish" if status == "active" || status == "paused" => {
            let elapsed = if status == "active" {
                let resumed = last_resumed_at.ok_or_else(|| "Active session is missing its resume timestamp.".to_string())?;
                stored_elapsed + (Utc::now() - parse_timestamp(&resumed)?).num_seconds().max(0)
            } else { stored_elapsed };
            conn.execute("UPDATE task_sessions SET status='completed',elapsed_seconds=?1,ended_at=?2,last_resumed_at=NULL WHERE id=?3", params![elapsed,stamp,session_id]).map_err(|error| error.to_string())?;
        }
        "cancel" if status == "active" || status == "paused" => {
            let elapsed = if status == "active" {
                let resumed = last_resumed_at.ok_or_else(|| "Active session is missing its resume timestamp.".to_string())?;
                stored_elapsed + (Utc::now() - parse_timestamp(&resumed)?).num_seconds().max(0)
            } else { stored_elapsed };
            conn.execute("UPDATE task_sessions SET status='cancelled',elapsed_seconds=?1,ended_at=?2,last_resumed_at=NULL WHERE id=?3", params![elapsed,stamp,session_id]).map_err(|error| error.to_string())?;
        }
        _ => return Err(format!("Cannot perform '{action}' while the session is '{status}'.")),
    }
    get_session_by_id_from_connection(&conn, &session_id)?.ok_or_else(|| "Updated session could not be reloaded.".to_string())
}

#[tauri::command]
pub fn get_dashboard_stats(state: State<'_, AppState>) -> Result<DashboardStats, String> {
    let conn = connection(&state)?;
    let active_goals = conn.query_row("SELECT COUNT(*) FROM goals WHERE status='active'", [], |row| row.get(0)).map_err(|error| error.to_string())?;
    let active_projects = conn.query_row("SELECT COUNT(*) FROM projects WHERE status='active'", [], |row| row.get(0)).map_err(|error| error.to_string())?;
    let open_tasks = conn.query_row("SELECT COUNT(*) FROM tasks WHERE status IN ('todo','in_progress','blocked')", [], |row| row.get(0)).map_err(|error| error.to_string())?;
    let today = Local::now().format("%Y-%m-%d").to_string();
    let completed_tasks_today = conn.query_row("SELECT COUNT(*) FROM tasks WHERE status='completed' AND date(completed_at,'localtime')=date('now','localtime')", [], |row| row.get(0)).map_err(|error| error.to_string())?;
    let planned_minutes_today = conn.query_row("SELECT COALESCE(SUM(planned_minutes),0) FROM tasks WHERE scheduled_date=?1", params![today], |row| row.get(0)).map_err(|error| error.to_string())?;
    let active_session = get_active_session_from_connection(&conn)?;
    Ok(DashboardStats { active_goals, active_projects, open_tasks, completed_tasks_today, planned_minutes_today, active_session })
}


/// Lists task assignments for one exact planning period.
#[tauri::command]
pub fn list_planner_entries(horizon: String, period_start: String, state: State<'_, AppState>) -> Result<Vec<PlannerEntry>, String> {
    if !["week", "month", "year", "long_term"].contains(&horizon.as_str()) {
        return Err("Unsupported planning horizon.".to_string());
    }
    NaiveDate::parse_from_str(&period_start, "%Y-%m-%d").map_err(|_| "Period start must use YYYY-MM-DD format.".to_string())?;
    let conn = connection(&state)?;
    let mut statement = conn.prepare(
        "SELECT e.id,e.task_id,t.title,t.status,t.priority,p.name,g.title,e.horizon,e.period_start,e.period_end,e.note,e.created_at
         FROM task_plan_entries e JOIN tasks t ON t.id=e.task_id
         LEFT JOIN projects p ON p.id=t.project_id
         LEFT JOIN goals g ON g.id=COALESCE(t.goal_id,p.goal_id)
         WHERE e.horizon=?1 AND e.period_start=?2
         ORDER BY CASE t.priority WHEN 'P0' THEN 0 WHEN 'P1' THEN 1 WHEN 'P2' THEN 2 ELSE 3 END,
                  t.due_date IS NULL,t.due_date,t.created_at"
    ).map_err(|error| error.to_string())?;
    let rows = statement.query_map(params![horizon,period_start], |row| Ok(PlannerEntry {
        id: row.get(0)?, task_id: row.get(1)?, task_title: row.get(2)?, task_status: row.get(3)?,
        priority: row.get(4)?, project_title: row.get(5)?, goal_title: row.get(6)?, horizon: row.get(7)?,
        period_start: row.get(8)?, period_end: row.get(9)?, note: row.get(10)?, created_at: row.get(11)?,
    })).map_err(|error| error.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())
}

/// Adds an existing task to a weekly, monthly, yearly or long-term plan.
#[tauri::command]
pub fn save_planner_entry(input: PlannerEntryInput, state: State<'_, AppState>) -> Result<PlannerEntry, String> {
    if !["week", "month", "year", "long_term"].contains(&input.horizon.as_str()) {
        return Err("Unsupported planning horizon.".to_string());
    }
    let start = NaiveDate::parse_from_str(&input.period_start, "%Y-%m-%d")
        .map_err(|_| "Period start must use YYYY-MM-DD format.".to_string())?;
    if let Some(end_value) = input.period_end.as_deref() {
        let end = NaiveDate::parse_from_str(end_value, "%Y-%m-%d")
            .map_err(|_| "Period end must use YYYY-MM-DD format.".to_string())?;
        if end < start { return Err("Period end cannot be before period start.".to_string()); }
    }
    let id = input.id.unwrap_or_else(new_id);
    let stamp = now();
    let conn = connection(&state)?;
    let task_exists: bool = conn.query_row("SELECT EXISTS(SELECT 1 FROM tasks WHERE id=?1)", params![input.task_id], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if !task_exists { return Err("The selected task no longer exists.".to_string()); }
    conn.execute(
        "INSERT INTO task_plan_entries (id,task_id,horizon,period_start,period_end,note,created_at)
         VALUES (?1,?2,?3,?4,?5,?6,?7)
         ON CONFLICT(task_id,horizon,period_start) DO UPDATE SET period_end=excluded.period_end,note=excluded.note",
        params![id,input.task_id,input.horizon,input.period_start,input.period_end,input.note,stamp],
    ).map_err(|error| error.to_string())?;
    drop(conn);
    list_planner_entries(input.horizon, input.period_start, state)?.into_iter()
        .find(|entry| entry.task_id == input.task_id)
        .ok_or_else(|| "Planner entry was saved but could not be reloaded.".to_string())
}

/// Removes a task's membership from a single planning period without deleting the task.
#[tauri::command]
pub fn delete_planner_entry(entry_id: String, state: State<'_, AppState>) -> Result<(), String> {
    let conn = connection(&state)?;
    conn.execute("DELETE FROM task_plan_entries WHERE id=?1", params![entry_id])
        .map_err(|error| error.to_string())?;
    Ok(())
}

/// Returns only non-empty dates for a calendar range, using grouped SQL aggregates.
#[tauri::command]
pub fn get_calendar_month_summary(start_date: String, end_date_exclusive: String, state: State<'_, AppState>) -> Result<Vec<CalendarDaySummary>, String> {
    let start = NaiveDate::parse_from_str(&start_date, "%Y-%m-%d").map_err(|_| "Start date must use YYYY-MM-DD format.".to_string())?;
    let end = NaiveDate::parse_from_str(&end_date_exclusive, "%Y-%m-%d").map_err(|_| "End date must use YYYY-MM-DD format.".to_string())?;
    if end <= start || (end - start).num_days() > 370 { return Err("Calendar range must be between 1 and 370 days.".to_string()); }

    let conn = connection(&state)?;
    let mut days = std::collections::BTreeMap::<String, CalendarDaySummary>::new();
    {
        let mut statement = conn.prepare(
            "SELECT scheduled_date,COUNT(*),COALESCE(SUM(planned_minutes),0)
             FROM tasks WHERE scheduled_date>=?1 AND scheduled_date<?2 GROUP BY scheduled_date"
        ).map_err(|error| error.to_string())?;
        let rows = statement.query_map(params![start_date,end_date_exclusive], |row| Ok((
            row.get::<_,String>(0)?, row.get::<_,i64>(1)?, row.get::<_,i64>(2)?
        ))).map_err(|error| error.to_string())?;
        for row in rows {
            let (day,count,planned) = row.map_err(|error| error.to_string())?;
            let summary = days.entry(day.clone()).or_insert_with(|| CalendarDaySummary { day, ..Default::default() });
            summary.scheduled_tasks = count;
            summary.planned_minutes = planned;
        }
    }
    {
        let start_utc = local_date_start_utc(start)?.to_rfc3339();
        let end_utc = local_date_start_utc(end)?.to_rfc3339();
        let mut statement = conn.prepare(
            "SELECT date(completed_at,'localtime'),COUNT(*) FROM tasks
             WHERE completed_at>=?1 AND completed_at<?2 GROUP BY date(completed_at,'localtime')"
        ).map_err(|error| error.to_string())?;
        let rows = statement.query_map(params![start_utc,end_utc], |row| Ok((row.get::<_,String>(0)?,row.get::<_,i64>(1)?)))
            .map_err(|error| error.to_string())?;
        for row in rows {
            let (day,count) = row.map_err(|error| error.to_string())?;
            days.entry(day.clone()).or_insert_with(|| CalendarDaySummary { day, ..Default::default() }).completed_tasks = count;
        }
    }
    {
        let mut statement = conn.prepare(
            "SELECT due_date,COUNT(*) FROM tasks WHERE due_date>=?1 AND due_date<?2 GROUP BY due_date"
        ).map_err(|error| error.to_string())?;
        let rows = statement.query_map(params![start_date,end_date_exclusive], |row| Ok((row.get::<_,String>(0)?,row.get::<_,i64>(1)?)))
            .map_err(|error| error.to_string())?;
        for row in rows {
            let (day,count) = row.map_err(|error| error.to_string())?;
            days.entry(day.clone()).or_insert_with(|| CalendarDaySummary { day, ..Default::default() }).due_tasks = count;
        }
    }
    {
        let mut statement = conn.prepare(
            "SELECT session_day,COUNT(*),SUM(elapsed_seconds + CASE WHEN status='active' AND last_resumed_at IS NOT NULL
                 THEN MAX(0,CAST((julianday('now')-julianday(last_resumed_at))*86400 AS INTEGER)) ELSE 0 END)
             FROM task_sessions WHERE session_day>=?1 AND session_day<?2 GROUP BY session_day"
        ).map_err(|error| error.to_string())?;
        let rows = statement.query_map(params![start_date,end_date_exclusive], |row| Ok((
            row.get::<_,String>(0)?, row.get::<_,i64>(1)?, row.get::<_,i64>(2)?
        ))).map_err(|error| error.to_string())?;
        for row in rows {
            let (day,count,seconds) = row.map_err(|error| error.to_string())?;
            let summary = days.entry(day.clone()).or_insert_with(|| CalendarDaySummary { day, ..Default::default() });
            summary.session_count = count;
            summary.tracked_seconds = seconds;
        }
    }
    Ok(days.into_values().collect())
}

/// Loads selected-day tasks and their recorded session totals; no duplicate summary rows are stored.
#[tauri::command]
pub fn get_day_analytics(day: String, state: State<'_, AppState>) -> Result<DayAnalytics, String> {
    NaiveDate::parse_from_str(&day, "%Y-%m-%d").map_err(|_| "Day must use YYYY-MM-DD format.".to_string())?;
    let conn = connection(&state)?;
    let local_day = NaiveDate::parse_from_str(&day, "%Y-%m-%d").map_err(|_| "Day must use YYYY-MM-DD format.".to_string())?;
    let start_utc = local_date_start_utc(local_day)?.to_rfc3339();
    let next_day = local_day.succ_opt().ok_or_else(|| "Selected day is outside the supported range.".to_string())?;
    let end_utc = local_date_start_utc(next_day)?.to_rfc3339();
    let (scheduled_tasks,planned_minutes): (i64,i64) = conn.query_row(
        "SELECT COUNT(*),COALESCE(SUM(planned_minutes),0) FROM tasks WHERE scheduled_date=?1",
        params![day], |row| Ok((row.get(0)?,row.get(1)?))
    ).map_err(|error| error.to_string())?;
    let completed_tasks: i64 = conn.query_row(
        "SELECT COUNT(*) FROM tasks WHERE completed_at>=?1 AND completed_at<?2",
        params![start_utc,end_utc], |row| row.get(0)
    ).map_err(|error| error.to_string())?;
    let open_tasks: i64 = conn.query_row(
        "SELECT COUNT(*) FROM tasks WHERE scheduled_date=?1 AND status<>'completed'",
        params![day], |row| row.get(0)
    ).map_err(|error| error.to_string())?;
    let due_tasks: i64 = conn.query_row("SELECT COUNT(*) FROM tasks WHERE due_date=?1", params![day], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    let (session_count,tracked_seconds): (i64,i64) = conn.query_row(
        "SELECT COUNT(*),COALESCE(SUM(elapsed_seconds + CASE WHEN status='active' AND last_resumed_at IS NOT NULL
             THEN MAX(0,CAST((julianday('now')-julianday(last_resumed_at))*86400 AS INTEGER)) ELSE 0 END),0)
         FROM task_sessions WHERE session_day=?1", params![day], |row| Ok((row.get(0)?,row.get(1)?))
    ).map_err(|error| error.to_string())?;
    let mut statement = conn.prepare(
        "SELECT t.id,t.title,t.status,t.priority,p.name,t.scheduled_start,t.scheduled_end,t.planned_minutes,
                CASE WHEN t.due_date=?1 THEN 1 ELSE 0 END,
                CASE WHEN t.completed_at>=?2 AND t.completed_at<?3 THEN 1 ELSE 0 END,
                COALESCE(ss.session_count,0),COALESCE(ss.tracked_seconds,0)
         FROM tasks t LEFT JOIN projects p ON p.id=t.project_id
         LEFT JOIN (
             SELECT task_id,COUNT(*) AS session_count,
                    SUM(elapsed_seconds + CASE WHEN status='active' AND last_resumed_at IS NOT NULL
                        THEN MAX(0,CAST((julianday('now')-julianday(last_resumed_at))*86400 AS INTEGER)) ELSE 0 END) AS tracked_seconds
             FROM task_sessions WHERE session_day=?1 GROUP BY task_id
         ) ss ON ss.task_id=t.id
         WHERE t.scheduled_date=?1 OR t.due_date=?1 OR ss.task_id IS NOT NULL OR (t.completed_at>=?2 AND t.completed_at<?3)
         ORDER BY CASE t.status WHEN 'in_progress' THEN 0 WHEN 'todo' THEN 1 WHEN 'blocked' THEN 2 ELSE 3 END,
                  CASE t.priority WHEN 'P0' THEN 0 WHEN 'P1' THEN 1 WHEN 'P2' THEN 2 ELSE 3 END,t.title"
    ).map_err(|error| error.to_string())?;
    let rows = statement.query_map(params![day,start_utc,end_utc], |row| Ok(TaskDayAnalytics {
        task_id: row.get(0)?, title: row.get(1)?, status: row.get(2)?, priority: row.get(3)?,
        project_title: row.get(4)?, scheduled_start: row.get(5)?, scheduled_end: row.get(6)?,
        planned_minutes: row.get(7)?, due_on_day: row.get::<_,i64>(8)? != 0,
        completed_on_day: row.get::<_,i64>(9)? != 0,
        session_count: row.get(10)?, tracked_seconds: row.get(11)?,
    })).map_err(|error| error.to_string())?;
    let tasks = rows.collect::<Result<Vec<_>,_>>().map_err(|error| error.to_string())?;
    Ok(DayAnalytics { day, scheduled_tasks, completed_tasks, due_tasks, planned_minutes, tracked_seconds, session_count, open_tasks, tasks })
}
