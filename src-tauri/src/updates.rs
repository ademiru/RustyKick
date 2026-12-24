//! Installed and portable builds use the same signed Windows executable.
use std::{fs, io::Write, sync::Mutex, time::Duration};

use anyhow::{Context, Result, ensure};
use reqwest::Client;
use ring::{digest, signature};
use semver::Version;
use serde::Deserialize;
use tauri::{AppHandle, Emitter, Manager};

const REPO: &str = "ademiru/kickflex";
/// GitHub's own number for the repository. It stays the same when the repository is renamed or moved.
const REPO_ID: u64 = 1502454183;
const PUBLIC_KEY: &str = include_str!("../update.pub");

#[derive(Deserialize)]
struct Release {
    version: String,
    sha256: String,
    signature: String,
}

impl Release {
    fn newer(&self, current: &Version, public_key: &[u8]) -> Result<bool> {
        let version = Version::parse(&self.version)?;
        ensure!(
            version.pre.is_empty() && version.build.is_empty(),
            "not a stable version"
        );
        let message = format!("Kicik/windows-x64\n{}\n{}", self.version, self.sha256);
        signature::UnparsedPublicKey::new(&signature::ED25519, public_key)
            .verify(message.as_bytes(), &hex::decode(&self.signature)?)
            .map_err(|_| anyhow::anyhow!("invalid release signature"))?;
        Ok(version.cmp_precedence(current).is_gt())
    }

    fn verify(&self, bytes: &[u8]) -> Result<()> {
        let hash = digest::digest(&digest::SHA256, bytes);
        ensure!(
            hex::encode(hash) == self.sha256,
            "incorrect executable digest"
        );
        Ok(())
    }
}

async fn download(client: &Client, repo: &str, path: &str, limit: usize) -> Result<Vec<u8>> {
    let mut response = client
        .get(format!("https://github.com/{repo}/releases/{path}"))
        .send()
        .await?
        .error_for_status()?;
    let size = response.content_length().unwrap_or(0);
    ensure!(size <= limit as u64, "release asset too large");
    let mut bytes = Vec::with_capacity(size as usize);
    while let Some(chunk) = response.chunk().await? {
        ensure!(
            bytes.len() + chunk.len() <= limit,
            "release asset too large"
        );
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

struct Pending {
    version: Version,
    // Drop the read lock before TempPath attempts deletion on Windows.
    _lock: fs::File,
    file: tempfile::TempPath,
}

/// The latest release, when it is ours and newer than `current`.
async fn latest(client: &Client, repo: &str, current: &Version) -> Result<Option<Release>> {
    let data = download(client, repo, "latest/download/update.json", 4096).await?;
    let release: Release = serde_json::from_slice(&data)?;
    Ok(release.newer(current, &hex::decode(PUBLIC_KEY.trim())?)?.then_some(release))
}

/// What the repository is called today.
async fn current_name(client: &Client) -> Result<String> {
    #[derive(Deserialize)]
    struct Repository {
        full_name: String,
    }
    let url = format!("https://api.github.com/repositories/{REPO_ID}");
    let data = client.get(url).send().await?.error_for_status()?.bytes().await?;
    Ok(serde_json::from_slice::<Repository>(&data)?.full_name)
}

async fn check(client: &Client, repo: &str, current: &Version) -> Result<Option<Pending>> {
    let mut repo = repo.to_owned();
    let found = match latest(client, &repo, current).await {
        Ok(found) => found,
        // Gone, or someone else's by now: ask where the repository went before giving up.
        Err(e) => match current_name(client).await {
            Ok(name) if !name.eq_ignore_ascii_case(&repo) => {
                repo = name;
                latest(client, &repo, current).await?
            }
            _ => return Err(e),
        },
    };
    let Some(release) = found else { return Ok(None) };
    // Pin the binary to the signed tag even if another release becomes latest mid-download.
    // The wire name is shared with pre-rename clients, not the destination filename.
    let path = format!("download/v{}/Kicik.exe", release.version);
    let bytes = download(client, &repo, &path, 128 * 1024 * 1024).await?;
    let ready = tauri::async_runtime::spawn_blocking(move || -> Result<_> {
        use std::os::windows::fs::OpenOptionsExt;
        let mut tmp = tempfile::NamedTempFile::new()?;
        tmp.write_all(&bytes)?;
        tmp.as_file().sync_all()?;
        drop(bytes);
        let file = tmp.into_temp_path();
        let lock = fs::OpenOptions::new()
            .read(true)
            .share_mode(1)
            .open(&file)?;
        release.verify(&fs::read(&file)?)?;
        Ok(Pending { version: Version::parse(&release.version)?, _lock: lock, file })
    })
    .await??;
    Ok(Some(ready))
}

#[derive(Default)]
pub(crate) struct Updates(Mutex<Option<Pending>>);

pub fn start(app: &AppHandle) {
    if let Err(e) = take_new_name(app) {
        log::warn!("Windows installation name: {e}");
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let client = match Client::builder()
            .user_agent("KickFlex-Updater")
            .https_only(true)
            .timeout(Duration::from_secs(120))
            .build()
        {
            Ok(client) => client,
            Err(e) => {
                log::error!("Update client: {e}");
                return;
            }
        };
        let mut newest = app.package_info().version.clone();
        loop {
            match check(&client, REPO, &newest).await {
                Ok(Some(pending)) => {
                    newest = pending.version.clone();
                    *app.state::<Updates>().0.lock().unwrap() = Some(pending);
                    let _ = app.emit_to("main", "update:ready", newest.to_string());
                }
                Ok(None) => {}
                Err(e) => log::warn!("Update check: {e}"),
            }
            tokio::time::sleep(Duration::from_secs(15 * 60)).await;
        }
    });
}

// A download can finish before the frontend subscribes, or while the webview reloads.
#[tauri::command]
pub fn update_ready(state: tauri::State<'_, Updates>) -> Option<String> {
    state.0.lock().unwrap().as_ref().map(|p| p.version.to_string())
}

#[tauri::command]
pub async fn update_now(app: AppHandle) -> Result<(), String> {
    if app.state::<crate::AppState>().grabs.active() {
        return Err("busy".into());
    }
    match install(&app) {
        Ok(true) => {
            app.request_restart();
            Ok(())
        }
        Ok(false) => Err("notReady".into()),
        Err(e) => {
            log::error!("Update failed: {e:#}");
            Err("installFailed".into())
        }
    }
}

pub fn install(app: &AppHandle) -> Result<bool> {
    let state = app.state::<Updates>();
    let mut slot = state.0.lock().unwrap();
    let Some(update) = slot.as_ref() else {
        return Ok(false);
    };
    replace(update)?;
    if let Err(e) = update_installed_version(&update.version) {
        log::warn!("Windows installation metadata: {e}");
    }
    slot.take();
    Ok(true)
}

/// The uninstall entry, when this executable is the installed copy. The key and the file keep
/// their pre-rename names so older installs go on updating in place.
fn installed_key() -> Result<Option<winreg::RegKey>> {
    use winreg::{RegKey, enums::*};
    let path = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\RustyKick";
    let key = match RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey_with_flags(path, KEY_QUERY_VALUE | KEY_SET_VALUE | KEY_WOW64_64KEY)
    {
        Ok(key) => key,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e.into()),
    };
    let dir: String = key.get_value("InstallLocation")?;
    let installed = std::path::Path::new(&dir).join("RustyKick.exe");
    let ours = installed.try_exists()? && installed.canonicalize()? == std::env::current_exe()?.canonicalize()?;
    Ok(ours.then_some(key))
}

