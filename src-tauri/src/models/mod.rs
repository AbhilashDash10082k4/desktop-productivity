//! Rust domain and command-input models.
//! Meaning: defines the serialized records exchanged between SQLite commands
//! and the desktop frontend. Type map: Goal/GoalInput describe long-term outcomes;
//! Project/ProjectInput describe deliverables; Task/TaskInput describe actions;
//! ScheduleSettings describes daily planning preferences; TaskSession and
//! DashboardStats describe timer/dashboard state; PlannerEntry and
//! PlannerEntryInput describe a task's horizon membership; CalendarDaySummary,
//! TaskDayAnalytics and DayAnalytics describe derived calendar results.
//! Connected files: commands/mod.rs creates and consumes these types; lib.rs
//! registers those commands; matching TypeScript contracts are in
//! src/types/domain.ts and cross the bridge through src/lib/api.ts.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
pub struct Goal {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub category: String,
    pub status: String,
    pub target_date: Option<String>,
    pub progress_mode: String,
    pub progress_percent: i64,
    pub total_tasks: i64,
    pub completed_tasks: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
pub struct GoalInput {
    pub id: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub category: String,
    pub status: String,
    pub target_date: Option<String>,
    pub progress_mode: String,
    pub progress_percent: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct Project {
    pub id: String,
    pub goal_id: Option<String>,
    pub goal_title: Option<String>,
    pub name: String,
    pub description: Option<String>,
    pub status: String,
    pub target_date: Option<String>,
    pub total_tasks: i64,
    pub completed_tasks: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
pub struct ProjectInput {
    pub id: Option<String>,
    pub goal_id: Option<String>,
    pub name: String,
    pub description: Option<String>,
    pub status: String,
    pub target_date: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Task {
    pub id: String,
    pub project_id: Option<String>,
    pub project_title: Option<String>,
    pub goal_id: Option<String>,
    pub goal_title: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub category: String,
    pub priority: String,
    pub estimated_minutes: i64,
    pub planned_minutes: i64,
    pub due_date: Option<String>,
    pub completion_criteria: Option<String>,
    pub status: String,
    pub scheduled_date: Option<String>,
    pub scheduled_start: Option<String>,
    pub scheduled_end: Option<String>,
    pub is_locked: bool,
    pub completed_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
pub struct TaskInput {
    pub id: Option<String>,
    pub project_id: Option<String>,
    pub goal_id: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub category: String,
    pub priority: String,
    pub estimated_minutes: i64,
    pub planned_minutes: i64,
    pub due_date: Option<String>,
    pub completion_criteria: Option<String>,
    pub status: String,
    pub scheduled_date: Option<String>,
    pub scheduled_start: Option<String>,
    pub is_locked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScheduleSettings {
    pub mode: String,
    pub day_start: String,
    pub day_end: String,
    pub daily_target_minutes: i64,
    pub break_minutes: i64,
}

impl Default for ScheduleSettings {
    fn default() -> Self {
        Self {
            mode: "manual".to_string(),
            day_start: "09:00".to_string(),
            day_end: "18:00".to_string(),
            daily_target_minutes: 360,
            break_minutes: 10,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct TaskSession {
    pub id: String,
    pub task_id: String,
    pub task_title: String,
    pub started_at: String,
    pub ended_at: Option<String>,
    pub status: String,
    pub elapsed_seconds: i64,
    pub last_resumed_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct DashboardStats {
    pub active_goals: i64,
    pub active_projects: i64,
    pub open_tasks: i64,
    pub completed_tasks_today: i64,
    pub planned_minutes_today: i64,
    pub active_session: Option<TaskSession>,
}

/// Assignment of a task to a named planning period (week, month, year or long term).
#[derive(Debug, Clone, Serialize)]
pub struct PlannerEntry {
    pub id: String,
    pub task_id: String,
    pub task_title: String,
    pub task_status: String,
    pub priority: String,
    pub project_title: Option<String>,
    pub goal_title: Option<String>,
    pub horizon: String,
    pub period_start: String,
    pub period_end: Option<String>,
    pub note: Option<String>,
    pub created_at: String,
}

/// Input used to add or update a task's membership in a planning period.
#[derive(Debug, Deserialize)]
pub struct PlannerEntryInput {
    pub id: Option<String>,
    pub task_id: String,
    pub horizon: String,
    pub period_start: String,
    pub period_end: Option<String>,
    pub note: Option<String>,
}

/// One compact row in the month grid, calculated from tasks and task sessions.
#[derive(Debug, Clone, Serialize, Default)]
pub struct CalendarDaySummary {
    pub day: String,
    pub scheduled_tasks: i64,
    pub completed_tasks: i64,
    pub due_tasks: i64,
    pub planned_minutes: i64,
    pub tracked_seconds: i64,
    pub session_count: i64,
}

/// Per-task activity summary for a selected calendar day.
#[derive(Debug, Clone, Serialize)]
pub struct TaskDayAnalytics {
    pub task_id: String,
    pub title: String,
    pub status: String,
    pub priority: String,
    pub project_title: Option<String>,
    pub scheduled_start: Option<String>,
    pub scheduled_end: Option<String>,
    pub planned_minutes: i64,
    pub due_on_day: bool,
    pub completed_on_day: bool,
    pub session_count: i64,
    pub tracked_seconds: i64,
}

/// Daily totals plus the tasks contributing to those totals.
#[derive(Debug, Clone, Serialize)]
pub struct DayAnalytics {
    pub day: String,
    pub scheduled_tasks: i64,
    pub completed_tasks: i64,
    pub due_tasks: i64,
    pub planned_minutes: i64,
    pub tracked_seconds: i64,
    pub session_count: i64,
    pub open_tasks: i64,
    pub tasks: Vec<TaskDayAnalytics>,
}
