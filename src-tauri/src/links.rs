//! Kick addresses handed over by Windows: a `kickflex:` link, or a kick.com address as an argument.
//! Any web page can send one, so it is only ever kept for the frontend, which opens pages and plays
//! videos with it and nothing else.
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager};
use winreg::{RegKey, enums::HKEY_CURRENT_USER};

const SCHEME: &str = "kickflex:";
const MAX_LENGTH: usize = 2048;

/// The last address not yet taken by the frontend.
#[derive(Default)]
pub struct Links(Mutex<Option<String>>);

fn address(args: impl IntoIterator<Item = String>) -> Option<String> {
    let starts = |arg: &str, with: &str| arg.get(..with.len()).is_some_and(|s| s.eq_ignore_ascii_case(with));
    args.into_iter().skip(1).find(|arg| {
        arg.len() <= MAX_LENGTH && [SCHEME, "https://kick.com/", "https://www.kick.com/"].iter().any(|with| starts(arg, with))
    })
}

/// The address this process was started with.
pub fn from_start() -> Links {
    Links(Mutex::new(address(std::env::args_os().map(|a| a.to_string_lossy().into_owned()))))
}

/// KickFlex was started again: this window comes forward and takes the address.
pub fn from_second_start(app: &AppHandle, args: Vec<String>) {
    if let Some(address) = address(args)
        && let Some(links) = app.try_state::<Links>()
    {
        *links.0.lock().unwrap() = Some(address);
        let _ = app.emit_to("main", "link:open", ());
    }
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.unminimize();
        let _ = main.show();
        let _ = main.set_focus();
    }
}

#[tauri::command]
pub fn link_take(links: tauri::State<'_, Links>) -> Option<String> {
    links.0.lock().unwrap().take()
}

/// Points `kickflex:` links of this Windows user at this executable. The uninstaller removes the key.
pub fn register() -> std::io::Result<()> {
    let exe = std::env::current_exe()?;
    let command = format!("\"{}\" \"%1\"", exe.display());
    let classes = RegKey::predef(HKEY_CURRENT_USER);
    let path = r"Software\Classes\kickflex";
    let known = classes.open_subkey(format!(r"{path}\shell\open\command")).and_then(|key| key.get_value::<String, _>(""));
    if known.is_ok_and(|known| known == command) {
        return Ok(());
    }
    let (key, _) = classes.create_subkey(path)?;
    key.set_value("", &"URL:KickFlex")?;
    key.set_value("URL Protocol", &"")?;
    key.create_subkey("DefaultIcon")?.0.set_value("", &format!("\"{}\",0", exe.display()))?;
    key.create_subkey(r"shell\open\command")?.0.set_value("", &command)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn of(args: &[&str]) -> Option<String> {
        address(args.iter().map(|a| a.to_string()))
    }

    #[test]
    fn takes_only_kick_addresses() {
        assert_eq!(of(&["app.exe", "kickflex:https://kick.com/xqc"]).as_deref(), Some("kickflex:https://kick.com/xqc"));
        assert_eq!(of(&["app.exe", "--flag", "KickFlex://xqc"]).as_deref(), Some("KickFlex://xqc"));
        assert_eq!(of(&["app.exe", "https://kick.com/xqc"]).as_deref(), Some("https://kick.com/xqc"));
        assert_eq!(of(&["kickflex:xqc"]), None, "the first argument is the program");
        assert_eq!(of(&["app.exe", "https://kick.com.evil.example/xqc"]), None);
        assert_eq!(of(&["app.exe", "ışık", "file:///c:/x"]), None);
        assert_eq!(of(&["app.exe", &format!("kickflex:{}", "a".repeat(MAX_LENGTH))]), None);
    }
}
