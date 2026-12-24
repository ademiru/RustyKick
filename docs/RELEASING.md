# Packaging and releasing

## Installer

`npm run setup` builds the application and creates `target/publish/RustyKick-Setup.exe`. It needs the .NET Framework C# compiler (`csc.exe`) and NSIS. If NSIS isn't in `%LOCALAPPDATA%\tauri\NSIS-3.13`, set `MAKENSIS` to the full path of `makensis.exe`.

## Release

1. Bump the version in `package.json`, `package-lock.json` and `src-tauri/Cargo.toml` together.
2. Run `npm run setup` and commit the updated `Cargo.lock` with the rest.
3. Push. The checkout must be clean and `HEAD` must be the current GitHub `main` commit.
4. Run `npm run release -- "release notes"`. It publishes directly to GitHub.

Publishing needs release permissions on the repository, an authenticated GitHub CLI and the DPAPI-protected signing key that matches the [updater public key](../src-tauri/update.pub).

The script uploads these files under `vX.Y.Z`:

| File | Purpose |
| --- | --- |
| `RustyKick-Setup.exe` | Installer |
| `RustyKick.exe` | Portable app |
| `Kicik.exe` | The same app under the name older clients expect |
| `update.json` | Version, SHA-256 digest and Ed25519 signature |

The in-app updater installs only a newer stable release whose executable matches the signed digest. This is separate from Windows code signing.

## Repository address

The updater reads releases from `ademiru/kickflex`. If that address stops serving our signed `update.json`, it asks GitHub for the current name of repository number `1502454183` and continues there, so the repository can be renamed. Versions up to 0.1.16 know only `ademiru/RustyKick` and depend on GitHub's redirect: never create a new repository with that name.
