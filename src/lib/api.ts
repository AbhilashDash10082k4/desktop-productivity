import { invoke } from '@tauri-apps/api/core';
import type { DashboardStats, GoalItem, ProjectItem, ScheduleSettings, TaskItem, TaskSession } from '../types/domain';

export const api = {
  appInfo: () => invoke<{ name: string; version: string; database_path: string; storage: string }>('get_app_info'),
  goals: () => invoke<GoalItem[]>('list_goals'),
  saveGoal: (input: Partial<GoalItem> & Pick<GoalItem, 'title' | 'category' | 'status' | 'progress_mode' | 'progress_percent'>) => invoke<GoalItem>('save_goal', { input }),
  deleteGoal: (goalId: string) => invoke<void>('delete_goal', { goalId }),
  projects: () => invoke<ProjectItem[]>('list_projects'),
  saveProject: (input: { id?: string; goal_id: string | null; name: string; description: string | null; status: string; target_date: string | null }) => invoke<ProjectItem>('save_project', { input }),
  deleteProject: (projectId: string) => invoke<void>('delete_project', { projectId }),
  tasks: () => invoke<TaskItem[]>('list_tasks'),
  saveTask: (input: {
    id?: string; project_id: string | null; goal_id: string | null; title: string; description: string | null;
    category: string; priority: string; estimated_minutes: number; planned_minutes: number; due_date: string | null;
    completion_criteria: string | null; status: string; scheduled_date: string | null; scheduled_start: string | null; is_locked: boolean;
  }) => invoke<TaskItem>('save_task', { input }),
  setTaskStatus: (taskId: string, status: string) => invoke<void>('set_task_status', { taskId, status }),
  deleteTask: (taskId: string) => invoke<void>('delete_task', { taskId }),
  scheduleSettings: () => invoke<ScheduleSettings>('get_schedule_settings'),
  saveScheduleSettings: (input: ScheduleSettings) => invoke<ScheduleSettings>('save_schedule_settings', { input }),
  generatePlan: (day: string) => invoke<TaskItem[]>('generate_daily_plan', { day }),
  activeSession: () => invoke<TaskSession | null>('get_active_session'),
  recentSessions: () => invoke<TaskSession[]>('list_recent_sessions'),
  startSession: (taskId: string) => invoke<TaskSession>('start_task_session', { taskId }),
  sessionAction: (sessionId: string, action: 'pause' | 'resume' | 'finish' | 'cancel') => invoke<TaskSession>('set_task_session_state', { sessionId, action }),
  dashboardStats: () => invoke<DashboardStats>('get_dashboard_stats'),
};
