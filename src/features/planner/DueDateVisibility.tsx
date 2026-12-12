import type { ProjectItem, TaskItem } from '../../types/domain';

type Props = {
  tasks: TaskItem[];
  projects: ProjectItem[];
  periodStart: string;
  periodEnd: string | null;
  excludeTaskIds?: string[];
  onEditTask: (task: TaskItem) => void;
};

/**
 * Shows date-driven work alongside manual planner assignments. These rows are
 * derived from task schedule/due dates and project target dates; they do not
 * create planner assignments or duplicate persisted records.
 */
export default function DueDateVisibility({
  tasks, projects, periodStart, periodEnd, excludeTaskIds = [], onEditTask,
}: Props) {
  const inPeriod = (date: string | null) => Boolean(
    date && date >= periodStart && (periodEnd === null || date <= periodEnd),
  );
  const excluded = new Set(excludeTaskIds);
  const dueTasks = tasks.filter((task) =>
    !excluded.has(task.id) &&
    (inPeriod(task.due_date) || inPeriod(task.scheduled_date)),
  ).sort((a, b) =>
    (a.due_date ?? a.scheduled_date ?? '').localeCompare(b.due_date ?? b.scheduled_date ?? ''),
  );
  const dueProjects = projects.filter((project) => inPeriod(project.target_date))
    .sort((a, b) => (a.target_date ?? '').localeCompare(b.target_date ?? ''));

  if (!dueTasks.length && !dueProjects.length) return null;

  return <section className="panel due-date-visibility">
    <div className="panel-heading">
      <div><span className="eyebrow">DATE-DRIVEN WORK</span><h2>Scheduled and due in this period</h2></div>
      <span className="subtle-count">{dueTasks.length + dueProjects.length} items</span>
    </div>
    {dueProjects.length > 0 && <div className="due-date-group">
      <strong>Projects reaching target date</strong>
      {dueProjects.map((project) => <div className="due-date-row" key={project.id}>
        <div><strong>{project.name}</strong><span>Project target · {project.target_date}</span></div>
        <span className="pill muted">{project.status}</span>
      </div>)}
    </div>}
    {dueTasks.length > 0 && <div className="due-date-group">
      <strong>Tasks scheduled or due</strong>
      {dueTasks.map((task) => <button className="due-date-row due-date-task" key={task.id} onClick={() => onEditTask(task)}>
        <div><strong>{task.title}</strong><span>{task.project_title || task.goal_title || 'Unassigned'} · {task.due_date ? `Due ${task.due_date}` : `Scheduled ${task.scheduled_date}`}</span></div>
        <span className="pill muted">{task.status.replace('_', ' ')}</span>
      </button>)}
    </div>}
    <p className="inline-hint">Date-driven items are shown automatically. They remain the original task/project records and are not added as manual plan assignments.</p>
  </section>;
}