fn update_installed_version(version: &Version) -> Result<()> {
    if let Some(key) = installed_key()? {
        key.set_value("DisplayVersion", &version.to_string())?;
    }
    Ok(())
}

/// An install from before the rename shows the new name in Apps & features and on its shortcuts.
fn take_new_name(app: &AppHandle) -> Result<()> {
    let Some(key) = installed_key()? else { return Ok(()) };
    if key.get_value::<String, _>("DisplayName").ok().as_deref() != Some("KickFlex") {
        key.set_value("DisplayName", &"KickFlex")?;
        key.set_value("Publisher", &"KickFlex")?;
    }
    rename_shortcuts(app);
    Ok(())
}

/// Shortcuts the installer made under the old name take the new one; they keep their target.
fn rename_shortcuts(app: &AppHandle) {
    let paths = app.path();
    let start = paths.data_dir().map(|d| d.join(r"Microsoft\Windows\Start Menu\Programs"));
    for dir in [start, paths.desktop_dir()].into_iter().flatten() {
        let old = dir.join("RustyKick.lnk");
        let new = dir.join("KickFlex.lnk");
        if old.exists() && !new.exists() {
            if let Err(e) = fs::rename(&old, &new) {
                log::warn!("renaming the shortcut: {e}");
            }
        }
    }
}

fn replace(update: &Pending) -> Result<()> {
    let exe = std::env::current_exe()?.canonicalize()?;
    let dir = exe.parent().context("missing executable directory")?;
    // Have a complete recovery copy before self-replace relocates the running image.
    let backup = tempfile::NamedTempFile::new_in(dir)?.into_temp_path();
    fs::copy(&exe, &backup)?;
    if let Err(e) = self_replace::self_replace(&update.file) {
        if !exe.try_exists()? {
            backup.persist_noclobber(&exe)?;
        }
        return Err(e.into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use ring::signature::KeyPair;

    #[test]
    fn binds_version_and_file_and_refuses_downgrade() {
        let key = signature::Ed25519KeyPair::from_seed_unchecked(&[7; 32]).unwrap();
        let public = key.public_key().as_ref();
        let sha256 = hex::encode(digest::digest(&digest::SHA256, b"release"));
        let sig = key.sign(format!("Kicik/windows-x64\n0.2.0\n{sha256}").as_bytes());
        let mut r = Release {
            version: "0.2.0".into(),
            sha256,
            signature: hex::encode(sig),
        };
        assert!(r.newer(&Version::new(0, 1, 19), public).unwrap());
        assert!(!r.newer(&Version::new(0, 2, 0), public).unwrap());
        assert!(!r.newer(&Version::new(1, 0, 0), public).unwrap());
        r.verify(b"release").unwrap();
        assert!(r.verify(b"modified").is_err());
        r.version = "2.0.0".into();
        assert!(r.newer(&Version::new(1, 0, 0), public).is_err());
    }
}
