/**
 * Purpose: typed wrapper around Tauri `invoke` commands; this is the only
 * frontend module that knows the native command names and payload casing.
 * Method map: appInfo reads native metadata; goals/saveGoal/deleteGoal,
 * projects/saveProject/deleteProject and tasks/saveTask/setTaskStatus/deleteTask
 * expose entity CRUD; scheduleSettings/saveScheduleSettings/generatePlan configure
 * daily allocation; activeSession/recentSessions/startSession/sessionAction expose
 * timer lifecycle; dashboardStats reads overview counts; plannerEntries/
 * savePlannerEntry/deletePlannerEntry manage horizon membership; calendarMonth/
 * dayAnalytics read month and selected-day aggregates.
 * Connected files: invoked by src/App.tsx and feature screens in src/features;
 * contracts are imported from src/types/domain.ts and implemented in
 * src-tauri/src/commands/mod.rs.
 */
import { invoke } from '@tauri-apps/api/core';
import type { CalendarDaySummary, DashboardStats, DayAnalytics, GoalItem, PlanHorizon, PlannerEntry, ProjectItem, ScheduleSettings, TaskItem, TaskSession } from '../types/domain';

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
  plannerEntries: (horizon: PlanHorizon, periodStart: string) => invoke<PlannerEntry[]>('list_planner_entries', { horizon, periodStart }),
  savePlannerEntry: (input: { id?: string; task_id: string; horizon: PlanHorizon; period_start: string; period_end: string | null; note: string | null }) => invoke<PlannerEntry>('save_planner_entry', { input }),
  deletePlannerEntry: (entryId: string) => invoke<void>('delete_planner_entry', { entryId }),
  calendarMonth: (startDate: string, endDateExclusive: string) => invoke<CalendarDaySummary[]>('get_calendar_month_summary', { startDate, endDateExclusive }),
  dayAnalytics: (day: string) => invoke<DayAnalytics>('get_day_analytics', { day }),
};
