/**
 * Purpose: CalendarView is the monthly calendar and selected-day analytics screen.
 * Function map: toDateKey creates local date keys; shiftMonth and goToMonth
 * navigate calendar months; goToday selects the current date; loadMonth retrieves
 * grouped monthly totals; loadDay retrieves selected-day task/session detail.
 * CalendarView renders the month grid and per-day analytics. Session time is
 * deliberately labeled as recorded time, not verified focus.
 * Connected files: calls src/lib/api.ts, uses contracts from src/types/domain.ts,
 * formats values with src/lib/format.ts, and is mounted by src/App.tsx.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Flag, ListChecks, Timer } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDuration, formatMinutes, prettyDate, todayLocal } from '../../lib/format';
import type { CalendarDaySummary, DayAnalytics, ProjectItem, TaskItem } from '../../types/domain';

type CalendarViewProps = { tasks: TaskItem[]; projects: ProjectItem[]; onOpenTask: (taskId: string) => void };

/** Returns a YYYY-MM-DD string using local calendar fields (not UTC). */
function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Adds calendar months while letting Date handle year rollover. */
function shiftMonth(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

/** Calendar screen: fetches one compact month aggregate and one selected-day detail. */
export default function CalendarView({ tasks, projects, onOpenTask }: CalendarViewProps) {
  const [month, setMonth] = useState(() => {
    const current = new Date();
    return new Date(current.getFullYear(), current.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState(todayLocal());
  const [summaries, setSummaries] = useState<CalendarDaySummary[]>([]);
  const [detail, setDetail] = useState<DayAnalytics | null>(null);
  const [loadingMonth, setLoadingMonth] = useState(true);
  const [loadingDay, setLoadingDay] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const monthStart = useMemo(() => toDateKey(month), [month]);
  const monthEnd = useMemo(() => toDateKey(shiftMonth(month, 1)), [month]);

  const loadMonth = useCallback(async () => {
    setLoadingMonth(true);
    try {
      const rows = await api.calendarMonth(monthStart, monthEnd);
      setSummaries(rows);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoadingMonth(false);
    }
  }, [monthEnd, monthStart]);

  const loadDay = useCallback(async () => {
    setLoadingDay(true);
    try {
      setDetail(await api.dayAnalytics(selectedDay));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoadingDay(false);
    }
  }, [selectedDay]);

  // Reload aggregate rows after parent task mutations (create/edit/complete/delete).
  useEffect(() => { void loadMonth(); void loadDay(); }, [tasks, loadMonth, loadDay]);

  const summaryByDay = useMemo(() => new Map(summaries.map((item) => [item.day, item])), [summaries]);
  const selectedProjects = useMemo(() => projects.filter((project) => project.target_date === selectedDay), [projects, selectedDay]);
  const firstWeekday = (month.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const monthCells: (number | null)[] = [...Array.from({ length: firstWeekday }, () => null), ...Array.from({ length: daysInMonth }, (_, index) => index + 1)];
  while (monthCells.length % 7 !== 0) monthCells.push(null);
  const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(month);

  const goToMonth = (amount: number) => {
    const next = shiftMonth(month, amount);
    setMonth(next);
    setSelectedDay(toDateKey(next));
  };
  const goToday = () => {
    const now = new Date();
    setMonth(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelectedDay(todayLocal());
  };

  return <div className="page-content">
    <div className="page-intro">
      <div><span className="eyebrow">TIME AND PROGRESS</span><h2>Calendar & daily analytics</h2><p>Review scheduled work, deadlines and time recorded in task sessions.</p></div>
      <button className="button secondary" onClick={() => { void loadMonth(); void loadDay(); }}><CalendarDays size={14} />Refresh analytics</button>
    </div>
    {error && <div className="calendar-error" role="alert">{error}</div>}
    <div className="calendar-layout">
      <section className="panel calendar-panel">
        <div className="calendar-toolbar">
          <div><span className="eyebrow">MONTH VIEW</span><h2>{monthLabel}</h2></div>
          <div className="calendar-nav"><button className="icon-button" title="Previous month" onClick={() => goToMonth(-1)}><ChevronLeft size={17} /></button><button className="button secondary today-button" onClick={goToday}>Today</button><button className="icon-button" title="Next month" onClick={() => goToMonth(1)}><ChevronRight size={17} /></button></div>
        </div>
        <div className="calendar-weekdays">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <span key={day}>{day}</span>)}</div>
        <div className="calendar-grid">
          {monthCells.map((day, index) => {
            if (day === null) return <div className="calendar-cell empty" key={`empty-${index}`} />;
            const key = toDateKey(new Date(month.getFullYear(), month.getMonth(), day));
            const summary = summaryByDay.get(key);
            const active = selectedDay === key;
            const isToday = todayLocal() === key;
            const hasData = !!summary && (summary.scheduled_tasks + summary.completed_tasks + summary.due_tasks + summary.session_count > 0);
            return <button key={key} className={`calendar-cell ${active ? 'selected' : ''} ${isToday ? 'today' : ''}`} onClick={() => setSelectedDay(key)}>
              <span className="calendar-day-number">{day}</span>
              {summary && <span className="calendar-day-metrics">
                {summary.scheduled_tasks > 0 && <span className="calendar-metric planned">{summary.scheduled_tasks} planned</span>}
                {summary.completed_tasks > 0 && <span className="calendar-metric completed">{summary.completed_tasks} done</span>}
                {summary.due_tasks > 0 && <span className="calendar-metric due">{summary.due_tasks} due</span>}
                {summary.session_count > 0 && <span className="calendar-metric tracked">{formatDuration(summary.tracked_seconds)}</span>}
              </span>}
              {hasData && <span className="calendar-activity-dot" />}
            </button>;
          })}
        </div>
        <div className="calendar-legend"><span><i className="planned" />Scheduled</span><span><i className="completed" />Completed</span><span><i className="due" />Deadline</span><span><i className="tracked" />Recorded session</span>{loadingMonth && <span className="loading-inline">Updating…</span>}</div>
      </section>

      <section className="panel calendar-day-panel">
        <div className="panel-heading"><div><span className="eyebrow">SELECTED DAY</span><h2>{prettyDate(selectedDay)}</h2></div><Flag size={17} className="muted-icon" /></div>
        {loadingDay || !detail ? <div className="calendar-loading">Loading day summary…</div> : <>
          <div className="calendar-stat-grid">
            <div className="calendar-stat"><span><ListChecks size={13} />Scheduled</span><strong>{detail.scheduled_tasks}</strong><small>{formatMinutes(detail.planned_minutes)} planned</small></div>
            <div className="calendar-stat"><span><Flag size={13} />Completed on day</span><strong>{detail.completed_tasks}</strong><small>{detail.open_tasks} open scheduled</small></div>
            <div className="calendar-stat"><span><Timer size={13} />Recorded time</span><strong>{formatDuration(detail.tracked_seconds)}</strong><small>{detail.session_count} sessions</small></div>
            <div className="calendar-stat"><span><Clock3 size={13} />Deadlines</span><strong>{detail.due_tasks}</strong><small>Tasks due this day</small></div>
          </div>
          {selectedProjects.length > 0 && <section className="day-project-list">
            <div className="day-task-heading"><h3>Projects targeting this day</h3><span>{selectedProjects.length} projects</span></div>
            {selectedProjects.map((project) => <article className="day-task-row day-project-row" key={project.id}>
              <span className="priority-dot p1" />
              <span className="day-task-copy"><strong>{project.name}</strong><small>{project.status} · project target date</small></span>
              <span className="day-task-time">{project.target_date}</span>
            </article>)}
          </section>}
          <div className="day-task-heading"><h3>Tasks and sessions</h3><span>{detail.tasks.length} records</span></div>
          {detail.tasks.length ? <div className="day-task-list">{detail.tasks.map((task) => <button className="day-task-row" key={task.task_id} onClick={() => onOpenTask(task.task_id)}>
            <span className={`priority-dot ${task.priority.toLowerCase()}`} />
            <span className="day-task-copy"><strong>{task.title}</strong><small>{task.project_title || (task.due_on_day ? 'Deadline' : 'Task')} · {task.completed_on_day ? 'Completed on this date' : task.status.replace('_', ' ')}</small></span>
            <span className="day-task-time">{task.session_count ? formatDuration(task.tracked_seconds) : task.planned_minutes ? formatMinutes(task.planned_minutes) : '—'}</span>
          </button>)}</div> : <div className="calendar-empty-day">No scheduled tasks, deadlines or recorded sessions on this date.</div>}
          <p className="analytics-footnote">Recorded time is calculated from task sessions and attributed to the local date on which each session started. It is not yet activity-verified focus time.</p>
        </>}
      </section>
    </div>
  </div>;
}
