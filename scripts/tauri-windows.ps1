param(
    [ValidateSet("dev", "build", "check", "test")]
    [string]$Mode = "dev"
)

$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$ProgramFilesX86 = [Environment]::GetFolderPath("ProgramFilesX86")
$VsWhere = Join-Path $ProgramFilesX86 "Microsoft Visual Studio\Installer\vswhere.exe"

if (!(Test-Path -LiteralPath $VsWhere)) {
    throw "Visual Studio discovery utility was not found: $VsWhere"
}

$VsInstall = (& $VsWhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath | Select-Object -First 1)
if ($VsInstall) { $VsInstall = $VsInstall.Trim() }

if (!$VsInstall) {
    throw "Visual Studio Build Tools with the MSVC x64/x86 component was not found."
}

$VcToolsRoot = Join-Path $VsInstall "VC\Tools\MSVC"
$VcTools = Get-ChildItem -LiteralPath $VcToolsRoot -Directory |
    Where-Object {
        (Test-Path (Join-Path $_.FullName "bin\Hostx64\x64\cl.exe")) -and
        (Test-Path (Join-Path $_.FullName "lib\x64\msvcrt.lib"))
    } |
    Sort-Object { [version]$_.Name } -Descending |
    Select-Object -First 1

if (!$VcTools) {
    throw "No complete MSVC x64 toolset (cl.exe and msvcrt.lib) was found under $VcToolsRoot."
}

$VcRoot = $VcTools.FullName
$VcBin = Join-Path $VcRoot "bin\Hostx64\x64"
$VcInclude = Join-Path $VcRoot "include"
$VcLib = Join-Path $VcRoot "lib\x64"

$SdkRoot = Join-Path $ProgramFilesX86 "Windows Kits\10"
$SdkLibRoot = Join-Path $SdkRoot "Lib"
$Sdk = Get-ChildItem -LiteralPath $SdkLibRoot -Directory |
    Where-Object {
        (Test-Path (Join-Path $_.FullName "ucrt\x64\ucrt.lib")) -and
        (Test-Path (Join-Path $_.FullName "um\x64\kernel32.lib"))
    } |
    Sort-Object { [version]$_.Name } -Descending |
    Select-Object -First 1

if (!$Sdk) {
    throw "A Windows 10/11 SDK with x64 UCRT and UM libraries was not found under $SdkLibRoot."
}

$SdkVersion = $Sdk.Name
$SdkIncludeRoot = Join-Path $SdkRoot "Include\$SdkVersion"
$SdkBin = Join-Path $SdkRoot "bin\$SdkVersion\x64"
$SdkUcrtLib = Join-Path $Sdk.FullName "ucrt\x64"
$SdkUmLib = Join-Path $Sdk.FullName "um\x64"

$RequiredFiles = @(
    (Join-Path $VcBin "cl.exe"),
    (Join-Path $VcBin "link.exe"),
    (Join-Path $VcLib "msvcrt.lib"),
    (Join-Path $SdkUcrtLib "ucrt.lib"),
    (Join-Path $SdkUmLib "kernel32.lib"),
    (Join-Path $SdkBin "rc.exe"),
    (Join-Path $SdkIncludeRoot "um\Windows.h")
)

foreach ($File in $RequiredFiles) {
    if (!(Test-Path -LiteralPath $File)) {
        throw "Required Windows build file is missing: $File"
    }
}

$SdkIncludeDirs = @("ucrt", "shared", "um", "winrt", "cppwinrt") |
    ForEach-Object { Join-Path $SdkIncludeRoot $_ } |
    Where-Object { Test-Path -LiteralPath $_ }

# Configure this process and child processes only; global Windows PATH is unchanged.
$env:VSINSTALLDIR = "$VsInstall\"
$env:VCINSTALLDIR = "$VsInstall\VC\"
$env:VCToolsInstallDir = "$VcRoot\"
$env:VCToolsVersion = $VcTools.Name
$env:WindowsSdkDir = "$SdkRoot\"
$env:WindowsSDKVersion = "$SdkVersion\"
$env:WindowsSDKLibVersion = "$SdkVersion\"
$env:WindowsSdkBinPath = "$SdkRoot\bin\"

$env:PATH = @($VcBin, $SdkBin, $env:PATH) -join ";"
$env:INCLUDE = (@($VcInclude) + @($SdkIncludeDirs)) -join ";"
$env:LIB = @($VcLib, $SdkUcrtLib, $SdkUmLib) -join ";"
$env:LIBPATH = @($VcLib, $SdkUcrtLib, $SdkUmLib) -join ";"
$env:CC = "cl.exe"
$env:CXX = "cl.exe"

Write-Host ""
Write-Host "FocusOS Windows build environment" -ForegroundColor Cyan
Write-Host "Visual Studio: $VsInstall"
Write-Host "MSVC:          $($VcTools.Name)"
Write-Host "Windows SDK:   $SdkVersion"
Write-Host "Compiler:      $(& (Join-Path $VcBin 'cl.exe') /Bv 2>&1 | Select-Object -First 1)"
Write-Host "Command:       $Mode"
Write-Host ""

Push-Location $ProjectRoot
try {
    switch ($Mode) {
        "dev" {
            $TauriCli = Join-Path $ProjectRoot "node_modules\.bin\tauri.cmd"
            if (!(Test-Path -LiteralPath $TauriCli)) { throw "Tauri CLI was not found. Run 'npm install' first." }
            & $TauriCli dev
            $ExitCode = $LASTEXITCODE
        }
        "build" {
            $TauriCli = Join-Path $ProjectRoot "node_modules\.bin\tauri.cmd"
            if (!(Test-Path -LiteralPath $TauriCli)) { throw "Tauri CLI was not found. Run 'npm install' first." }
            & $TauriCli build
            $ExitCode = $LASTEXITCODE
        }
        "check" {
            & cargo check --manifest-path (Join-Path $ProjectRoot "src-tauri\Cargo.toml")
            $ExitCode = $LASTEXITCODE
        }
        "test" {
            & cargo test --manifest-path (Join-Path $ProjectRoot "src-tauri\Cargo.toml")
            $ExitCode = $LASTEXITCODE
        }
    }
}
finally {
    Pop-Location
}

exit $ExitCode
