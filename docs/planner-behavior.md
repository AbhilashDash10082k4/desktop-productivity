# Planner behavior (Phase 1)

## Modes

**Manual mode**: the user sets each task's planned duration. A date and start time can also be assigned. Locked manual blocks are reserved by the automatic planner if the user later switches modes.

**Automatic mode**: the Rust scheduling engine sorts open tasks by priority (P0, P1, P2, P3), then earliest due date, then creation order. It allocates each task's planned duration, or its estimate when no planned duration is set, inside the configured working window. Locked blocks are reserved first. A configured break is inserted between generated tasks. The total scheduled work duration is capped by the daily target.

The scheduler is deterministic and does not invoke an LLM. Tasks that do not fit remain open and unscheduled. Generating the same plan from the same database state and settings yields the same order and time blocks.

## Session timer

Only one unclosed task session is allowed at a time. Start creates a session; pause stores elapsed running time; resume starts a new running interval; finish or cancel closes the session. A paused session must be resumed, finished or cancelled before a different task session can start. Automatic plan generation is rejected while a session remains open, preventing it from moving the task currently being worked on.

The timer is local and continues independently of dashboard rendering. The React UI refreshes its visible timer once per second; it does not write a database row every second. A normal window close pauses the running session and persists elapsed time so it does not continue accruing while the desktop app is closed.

## Phase 1 limitations

- Automatic time planning is a simple priority/deadline allocator, not an optimization solver.
- Manual time blocks are validated against other locked blocks; broader calendar conflict detection is planned for the calendar phase.
- Session time is not yet automatically interrupted by foreground app changes. That depends on later Windows activity monitoring and task-aware classification.


## Weekly, monthly, yearly and long-term plans

The daily planner remains the only horizon that allocates exact start/end clock times. The other planner horizons are task lists for a named period. The period key is the Monday date for a week, the first date of a month, January 1 for a year, or the stable `0001-01-01` key for the long-term list. Each membership has a computed period end (except the open-ended long-term list) and optional user note.

The same task may be assigned to several horizons without duplicating its title, status, estimate or project relation. The planner entry is an association, not a second task. Users can remove the association while retaining the task.

## Calendar analytics calculations

Month view shows counts and recorded session time by local day. The day detail provides: scheduled task count, tasks first marked complete on that local date, still-open scheduled tasks, tasks due, planned minutes, session count and recorded session seconds. Session records are attributed to the local day on which a session started. These aggregates are read from SQLite using date and task indexes; the app does not persist redundant daily summary snapshots.


Creating tasks from a weekly, monthly, yearly or long-term plan uses the selected
period as context: the task is saved once, then a planner-membership row is added
for that horizon/period. If the membership save fails after the task save, the
editor retains the saved task ID so retrying updates that task rather than creating
a duplicate.
