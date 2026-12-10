//! Native executable entry point. main delegates to the library composition
//! root in src-tauri/src/lib.rs, which initializes storage and Tauri commands.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
fn main() { focusos_lib::run(); }
