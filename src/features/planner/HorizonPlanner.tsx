/**
 * Purpose: HorizonPlanner manages task membership in weekly, monthly, yearly and
 * long-term lists. Function map: getPeriod calculates the visible period; refresh
 * loads joined planner rows; movePeriod navigates; submit associates an existing
 * task; removeEntry removes only that association; the component also requests a
 * new task pre-associated with the selected planning period.
 * Connected files: uses src/lib/api.ts for planner-entry CRUD, src/lib/format.ts
 * for display, contracts from src/types/domain.ts, and callbacks owned by
 * PlannerView/App in src/App.tsx. Commands are in src-tauri/src/commands/mod.rs.
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarRange, ChevronLeft, ChevronRight, Flag, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { formatMinutes, prettyDate } from '../../lib/format';
import type { PlanHorizon, PlannerEntry, ProjectItem, TaskItem } from '../../types/domain';
import DueDateVisibility from './DueDateVisibility';

type Props = { horizon: PlanHorizon; tasks: TaskItem[]; projects: ProjectItem[]; onEditTask: (task: TaskItem) => void; onCreateTask: (horizon: PlanHorizon, period: Period) => void };
type Period = { start: string; end: string | null; label: string };

/** Produces a Monday-start week, month, year or stable long-term period. */
function getPeriod(horizon: PlanHorizon, anchor: Date): Period {
  const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  if (horizon === 'long_term') return { start: '0001-01-01', end: null, label: 'Long-term priorities' };
  if (horizon === 'week') {
    const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const end = new Date(start); end.setDate(end.getDate() + 6);
    return { start: key(start), end: key(end), label: `${prettyDate(key(start))} – ${prettyDate(key(end))}` };
  }
  if (horizon === 'month') {
    const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    return { start: key(start), end: key(end), label: new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(start) };
  }
  const start = new Date(anchor.getFullYear(), 0, 1);
  const end = new Date(anchor.getFullYear(), 11, 31);
  return { start: key(start), end: key(end), label: String(anchor.getFullYear()) };
}

/** Task membership editor for one planner horizon and period. */
export default function HorizonPlanner({ horizon, tasks, projects, onEditTask, onCreateTask }: Props) {
  const [anchor, setAnchor] = useState(() => new Date());
  const [entries, setEntries] = useState<PlannerEntry[]>([]);
  const [taskId, setTaskId] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const period = useMemo(() => getPeriod(horizon, anchor), [horizon, anchor]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try { setEntries(await api.plannerEntries(horizon, period.start)); setMessage(null); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : String(cause)); }
    finally { setLoading(false); }
  }, [horizon, period.start]);
  // Task mutations can change display names/status; reload the joined planner rows.
  useEffect(() => { void refresh(); }, [refresh, tasks]);

  const assigned = useMemo(() => new Set(entries.map((entry) => entry.task_id)), [entries]);
  const available = tasks.filter((task) => !assigned.has(task.id));
  const openCount = entries.filter((entry) => entry.task_status !== 'completed').length;
  const plannedMinutes = entries.reduce((total, entry) => {
    const task = tasks.find((item) => item.id === entry.task_id);
    return total + (task?.planned_minutes || task?.estimated_minutes || 0);
  }, 0);

  const movePeriod = (direction: number) => {
    const next = new Date(anchor);
    if (horizon === 'week') next.setDate(next.getDate() + direction * 7);
    if (horizon === 'month') next.setMonth(next.getMonth() + direction);
    if (horizon === 'year') next.setFullYear(next.getFullYear() + direction);
    setAnchor(next);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!taskId) return;
    setSaving(true);
    try {
      await api.savePlannerEntry({ task_id: taskId, horizon, period_start: period.start, period_end: period.end, note: note.trim() || null });
      setTaskId(''); setNote(''); await refresh();
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : String(cause)); }
    finally { setSaving(false); }
  };

  const removeEntry = async (entry: PlannerEntry) => {
    try { await api.deletePlannerEntry(entry.id); await refresh(); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : String(cause)); }
  };

  const label = horizon === 'week' ? 'Weekly plan' : horizon === 'month' ? 'Monthly plan' : horizon === 'year' ? 'Yearly plan' : 'Long-term plan';
  return <div className="horizon-planner">
    <div className="horizon-toolbar">
      <div><span className="eyebrow">{label.toUpperCase()}</span><h2>{period.label}</h2><p>Assign existing tasks to this planning horizon. The same task can also appear in other horizons.</p></div>
      <div className="horizon-toolbar-actions">{horizon !== 'long_term' && <div className="calendar-nav"><button className="icon-button" title="Previous period" onClick={() => movePeriod(-1)}><ChevronLeft size={16} /></button><button className="icon-button" title="Next period" onClick={() => movePeriod(1)}><ChevronRight size={16} /></button></div>}<button className="button secondary" onClick={() => onCreateTask(horizon, period)}><Plus size={13} />New task for this plan</button></div>
    </div>
    <div className="horizon-summary"><div><span>Tasks in plan</span><strong>{entries.length}</strong></div><div><span>Still open</span><strong>{openCount}</strong></div><div><span>Estimated workload</span><strong>{formatMinutes(plannedMinutes)}</strong></div></div>
    <form className="horizon-add-form" onSubmit={submit}>
      <label className="horizon-task-select">Add a task<select required value={taskId} onChange={(event) => setTaskId(event.target.value)}><option value="">Choose an existing task…</option>{available.map((task) => <option key={task.id} value={task.id}>{task.title}{task.project_title ? ` · ${task.project_title}` : ''}</option>)}</select></label>
      <label className="horizon-note">Note (optional)<input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Outcome or milestone for this period" /></label>
      <button className="button primary" disabled={saving || !taskId}><Plus size={14} />{saving ? 'Adding…' : 'Add to plan'}</button>
    </form>
    {message && <div className="calendar-error" role="alert">{message}</div>}
    {loading ? <div className="calendar-loading">Loading plan…</div> : entries.length ? <div className="horizon-entry-list">{entries.map((entry) => {
      const task = tasks.find((item) => item.id === entry.task_id);
      return <article className="horizon-entry" key={entry.id}>
        <span className={`priority-dot ${entry.priority.toLowerCase()}`} />
        <button className="horizon-entry-main" onClick={() => task && onEditTask(task)}><strong>{entry.task_title}</strong><span>{entry.project_title || entry.goal_title || 'Unassigned project'} · {entry.priority} · {entry.task_status.replace('_', ' ')}</span>{entry.note && <small>{entry.note}</small>}</button>
        <span className="horizon-effort">{formatMinutes(task?.planned_minutes || task?.estimated_minutes || 0)}</span>
        <button className="icon-button small danger" aria-label={`Remove ${entry.task_title} from this plan`} onClick={() => void removeEntry(entry)}><Trash2 size={14} /></button>
      </article>;
    })}</div> : <div className="calendar-empty-day"><CalendarRange size={20} /><strong>No tasks assigned to this period.</strong><span>Choose a task above. It remains a single task record and can be linked to multiple plans.</span></div>}
    <DueDateVisibility tasks={tasks} projects={projects} periodStart={period.start} periodEnd={period.end} excludeTaskIds={entries.map((entry) => entry.task_id)} onEditTask={onEditTask} />
    <div className="planner-footnote"><Flag size={14} /> Planning assignments organize work; they do not duplicate tasks or task sessions.</div>
  </div>;
}
