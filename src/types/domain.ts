/**
 * Purpose: shared frontend representations of persisted goals, projects, tasks,
 * planning assignments, sessions and calendar analytics.
 * Connected files: src/lib/api.ts maps these types to Tauri commands; src/App.tsx,
 * src/features/calendar/CalendarView.tsx and src/features/planner/HorizonPlanner.tsx
 * consume them. Rust equivalents live in src-tauri/src/models/mod.rs.
 */
export type GoalStatus = 'active' | 'paused' | 'completed' | 'archived';
export type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'completed';
export type Priority = 'P0' | 'P1' | 'P2' | 'P3';

export interface GoalItem {
  id: string;
  title: string;
  description: string | null;
  category: string;
  status: GoalStatus;
  target_date: string | null;
  progress_mode: 'manual' | 'tasks';
  progress_percent: number;
  total_tasks: number;
  completed_tasks: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectItem {
  id: string;
  goal_id: string | null;
  goal_title: string | null;
  name: string;
  description: string | null;
  status: string;
  target_date: string | null;
  total_tasks: number;
  completed_tasks: number;
  created_at: string;
  updated_at: string;
}

export interface TaskItem {
  id: string;
  project_id: string | null;
  project_title: string | null;
  goal_id: string | null;
  goal_title: string | null;
  title: string;
  description: string | null;
  category: string;
  priority: Priority;
  estimated_minutes: number;
  planned_minutes: number;
  due_date: string | null;
  completion_criteria: string | null;
  status: TaskStatus;
  scheduled_date: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  is_locked: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ScheduleSettings {
  mode: 'manual' | 'automatic';
  day_start: string;
  day_end: string;
  daily_target_minutes: number;
  break_minutes: number;
}

export interface TaskSession {
  id: string;
  task_id: string;
  task_title: string;
  started_at: string;
  ended_at: string | null;
  status: 'active' | 'paused' | 'completed' | 'cancelled';
  elapsed_seconds: number;
  last_resumed_at: string | null;
}

export interface DashboardStats {
  active_goals: number;
  active_projects: number;
  open_tasks: number;
  completed_tasks_today: number;
  planned_minutes_today: number;
  active_session: TaskSession | null;
}

export type PlanHorizon = 'week' | 'month' | 'year' | 'long_term';

/** A task's membership in one planning horizon and period. */
export interface PlannerEntry {
  id: string;
  task_id: string;
  task_title: string;
  task_status: TaskStatus;
  priority: Priority;
  project_title: string | null;
  goal_title: string | null;
  horizon: PlanHorizon;
  period_start: string;
  period_end: string | null;
  note: string | null;
  created_at: string;
}

/** Aggregated calendar day metrics; derived from tasks and sessions at read time. */
export interface CalendarDaySummary {
  day: string;
  scheduled_tasks: number;
  completed_tasks: number;
  due_tasks: number;
  planned_minutes: number;
  tracked_seconds: number;
  session_count: number;
}

export interface TaskDayAnalytics {
  task_id: string;
  title: string;
  status: TaskStatus;
  priority: Priority;
  project_title: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  planned_minutes: number;
  due_on_day: boolean;
  completed_on_day: boolean;
  session_count: number;
  tracked_seconds: number;
}

export interface DayAnalytics extends CalendarDaySummary {
  open_tasks: number;
  tasks: TaskDayAnalytics[];
}
