use kick_core::{ApiError, net};
use tauri::{AppHandle, Emitter, Manager};
use std::time::Duration;

const FLAG: &str = "secure-dns.enabled";

pub fn start(app: &AppHandle) {
    if let Ok(dir) = app.path().app_config_dir() {
        net::set_secure_dns(dir.join(FLAG).is_file());
    }
    let mut health = net::trouble();
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        while health.changed().await.is_ok() {
            if *health.borrow_and_update() {
                let _ = app.emit_to("main", "network:trouble", ());
            }
        }
    });
}

#[tauri::command]
pub fn network_status() -> bool {
    net::secure_dns()
}

#[tauri::command]
pub async fn network_dns(app: AppHandle, enabled: bool) -> Result<(), ApiError> {
    let dir = app.path().app_config_dir().map_err(|_| ApiError::internal("settings folder unavailable"))?;
    let flag = dir.join(FLAG);
    let saved = if enabled {
        std::fs::create_dir_all(dir).and_then(|_| std::fs::write(flag, b"1"))
    } else {
        match std::fs::remove_file(flag) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            other => other,
        }
    };
    saved.map_err(|_| ApiError::internal("cannot save DNS preference"))?;
    net::set_secure_dns(enabled);
    Ok(())
}

#[tauri::command]
pub async fn network_check() -> Result<net::NetCheck, ApiError> {
    tokio::time::timeout(Duration::from_secs(18), net::check()).await
        .map_err(|_| ApiError::network("connection check timed out"))
}
