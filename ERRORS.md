# Error Log

This file tracks development and build errors encountered in FocusOS (the desktop-productivity repository), including the diagnosis, attempted approach, fix, and verification. Append new incidents here instead of keeping troubleshooting notes only in chat.

## Resolved

### 1. Windows linker conflict: Git `link.exe` was taking precedence over the MSVC linker

- **Symptom:** The Windows native build picked up the `link.exe` shipped with Git rather than the Microsoft Visual C++ linker.
- **Cause:** The executable search order in the build environment did not reliably prioritize the Visual Studio toolchain.
- **Approach / fix:** Configure the build with the Visual Studio MSVC toolchain and its matching environment paths. The Windows launcher documented below now prepares the MSVC environment before invoking Tauri.
- **Status:** Resolved during Windows toolchain setup.

### 2. Windows resource compiler rejected the existing icon

- **Symptom:** The Windows resource compiler failed while processing `src-tauri/icons/icon.ico`.
- **Cause:** The existing ICO used an image encoding that the Windows resource compiler did not accept.
- **Fix:** Regenerate the Tauri icon assets from the PNG source:
  ```cmd
  npm run tauri icon src-tauri/icons/icon.png
  ```
- **Status:** Resolved after regenerating the icon assets.

### 3. Rust native dependencies could not find `cl.exe` when starting Tauri from CMD

- **Symptom:** `vswhom-sys` and `libsqlite3-sys` reported that `cl.exe` could not be found during `npm run tauri dev`.
- **Cause:** The MSVC environment variables had been configured manually in a different PowerShell process. Those process-local variables were not available to the CMD process launching the npm script.
- **Approach:** Avoid relying on manually configured environment variables from a previous terminal. Initialize the required Visual Studio environment in the same process that launches the Rust/Tauri build.
- **Fix:** Added `scripts/tauri-windows.ps1`. It detects Visual Studio with `vswhere.exe`, locates an MSVC toolchain and Windows SDK, sets the required process-level environment variables, and then invokes Tauri. Added these package scripts:
  - `npm run tauri:dev:windows`
  - `npm run tauri:build:windows`
  - `npm run tauri:check:windows`
  - `npm run tauri:test:windows`
- **Why this approach:** It is repeatable from a fresh terminal and does not require permanently modifying the machine-wide Windows PATH or environment variables.
- **Status:** Resolved. The user confirmed that the app launched successfully in desktop mode using the Windows launcher.

### 4. PowerShell launcher stopped while printing the compiler version

- **Symptom:** `scripts/tauri-windows.ps1` stopped at the compiler banner output with a `NativeCommandError`, even though Visual Studio, MSVC, and the Windows SDK had been detected.
- **Cause:** With `$ErrorActionPreference = "Stop"`, invoking `cl.exe /Bv` and merging stderr into stdout (`2>&1`) caused PowerShell to treat the compiler's diagnostic output as a terminating error.
- **Fix:** Removed the `cl.exe /Bv` invocation from the banner and print the already-validated compiler executable path instead:
  ```powershell
  Write-Host "Compiler:      $(Join-Path $VcBin 'cl.exe')"
  ```
  The launcher still checks that the compiler executable exists before reaching this output.
- **Verification:** The user pulled the fix and confirmed that the app now runs in desktop mode.
- **Status:** Resolved.

## Windows development commands

Use the Windows launcher for Tauri commands so each invocation receives a correctly initialized MSVC and Windows SDK environment:

```cmd
npm run tauri:dev:windows
npm run tauri:build:windows
npm run tauri:check:windows
npm run tauri:test:windows
```

The environment is initialized for the launched process each time. It is intentionally not persisted as a machine-wide environment change.

## Template for future incidents

For every new error, add a new entry under **Resolved** or **Open** using this format. Keep the actual error text concise but specific; do not record secrets, access tokens, or personal data.

### [Short error title]

- **Date:** YYYY-MM-DD
- **Symptom / error:** Exact error message or a concise description.
- **Context:** Command, file, platform, and step where it occurred.
- **Diagnosis / root cause:** What caused it; mark as unconfirmed if not proven.
- **Approach tried:** What was tested and what happened.
- **Fix:** Exact code/configuration/command change.
- **Verification:** What was run and the observed result. Do not mark resolved until verified.
- **Commit:** Relevant commit or PR link, when available.
- **Status:** Open / Resolved / Workaround.

## Logging rule

For future development errors in this repository, record the error, diagnosis, attempted approach, final solution, and verification in this file. If the root cause is still uncertain or the fix is not verified, state that explicitly rather than guessing.


### 5. Safely importing local Phase 1 commits when the GitHub `main` history had moved

- **Date:** 2026-12-10
- **Context:** The local Windows repository contained three commits that needed to reach `AbhilashDash10082k4/desktop-productivity` on GitHub:
  - `b03bb87` — `feat: add multi-horizon planning and indexed calendar analytics`
  - `e310bf4` — `feat: add project task flows and calendar planner screens`
  - `31ad449` — `docs: document calendar planning and source file responsibilities`
