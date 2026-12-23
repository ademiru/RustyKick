# <img src="src-tauri/icons/kickflex.png" width="40" height="40" align="absmiddle" alt=""> KickFlex

**English** · [Türkçe](README.tr.md)

KickFlex is an independent Kick desktop client for Windows. Watch live streams, past broadcasts and clips, or read chat without signing in. Sign in with your Kick account to follow channels and send messages. KickFlex is not an official Kick application.

## Installation

KickFlex requires Windows x64 and the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Choose one download from the [latest release](https://github.com/ademiru/RustyKick/releases/latest):

- [Download the installer](https://github.com/ademiru/RustyKick/releases/latest/download/RustyKick-Setup.exe) — `RustyKick-Setup.exe` installs the app for your Windows account under `%LOCALAPPDATA%\Programs\RustyKick` and creates desktop and Start menu shortcuts.
- [Download the portable app](https://github.com/ademiru/RustyKick/releases/latest/download/RustyKick.exe) — run `RustyKick.exe` from a folder you can write to so the updater can replace it.

You don't need to download `update.json` or `Kicik.exe`. The former contains update metadata; the latter is the same app under the filename older clients expect.

## Getting started

Press `Ctrl+K` for the command bar: it lists live channels you follow, finds channels and categories as you type, and runs commands such as `theater`, `record` or `oled`. `Ctrl+Enter` opens a result in a new tab. The bell keeps live alerts, mentions in open chats and chest prizes; the level button shows XP, streak and chests. Filter streams by language, viewer count, time on air or words in the title. When you browse away from a channel, playback continues in a draggable mini player.

- **Settings → Appearance:** disable the mini player to stop playback when leaving a channel. Set quiet hours for in-app live alerts and mention sounds. The test notification still works during quiet hours. Equal start and end times mute the whole day.
- **Settings → Stream → Connection:** compare system and secure DNS for Kick and the last live media host. Testing or enabling secure DNS sends hostnames to Cloudflare, with Google as backup. If neither answers, normal lookups fall back to system DNS. The switch applies to new KickFlex API, chat and live playback connections, not Windows, sign-in pages or direct WebView downloads.
- When a broadcast ends, **Watch recording** appears if Kick makes the matching replay available during the next five minutes. A missing or inaccessible replay will not be replaced with a different broadcast.
- When watching a past broadcast, the read-only **Chat replay** follows playback and seeking. Scroll up to read, then choose **Sync with video** to return. Availability depends on Kick’s chat archive.

**Watch time and rewards:** When you’re signed in, KickFlex reports live playback to Kick after every two minutes played, then reads your [Kick level XP](https://help.kick.com/en/articles/15332522-level-badges) back. Under the player you see the XP Kick added, the time to the next report, and how full your next chest is. Short stalls, a minimized window and dropped connections don't end the count; paused time isn't reported. Kick decides what it credits. The channel page also shows your follow date, subscription and gifted subscriptions. Click your [channel points](https://help.kick.com/en/articles/10709188-guide-to-channel-points) to spend them on the streamer's rewards.

**Rewards** (in the sidebar) gathers your Kick level with an hourly XP chart KickFlex keeps for you, your watch streak, the daily, weekly and event chests (open them in the app, with Kick's own roulette), drops with their progress and claim buttons, and your collection. The sidebar shows a count when something is ready to claim.

- **Settings → Appearance** lets you choose Kick green (default), OLED or Rust. To switch from English to Turkish, select **Language → Türkçe → Apply and reload**. This reloads the interface and stops playback. Theme changes take effect immediately without changing video colors.
- If playback stutters, try **Settings → Stream → Live latency → Balanced** or **Stable**.
- In theater mode, place chat beside the video or over it. Use **Settings → Filters** to highlight or hide words and users.
- Opening a channel plays the live moment. **From the start** plays the running broadcast from its beginning, if the streamer keeps recordings; **Watch live** returns.
- The strip at the top of **Streamer mode** floats follows, subs, renewals, gifted subs, KICKs and raids across the window as they happen, for 10, 20 or 40 seconds. Pointing at it holds them still. Click it for the full list with filters, messages and gift recipients; click a name for that viewer’s card. Kick names new followers only to the channel’s owner and moderators, so sign in to see who followed. On other channels the strip shows how many followers were gained, checked every 20 seconds. The list starts when you open the chat and keeps the last 200 events.
- In **Streamer mode**, turn on **Message cards** in the chat header. Use A− / A+ to adjust the text (14–30 px) without changing regular chat. Pause to read at your own pace; resume to catch up. Links and requests still arrive while chat is paused.
- Viewers redeeming a song request reward (e.g. **İstek şarkı**) can submit a song title or link without a command. Both appear in **Song requests**.
- **Streamer mode** on the channel page (or in the account menu, for your own channel) gives the window to chat and your panels: song requests, links, channel events, the stream, moderation, message search, people and chat stats. **Panels** has four ready layouts. Drag a panel by its header to move it and the lines between panels to resize; the layout is remembered. The bar on top shows time on air, viewers and what this session brought in; click it for all counts or to start over. Press `Esc` outside the message field to return.
- **Song requests** takes music and video links, `!sr artist – song`, `!istek artist – song` and song rewards. **Open next** opens the first song in your browser and moves it to **Opened**, which means it was opened, not that it played. The same song asked for twice is one row. Send a song to the front with **Play next**, limit how many songs one viewer may have waiting, or turn **Requests** off; songs paid for with channel points still get in. Links never open automatically. Removing a music link removes it from both lists.
- The queue, links, events and counts of a channel you opened in streamer mode are kept on this device for 10 hours, through a restart or an update. Messages missed while chat was disconnected are fetched from Kick's recent history. A moderator clearing the chat removes its links but not the songs.
- Resume past broadcasts from your viewing history. Recordings and downloads go to `Videos\KickFlex`; screenshots go to `Pictures\KickFlex`.

Home highlights smaller live channels with up to 100 viewers when they match your filters. Free follows and paid or gifted subscriptions are separate. **Manage subscriptions** opens Kick for paid subscriptions; unfollowing does not cancel billing.

**Layout and previews:** Use Arrange Home to reorder shelves. Drag the handles beside pinned channels to reorder them, or use ↑ and ↓ on a handle. Drag either panel edge to resize; double-click to reset. Appearance includes a compact sidebar and a switch for muted live previews.

Hover over the timeline for a recording or clip preview, or a recently watched frame on live streams. **Stream → Ambient light** samples the video colors and is off by default.

### Keyboard shortcuts

- `Ctrl+K` or `/` opens the command bar. `Alt+←` and `Alt+→` navigate back and forward; right-click the arrows for the list of pages. `F5` refreshes the page.
- `Ctrl+,` opens settings. In the chat input, `Ctrl+E` opens favorite emotes, as does right-clicking the emote button.
- Middle-click or `Ctrl`+click a channel to open it in a background tab. `Ctrl+T` opens a tab, `Ctrl+W` closes it, `Ctrl+Tab` goes to the next one and `Ctrl+1`–`9` picks one. Only the tab you are on plays.
- **Multi-view** plays up to six streams at once. Click a picture (or press `1`–`6`) to hear it and open its chat; unmute others from their own bar. `F` is full screen. The split button in the chat header shows a second chat below the first.
- In multi-view, **XP** selects the one stream reported to Kick, independently of audio. If it goes offline, another playing stream stands in until it returns.
- `Space` or `K` plays or pauses. `M` toggles mute.
- `←` and `→` seek ten seconds, one second with `Shift`. Scrolling over a video's progress bar moves five seconds (one with `Shift`). Live streams can only seek within the available playback window.
- `T` toggles theater mode, `F` toggles full screen and `P` floats the picture above other programs. In either mode, `↑` and `↓` adjust volume. `Esc` exits the current mode.
- `C` toggles chat. `S` saves the current frame as a PNG.
- The badge button left of the message field sets the **name color** and **badges** you have in that channel's chat: up to four of the channel and four of your Kick badges. Changes are saved to your Kick account at once.
- Type `@name` or `:emote` in chat. Use the arrow keys to choose, `Tab` or `Enter` to complete and `Esc` to dismiss. Once the list closes, `Enter` sends.
- Chat tools → **Moderation** lists actions seen since joining. A personal timeout shows its countdown above the message field. Moderator names and reasons depend on what Kick shares.
- Channel owners and moderators can time out, ban or lift a restriction from the user card, delete a message from its row or right-click menu, and change slow, followers, subscribers and emotes-only modes in Chat tools → **Moderation**.
- Moderators get quick buttons on every message: delete, up to three timeouts of your choice, and ban. They act at once and offer **Undo**. The same actions work as commands: `/timeout`, `/ban`, `/unban`, `/clear`, `/slow`, `/followonly`, `/subonly`, `/emoteonly`.
- Settings → **Chat** → **Badge frames** puts messages from subscribers, VIPs, moderators or other badges in their own frame. Off by default.
- Redeemed rewards (with the viewer's text), new and gifted subs, KICKs and raids appear in chat.
- If you are banned, timed out or can't write because of a chat mode, the message field says so as soon as you enter the channel.
- Finished reward chests open automatically unless you turn this off in **Rewards**. Click the result to see **Chest history**. KickFlex keeps the last 60 results per account on this device. If Kick hasn't reported the prize, choose **Check results**.

## Updates

KickFlex checks GitHub on startup and every 15 minutes while running. It downloads new releases in the background. When a verified update is ready, the top bar shows **Update** and the version number.

- **Update now:** click the button to install and restart. Finish active recordings and downloads first.
- **Keep watching:** close KickFlex normally when you're finished. The update installs on exit, and the next launch uses the new version.

The in-app updater verifies an Ed25519 signature over the version and SHA-256 digest. It only installs a newer stable release whose executable matches the signed digest. This verification is separate from Windows code signing.

## Account and privacy

Choose **Sign in → Continue with Google** or **Sign in with Kick**. KickFlex keeps sign-in cookies in a dedicated WebView2 profile on this device, separate from your browser. The profile may also remember your Google sign-in. The Kick session is stored in Windows Credential Manager across updates. **Sign out** clears both the credential and the sign-in profile. Kick can still expire a session. Preferences, searches, viewing history and playback positions stay on this device after sign-out. Clear your viewing history from **Recently watched**.

To show the names of requested songs in streamer mode, KickFlex asks YouTube, Spotify or SoundCloud about the links in the queue.

Playback, chat and account actions depend on Kick's services. Rate limits or service changes may interrupt individual features. If Kick restricts a follow request, KickFlex opens the channel in an in-app window so you can confirm the action.

## Development

The [React and TypeScript interface](src/) runs in WebView2. The [Tauri 2 app](src-tauri/) connects it to the [Rust client library](crates/kick-core/). See the [command and event contract](docs/CONTRACT.md) for interface details.

On Windows x64, install Node.js 24 LTS with npm, the stable Rust MSVC toolchain, Visual Studio C++ Build Tools and the Windows SDK. From the repository root:

```powershell
npm ci
npm run tauri dev
```

### Test and build

```powershell
node --test "tests/*.test.ts"
cargo test --workspace
npm run tauri build -- --no-bundle
```

The portable executable is `target/release/rustykick.exe`.

### Package and publish

`npm run setup` builds the application and creates `target/publish/RustyKick-Setup.exe`. It requires the .NET Framework C# compiler (`csc.exe`) and NSIS. If NSIS isn't in `%LOCALAPPDATA%\tauri\NSIS-3.13`, set `MAKENSIS` to the full path of `makensis.exe`.

`npm run release` publishes directly to GitHub. It requires repository release permissions, an authenticated GitHub CLI and the DPAPI-protected signing key matching the [updater public key](src-tauri/update.pub).

Bump the version in `package.json`, `package-lock.json` and `src-tauri/Cargo.toml` together. Run `npm run setup` and include the updated `Cargo.lock` in the commit. Publish from a clean checkout at the current GitHub `main` commit. The release script uploads the installer, portable executable, legacy-compatible copy and signed `update.json` under `vX.Y.Z`.
