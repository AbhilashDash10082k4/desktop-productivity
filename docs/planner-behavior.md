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
