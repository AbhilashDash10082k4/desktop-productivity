/**
 * Purpose: main React application shell, navigation, entity forms and screen views
 * for long-term goals, projects, tasks, planning and task sessions.
 * Function map: titleFor resolves navigation labels; Modal, ProgressBar and Pill
 * are shared presentation primitives; GoalForm, ProjectForm and TaskForm gather
 * input; TaskCard renders task status, priority, due dates and session actions;
 * App loads shared data, coordinates CRUD/session mutations and owns navigation
 * and modal state; DashboardView renders the overview; StatCard and EmptyState
 * are display helpers; GoalsView renders goals; ProjectsView switches between the
 * project list and selected-project detail, derives deterministic task analytics,
 * and filters/searches the project's complete task list; TasksView is the global
 * task analyzer; PlannerView selects daily or longer planning horizons; PageIntro
 * standardizes screen headers; SessionDock exposes the running/paused timer.
 * Inside App, refreshData loads backend state; withFeedback wraps mutations;
 * form handlers persist entities; startSession/changeSession/updateTaskStatus
 * manage execution; createTaskForProject preselects a project; openNewTask and
 * openNewTaskForPlan set creation context; closeTaskEditor clears it; deleteEntity
 * handles confirmed removal.
 * Connected files: src/lib/api.ts maps UI actions to Tauri commands;
 * src/types/domain.ts defines UI contracts; src/lib/format.ts formats dates/time;
 * src/features/calendar/CalendarView.tsx and planner/HorizonPlanner.tsx implement
 * focused screens. Native command code is in src-tauri/src/commands/mod.rs.
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  Activity, ArrowLeft, ArrowUpRight, CalendarClock, CalendarDays, Check, CheckCircle2, ChevronDown, CircleDot, History,
  Clock3, Flag, FolderKanban, Goal, LayoutDashboard, ListTodo, LoaderCircle, Pause, Play,
  Plus, RefreshCw, Settings2, Sparkles, Target, Trash2, X,
} from 'lucide-react';
import { api } from './lib/api';
import { formatDuration, formatMinutes, prettyDate, todayLocal } from './lib/format';
import type { DashboardStats, GoalItem, PlanHorizon, ProjectItem, ScheduleSettings, TaskItem, TaskSession } from './types/domain';
import CalendarView from './features/calendar/CalendarView';
import HorizonPlanner from './features/planner/HorizonPlanner';
import DueDateVisibility from './features/planner/DueDateVisibility';

type Page = 'overview' | 'goals' | 'projects' | 'tasks' | 'planner' | 'calendar';
type Notice = { kind: 'success' | 'error'; message: string } | null;

const navigation: { id: Page; label: string; icon: typeof Activity }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'goals', label: 'Long-term goals', icon: Goal },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'tasks', label: 'Tasks', icon: ListTodo },
  { id: 'planner', label: 'Planner', icon: CalendarClock },
  { id: 'calendar', label: 'Calendar & analytics', icon: CalendarDays },
];

const emptyStats: DashboardStats = {
  active_goals: 0, active_projects: 0, open_tasks: 0, completed_tasks_today: 0,
  planned_minutes_today: 0, active_session: null,
};

function titleFor(page: Page): string {
  return navigation.find((item) => item.id === page)?.label ?? 'Overview';
}

function Modal({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-header"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></header>
        {children}
      </section>
    </div>
  );
}

function ProgressBar({ value, tone = 'blue' }: { value: number; tone?: 'blue' | 'green' | 'amber' }) {
  const bounded = Math.max(0, Math.min(100, value));
  return <div className={`progress-track ${tone}`}><span style={{ width: `${bounded}%` }} /></div>;
}

function Pill({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'green' | 'amber' | 'blue' | 'red' }) {
  return <span className={`pill ${tone}`}>{children}</span>;
}

function GoalForm({ initial, onSave, onCancel }: { initial: GoalItem | null; onSave: (value: Parameters<typeof api.saveGoal>[0]) => Promise<void>; onCancel: () => void }) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [category, setCategory] = useState(initial?.category ?? 'Career');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [targetDate, setTargetDate] = useState(initial?.target_date ?? '');
  const [status, setStatus] = useState(initial?.status ?? 'active');
  const [progressMode, setProgressMode] = useState(initial?.progress_mode ?? 'tasks');
  const [progress, setProgress] = useState(initial?.progress_percent ?? 0);
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await onSave({ id: initial?.id, title, category, description: description || null, target_date: targetDate || null, status, progress_mode: progressMode, progress_percent: progress });
    } finally { setSaving(false); }
  };
  return <form onSubmit={submit} className="form-stack">
    <label>Goal title<input required autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Move into a backend engineering role" /></label>
    <div className="form-row"><label>Category<input value={category} onChange={(event) => setCategory(event.target.value)} placeholder="Career, learning, personal…" /></label><label>Target date<input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} /></label></div>
    <label>Description<textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe the outcome and why it matters." /></label>
    <div className="form-row"><label>Status<select value={status} onChange={(event) => setStatus(event.target.value as GoalItem['status'])}><option value="active">Active</option><option value="paused">Paused</option><option value="completed">Completed</option><option value="archived">Archived</option></select></label><label>Progress calculation<select value={progressMode} onChange={(event) => setProgressMode(event.target.value as GoalItem['progress_mode'])}><option value="tasks">From linked tasks</option><option value="manual">Manual progress</option></select></label></div>
    {progressMode === 'manual' && <label className="range-field">Manual progress <strong>{progress}%</strong><input type="range" min="0" max="100" value={progress} onChange={(event) => setProgress(Number(event.target.value))} /></label>}
    <div className="modal-actions"><button type="button" className="button secondary" onClick={onCancel}>Cancel</button><button className="button primary" disabled={saving}>{saving ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />}{initial ? 'Save changes' : 'Create goal'}</button></div>
  </form>;
}

function ProjectForm({ initial, goals, onSave, onCancel }: { initial: ProjectItem | null; goals: GoalItem[]; onSave: (value: Parameters<typeof api.saveProject>[0]) => Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [goalId, setGoalId] = useState(initial?.goal_id ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [targetDate, setTargetDate] = useState(initial?.target_date ?? '');
  const [status, setStatus] = useState(initial?.status ?? 'active');
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true);
    try { await onSave({ id: initial?.id, name, goal_id: goalId || null, description: description || null, status, target_date: targetDate || null }); }
    finally { setSaving(false); }
  };
  return <form onSubmit={submit} className="form-stack">
    <label>Project name<input autoFocus required value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Portfolio platform" /></label>
    <div className="form-row three"><label>Supports goal<select value={goalId} onChange={(event) => setGoalId(event.target.value)}><option value="">No linked goal</option>{goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}</select></label><label>Target date<input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} /></label><label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="active">Active</option><option value="paused">Paused</option><option value="completed">Completed</option><option value="archived">Archived</option></select></label></div>
    <label>Description<textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What will this project deliver?" /></label>
    <div className="modal-actions"><button type="button" className="button secondary" onClick={onCancel}>Cancel</button><button className="button primary" disabled={saving}>{saving ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />}{initial ? 'Save changes' : 'Create project'}</button></div>
  </form>;
}

function TaskForm({ initial, goals, projects, defaultProjectId, defaultGoalId, onSave, onCancel }: { initial: TaskItem | null; goals: GoalItem[]; projects: ProjectItem[]; defaultProjectId?: string | null; defaultGoalId?: string | null; onSave: (value: Parameters<typeof api.saveTask>[0]) => Promise<void>; onCancel: () => void }) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [category, setCategory] = useState(initial?.category ?? 'General');
  const [priority, setPriority] = useState(initial?.priority ?? 'P2');
  const [estimated, setEstimated] = useState(initial?.estimated_minutes ?? 60);
  const [planned, setPlanned] = useState(initial ? initial.planned_minutes : 60);
  const [goalId, setGoalId] = useState(initial?.goal_id ?? defaultGoalId ?? '');
  const [projectId, setProjectId] = useState(initial?.project_id ?? defaultProjectId ?? '');
  const [dueDate, setDueDate] = useState(initial?.due_date ?? '');
  const [criteria, setCriteria] = useState(initial?.completion_criteria ?? '');
  const [scheduledDate, setScheduledDate] = useState(initial?.scheduled_date ?? todayLocal());
  const [scheduledStart, setScheduledStart] = useState(initial?.scheduled_start ?? '');
  const [locked, setLocked] = useState(initial?.is_locked ?? false);
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true);
    try {
      await onSave({ id: initial?.id, title, description: description || null, category, priority, estimated_minutes: Number(estimated), planned_minutes: Number(planned), project_id: projectId || null, goal_id: goalId || null, due_date: dueDate || null, completion_criteria: criteria || null, status: initial?.status ?? 'todo', scheduled_date: scheduledStart ? scheduledDate : null, scheduled_start: scheduledStart || null, is_locked: locked });
    } finally { setSaving(false); }
  };
  return <form onSubmit={submit} className="form-stack">
    <label>Task title<input autoFocus required value={title} onChange={(event) => setTitle(event.target.value)} placeholder="What needs to get done?" /></label>
    <label>Description<textarea rows={2} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Add useful context or instructions." /></label>
    <div className="form-row three"><label>Priority<select value={priority} onChange={(event) => setPriority(event.target.value as typeof priority)}><option value="P0">P0 · Critical</option><option value="P1">P1 · High</option><option value="P2">P2 · Normal</option><option value="P3">P3 · Low</option></select></label><label>Category<input value={category} onChange={(event) => setCategory(event.target.value)} placeholder="Development" /></label><label>Due date<input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label></div>
    <div className="form-row"><label>Estimated effort (minutes)<input type="number" min="5" max="1440" value={estimated} onChange={(event) => setEstimated(Number(event.target.value))} /></label><label>Planned session (minutes)<input type="number" min="0" max="1440" value={planned} onChange={(event) => setPlanned(Number(event.target.value))} /><small>Set to 0 to use the estimate in automatic planning.</small></label></div>
    <div className="form-row"><label>Linked goal<select value={goalId} onChange={(event) => setGoalId(event.target.value)}><option value="">No linked goal</option>{goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}</select></label><label>Project<select value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">No project</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label></div>
    <label>Completion criteria<textarea rows={2} value={criteria} onChange={(event) => setCriteria(event.target.value)} placeholder="How will you know this task is complete?" /></label>
    <div className="schedule-inline"><div><strong>Optional manual time block</strong><p>Choose a date and start time to place this task manually.</p></div><div className="schedule-fields"><input aria-label="Scheduled date" type="date" value={scheduledDate} onChange={(event) => setScheduledDate(event.target.value)} /><input aria-label="Start time" type="time" value={scheduledStart} onChange={(event) => setScheduledStart(event.target.value)} /></div></div>
    <label className="checkbox-row"><input type="checkbox" checked={locked} onChange={(event) => setLocked(event.target.checked)} /><span><strong>Lock this time block</strong><small>Automatic scheduling will preserve it. A date, start time and duration are required.</small></span></label>
    <div className="modal-actions"><button type="button" className="button secondary" onClick={onCancel}>Cancel</button><button className="button primary" disabled={saving}>{saving ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />}{initial ? 'Save changes' : 'Create task'}</button></div>
  </form>;
}

function TaskCard({ task, onEdit, onStart, onComplete, onDelete, sessionActive }: { task: TaskItem; onEdit: () => void; onStart: () => void; onComplete: () => void; onDelete: () => void; sessionActive: boolean }) {
  const priorityTone = task.priority === 'P0' ? 'red' : task.priority === 'P1' ? 'amber' : 'muted';
  const statusTone = task.status === 'completed' ? 'green' : task.status === 'blocked' ? 'amber' : task.status === 'in_progress' ? 'blue' : 'muted';
  const statusLabel = task.status === 'in_progress' ? 'In progress' : task.status === 'todo' ? 'To do' : task.status === 'blocked' ? 'Blocked' : 'Completed';
  return <article className="task-card">
    <div className="task-main"><span className={`priority-dot ${task.priority.toLowerCase()}`} /><div className="task-copy"><div className="task-title-row"><h3>{task.title}</h3><Pill tone={priorityTone}>{task.priority}</Pill></div><p>{task.description || task.completion_criteria || 'No additional details'}</p><div className="meta-row"><span>{task.category}</span>{task.project_title && <span><FolderKanban size={12} />{task.project_title}</span>}{task.goal_title && <span><Goal size={12} />{task.goal_title}</span>}{task.due_date && <span><CalendarClock size={12} />Due {prettyDate(task.due_date)}</span>}</div></div></div>
    <div className="task-side"><strong>{formatMinutes(task.planned_minutes || task.estimated_minutes)}</strong><small>{task.planned_minutes ? 'planned' : 'estimated'}</small><div className="task-actions"><button className="icon-button small" title="Edit task" onClick={onEdit}><Settings2 size={14} /></button>{task.status !== 'completed' && <button className="icon-button small" title="Mark complete" onClick={onComplete}><CheckCircle2 size={14} /></button>}{task.status !== 'completed' && <button className="icon-button small start" title="Start session" disabled={sessionActive} onClick={onStart}><Play size={13} /></button>}<button className="icon-button small danger" title="Delete task" onClick={onDelete}><Trash2 size={13} /></button></div></div>
    <Pill tone={statusTone}>{statusLabel}</Pill>
  </article>;
}

export default function App() {
  const [page, setPage] = useState<Page>('overview');
  const [dashboardProjectId, setDashboardProjectId] = useState<string | null>(null);
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [settings, setSettings] = useState<ScheduleSettings>({ mode: 'manual', day_start: '09:00', day_end: '18:00', daily_target_minutes: 360, break_minutes: 10 });
  const [stats, setStats] = useState<DashboardStats>(emptyStats);
  const [session, setSession] = useState<TaskSession | null>(null);
  const [recentSessions, setRecentSessions] = useState<TaskSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [appVersion, setAppVersion] = useState('0.1.0');
  const [notice, setNotice] = useState<Notice>(null);
  const [nowTick, setNowTick] = useState(Date.now());
  const [goalEditor, setGoalEditor] = useState<GoalItem | null | undefined>(undefined);
  const [projectEditor, setProjectEditor] = useState<ProjectItem | null | undefined>(undefined);
  const [taskEditor, setTaskEditor] = useState<TaskItem | null | undefined>(undefined);
  const [taskDefaultProjectId, setTaskDefaultProjectId] = useState<string | null>(null);
  const [taskDefaultGoalId, setTaskDefaultGoalId] = useState<string | null>(null);
  const [pendingPlannerAssignment, setPendingPlannerAssignment] = useState<{ horizon: PlanHorizon; period_start: string; period_end: string | null } | null>(null);

  const refreshData = useCallback(async () => {
    const [nextGoals, nextProjects, nextTasks, nextSettings, nextStats, nextSession, nextRecentSessions, info] = await Promise.all([
      api.goals(), api.projects(), api.tasks(), api.scheduleSettings(), api.dashboardStats(), api.activeSession(), api.recentSessions(), api.appInfo(),
    ]);
    setGoals(nextGoals); setProjects(nextProjects); setTasks(nextTasks); setSettings(nextSettings);
    setStats(nextStats); setSession(nextSession); setRecentSessions(nextRecentSessions); setAppVersion(info.version);
  }, []);

  useEffect(() => {
    refreshData().catch((error: unknown) => setNotice({ kind: 'error', message: String(error) })).finally(() => setLoading(false));
  }, [refreshData]);

  useEffect(() => {
    if (session?.status !== 'active') return;
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [session?.id, session?.status, session?.last_resumed_at]);

  const withFeedback = async (operation: () => Promise<void>, successMessage: string) => {
    try { await operation(); await refreshData(); setNotice({ kind: 'success', message: successMessage }); }
    catch (error) { setNotice({ kind: 'error', message: error instanceof Error ? error.message : String(error) }); }
  };

  const handleGoalSave = async (value: Parameters<typeof api.saveGoal>[0]) => withFeedback(async () => { await api.saveGoal(value); setGoalEditor(undefined); }, 'Goal saved locally.');
  const handleProjectSave = async (value: Parameters<typeof api.saveProject>[0]) => withFeedback(async () => { await api.saveProject(value); setProjectEditor(undefined); }, 'Project saved locally.');
  const handleTaskSave = async (value: Parameters<typeof api.saveTask>[0]) => withFeedback(async () => {
    const savedTask = await api.saveTask(value);
    if (pendingPlannerAssignment) {
      try { await api.savePlannerEntry({ task_id: savedTask.id, horizon: pendingPlannerAssignment.horizon, period_start: pendingPlannerAssignment.period_start, period_end: pendingPlannerAssignment.period_end, note: null }); }
      catch (error) { setTaskEditor(savedTask); throw error; }
    }
    setTaskEditor(undefined); setTaskDefaultProjectId(null); setTaskDefaultGoalId(null); setPendingPlannerAssignment(null);
  }, pendingPlannerAssignment ? 'Task created and added to this plan.' : 'Task saved locally.');
  const startSession = async (taskId: string) => withFeedback(async () => { await api.startSession(taskId); }, 'Task session started.');
  const changeSession = async (action: 'pause' | 'resume' | 'finish' | 'cancel') => {
    if (!session) return;
    await withFeedback(async () => { await api.sessionAction(session.id, action); }, action === 'finish' ? 'Task session finished.' : action === 'pause' ? 'Session paused.' : action === 'resume' ? 'Session resumed.' : 'Session cancelled.');
  };
  const updateTaskStatus = async (task: TaskItem, status: string) => withFeedback(async () => { await api.setTaskStatus(task.id, status); }, status === 'completed' ? 'Task marked complete.' : 'Task status updated.');
  const createTaskForProject = (projectId: string) => { setPendingPlannerAssignment(null); setTaskDefaultGoalId(null); setTaskDefaultProjectId(projectId); setTaskEditor(null); };
  const createTaskForGoal = (goalId: string) => { setPendingPlannerAssignment(null); setTaskDefaultProjectId(null); setTaskDefaultGoalId(goalId); setTaskEditor(null); };
  const openNewTask = () => { setTaskDefaultProjectId(null); setTaskDefaultGoalId(null); setPendingPlannerAssignment(null); setTaskEditor(null); };
  const closeTaskEditor = () => { setTaskEditor(undefined); setTaskDefaultProjectId(null); setTaskDefaultGoalId(null); setPendingPlannerAssignment(null); };
  const openNewTaskForPlan = (horizon: PlanHorizon, period: { start: string; end: string | null }) => {
    setTaskDefaultProjectId(null);
    setPendingPlannerAssignment({ horizon, period_start: period.start, period_end: period.end });
    setTaskEditor(null);
  };

  const deleteEntity = async (kind: 'goal' | 'project' | 'task', id: string) => {
    const confirmed = window.confirm(`Delete this ${kind}? This cannot be undone.`);
    if (!confirmed) return;
    await withFeedback(async () => {
      if (kind === 'goal') await api.deleteGoal(id);
      if (kind === 'project') await api.deleteProject(id);
      if (kind === 'task') await api.deleteTask(id);
    }, `${kind[0].toUpperCase()}${kind.slice(1)} deleted.`);
  };

  const sessionElapsed = useMemo(() => {
    if (!session) return 0;
    const activeSeconds = session.status === 'active' && session.last_resumed_at
      ? Math.max(0, Math.floor((nowTick - new Date(session.last_resumed_at).getTime()) / 1000)) : 0;
    return session.elapsed_seconds + activeSeconds;
  }, [session, nowTick]);

  const todayTasks = tasks.filter((task) => task.scheduled_date === todayLocal());
  const todayPlannedMinutes = todayTasks.reduce((sum, task) => sum + task.planned_minutes, 0);

  if (loading) return <div className="loading-screen"><div className="brand-mark">F</div><LoaderCircle className="spin" size={20} /><span>Opening your local workspace…</span></div>;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark">F</div><div><strong>FocusOS</strong><span>Personal productivity system</span></div></div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="navigation">{navigation.map(({ id, label, icon: Icon }) => <button key={id} className={`nav-item ${page === id ? 'active' : ''}`} onClick={() => setPage(id)}><Icon size={17} strokeWidth={1.8} /><span>{label}</span></button>)}</nav>
        <div className="sidebar-bottom"><div className="sidebar-section"><span className="workspace-label">QUICK CREATE</span><button className="quick-link" onClick={() => setGoalEditor(null)}><Plus size={14} />New long-term goal</button><button className="quick-link" onClick={openNewTask}><Plus size={14} />New task</button></div><button className="nav-item" onClick={() => setNotice({ kind: 'success', message: `FocusOS ${appVersion} · SQLite local storage` })}><Settings2 size={17} /><span>App information</span></button><div className="local-status"><span className="status-dot" /> Local data only <span className="version-label">v{appVersion}</span></div></div>
      </aside>

      <main className="main-panel">
        <header className="topbar"><div><span className="eyebrow">YOUR WORKSPACE</span><h1>{titleFor(page)}</h1></div><div className="topbar-right"><span className="topbar-date">{new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</span><button className="icon-button" title="Refresh data" onClick={() => refreshData().catch((error) => setNotice({ kind: 'error', message: String(error) }))}><RefreshCw size={16} /></button></div></header>
        {notice && <div className={`notice ${notice.kind}`}><span>{notice.message}</span><button onClick={() => setNotice(null)} aria-label="Dismiss"><X size={14} /></button></div>}

        {page === 'overview' && <DashboardView stats={stats} goals={goals} tasks={tasks} recentSessions={recentSessions} todayPlannedMinutes={todayPlannedMinutes} session={session} sessionElapsed={sessionElapsed} onNavigate={setPage} onCreateTask={openNewTask} onStart={startSession} onPause={() => changeSession('pause')} onResume={() => changeSession('resume')} onFinish={() => changeSession('finish')} />}
        {page === 'goals' && <GoalsView goals={goals} projects={projects} tasks={tasks} sessionActive={!!session} onOpenProject={(id) => { setDashboardProjectId(id); setPage('projects'); }} onCreate={() => setGoalEditor(null)} onEdit={setGoalEditor} onDelete={(id) => deleteEntity('goal', id)} onCreateTask={createTaskForGoal} onEditTask={setTaskEditor} onStart={startSession} onComplete={(task) => updateTaskStatus(task, 'completed')} onDeleteTask={(id) => deleteEntity('task', id)} />}
        {page === 'projects' && <ProjectsView projects={projects} tasks={tasks} sessionActive={!!session} initialProjectId={dashboardProjectId} onCreate={() => setProjectEditor(null)} onEdit={setProjectEditor} onDelete={(id) => deleteEntity('project', id)} onCreateTask={createTaskForProject} onEditTask={setTaskEditor} onStart={startSession} onComplete={(task) => updateTaskStatus(task, 'completed')} />}
        {page === 'tasks' && <TasksView tasks={tasks} goals={goals} projects={projects} sessionActive={!!session} onCreate={openNewTask} onEdit={setTaskEditor} onStart={startSession} onComplete={(task) => updateTaskStatus(task, 'completed')} onDelete={(id) => deleteEntity('task', id)} />}
        {page === 'calendar' && <CalendarView tasks={tasks} projects={projects} onOpenTask={(id) => { const task = tasks.find((item) => item.id === id); if (task) setTaskEditor(task); }} />}
        {page === 'planner' && <PlannerView settings={settings} tasks={tasks} projects={projects} onCreateTaskForPlan={openNewTaskForPlan} onSaveSettings={async (value) => withFeedback(async () => { await api.saveScheduleSettings(value); }, 'Planning preferences saved.')} onGenerate={async (day) => withFeedback(async () => { await api.generatePlan(day); }, 'Automatic plan generated.')} onEditTask={setTaskEditor} onCreateTask={openNewTask} />}
      </main>

      {session && <SessionDock session={session} elapsed={sessionElapsed} onPause={() => changeSession('pause')} onResume={() => changeSession('resume')} onFinish={() => changeSession('finish')} />}

      {goalEditor !== undefined && <Modal title={goalEditor ? 'Edit long-term goal' : 'Create a long-term goal'} subtitle="Define an outcome you want to move toward." onClose={() => setGoalEditor(undefined)}><GoalForm initial={goalEditor} onSave={handleGoalSave} onCancel={() => setGoalEditor(undefined)} /></Modal>}
      {projectEditor !== undefined && <Modal title={projectEditor ? 'Edit project' : 'Create a project'} subtitle="A project is a deliverable or workstream that supports an outcome." onClose={() => setProjectEditor(undefined)}><ProjectForm initial={projectEditor} goals={goals} onSave={handleProjectSave} onCancel={() => setProjectEditor(undefined)} /></Modal>}
      {taskEditor !== undefined && <Modal title={taskEditor ? 'Edit task' : 'Create a task'} subtitle="Set an estimate, priority and optional place in your plan." onClose={closeTaskEditor}><TaskForm initial={taskEditor} goals={goals} projects={projects} defaultProjectId={taskDefaultProjectId} defaultGoalId={taskDefaultGoalId} onSave={handleTaskSave} onCancel={closeTaskEditor} /></Modal>}
    </div>
  );
}

function DashboardView({ stats, goals, tasks, recentSessions, todayPlannedMinutes, session, sessionElapsed, onNavigate, onCreateTask, onStart, onPause, onResume, onFinish }: {
  stats: DashboardStats; goals: GoalItem[]; tasks: TaskItem[]; recentSessions: TaskSession[]; todayPlannedMinutes: number;
  session: TaskSession | null; sessionElapsed: number; onNavigate: (page: Page) => void; onCreateTask: () => void;
  onStart: (taskId: string) => void; onPause: () => void; onResume: () => void; onFinish: () => void;
}) {
  const topGoals = goals.filter((goal) => goal.status === 'active').slice(0, 3);
  const nextTasks = tasks.filter((task) => task.status !== 'completed').slice(0, 4);
  return <div className="page-content">
    <section className="welcome-card"><div><span className="eyebrow">MAKE PROGRESS ON WHAT MATTERS</span><h2>Small, focused sessions.<br />Meaningful long-term progress.</h2><p>Connect the work you do today to the outcomes you're building toward.</p><button className="button light" onClick={onCreateTask}><Plus size={15} />Add a task</button></div><div className="welcome-orbit"><Target size={45} strokeWidth={1.2} /></div></section>
    <div className="stat-grid"><StatCard label="ACTIVE GOALS" value={stats.active_goals} hint="Long-term outcomes" icon={<Goal size={16} />} /><StatCard label="ACTIVE PROJECTS" value={stats.active_projects} hint="Workstreams in motion" icon={<FolderKanban size={16} />} /><StatCard label="OPEN TASKS" value={stats.open_tasks} hint="Actions still to do" icon={<ListTodo size={16} />} /><StatCard label="PLANNED TODAY" value={formatMinutes(Math.max(todayPlannedMinutes, stats.planned_minutes_today))} hint={`${stats.completed_tasks_today} tasks completed today`} icon={<Clock3 size={16} />} /></div>
    {session && <section className="active-session-card"><div className="session-pulse"><span /></div><div className="session-info"><span className="eyebrow">CURRENT TASK SESSION</span><h3>{session.task_title}</h3><p>{session.status === 'paused' ? 'Paused · timer is not accruing' : 'In progress · keep your attention on this task'}</p></div><strong className="session-clock">{formatDuration(sessionElapsed)}</strong><div className="session-controls">{session.status === 'active' ? <button className="button secondary" onClick={onPause}><Pause size={14} />Pause</button> : <button className="button secondary" onClick={onResume}><Play size={14} />Resume</button>}<button className="button primary" onClick={onFinish}><Check size={14} />Finish session</button></div></section>}
    <div className="content-grid">
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">YOUR LONG-TERM DIRECTION</span><h2>Active goals</h2></div><button className="text-action" onClick={() => onNavigate('goals')}>All goals <ArrowUpRight size={14} /></button></div>
        {topGoals.length ? <div className="goal-mini-list">{topGoals.map((goal) => <div className="goal-mini" key={goal.id}><div className="goal-mini-top"><div><span className="category-label">{goal.category}</span><h3>{goal.title}</h3></div><strong>{goal.progress_percent}%</strong></div><ProgressBar value={goal.progress_percent} /><div className="goal-mini-bottom"><span>{goal.progress_mode === 'tasks' ? `${goal.completed_tasks}/${goal.total_tasks} tasks complete` : 'Manual progress'}</span><span>{prettyDate(goal.target_date)}</span></div></div>)}</div> : <EmptyState title="No long-term goals yet" text="Start with a career, project, learning or personal outcome." action="Create your first goal" onClick={() => onNavigate('goals')} />}
      </section>
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">NEXT ACTIONS</span><h2>Tasks to move forward</h2></div><button className="text-action" onClick={() => onNavigate('tasks')}>All tasks <ArrowUpRight size={14} /></button></div>
        {nextTasks.length ? <div className="compact-task-list">{nextTasks.map((task) => <div className="compact-task" key={task.id}><div className={`priority-dot ${task.priority.toLowerCase()}`} /><div className="compact-task-copy"><strong>{task.title}</strong><span>{task.project_title || task.category} · {formatMinutes(task.planned_minutes || task.estimated_minutes)}</span></div><button className="icon-button small start" disabled={!!session} title="Start task session" onClick={() => onStart(task.id)}><Play size={13} /></button></div>)}</div> : <EmptyState title="No tasks in your list" text="Break a goal into the next concrete action." action="Create a task" onClick={onCreateTask} />}
      </section>
    </div>
    <section className="panel recent-sessions-panel"><div className="panel-heading"><div><span className="eyebrow">RECENT WORK</span><h2>Finished task sessions</h2></div><History size={17} className="muted-icon" /></div>{recentSessions.length ? <div className="recent-session-list">{recentSessions.map((item) => <div className="recent-session-row" key={item.id}><div className="recent-session-icon"><Check size={14} /></div><div className="recent-session-copy"><strong>{item.task_title}</strong><span>{new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(item.started_at))}</span></div><strong className="recent-session-duration">{formatDuration(item.elapsed_seconds)}</strong><Pill tone={item.status === 'completed' ? 'green' : 'muted'}>{item.status}</Pill></div>)}</div> : <div className="recent-empty">Finished task sessions will appear here after you complete your first session.</div>}</section>
    <section className="bottom-strip"><div className="bottom-strip-icon"><Sparkles size={17} /></div><div><strong>Start with a clear next action</strong><p>Phase 1 keeps scheduling and progress calculations deterministic. Activity-aware classification and deeper analytics will arrive in later phases.</p></div><button className="text-action" onClick={() => onNavigate('planner')}>Open planner <ArrowUpRight size={14} /></button></section>
  </div>;
}

function StatCard({ label, value, hint, icon }: { label: string; value: string | number; hint: string; icon: ReactNode }) {
  return <div className="stat-card"><div className="stat-top"><span>{label}</span><div className="stat-icon">{icon}</div></div><strong>{value}</strong><small>{hint}</small></div>;
}

function EmptyState({ title, text, action, onClick }: { title: string; text: string; action: string; onClick: () => void }) {
  return <div className="empty-state"><div className="empty-symbol"><CircleDot size={20} /></div><strong>{title}</strong><p>{text}</p><button className="button secondary" onClick={onClick}><Plus size={14} />{action}</button></div>;
}

function GoalsView({ goals, projects, tasks, sessionActive, onOpenProject, onCreate, onEdit, onDelete, onCreateTask, onEditTask, onStart, onComplete, onDeleteTask }: {
  goals: GoalItem[]; projects: ProjectItem[]; tasks: TaskItem[]; sessionActive: boolean; onOpenProject: (id: string) => void;
  onCreate: () => void; onEdit: (goal: GoalItem) => void; onDelete: (id: string) => void;
  onCreateTask: (goalId: string) => void; onEditTask: (task: TaskItem) => void;
  onStart: (id: string) => void; onComplete: (task: TaskItem) => void; onDeleteTask: (id: string) => void;
}) {
  const [filter, setFilter] = useState('active');
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [taskFilter, setTaskFilter] = useState('open');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (selectedGoalId && !goals.some((goal) => goal.id === selectedGoalId)) setSelectedGoalId(null);
  }, [goals, selectedGoalId]);

  const selectedGoal = goals.find((goal) => goal.id === selectedGoalId) ?? null;
  const goalProjects = selectedGoal ? projects.filter((project) => project.goal_id === selectedGoal.id) : [];
  const goalTasks = selectedGoal ? tasks.filter((task) => task.goal_id === selectedGoal.id) : [];

  if (selectedGoal) {
    const total = goalTasks.length;
    const completed = goalTasks.filter((task) => task.status === 'completed').length;
    const remaining = total - completed;
    const overdue = goalTasks.filter((task) => task.status !== 'completed' && !!task.due_date && task.due_date < todayLocal()).length;
    const toDo = goalTasks.filter((task) => task.status === 'todo').length;
    const inProgress = goalTasks.filter((task) => task.status === 'in_progress').length;
    const blocked = goalTasks.filter((task) => task.status === 'blocked').length;
    const taskProgress = total ? Math.round((completed / total) * 100) : 0;
    const progress = selectedGoal.progress_mode === 'manual' ? selectedGoal.progress_percent : taskProgress;
    const remainingPercent = total ? Math.round((remaining / total) * 100) : 0;
    const directTasks = goalTasks.filter((task) => !task.project_id).length;
    const projectLinkedTasks = total - directTasks;
    const plannedMinutes = goalTasks.reduce((sum, task) => sum + task.planned_minutes, 0);
    const estimatedMinutes = goalTasks.reduce((sum, task) => sum + task.estimated_minutes, 0);
    const categories = [...new Set(goalTasks.map((task) => task.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const visibleTasks = goalTasks.filter((task) =>
      (taskFilter === 'all' || (taskFilter === 'open' ? task.status !== 'completed' : task.status === taskFilter)) &&
      (priorityFilter === 'all' || task.priority === priorityFilter) &&
      (categoryFilter === 'all' || task.category === categoryFilter) &&
      `${task.title} ${task.description ?? ''} ${task.completion_criteria ?? ''} ${task.category} ${task.project_title ?? ''}`.toLowerCase().includes(search.trim().toLowerCase())
    );

    return <div className="page-content goal-dashboard-page">
      <div className="goal-detail-topbar">
        <button className="goal-back-button" onClick={() => { setSelectedGoalId(null); setSearch(''); setTaskFilter('open'); setPriorityFilter('all'); setCategoryFilter('all'); }}><ArrowLeft size={14} />All goals</button>
        <div className="card-actions">
          <button className="button secondary compact" onClick={() => onEdit(selectedGoal)}><Settings2 size={14} />Edit goal</button>
          <button className="icon-button small danger" onClick={() => onDelete(selectedGoal.id)} title="Delete goal"><Trash2 size={14} /></button>
        </div>
      </div>

      <PageIntro eyebrow="LONG-TERM GOAL DASHBOARD" title={selectedGoal.title} subtitle={selectedGoal.description || 'Review the projects, tasks, workload and progress connected to this outcome.'} action="Add task" onAction={() => onCreateTask(selectedGoal.id)} />

      <section className="goal-overview-panel">
        <div className="goal-overview-top">
          <div>
            <Pill tone={selectedGoal.status === 'active' ? 'green' : selectedGoal.status === 'completed' ? 'blue' : 'muted'}>{selectedGoal.status}</Pill>
            <div className="meta-row goal-overview-meta">
              <span><Target size={12} />{selectedGoal.category}</span>
              <span><CalendarClock size={12} />Target {prettyDate(selectedGoal.target_date)}</span>
              <span><FolderKanban size={12} />{goalProjects.length} linked projects</span>
              <span><ListTodo size={12} />{total} linked tasks</span>
            </div>
          </div>
          <div className="goal-completion-value"><strong>{progress}%</strong><span>{selectedGoal.progress_mode === 'manual' ? 'manual progress' : 'task-based progress'}</span></div>
        </div>
        <div className="project-progress-labels"><span>Goal progress</span><strong>{selectedGoal.progress_mode === 'manual' ? 'Manually set' : `${remainingPercent}% task workload remaining`}</strong></div>
        <ProgressBar value={progress} tone={progress === 100 ? 'green' : 'blue'} />
        <div className="goal-effort-row">
          <span><ListTodo size={13} /> Direct tasks <strong>{directTasks}</strong></span>
          <span><FolderKanban size={13} /> Project-linked tasks <strong>{projectLinkedTasks}</strong></span>
          <span><Clock3 size={13} /> Planned effort <strong>{formatMinutes(plannedMinutes)}</strong></span>
          <span><Target size={13} /> Estimated effort <strong>{formatMinutes(estimatedMinutes)}</strong></span>
        </div>
      </section>

      <div className="stat-grid goal-stat-grid">
        <StatCard label="TOTAL TASKS" value={total} hint="Direct + project-linked" icon={<ListTodo size={15} />} />
        <StatCard label="COMPLETED" value={completed} hint={`${taskProgress}% of linked tasks`} icon={<CheckCircle2 size={15} />} />
        <StatCard label="REMAINING" value={remaining} hint={`${remainingPercent}% of linked tasks`} icon={<Activity size={15} />} />
        <StatCard label="OVERDUE" value={overdue} hint="Unfinished tasks past due date" icon={<Flag size={15} />} />
      </div>

      <section className="goal-breakdown-panel">
        <div className="project-breakdown-heading">
          <div><span className="eyebrow">CURRENT WORKLOAD</span><h3>Task status breakdown</h3></div>
          <span>{remaining} open tasks</span>
        </div>
        <div className="goal-status-breakdown">
          <div><span className="status-dot todo" /><span>To do</span><strong>{toDo}</strong></div>
          <div><span className="status-dot in-progress" /><span>In progress</span><strong>{inProgress}</strong></div>
          <div><span className="status-dot blocked" /><span>Blocked</span><strong>{blocked}</strong></div>
          <div><span className="status-dot completed" /><span>Completed</span><strong>{completed}</strong></div>
        </div>
      </section>

      <section className="goal-projects-panel">
        <div className="project-breakdown-heading">
          <div><span className="eyebrow">WORKSTREAMS</span><h3>Related projects</h3><p>Projects explicitly connected to this long-term goal.</p></div>
          <span>{goalProjects.length} {goalProjects.length === 1 ? 'project' : 'projects'}</span>
        </div>
        {goalProjects.length ? <div className="goal-project-list">{goalProjects.map((project) => {
          const projectTasks = goalTasks.filter((task) => task.project_id === project.id);
          const projectTotal = projectTasks.length;
          const projectCompleted = projectTasks.filter((task) => task.status === 'completed').length;
          const projectProgress = projectTotal ? Math.round((projectCompleted / projectTotal) * 100) : 0;
          return <button type="button" className="goal-project-card goal-project-card-link" key={project.id} onClick={() => onOpenProject(project.id)}>
            <div className="goal-project-card-top"><div><h4>{project.name}</h4><p>{project.description || 'No project description.'}</p></div><Pill tone={project.status === 'active' ? 'green' : project.status === 'completed' ? 'blue' : 'muted'}>{project.status}</Pill></div>
            <div className="goal-project-meta"><span>{projectCompleted}/{projectTotal} linked tasks complete</span><span><CalendarClock size={12} />{prettyDate(project.target_date)}</span></div>
            <div className="project-progress-labels"><span>{projectProgress}% complete</span><strong>{projectTotal - projectCompleted} remaining</strong></div>
            <ProgressBar value={projectProgress} tone={projectProgress === 100 ? 'green' : 'blue'} />
          </button>;
        })}</div> : <div className="goal-project-empty">No projects are linked to this goal yet. Tasks can still be assigned directly to the goal.</div>}
      </section>

      <section className="goal-task-analyzer">
        <div className="project-breakdown-heading">
          <div><span className="eyebrow">TASK ANALYZER</span><h3>All goal tasks</h3><p>Tasks linked directly to this goal or through one of its connected projects.</p></div>
          <span>{visibleTasks.length} of {total} shown</span>
        </div>
        <div className="task-toolbar goal-task-toolbar">
          <input className="search-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search goal tasks…" />
          <select className="project-filter" aria-label="Filter by priority" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}><option value="all">All priorities</option><option value="P0">P0 · Critical</option><option value="P1">P1 · High</option><option value="P2">P2 · Normal</option><option value="P3">P3 · Low</option></select>
          <select className="project-filter" aria-label="Filter by category" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="all">All categories</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select>
          <div className="segmented">{[['open','Open'],['completed','Completed'],['all','All']].map(([key,label]) => <button key={key} className={taskFilter === key ? 'selected' : ''} onClick={() => setTaskFilter(key)}>{label}</button>)}</div>
        </div>
        {visibleTasks.length ? <div className="task-list goal-detail-task-list">{visibleTasks.map((task) => <TaskCard key={task.id} task={task} onEdit={() => onEditTask(task)} onStart={() => onStart(task.id)} onComplete={() => onComplete(task)} onDelete={() => onDeleteTask(task.id)} sessionActive={sessionActive} />)}</div> : <EmptyState title="No matching goal tasks" text="Change the filters or add the next task to this goal." action="Add task" onClick={() => onCreateTask(selectedGoal.id)} />}
      </section>
    </div>;
  }

  const filtered = goals.filter((goal) => filter === 'all' || goal.status === filter);
  return <div className="page-content">
    <PageIntro eyebrow="LONG-TERM DIRECTION" title="Build toward outcomes, not just busy days." subtitle="Track any meaningful outcome—career moves, a target role, projects, learning, freelance work or personal milestones." action="New goal" onAction={onCreate} />
    <div className="filter-row"><div className="segmented">{['active', 'paused', 'completed', 'all'].map((value) => <button key={value} className={filter === value ? 'selected' : ''} onClick={() => setFilter(value)}>{value[0].toUpperCase() + value.slice(1)}</button>)}</div><span className="subtle-count">{filtered.length} {filtered.length === 1 ? 'goal' : 'goals'}</span></div>
    {filtered.length ? <div className="goal-grid">{filtered.map((goal) => {
      const linkedTasks = tasks.filter((task) => task.goal_id === goal.id);
      const total = linkedTasks.length;
      const completed = linkedTasks.filter((task) => task.status === 'completed').length;
      const progress = goal.progress_mode === 'manual' ? goal.progress_percent : total ? Math.round((completed / total) * 100) : 0;
      const remaining = total - completed;
      return <article className="goal-card" key={goal.id}>
        <div className="goal-card-top"><Pill tone={goal.status === 'active' ? 'green' : goal.status === 'completed' ? 'blue' : 'muted'}>{goal.status}</Pill>
          <div className="card-actions">
            <button className="icon-button small" onClick={() => onCreateTask(goal.id)} title="Add task to goal"><Plus size={14} /></button>
            <button className="icon-button small" onClick={() => onEdit(goal)} title="Edit goal"><Settings2 size={14} /></button>
            <button className="icon-button small danger" onClick={() => onDelete(goal.id)} title="Delete goal"><Trash2 size={14} /></button>
          </div>
        </div>
        <span className="category-label">{goal.category}</span><h3>{goal.title}</h3><p>{goal.description || 'No description added yet.'}</p>
        <div className="goal-progress-row"><strong>{progress}%</strong><span>{goal.progress_mode === 'tasks' ? `${completed} of ${total} tasks complete` : `Manual progress · ${completed}/${total} tasks also tracked`}</span></div>
        <ProgressBar value={progress} tone="green" />
        <div className="goal-card-footer"><span><CalendarClock size={12} />{prettyDate(goal.target_date)}</span><span>{remaining} tasks remaining</span></div>
        <button className="goal-open-button" onClick={() => { setSelectedGoalId(goal.id); setTaskFilter('open'); setPriorityFilter('all'); setCategoryFilter('all'); setSearch(''); }}>Open goal dashboard <ArrowUpRight size={13} /></button>
      </article>;
    })}</div> : <EmptyState title="No goals in this view" text="Add an outcome and connect projects or tasks to it." action="Create a goal" onClick={onCreate} />}
  </div>;
}

function ProjectsView({ projects, tasks, sessionActive, initialProjectId, onCreate, onEdit, onDelete, onCreateTask, onEditTask, onStart, onComplete }: { projects: ProjectItem[]; tasks: TaskItem[]; sessionActive: boolean; initialProjectId?: string | null; onCreate: () => void; onEdit: (project: ProjectItem) => void; onDelete: (id: string) => void; onCreateTask: (projectId: string) => void; onEditTask: (task: TaskItem) => void; onStart: (id: string) => void; onComplete: (task: TaskItem) => void }) {
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(initialProjectId ?? null);
  const [taskFilter, setTaskFilter] = useState('open');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (selectedProjectId && !projects.some((project) => project.id === selectedProjectId)) {
      setSelectedProjectId(null);
    }
  }, [projects, selectedProjectId]);

  const selectedProject = projects.find((project) => project.id === selectedProjectId) ?? null;
  const projectTasks = selectedProject ? tasks.filter((task) => task.project_id === selectedProject.id) : [];

  if (selectedProject) {
    const total = projectTasks.length;
    const completed = projectTasks.filter((task) => task.status === 'completed').length;
    const remaining = total - completed;
    const completionPercent = total ? Math.round((completed / total) * 100) : 0;
    const remainingPercent = total ? Math.round((remaining / total) * 100) : 0;
    const today = todayLocal();
    const overdue = projectTasks.filter((task) => task.status !== 'completed' && !!task.due_date && task.due_date < today).length;
    const toDo = projectTasks.filter((task) => task.status === 'todo').length;
    const inProgress = projectTasks.filter((task) => task.status === 'in_progress').length;
    const blocked = projectTasks.filter((task) => task.status === 'blocked').length;
    const plannedMinutes = projectTasks.reduce((sum, task) => sum + task.planned_minutes, 0);
    const estimatedMinutes = projectTasks.reduce((sum, task) => sum + task.estimated_minutes, 0);
    const categories = [...new Set(projectTasks.map((task) => task.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const visibleTasks = projectTasks.filter((task) =>
      (taskFilter === 'all' || (taskFilter === 'open' ? task.status !== 'completed' : task.status === taskFilter)) &&
      (priorityFilter === 'all' || task.priority === priorityFilter) &&
      (categoryFilter === 'all' || task.category === categoryFilter) &&
      `${task.title} ${task.description ?? ''} ${task.completion_criteria ?? ''} ${task.category}`.toLowerCase().includes(search.trim().toLowerCase())
    );

    return <div className="page-content project-detail-page">
      <div className="project-detail-topbar">
        <button className="project-back-button" onClick={() => { setSelectedProjectId(null); setSearch(''); setTaskFilter('open'); setPriorityFilter('all'); setCategoryFilter('all'); }}><ArrowLeft size={14} className="project-back-icon" />All projects</button>
        <div className="card-actions">
          <button className="button secondary compact" onClick={() => onEdit(selectedProject)}><Settings2 size={14} />Edit project</button>
          <button className="icon-button small danger" onClick={() => onDelete(selectedProject.id)} title="Delete project"><Trash2 size={14} /></button>
        </div>
      </div>
      <PageIntro eyebrow="PROJECT DETAILS" title={selectedProject.name} subtitle={selectedProject.description || 'Review every task, deadline and progress metric for this project in one place.'} action="Add task" onAction={() => onCreateTask(selectedProject.id)} />

      <section className="project-overview-panel">
        <div className="project-overview-top">
          <div>
            <Pill tone={selectedProject.status === 'active' ? 'green' : selectedProject.status === 'completed' ? 'blue' : 'muted'}>{selectedProject.status}</Pill>
            <div className="meta-row project-overview-meta">
              <span>{selectedProject.goal_title ? <><Goal size={12} />{selectedProject.goal_title}</> : 'Independent project'}</span>
              <span><CalendarClock size={12} />Target {prettyDate(selectedProject.target_date)}</span>
              <span>{total} {total === 1 ? 'task' : 'tasks'} · {remaining} remaining</span>
            </div>
          </div>
          <div className="project-completion-value"><strong>{completionPercent}%</strong><span>complete</span></div>
        </div>
        <div className="project-progress-labels"><span>Task completion</span><strong>{remainingPercent}% remaining</strong></div>
        <ProgressBar value={completionPercent} tone={completionPercent === 100 ? 'green' : 'blue'} />
        <div className="project-effort-row">
          <span><Clock3 size={13} /> Planned effort <strong>{formatMinutes(plannedMinutes)}</strong></span>
          <span><Target size={13} /> Estimated effort <strong>{formatMinutes(estimatedMinutes)}</strong></span>
        </div>
      </section>

      <div className="stat-grid project-stat-grid">
        <StatCard label="TOTAL TASKS" value={total} hint="Assigned to this project" icon={<ListTodo size={15} />} />
        <StatCard label="COMPLETED" value={completed} hint={`${completionPercent}% of all tasks`} icon={<CheckCircle2 size={15} />} />
        <StatCard label="REMAINING" value={remaining} hint={`${remainingPercent}% of all tasks`} icon={<Activity size={15} />} />
        <StatCard label="OVERDUE" value={overdue} hint="Unfinished tasks past due date" icon={<Flag size={15} />} />
      </div>

      <section className="project-breakdown-panel">
        <div className="project-breakdown-heading">
          <div><span className="eyebrow">CURRENT WORKLOAD</span><h3>Task status breakdown</h3></div>
          <span>{blocked + inProgress + toDo} open tasks</span>
        </div>
        <div className="project-status-breakdown">
          <div><span className="status-dot todo" /><span>To do</span><strong>{toDo}</strong></div>
          <div><span className="status-dot in-progress" /><span>In progress</span><strong>{inProgress}</strong></div>
          <div><span className="status-dot blocked" /><span>Blocked</span><strong>{blocked}</strong></div>
          <div><span className="status-dot completed" /><span>Completed</span><strong>{completed}</strong></div>
        </div>
      </section>

      <section className="project-task-analyzer">
        <div className="project-breakdown-heading">
          <div><span className="eyebrow">TASK ANALYZER</span><h3>All project tasks</h3><p>Search, filter and manage tasks using the same controls as the global task view.</p></div>
          <span>{visibleTasks.length} of {total} shown</span>
        </div>
        <div className="task-toolbar project-task-toolbar">
          <input className="search-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search project tasks…" />
          <select className="project-filter" aria-label="Filter by priority" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}><option value="all">All priorities</option><option value="P0">P0 · Critical</option><option value="P1">P1 · High</option><option value="P2">P2 · Normal</option><option value="P3">P3 · Low</option></select>
          <select className="project-filter" aria-label="Filter by category" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="all">All categories</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select>
          <div className="segmented">{[['open','Open'],['completed','Completed'],['all','All']].map(([key,label]) => <button key={key} className={taskFilter === key ? 'selected' : ''} onClick={() => setTaskFilter(key)}>{label}</button>)}</div>
        </div>
        {visibleTasks.length ? <div className="task-list project-detail-task-list">{visibleTasks.map((task) => <TaskCard key={task.id} task={task} onEdit={() => onEditTask(task)} onStart={() => onStart(task.id)} onComplete={() => onComplete(task)} onDelete={() => onDelete(task.id)} sessionActive={sessionActive} />)}</div> : <EmptyState title="No matching project tasks" text="Change the filters or add the next task to this project." action="Add task" onClick={() => onCreateTask(selectedProject.id)} />}
      </section>
    </div>;
  }

  return <div className="page-content"><PageIntro eyebrow="WORKSTREAMS" title="Projects turn goals into deliverables." subtitle="Open any project to review all its tasks, completion progress, remaining workload and task-level analytics." action="New project" onAction={onCreate} />
    {projects.length ? <div className="project-list">{projects.map((project) => {
      const remaining = Math.max(0, project.total_tasks - project.completed_tasks);
      const completionPercent = project.total_tasks ? Math.round((project.completed_tasks / project.total_tasks) * 100) : 0;
      const remainingPercent = project.total_tasks ? Math.round((remaining / project.total_tasks) * 100) : 0;
      return <article className="project-card project-card-expanded" key={project.id}>
        <button className="project-open-button" onClick={() => { setSelectedProjectId(project.id); setTaskFilter('open'); setPriorityFilter('all'); setCategoryFilter('all'); setSearch(''); }}>
          <div className="project-symbol"><FolderKanban size={19} /></div>
          <div className="project-content">
            <div className="project-title-row"><h3>{project.name}</h3><Pill tone={project.status === 'active' ? 'green' : project.status === 'completed' ? 'blue' : 'muted'}>{project.status}</Pill></div>
            <p>{project.description || 'No project description.'}</p>
            <div className="meta-row"><span>{project.goal_title ? `Goal: ${project.goal_title}` : 'Independent project'}</span><span>{project.completed_tasks}/{project.total_tasks} tasks complete</span><span>{remaining} remaining · {remainingPercent}%</span><span><CalendarClock size={12} />{prettyDate(project.target_date)}</span></div>
            <div className="project-progress-labels"><span>{completionPercent}% complete</span><strong>{remaining} tasks remaining</strong></div>
            <ProgressBar value={completionPercent} tone={completionPercent === 100 ? 'green' : 'blue'} />
            <span className="project-open-hint">Open project details and task analytics <ArrowUpRight size={13} /></span>
          </div>
        </button>
        <div className="card-actions project-card-actions">
          <button className="icon-button small" onClick={() => onCreateTask(project.id)} title="Add task to project"><Plus size={14} /></button>
          <button className="icon-button small" onClick={() => onEdit(project)} title="Edit project"><Settings2 size={14} /></button>
          <button className="icon-button small danger" onClick={() => onDelete(project.id)} title="Delete project"><Trash2 size={14} /></button>
        </div>
      </article>;
    })}</div> : <EmptyState title="No projects yet" text="Create a project to group tasks and connect them to a larger goal." action="Create a project" onClick={onCreate} />}
  </div>;
}

function TasksView({ tasks, goals, projects, sessionActive, onCreate, onEdit, onStart, onComplete, onDelete }: { tasks: TaskItem[]; goals: GoalItem[]; projects: ProjectItem[]; sessionActive: boolean; onCreate: () => void; onEdit: (task: TaskItem) => void; onStart: (id: string) => void; onComplete: (task: TaskItem) => void; onDelete: (id: string) => void }) {
  const [filter, setFilter] = useState('open');
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const visible = tasks.filter((task) => (filter === 'all' || (filter === 'open' ? task.status !== 'completed' : task.status === filter)) && (projectFilter === 'all' || task.project_id === projectFilter) && `${task.title} ${task.description ?? ''} ${task.category} ${task.project_title ?? ''}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="page-content"><PageIntro eyebrow="DAILY EXECUTION" title="Turn intention into the next action." subtitle="Each task can link to a project or long-term goal, and can be tracked through focused sessions." action="New task" onAction={onCreate} />
    <div className="task-toolbar"><input className="search-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tasks…" /><select className="project-filter" aria-label="Filter by project" value={projectFilter} onChange={(event) => setProjectFilter(event.target.value)}><option value="all">All projects</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select><div className="segmented">{[['open','Open'],['completed','Completed'],['all','All']].map(([key,label]) => <button key={key} className={filter === key ? 'selected' : ''} onClick={() => setFilter(key)}>{label}</button>)}</div></div>
    {visible.length ? <div className="task-list">{visible.map((task) => <TaskCard key={task.id} task={task} onEdit={() => onEdit(task)} onStart={() => onStart(task.id)} onComplete={() => onComplete(task)} onDelete={() => onDelete(task.id)} sessionActive={sessionActive} />)}</div> : <EmptyState title="No matching tasks" text="Try a different filter or create a new task." action="Create a task" onClick={onCreate} />}
    <div className="small-context-note"><Goal size={14} /> {goals.length} goals · <FolderKanban size={14} /> {projects.length} projects available to link</div>
  </div>;
}

function PlannerView({ settings, tasks, projects, onCreateTaskForPlan, onSaveSettings, onGenerate, onEditTask, onCreateTask }: { settings: ScheduleSettings; tasks: TaskItem[]; projects: ProjectItem[]; onCreateTaskForPlan: (horizon: PlanHorizon, period: { start: string; end: string | null }) => void; onSaveSettings: (settings: ScheduleSettings) => Promise<void>; onGenerate: (day: string) => Promise<void>; onEditTask: (task: TaskItem) => void; onCreateTask: () => void }) {
  const [draft, setDraft] = useState(settings);
  const [day, setDay] = useState(todayLocal());
  const [horizon, setHorizon] = useState<'day' | PlanHorizon>('day');
  useEffect(() => setDraft(settings), [settings]);
  // Match the mobile carry-forward contract: when viewing today or a future day,
  // include every unfinished task scheduled before that day. Historical day views
  // must not show carry-forward items. Keep the original scheduled_date intact.
  const carriedForward = tasks
    .filter((task) => day >= todayLocal() && !!task.scheduled_date && task.scheduled_date < day && task.status !== 'completed')
    .sort((a, b) => (a.scheduled_date ?? '').localeCompare(b.scheduled_date ?? '') ||
      (a.scheduled_start ?? '').localeCompare(b.scheduled_start ?? '') ||
      a.created_at.localeCompare(b.created_at));
  const scheduled = tasks.filter((task) => task.scheduled_date === day).sort((a,b) => (a.scheduled_start ?? '').localeCompare(b.scheduled_start ?? ''));
  const planned = [...carriedForward, ...scheduled].reduce((sum, task) => sum + task.planned_minutes, 0);
  const handleSubmit = async (event: FormEvent) => { event.preventDefault(); await onSaveSettings(draft); };
  return <div className="page-content"><PageIntro eyebrow="PLANNING HORIZONS" title="Plan from today to long-term outcomes." subtitle="Daily time blocks handle execution; weekly, monthly, yearly and long-term lists organize the work across larger horizons." action="Add task" onAction={onCreateTask} />
    <div className="horizon-tabs">{([{id:'day',label:'Daily'},{id:'week',label:'Weekly'},{id:'month',label:'Monthly'},{id:'year',label:'Yearly'},{id:'long_term',label:'Long-term'}] as const).map((item) => <button key={item.id} className={horizon === item.id ? 'selected' : ''} onClick={() => setHorizon(item.id)}>{item.label}</button>)}</div>
    {horizon !== 'day' ? <HorizonPlanner horizon={horizon} tasks={tasks} projects={projects} onEditTask={onEditTask} onCreateTask={onCreateTaskForPlan} /> : <><div className="planner-layout"><section className="panel planner-settings"><div className="panel-heading"><div><span className="eyebrow">PLANNING PREFERENCES</span><h2>Scheduling mode</h2></div><Settings2 size={17} className="muted-icon" /></div>
      <div className="mode-cards"><button className={`mode-card ${draft.mode === 'manual' ? 'chosen' : ''}`} onClick={() => setDraft({ ...draft, mode: 'manual' })}><div className="mode-icon"><Clock3 size={18} /></div><strong>Manual</strong><span>You set the duration and optional time block for each task.</span>{draft.mode === 'manual' && <CheckCircle2 size={16} className="mode-check" />}</button><button className={`mode-card ${draft.mode === 'automatic' ? 'chosen' : ''}`} onClick={() => setDraft({ ...draft, mode: 'automatic' })}><div className="mode-icon"><Sparkles size={18} /></div><strong>Automatic</strong><span>Allocate tasks by priority, due date and available time.</span>{draft.mode === 'automatic' && <CheckCircle2 size={16} className="mode-check" />}</button></div>
      <form className="form-stack settings-form" onSubmit={handleSubmit}><div className="form-row"><label>Day starts<input type="time" value={draft.day_start} onChange={(event) => setDraft({ ...draft, day_start: event.target.value })} /></label><label>Day ends<input type="time" value={draft.day_end} onChange={(event) => setDraft({ ...draft, day_end: event.target.value })} /></label></div><div className="form-row"><label>Daily planned target (minutes)<input type="number" min="30" max="1440" value={draft.daily_target_minutes} onChange={(event) => setDraft({ ...draft, daily_target_minutes: Number(event.target.value) })} /></label><label>Break between tasks (minutes)<input type="number" min="0" max="60" value={draft.break_minutes} onChange={(event) => setDraft({ ...draft, break_minutes: Number(event.target.value) })} /></label></div><button className="button primary" type="submit"><Check size={14} />Save preferences</button></form>
    </section>
    <section className="panel plan-preview"><div className="panel-heading"><div><span className="eyebrow">DAY PLAN</span><h2>Scheduled tasks</h2></div><input className="date-compact" type="date" value={day} onChange={(event) => setDay(event.target.value)} /></div><div className="plan-summary"><div><span>Planned duration</span><strong>{formatMinutes(planned)}</strong></div><div><span>Tasks in plan</span><strong>{scheduled.length + carriedForward.length}</strong></div></div>{draft.mode === 'automatic' ? <button className="button primary full" onClick={() => onGenerate(day)}><Sparkles size={14} />Generate automatic plan</button> : <div className="inline-hint"><Clock3 size={15} /> Manual mode: edit a task to add its own date, start time and planned duration.</div>}
      {carriedForward.length > 0 && <div className="schedule-list carried-forward-list">
        <div className="eyebrow">CARRIED FORWARD · HIGH PRIORITY</div>
        {carriedForward.map((task) => <button className="schedule-row carried-forward-row" key={task.id} onClick={() => onEditTask(task)}>
          <div className="schedule-time">Overdue<small>{prettyDate(task.scheduled_date)}</small></div>
          <div className="schedule-task"><strong>{task.title}</strong><span>{task.category} · P0 · carried forward</span></div>
          <Pill tone="amber">High priority</Pill><ChevronDown size={14} />
        </button>)}
      </div>}
      {scheduled.length ? <div className="schedule-list">{scheduled.map((task) => <button className="schedule-row" key={task.id} onClick={() => onEditTask(task)}><div className="schedule-time">{task.scheduled_start || 'Flexible'}<small>{task.scheduled_end || formatMinutes(task.planned_minutes)}</small></div><div className="schedule-task"><strong>{task.title}</strong><span>{task.category} · {task.priority}</span></div>{task.is_locked && <Pill tone="blue">Locked</Pill>}<ChevronDown size={14} /></button>)}</div> : carriedForward.length === 0 ? <EmptyState title="Nothing scheduled for this day" text="Add a task with a manual time block or generate a plan from your open tasks." action="Create a task" onClick={onCreateTask} /> : null}
    </section></div>
    <DueDateVisibility tasks={tasks} projects={projects} periodStart={day} periodEnd={day} excludeTaskIds={scheduled.map((task) => task.id)} onEditTask={onEditTask} />
    <div className="planner-footnote"><Flag size={14} /> Automatic scheduling is deterministic: P0 → P1 → P2 → P3, then earliest due date, then creation order. Locked blocks are reserved first. It does not use an LLM.</div>
    </>}
  </div>;
}

function PageIntro({ eyebrow, title, subtitle, action, onAction }: { eyebrow: string; title: string; subtitle: string; action?: string; onAction?: () => void }) {
  return <div className="page-intro"><div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2><p>{subtitle}</p></div>{action && onAction && <button className="button primary" onClick={onAction}><Plus size={15} />{action}</button>}</div>;
}

function SessionDock({ session, elapsed, onPause, onResume, onFinish }: { session: TaskSession; elapsed: number; onPause: () => void; onResume: () => void; onFinish: () => void }) {
  return <div className="session-dock"><div className="dock-indicator"><span /></div><div className="dock-task"><small>{session.status === 'paused' ? 'SESSION PAUSED' : 'FOCUS SESSION'}</small><strong>{session.task_title}</strong></div><strong className="dock-timer">{formatDuration(elapsed)}</strong>{session.status === 'active' ? <button className="dock-button" onClick={onPause}><Pause size={14} />Pause</button> : <button className="dock-button" onClick={onResume}><Play size={14} />Resume</button>}<button className="dock-finish" onClick={onFinish} title="Finish session"><Check size={15} /></button>
  </div>;
}
