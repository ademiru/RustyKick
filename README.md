# <img src="src-tauri/icons/kickflex.png" width="40" height="40" align="absmiddle" alt=""> KickFlex

**English** · [Türkçe](README.tr.md)

KickFlex is a Windows desktop app for watching [Kick](https://kick.com). Streams, chat, clips and past broadcasts are in one fast window, with tools the website doesn't have: multi-view, recording, a streamer desk and a watch-time tracker.

You can watch and read chat without an account. KickFlex is an independent project, not an official Kick app.

![A live channel in KickFlex: the stream, channel actions and chat](docs/images/watch.webp)

## Download

| | |
| --- | --- |
| **[Installer](https://github.com/ademiru/kickflex/releases/latest/download/RustyKick-Setup.exe)** | Recommended. Installs for your Windows account only, with desktop and Start menu shortcuts. |
| **[Portable](https://github.com/ademiru/kickflex/releases/latest/download/RustyKick.exe)** | A single file. Keep it in a folder you can write to, so it can update itself. |

Requires 64-bit Windows and the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). The files are still named RustyKick, the project's earlier name. `Kicik.exe` and `update.json` on the [releases page](https://github.com/ademiru/kickflex/releases/latest) are for the updater; you don't need them.

The files don't have a Windows code-signing certificate, so SmartScreen may warn you the first time. If you downloaded them from this page, choose **More info → Run anyway**.

## What you can do

### Watch

- Play live streams from the current moment or **from the start** of the broadcast.
- Keep watching in a mini player while you browse, or float the picture above other programs.
- Record live streams, download past broadcasts and clips, and save a frame as a PNG.
- Resume past broadcasts where you left off, with the original chat replayed in sync.

### Find streams

![Home in KickFlex: featured stream and live channels](docs/images/home.webp)

- Press `Ctrl+K` to jump to a channel, a category or a command.
- Filter by language, viewer count, time on air or words in the title.
- Home gives smaller channels their own shelf, and you can reorder every shelf.

### Watch several at once

![Four streams playing together in multi-view](docs/images/multiview.webp)

Multi-view plays up to six streams. Click a picture to hear it and open its chat.

### Chat

- Pick your **name color and badges** per channel, reply, and complete `@names` and `:emotes` as you type.
- Highlight or hide words and users, and choose the text size, spacing and badge frames.
- Moderators get one-click delete, timeout and ban with **Undo**, plus the usual slash commands.

### Run your own stream

![Streamer mode with chat, the stream and chat stats](docs/images/streamer.webp)

Streamer mode turns the window into a desk: chat with large message cards, song and reward requests, shared links, follows, subs and raids, moderation and chat stats. Change the title and category without opening Kick. Arrange the panels as you like. The queue survives a restart.

### Keep up with rewards

Signed in, you see your Kick level, XP, watch streak, chests, drops and channel points. Kick alone decides what watch time it credits; KickFlex only reports what actually played.

Every feature and setting is explained in the **[user guide](docs/GUIDE.md)**.

## Main shortcuts

| Key | Action |
| --- | --- |
| `Ctrl+K` | Search and commands |
| `Space` | Play or pause |
| `←` `→` | Seek 10 seconds |
| `T` / `F` | Theater mode / full screen |
| `P` | Float the picture above other programs |
| `C` | Show or hide chat |
| `M` | Mute |
| `S` | Save the current frame |

[All shortcuts](docs/GUIDE.md#keyboard-shortcuts)

## Privacy

- Your Kick session is stored in Windows Credential Manager. Sign-in cookies stay on your computer in a profile separate from your browser. **Sign out** clears both.
- History, searches and settings stay on your computer.
- KickFlex talks to Kick, and to GitHub for updates. In streamer mode it also asks YouTube, Spotify or SoundCloud for the names of requested songs. The optional secure DNS setting uses Cloudflare and Google.

## Updates

New versions download in the background. Click **Update** in the top bar to restart into one now, or just close the app and it installs on exit. Every update is checked against an Ed25519 signature before it is installed.

## Development

A [React and TypeScript interface](src/) runs in WebView2; a [Tauri 2 app](src-tauri/) connects it to the [Rust client library](crates/kick-core/) that talks to Kick.

You need Windows x64, Node.js 24, the stable Rust MSVC toolchain, Visual Studio C++ Build Tools and the Windows SDK.

```powershell
npm ci
npm run tauri dev
```

Tests and a portable build (`target/release/rustykick.exe`):

```powershell
node --test "tests/*.test.ts"
cargo test --workspace
npm run tauri build -- --no-bundle
```

See the [command and event contract](docs/CONTRACT.md), the [design rules](docs/DESIGN.md) and [how to publish a release](docs/RELEASING.md).