- **Symptom:** A direct push of the local commits did not complete. The GitHub `main` branch had advanced independently from the base recorded in the local repository's bundle. A normal fast-forward push therefore could not be assumed safe. Replacing the remote branch with a force push would risk deleting newer remote work, so that was not used.
- **Diagnosis / root cause:**
  1. The local bundle recorded `a6d6520ed540da49e2100baee2d1c76425958344` as its `origin/main`, while the current GitHub `main` was `4af0cc639a83b6aef24a4eb3fbb86c5e19315a76`. The old base commit was not available from the GitHub repository API. This meant the original commit chain could not simply be fast-forwarded onto current `main`.
  2. The available GitHub integration could create Git objects and update refs, but it did not provide a direct shell session running `git push` from the user's Windows working copy. A safe import bridge was needed to transfer the actual commit history to a GitHub Actions runner.
  3. The first transfer attempt manually assembled 22 Base64 text fragments. At least one fragment was malformed or incomplete; GitHub Actions failed with `base64: invalid input`. No application commits from that attempt reached `main`.
  4. The corrected transfer used the exact local bundle, encoded into 11 ordered Base64 fragments. The workflow checked the total encoded length, decoded the bundle, checked its SHA-256 (`c4b386cefe192d2893033fce0c258bc4fcf199e4d88c359254ad423f2b271396`), and ran `git bundle verify`. Those integrity checks passed.
  5. The next workflow run imported and cherry-picked both feature commits successfully, but failed in the documentation step with exit code 141. With `set -o pipefail`, the `awk '{print; exit}'` command exited early after finding a match; the upstream `git log` process then received SIGPIPE. This was a shell-pipeline bug, not a Git conflict or a problem in the feature commits.
- **Approach / fix:**
  1. Kept the work on the temporary staging branch `assistant/push-local-phase1-2026-12-10`; did not force-update or reset `main`.
  2. Replaced the manually assembled fragments with the exact bundle bytes and verified the reconstructed bundle by length, SHA-256, and `git bundle verify`.
  3. In GitHub Actions, fetched the latest `origin/main`, then cherry-picked the two feature commits onto it. This generated new commit SHAs because their parent history changed.
  4. Preserved two newer remote-specific Rust fixes while resolving the import:
     - `src-tauri/src/commands/mod.rs`: retained `last_resumed_at.as_deref()` and `parse_timestamp(resumed_at)`.
     - `src-tauri/src/lib.rs`: retained the semicolon after the guarded SQLite `execute(...)` statement.
  5. Imported the three documentation files from the local docs commit and applied the relevant documentation updates selectively. The remote README and current build configuration were not wholesale replaced.
  6. Fixed the SIGPIPE issue by changing the `awk` lookup to print only the first match without exiting early, allowing `git log` to finish cleanly under `pipefail`.
  7. Pushed the resulting fast-forward commit stack to `main`. No force push was used.
- **Resulting GitHub commits on `main`:**
  - Source `b03bb87227b951c25547d40bbe35306255f4a916` was imported as `973fc5df3159cf024c8a3b0b328375f590868745` — `feat: add multi-horizon planning and indexed calendar analytics`.
  - Source `e310bf4d06c4b16bab0a8dc358cd918860283038` was imported as `b9334608248c08e02c4d65affd090775e492c0c9` — `feat: add project task flows and calendar planner screens`.
  - The documentation changes from `31ad44993a86b25d81ddb3bd5e4988119d894976` were selectively included in `d4c42f8e7fd63680dcf0e086fc3c4d1c43378ce8` — `docs: document planning horizons and calendar analytics`. This was intentionally not a byte-for-byte cherry-pick of the original docs commit.
- **Verification:** GitHub Actions run [48577536164](https://github.com/AbhilashDash10082k4/desktop-productivity/actions/runs/48577536164) completed successfully. The remote `main` ref was checked and pointed to `d4c42f8e7fd63680dcf0e086fc3c4d1c43378ce8`. The new calendar and planner screens, scheduler, and planning documentation files were confirmed present on `main`.
- **Verification limitation:** The successful workflow verified the bundle, imported the commits, and pushed them. It did **not** run the application's full frontend build, Rust test suite, or an interactive desktop runtime smoke test. Those checks must be run separately before treating the features as fully tested.
- **Status:** Resolved — the three requested changes are on GitHub `main`; the original local commit SHAs were replaced for the two feature commits because they were replayed on the newer remote base.
- **Prevention / lesson:** Before importing local commits, compare the local base with the live remote `main`. Prefer transferring the actual Git bundle or patch as a file, verify its checksum before applying it, replay commits on a fresh copy of the latest remote branch, preserve remote-only fixes, avoid force pushes, and avoid early-exit commands in pipelines guarded by `pipefail`. Verify the final remote ref and file presence, then run build/tests as a separate validation step.
