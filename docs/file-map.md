# Source file map

This document complements the short purpose/connection comment at the top of each source file. It records current responsibilities and actual call relationships. When a file is moved or a command is renamed, update this map and the source header in the same commit.

## React and TypeScript

| File | Meaning / functions | Connected files |
|---|---|---|
| `src/main.tsx` | Renderer entry point; mounts `App` and imports global CSS. | `src/App.tsx`, `src/styles.css` |
| `src/App.tsx` | Main shell and screen composition. `Modal`, `ProgressBar`, `Pill` are shared UI; `GoalForm`, `ProjectForm`, `TaskForm` gather input; `TaskCard` renders status, priority, due date and execution actions; `ProjectsView` opens an individual project detail view, calculates task totals/progress/overdue/effort metrics and reuses task search/status/priority/category filters; `TasksView` is the global task analyzer; `App` loads data and coordinates mutations; `refreshData` reloads state; `withFeedback` handles mutation results; `createTaskForProject` preselects a project; `openNewTaskForPlan` assigns a new task to a horizon; other view components render goals, dashboard, planner and calendar. | `src/lib/api.ts`, `src/lib/format.ts`, `src/types/domain.ts`, `src/features/calendar/CalendarView.tsx`, `src/features/planner/HorizonPlanner.tsx` |
| `src/features/calendar/CalendarView.tsx` | `toDateKey` formats local date keys; `shiftMonth`/`goToMonth` navigate months; `goToday` selects today's date; `loadMonth`/`loadDay` fetch aggregates and selected-day detail; `CalendarView` renders the calendar and analytics. | `src/lib/api.ts`, `src/lib/format.ts`, `src/types/domain.ts`, Rust calendar commands in `src-tauri/src/commands/mod.rs` |
| `src/features/planner/HorizonPlanner.tsx` | `getPeriod` calculates horizon boundaries; `refresh` loads memberships; `movePeriod` navigates; `submit` adds an existing task; `removeEntry` removes only the association; the component can ask its parent to create a task already assigned to the selected period. | `src/lib/api.ts`, `src/lib/format.ts`, `src/types/domain.ts`, planner commands in `src-tauri/src/commands/mod.rs` |
| `src/lib/api.ts` | Typed Tauri bridge. Methods cover app info; goal/project/task CRUD; schedule settings and daily plan generation; session lifecycle; dashboard stats; planner-entry CRUD; calendar summary and day detail. | `src/types/domain.ts`, `src-tauri/src/commands/mod.rs` |
| `src/lib/format.ts` | `formatMinutes`, `formatDuration`, `todayLocal`, `prettyDate` are pure display/date helpers. | `src/App.tsx`, calendar/planner feature screens |
| `src/types/domain.ts` | Frontend contracts for goals, projects, tasks, sessions, settings, planner entries and calendar analytics. | `src/lib/api.ts`, all UI screens; mirrored by `src-tauri/src/models/mod.rs` |
| `src/styles.css` | Global styles and component styles for shell, cards, forms, planning horizons and calendar. | Imported by `src/main.tsx`; class names are used in React components. |

## Rust and Tauri

| File | Meaning / functions | Connected files |
|---|---|---|
| `src-tauri/src/main.rs` | Native executable entry point; `main` delegates to `focusos_lib::run`. | `src-tauri/src/lib.rs` |
| `src-tauri/src/lib.rs` | Composition root. `AppState` stores the shared DB mutex and path; `run` opens storage, pauses active sessions on normal close, and registers Tauri commands. | `db/mod.rs`, `commands/mod.rs`, `models/mod.rs`, `scheduler.rs`, `tauri.conf.json` |
| `src-tauri/src/db/mod.rs` | `open_database` opens SQLite, configures WAL and bounded cache behavior, creates indexes/tables, migrates schema v3 to v4, and has schema tests. | Called by `lib.rs`; schema queried by `commands/mod.rs`; records shaped by `models/mod.rs` |
| `src-tauri/src/models/mod.rs` | Rust serialized records and command inputs: goals, projects, tasks, settings, sessions, dashboard stats, planner entries and calendar analytics. | `commands/mod.rs`; mirrored by `src/types/domain.ts` |
| `src-tauri/src/commands/mod.rs` | Tauri command implementation. Private helpers manage the DB guard, timestamps/IDs, row mapping and session reload. Public commands provide app info; goal/project/task CRUD; scheduling settings and daily plan generation; active/recent session reads and lifecycle; dashboard stats; planner-entry list/save/delete; month summaries and selected-day analytics. | Uses `AppState` from `lib.rs`, DB schema from `db/mod.rs`, models from `models/mod.rs`, allocator from `scheduler.rs`; called via `src/lib/api.ts` |
| `src-tauri/src/scheduler.rs` | `Allocation` stores a time block; `allocate_time_blocks` reserves locked intervals and places ordered task durations in a day. Unit tests cover overlap/target boundaries. | Called by `commands/mod.rs`; behavior documented in `docs/planner-behavior.md` |
| `src-tauri/build.rs` | Calls `tauri_build::build` so Tauri metadata is generated during Cargo builds. | `tauri.conf.json`, Cargo build |

## Configuration and assets

JSON does not support comments, so these files are documented here instead of having an invalid comment inserted into them.

| File | Meaning | Connected files |
|---|---|---|
| `package.json` | npm scripts and frontend/Tauri CLI dependencies. | Vite, TypeScript and Tauri commands in development/build instructions |
| `vite.config.ts` | Vite React plugin, localhost dev server and frontend build target. | `package.json`, `tauri.conf.json` |
| `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json` | TypeScript project references and strict compiler settings for app and tooling. | `src/**/*.ts(x)`, `vite.config.ts` |
| `src-tauri/Cargo.toml` | Rust package manifest and Tauri/SQLite/serde/chrono/UUID dependencies. | `src-tauri/src/**`, `build.rs` |
| `src-tauri/tauri.conf.json` | Tauri application identity, dev/build paths, window and installer settings. | `src-tauri/src/lib.rs`, `vite.config.ts`, Windows bundling |
| `src-tauri/capabilities/default.json` | Tauri v2 capability permissions assigned to the main window. | `src-tauri/tauri.conf.json` and frontend plugin/API use |
| `.gitignore` | Excludes generated dependencies, local databases, build output and machine-specific files. | npm/Cargo/Tauri build workflows |
| `index.html` | Vite HTML shell and React mount target; header comment names its purpose and connection. | `src/main.tsx` |
| `docs/domain-model.md` | Describes entity relationships, planning membership and calendar analytics semantics. | Domain models, SQLite schema and UI |
| `docs/planner-behavior.md` | Describes daily allocator, timer lifecycle and horizon period behavior. | `scheduler.rs`, `commands/mod.rs`, planner UI |
| `README.md` | Product scope, setup/install/build instructions, privacy and development guidance. | Entire repository |

Binary icons do not contain source-level comments; their roles are the Windows app and installer icon assets referenced by Tauri configuration.
