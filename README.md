# FocusOS — Local-first Productivity Desktop

FocusOS is a Windows-first, local-first productivity desktop app for turning long-term outcomes into projects, daily tasks, focused work sessions and useful progress analytics.

The application is designed for different kinds of users. It does not assume that everyone is a software developer: users can define their own goal types, projects, task categories, priorities and daily targets. Example outcomes include career goals, a target job role, freelance work, projects to complete, learning, health or personal objectives.

> **Current implementation:** Phase 0 (desktop foundation) and Phase 1 (goals, projects, tasks, scheduling and task sessions) are implemented as the initial application scope. Windows activity monitoring, browser/screen understanding, calendar analytics, cloud sync and local AI are planned phases; they are not claimed as implemented yet.

## Product model

```text
Long-term goal
  └── Project(s)
        └── Task(s)
              └── Task session(s)
```

- **Goals** describe long-term outcomes, such as “get a backend engineering role”, “launch a freelance business” or “complete a portfolio”.
- **Projects** are deliverables or workstreams that support a goal.
- **Tasks** are concrete actions with a priority, estimate, optional due date and optional project/goal relationship.
- **Task sessions** record work on a task, including start, pause, resume and finish.
- **Daily planning** supports manual durations and deterministic automatic allocation. Manually locked time blocks are preserved when generating an automatic plan. Plan generation is blocked while a task session is open.

Goals are generic and user-defined. Progress can be entered manually or calculated from linked task completion. Projects and tasks can exist without a parent goal.

## Feature scope

### Phase 0 — Desktop foundation

- Tauri 2 desktop shell with a React + TypeScript frontend.
- Rust backend for native application commands.
- Local SQLite database stored in the operating system's application-data directory.
- Shared typed frontend models and a feature-oriented project structure.
- Windows-focused development and NSIS installer configuration.

### Phase 1 — Goals, planning and task sessions

- Create, update and track long-term goals with a title, description, user-defined category, target date, status and progress.
- Create projects and optionally link them to goals.
- Open any project to see its complete task list, task-status breakdown, completed and remaining task counts, completion/remaining percentages, overdue tasks, and planned versus estimated effort.
- Filter project tasks by open/completed status, priority and category; search, edit, complete, start sessions and delete tasks without leaving the project view.
- Create tasks with priority (P0–P3), category, estimated duration, optional deadline, completion criteria, project and goal links.
- Choose manual or automatic planning.
- Manual planning: set task duration and optionally its start time.
- Automatic planning: allocate available time deterministically using priority, due date, estimated duration and configured working hours. Locked blocks are preserved.
- Start, pause, resume and finish task sessions, with recent finished sessions visible on the dashboard. A normal app close pauses an active session.
- Track session elapsed time separately from focus time. Later activity-observation phases will classify session segments as required, distraction, idle or unclassified.
- Dashboard overview for active work, goals, projects, tasks and today's plan.

### Planned phases

| Phase | Scope |
|---|---|
| 2 | Windows activity observation: foreground apps, idle/lock detection and app usage |
| 3 | Task-aware activity classification using native UI Automation and optional screen context |
| 4 | Calendar, daily analytics, historical comparisons and deterministic coaching |
| 5 | Sync with the existing Accountability mobile app through a shared backend |
| 6 | Git/developer integrations and optional app-managed local LLM |
| 7 | SaaS capabilities, connectors and permissioned multi-agent workflows |

## Technology

| Layer | Technology |
|---|---|
| Desktop shell | Tauri 2 |
| Frontend | React, TypeScript, Vite |
| Native backend | Rust |
| Local persistence | SQLite through `rusqlite` |
| Scheduling | Deterministic Rust domain logic |
| Future sync | Existing Accountability backend / Supabase |
| Future local AI | Optional downloadable quantized model and local inference runtime |

The desktop app is local-first. Core goal, project, task and session data is stored on the user's machine. Cloud synchronization will be opt-in and introduced in a later phase.

## Windows development setup

### Prerequisites

1. Windows 10 (version 1803+) or Windows 11.
2. Node.js LTS and npm.
3. Rust stable using the MSVC toolchain.
4. Microsoft C++ Build Tools with the **Desktop development with C++** workload.
5. Microsoft Edge WebView2 Runtime. It is already present on most supported Windows 10/11 installations.

