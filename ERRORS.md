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
