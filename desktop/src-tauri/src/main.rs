#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::Mutex;
use tauri::{Manager, RunEvent};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

struct SidecarState(Mutex<Option<CommandChild>>);

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(SidecarState(Mutex::new(None)))
        .setup(|app| {
            let sidecar_cmd = app
                .shell()
                .sidecar("lutfilms-engine")
                .expect("failed to resolve lutfilms-engine sidecar")
                .args(["--sidecar"]);

            let (mut rx, child) = sidecar_cmd
                .spawn()
                .expect("failed to spawn lutfilms-engine sidecar");

            {
                let state = app.state::<SidecarState>();
                *state.0.lock().unwrap() = Some(child);
            }

            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                while let Some(event) = rx.recv().await {
                    if let CommandEvent::Stdout(line_bytes) = event {
                        let line = String::from_utf8_lossy(&line_bytes);
                        if let Some(rest) = line.trim().strip_prefix("LUTFILMS_SIDECAR_READY ") {
                            let target_url = format!("{}/?desktop=1", rest.trim_end_matches('/'));
                            if let Some(win) = handle.get_webview_window("main") {
                                if let Ok(parsed) = target_url.parse() {
                                    let _ = win.navigate(parsed);
                                }
                            }
                        }
                    }
                }
            });

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building LUTFILMS Tauri desktop shell")
        .run(|app_handle, event| {
            if matches!(event, RunEvent::Exit | RunEvent::ExitRequested { .. }) {
                if let Some(state) = app_handle.try_state::<SidecarState>() {
                    if let Ok(mut guard) = state.0.lock() {
                        if let Some(child) = guard.take() {
                            let _ = child.kill();
                        }
                    }
                }
            }
        });
}

