//! Portable Windows releases. The signing key lives only on the publisher's machine.
use std::{fs, io::Write, time::Duration};

use anyhow::{Context, Result, ensure};
use reqwest::Client;
use ring::{digest, signature};
use semver::Version;
use serde::Deserialize;
use tauri::{AppHandle, Emitter, Manager};

const RELEASES: &str = "https://github.com/ademiru/RustyKick/releases";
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

async fn download(client: &Client, path: &str, limit: usize) -> Result<Vec<u8>> {
    let mut response = client
        .get(format!("{RELEASES}/{path}"))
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
    // Drop the read lock before TempPath attempts deletion on Windows.
    _lock: fs::File,
    file: tempfile::TempPath,
}

async fn check(current: &Version) -> Result<Option<(String, Pending)>> {
    let client = Client::builder()
        .user_agent("RustyKick-Updater")
        .https_only(true)
        .timeout(Duration::from_secs(120))
        .build()?;
    let data = download(&client, "latest/download/update.json", 4096).await?;
    let release: Release = serde_json::from_slice(&data)?;
    if !release.newer(current, &hex::decode(PUBLIC_KEY.trim())?)? {
        return Ok(None);
    }
    // Pin the binary to the signed tag even if another release becomes latest mid-download.
    let path = format!("download/v{}/Kicik.exe", release.version);
    let bytes = download(&client, &path, 128 * 1024 * 1024).await?;
    let ready = tauri::async_runtime::spawn_blocking(move || -> Result<_> {
        use std::os::windows::fs::OpenOptionsExt;
        let mut tmp = tempfile::NamedTempFile::new()?;
        tmp.write_all(&bytes)?;
        drop(bytes);
        let file = tmp.into_temp_path();
        let lock = fs::OpenOptions::new()
            .read(true)
            .share_mode(1)
            .open(&file)?;
        release.verify(&fs::read(&file)?)?;
        Ok((release.version, Pending { _lock: lock, file }))
    })
    .await??;
    Ok(Some(ready))
}

pub fn start(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let version = app.package_info().version.clone();
        loop {
            match check(&version).await {
                Ok(Some((next, pending))) => {
                    app.manage(std::sync::Mutex::new(Some(pending)));
                    let _ = app.emit_to("main", "update:ready", next);
                    break;
                }
                Ok(None) => {}
                Err(e) => log::warn!("Update check: {e}"),
            }
            tokio::time::sleep(Duration::from_secs(6 * 3600)).await;
        }
    });
}

pub fn install(app: &AppHandle) {
    let Some(slot) = app.try_state::<std::sync::Mutex<Option<Pending>>>() else {
        return;
    };
    let Some(update) = slot.lock().unwrap().take() else {
        return;
    };
    if let Err(e) = replace(&update) {
        log::error!("Update failed: {e:#}");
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
