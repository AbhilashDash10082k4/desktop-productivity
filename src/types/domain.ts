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
