# RustyKick design: the user's chosen direction

The user picked a reference: a dark desktop music player, in the style of a custom Apple Music / Spotify client. RustyKick must feel like that app, translated to live streaming. The player sits at the bottom, exactly like the reference. The user said "detaylıca" (in detail): every state, size and edge must be finished at Linear / Apple polish. Mediocre gets rejected.

## The reference, measured (window 1568×858)

**Overall feel.** Near-black, flat, compact and quiet:
- Body text 12–13 px with small 14 px line icons, plenty of breathing room, and no decoration at all.
- Hierarchy comes from weight and grey levels, not colour.
- The only "colour" is the content itself (cover art and photos).

**Top bar** (about 22 px, full width, on the app background):
- Left: tiny 12 px glyph buttons with no labels: sidebar toggle, back, forward, refresh.
- Right: filter, sort, search, account, layout icons, then minimize, maximize and close.
- No title text. The whole bar is a drag region.

**Left sidebar** (narrow, about 120–200 px; for us about 200 px). Its background is one step lighter than the app background.
- Items are 12 px text with 14 px icons: Ana sayfa, Ara, Son çalınanlar.
- The selected item gets a filled rounded background (radius 6, about #1f1f1f) and white text. Other items are light grey.
- Section labels ("Kitaplık") are 11 px and muted; their items follow.
- A collapsible "Sabitlenenler" section has a chevron and a sort icon. When empty, it shows a pin glyph with "Burada bir şey yok", centered and muted.

**Center content** (an island a shade lighter than black):
- Content is in a centered column (max-width about 760 px, wider for us when video is shown). The window's width is shared between the sidebar, this island and the right panel; nothing floats.
- **Page header row.** A 32 px rounded cover image and a bold title (13 px, uppercase on the album page). Under the title, an 11 px muted meta line with bullet separators ("Artist • 13 Kas 2026 • 12 şarkı • 33 dk 19 sn").
  - On the right: square icon buttons (28 px, 1 px subtle border, radius 4–6) for ⋯, download, heart and shuffle.
  - Last comes the primary button: white fill, black text, "▶ Çal", radius 4–6.
- **Track list.** A bordered container (1 px #222, radius 6) with a header row ("#", "Başlık", a clock icon on the right).
  - Rows are about 36 px, or about 44 px when there's a second line. Hairline separators sit between rows.
  - Each row has: a muted index number; the title (12.5 px, white), followed by a tiny square "E" tag; a muted 11 px second line (artists); and a muted duration on the right.
  - The currently playing row has a slightly lighter fill and a playing glyph instead of its number.
- **Fine print** (10 px, muted) under the list.
- **Section headers** ("X sanatçısından daha fazlası", "Benzer sanatçılar"): 17 px bold, with small square ‹ › buttons on the right for horizontal paging.
- **Carousels:**
  - Square 82 px covers (radius 4), each with a bold 12 px truncated title and a muted "2026 · Artist" line.
  - For artists, round 82 px photos with the name and a muted "Sanatçı" line.

**Right panel** (about 220–300 px, full height between the top bar and the player bar). The reference's lyrics panel becomes **Sohbet** for us.
- It has a small 11 px label at the top.
- The reference typesets lyrics large and bold: the current line is white, the rest are dim grey.
- Chat keeps that typographic confidence, but every message must stay readable.

**Bottom player bar** (about 50 px, full width, black, a hairline above). Always visible.
- **Left:** a 26 px cover, the title (12 px bold) with an "E" tag and a heart, and the artist muted below.
- **Center:** small 14 px controls (shuffle, previous, play, next, repeat). Under them, `0:23 ───●──── 2:42`: a thin 3 px track with a white fill and a small white knob that appears on hover.
- **Right:** small icon toggles: lyrics (shown active with a filled square background), queue, device, volume icon with a slim slider, and expand.

## Translation to Kick

**Sidebar:**
- **Ana sayfa:** followed live channels first. If signed out, a sign-in prompt in one quiet line.
- **Ara:** search page.
- **Son izlenenler:** channels and videos recently watched, stored locally.
- **Kitaplık:**
  - **Takip edilenler:** all followed channels, live and offline.
  - **Kategoriler:** top categories with live viewers.
  - **Klipler:** popular clips from followed channels.
- **Sabitlenenler:** channels the user pinned from ⋯ menus, stored locally. Each pinned channel shows a 16 px avatar, its name and a live dot; the empty state is the same as in the reference.
- **Bottom of the sidebar:** the signed-in account (avatar and name), or a "Giriş yap" row.

**Channel page** (the "album" page). Opening a channel starts its live stream when it's live.
- **Header row:** avatar, the name (bold, plus a verified glyph), and the meta line "468,9 B takipçi • Just Chatting • 9.222 izleyici • 6 sa 10 dk".
- **Header buttons:** ⋯ (Sabitle, Bağlantıyı kopyala, kick.com'da aç), a bell for notifications, Takip et / Takip ediliyor (a heart that fills), and the primary white **▶ İzle** (or **▶ Son yayın** when offline).
- **Video stage:** sits right under the header, 16:9, as wide as the column allows (the column widens to fill the island when video is present). Radius 8. Click to pause, double-click for fullscreen. It carries its own glass controls, shown while the pointer moves.
- **Geçmiş yayınlar:** a track list. `#`, title with a category second line, date, view count and duration. Clicking a row plays that VOD in the stage, and that row becomes the current row.
- **Klipler:** a carousel of 16:9 tiles (not square), with title and "1,2 B izlenme · 1:25". Clicking plays the clip in the stage.
- **Benzer kanallar:** live channels in the same category, as round avatars with a live dot and a name, plus a muted "Canlı · 3.204" line.
- **Offline channel:** the banner, dimmed, in the stage area. Nothing auto-plays, and the primary button plays the latest VOD.

**Right panel = Sohbet:**
- Shown on the channel page; it can also be kept open elsewhere for the playing channel. Toggled from the player bar (like the lyrics toggle), it collapses fully and the content gets the width back.
- 11 px label "Sohbet" with chat mode icons (slow, followers-only), each with a tooltip.
- Pinned message slot.
- Messages: 13 px; the name in the user's color normalized for black (HSL saturation ≤ 60%, lightness 68–80%); badges as crafted 14 px SVG glyphs; emotes 28 px inline; replies as a quiet quoted line above; mentions of me with a soft tint.
- Smooth autoscroll that pauses when the user scrolls up and offers "Yeni mesajlar".
- Composer at the bottom with an emote picker (channel and global sets). It is disabled with a quiet "Sohbet için giriş yap" when signed out.

**One set of controls at a time** (the user's decision, replaces the always-present bar):
- The video is on the page, in theater or fullscreen: its own glass controls, no player bar.
- The picture sits in the corner, after leaving the page or scrolling past the stage: the player bar is its remote.
- Nothing playing: no bar.

**Theater and fullscreen** are one view that fills the window. Chat, when open, sits beside the video and squeezes it, so both together fill the screen; it can float over the video instead.

**Glass** (player bar, video controls, popovers, menus): the bar runs edge to edge with a hairline on top, and the page scrolls underneath. 28 px blur on dark translucency, denser over video so a white frame cannot wash the text out; opaque under reduced transparency. Tokens: `--glass*`.

**Player bar** (remote for the corner player: live, VOD or clip):
- **Left:**
  - A 26 px stream thumbnail, the stream title (12 px bold, truncated) and the channel name (muted), plus a heart (follow).
  - A small live dot plus "CANLI" in place of the "E" tag.
  - Clicking the left area opens the channel page.
- **Center for live:** play/pause and a "Canlıya dön" button (enabled only when behind the live edge). Under them, uptime on the left, then a thin track showing buffer and live-edge position, then "CANLI" on the right.
- **Center for VOD and clips:** −10 s, play/pause, +10 s, then a seekable progress bar with times.
- **Right:**
  - Quality menu (Otomatik, 1080p60 …), chat toggle (active state like the reference's lyrics toggle).
  - Mini player (picture-in-picture inside the app), theater mode (hides the sidebar and chat, video fills the island), volume icon with slider (mute on click), fullscreen.
  - Each has a tooltip with its key: Space/K play, M mute, F fullscreen, T theater, C chat, ←/→ seek on VOD.
- **Mini player:** when the user navigates away from the playing channel's page, playback continues in a small 16:9 floating window (about 280 px wide) in the bottom-right corner of the content island, above the player bar. Hovering it shows ✕ and "↗ kanala dön". The same `<video>` element moves; it is never restarted.

**Other pages** follow the same building blocks:
- **Ana sayfa:**
  - "Takip ettiklerin canlı": a carousel of 16:9 live tiles with viewers and uptime.
  - "Kaldığın yerden": only VODs that were started. "Son yayınlar": recent ones from followed channels.
  - "Popüler kategoriler": a carousel of category tiles in portrait 3:4, Kick-style box art.
  - "Şu an popüler": the top live streams as tiles.
- **Takip edilenler:** a track list of channels (avatar, name, category or "Çevrimdışı", viewers, uptime), live first.
- **Kategoriler:** a grid of 3:4 category art with name and viewers. Clicking a category opens its live streams as tiles or a list, under one sticky row of filters: search, viewers (distribution chart with two handles, sizes, own average), languages, age, content, sort, saved sets. A set filter shows its value on its button.
- **Ara:** a large but quiet search field with live results while typing. Channels appear as a track list and categories as tiles.
- **Son izlenenler** and **Klipler:** a track list and tiles respectively.

## Binding taste rules (the user enforces these)

- **Background:** pure OLED black `#000` for the app. Surfaces are tonal steps (about #0b0b0c, #111113, #18181b, #202024); regions are islands separated by spacing. The reference's hairlines are allowed only where it uses them: the track list border and row separators, and the player bar's top line.
- **Forbidden:** gradients, glow, neon, bevels, heavy shadows, decorative blur, glassmorphism, colored edge stripes, emoji icons, sparkle icons, pill badges (a full pill radius is allowed only on status dots), terminal or HUD styling, and Kick's neon green.
- **Color carries meaning:** live is one soft red dot (about #e5484d dimmed), and each badge has its own muted color. Everything else is greyscale, like the reference. The primary button is white with black text.
- **Radii:** 4, 6, 8, 10, 12 (controls 6, tiles 8, islands 10–12). Never square, never pill.
- **Fonts:** Segoe UI Variable Text / Segoe UI / system-ui. Use tabular numerals for counts and times. No mono except where unavoidable.
- **Icons:** our own inline SVG at 14–16 px, stroke 1.5, one consistent set. No icon fonts, no emoji.
- **Motion:** opacity and transform only, ≤150 ms. No animation on page switches beyond a ≤120 ms fade. Nothing spinning or flowing as decoration. Respect reduced motion. Loading states are quiet skeleton blocks in surface tones, with no shimmer gradient.
- **Our own UI everywhere:** menus, tooltips, toasts, confirmations, error states and empty states. Never a browser default; no native `title` tooltips.
- **Spacing:** a 4 px grid. Adjacent buttons are at least 8 px apart, groups 16 px apart. Controls are sized to proportion, neither tiny nor bloated.
- **No dead space:** wide windows widen the content and video; narrow windows (minimum 1100×680) never overlap. Check at 1100×680, 1440×900 and 1920×1080.
- **Fluidity is a delivery criterion:** hover, opening and closing panels, first paint and typing must never stutter. Chat must stay smooth at hundreds of messages per minute: batch inserts per animation frame and cap the DOM at about 200 messages.
- **Text:** Turkish UI text, short and natural. Number formatting `9.222`, `468,9 B`. Durations as `6 sa 10 dk` or `1:25:03`.
