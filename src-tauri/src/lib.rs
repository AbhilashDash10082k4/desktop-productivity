//! Tauri application entry and composition root.
//! Meaning: opens the per-user SQLite database, manages shared AppState, pauses
//! an active session on a normal window close, and registers every frontend
//! command. `AppState` holds the shared mutex-protected connection and database path;
//! `run` initializes it, handles close-time session pausing and registers the
//! command handlers. `run` is called by src-tauri/src/main.rs.
//! Connected files: db/mod.rs creates storage; commands/mod.rs exposes commands;
//! models/mod.rs defines their serialized contracts; tauri.conf.json sets app
//! and build configuration.
mod commands;
mod db;
mod models;
mod scheduler;

use std::sync::Mutex;
use tauri::Manager;

pub struct AppState {
    pub db: Mutex<rusqlite::Connection>,
    pub database_path: String,
}

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&app_data_dir)?;
            let database_path = app_data_dir.join("focusos.sqlite");
            let connection = db::open_database(&database_path)?;

            app.manage(AppState {
                db: Mutex::new(connection),
                database_path: database_path.to_string_lossy().into_owned(),
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::CloseRequested { .. }) {
                let state = window.app_handle().state::<AppState>();
                if let Ok(connection) = state.db.lock() {
                    // A normal application close must not leave a timer accruing in the background.
                    let _ = connection.execute(
                        "UPDATE task_sessions
                         SET elapsed_seconds = elapsed_seconds + CAST(MAX(0, (julianday('now') - julianday(last_resumed_at)) * 86400) AS INTEGER),
                             status = 'paused', last_resumed_at = NULL
                         WHERE status = 'active' AND last_resumed_at IS NOT NULL",
                        [],
                    );
                };
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_app_info,
            commands::list_goals,
            commands::save_goal,
            commands::delete_goal,
            commands::list_projects,
            commands::save_project,
            commands::delete_project,
            commands::list_tasks,
            commands::save_task,
            commands::set_task_status,
            commands::delete_task,
            commands::get_schedule_settings,
            commands::save_schedule_settings,
            commands::generate_daily_plan,
            commands::get_active_session,
            commands::list_recent_sessions,
            commands::start_task_session,
            commands::set_task_session_state,
            commands::get_dashboard_stats,
            commands::list_planner_entries,
            commands::save_planner_entry,
            commands::delete_planner_entry,
            commands::get_calendar_month_summary,
            commands::get_day_analytics
        ])
        .run(tauri::generate_context!())
        .expect("FocusOS failed to start");
}
