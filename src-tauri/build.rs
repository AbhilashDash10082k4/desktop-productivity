//! Build-script bridge to Tauri. It generates platform application metadata
//! from tauri.conf.json and is executed by Cargo during native builds.
fn main() { tauri_build::build() }
