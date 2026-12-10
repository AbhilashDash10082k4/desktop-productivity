# Domain model: outcomes to sessions

FocusOS keeps long-range direction separate from day-to-day execution. The core relationship is intentionally generic:

```text
Goal (long-term outcome)
  └── Project(s) (deliverables/workstreams)
        └── Task(s) (next actions)
              └── Task session(s) (actual work intervals)
```

## Goals

A goal has a title, free-form category, description, optional target date, lifecycle status and progress mode. Categories are labels rather than a fixed enum so the same engine can cover career, financial, health, learning, personal, freelance or other outcomes. Example: “Secure a backend engineering role”.

Progress can be either:

- `manual`: use the percentage the user sets.
- `tasks`: calculate completion from tasks linked directly to the goal or through a project linked to that goal.

A goal can have multiple projects. A project may exist independently without a goal.

## Projects

A project represents a concrete deliverable or workstream. It can optionally belong to one goal. Example: “Build and deploy a portfolio API”. Project progress is calculated from its completed tasks.

## Tasks

Tasks are actionable work items. They may link to a goal, a project, both or neither. Each has a free-form category, priority (`P0` to `P3`), estimate, optional planned duration, deadline, completion criteria and lifecycle status. `completed_at` stores the first timestamp at which a task was marked completed. Reopening the task changes its current status but does not erase the historical completion timestamp used by calendar history.

`planned_minutes` is the duration to allocate for the task. When it is zero, automatic scheduling uses `estimated_minutes`. A task can have an optional manual date and start time. Marking a manual time block as locked makes the automatic planner preserve it.

## Task sessions

A session is an explicit work interval for one task. It can be active, paused, completed or cancelled. Active elapsed seconds are accumulated only while the timer is running; paused time is not counted. Completing a session does not automatically mark the task complete—the user confirms task completion separately.

Phase 1 does not infer activity from the screen. Later Windows observation phases will attach required, distraction, idle and unclassified segments to a session without changing the task/goal hierarchy.

## Planning horizons

A task remains a single canonical record. `task_plan_entries` stores membership of that task in a specific `week`, `month`, `year` or `long_term` period. The composite uniqueness rule `(task_id, horizon, period_start)` prevents duplicate assignment of the same task to the same period, while still allowing the same task to support more than one planning horizon. Deleting a task cascades to its planner memberships; removing a planner membership does not delete the task.

Daily time blocks continue to use the task's `scheduled_date`, `scheduled_start`, `scheduled_end`, `planned_minutes` and `is_locked` fields because the daily allocator operates on clock times. This keeps long-range intention separate from concrete calendar placement.

## Calendar analytics

Calendar metrics are derived from source records rather than persisted as a second copy of task/session totals. Monthly summaries group tasks by scheduled date and due date, and group task sessions by `session_day`. The selected-day query returns the scheduled tasks, due tasks and tasks with sessions that day, plus per-task recorded session time.

`session_day` is the local calendar date on which the session starts. A session that crosses midnight is attributed to its start date rather than split. This is intentionally labeled recorded session time, not verified focus time, until Windows activity classification is implemented.