Official references:
- [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)
- [Tauri create a project](https://v2.tauri.app/start/create-project/)
- [Tauri Windows installer](https://v2.tauri.app/distribute/windows-installer/)

### Clone and install

Open PowerShell:

```powershell
git clone https://github.com/AbhilashDash10082k4/desktop-productivity.git
cd desktop-productivity
npm install
```

### Run in development (recommended)

Use either PowerShell or CMD:

```powershell
npm run tauri:dev:windows
```

The Windows launcher automatically discovers the installed Visual Studio Build Tools, MSVC x64 compiler and Windows SDK. It configures `PATH`, `INCLUDE`, `LIB` and the compiler environment for the Tauri/Rust child processes, then starts the app.

You do **not** need to open Developer PowerShell, run `vcvars64.bat`, or permanently edit the global Windows PATH. The environment is configured for that build process only.

Vite serves the React frontend and Tauri launches the native Windows desktop window.

### Build a Windows installer

Use:

```powershell
npm run tauri:build:windows
```

The same command works from CMD.

The configured NSIS installer is generated under:

```text
src-tauri/target/release/bundle/nsis/
```

### Install the built application

1. Open the `nsis` output folder and run the generated `*-setup.exe` installer.
2. Follow the setup wizard to install FocusOS for the current Windows user.
3. Launch FocusOS from the Start menu. Its SQLite workspace is created locally on first launch.

There is not yet a published release installer; build it from this source checkout using the command above. The installer is not code-signed yet. Windows SmartScreen may display an unknown-publisher warning until a trusted code-signing certificate is configured.

### Frontend checks

```powershell
npm run typecheck
npm run build
```

### Rust checks

The Windows wrapper also configures the native compiler before running Cargo:

```powershell
npm run tauri:check:windows
npm run tauri:test:windows
```

Formatting does not require the MSVC environment:

```powershell
cargo fmt --manifest-path src-tauri/Cargo.toml
```

## Local data and privacy

- SQLite is created under Tauri's application-data directory, not inside the source repository.
- No account or cloud connection is required for local goal, project, task and session management.
- No screen capture, microphone capture, keystroke logging or browser history collection is part of Phase 0/1.
- Future activity monitoring will be explicit, permission-based and configurable. Raw screenshots and page contents will not sync by default.
- Back up the application database before manually changing or deleting its files.

## Repository layout

```text
src/
  App.tsx              Application shell and Phase 1 screens
  styles.css           Windows-inspired dark UI styles
  main.tsx             React entry point
  lib/
    api.ts             Typed Tauri command bridge
    format.ts          Date and duration formatting helpers
  types/
    domain.ts          Shared goal, project, task and session types
scripts/
  tauri-windows.ps1    Windows MSVC environment setup and Tauri launcher
src-tauri/
  src/
    commands/mod.rs    Tauri command handlers
    db/mod.rs          SQLite schema and initialization
    models/mod.rs      Rust domain models
    scheduler.rs       Deterministic time-block allocator
    lib.rs             Application setup and command registration
  capabilities/        Tauri permissions
  icons/               Windows installer/application icons
  Cargo.toml
  tauri.conf.json
```

## Development principles

1. **Local-first:** core workflows must work offline.
2. **Generic by default:** user-defined goal types, categories and task profiles.
3. **Deterministic core:** scheduling and basic analytics do not require an LLM.
4. **Evidence over guesswork:** future activity classification must expose uncertainty rather than invent intent.
5. **Low background cost:** event-driven native observation, bounded processing and lazy model loading.
6. **Feature-wise commits:** keep changes reviewable and testable.

## License

No project license has been selected yet. Until one is added, normal copyright restrictions apply; do not assume that this repository is open source or that it can be redistributed commercially.


## Implemented planning and calendar features

The desktop app supports generic long-term goals, projects with project-specific tasks, daily scheduling, weekly/monthly/yearly/long-term planning, and a monthly calendar with selected-day analytics. A task remains one canonical record; planning horizons store task-to-period memberships rather than duplicate task records.

Calendar summaries and selected-day analytics are derived from indexed SQLite task/session records rather than stored as redundant daily snapshots. Session totals are recorded elapsed session time, not verified focus time; automatic screen-activity classification is a later phase.

Manual and deterministic automatic daily scheduling are supported. Automatic allocation respects task priority, due date, estimates/planned durations, locked blocks and configured working hours.
