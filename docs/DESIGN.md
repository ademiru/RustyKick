# KickFlex interface

KickFlex is a live-streaming client. Its visual hierarchy follows the viewer’s task: find a live channel, watch, participate in chat. The interface defaults to English; Turkish is available in Appearance. Use the selected locale for counts and durations.

## Discover

- Keep the command bar, history navigation, notifications, settings, account level and window controls in the top bar. One field searches channels, categories and commands and shows the current page at rest; `Ctrl+K` and `/` focus it. Controls that hold something share one height and surface; plain icons stay bare. In a narrow window drop words first, never controls.
- What a toast announces and the viewer may want later goes to the notification list too. Quiet hours silence the toast, not the list.
- Use the sidebar for navigation, pinned channels and real live channels. Don’t substitute zero for a hidden audience count.
- Feature a live stream with a real thumbnail, channel, category, audience and one primary viewing action. The viewer chooses the next stream; no background autoplay. Show thumbnail cards for broadcasts, categories and resume history.

## Watch

- Put the video first and keep controls on that video, including the movable mini player. Don’t reserve a bottom strip. The tools float as separate flat islands under a full-width timeline, so the picture stays visible between them; play is the only filled button, and keys and the wheel answer with a short notice over the picture. Continue playback when moving between channel, theater, fullscreen and mini views.
- On the channel page the picture keeps a 12px gap at the top, left and right and has 12px corners, which sit on the picture itself, not on black bars. Theater mode and full screen run edge to edge.
- Keep the stream title, live audience, category, broadcaster and actions close to the video. Allow the chat to be resized, hidden, moved to the opposite side or overlaid in theater mode.
- Display Kick’s own level and channel point balances. Keep unavailable balances distinct from zero. Count XP only from Kick’s own level reading; the ring shows the time to the next watch report.
- Respect badge selections and channel-specific subscriber artwork. Reserve the image size before it loads. Preserve the user’s chat font, density and emote preferences.

## Visual system

- Kick is the default: charcoal panels, lime green actions and red live indicators. OLED uses black surfaces and neutral controls. Rust uses brown panels and copper highlights. Themes change the interface, not video colors.
- Use Segoe UI Variable, tabular numbers, compact rounded controls and clear keyboard focus. Use Kick glyphs for matching platform actions and local artwork for desktop-specific controls. Keep labels and tooltips accessible without relying on color.
- Every panel, menu and picker is one solid surface (`--s0`, a `--line-strong` edge, 17px heading); only controls lying over a video are see-through. Tabs and choices use the shared segmented control, with 8px corners. Menu rows and buttons inside panels are at least 34px high. A picker opened from the chat box sits above its own button and stops at a readable width in a wide chat.
- Every page starts with the shared header: a 24px title, a 13px line under it, page-wide choices on the right. Labels are in sentence case, never spaced capitals, and no text is smaller than 11px.
- Corners come from the `--r4` to `--r12` tokens; only dots and avatars are round. Cards are flat with a neutral border; the accent marks what is current or the one main action, not every card in a list.
- In a narrow window a row of actions drops its words before it wraps, and a floating mini player keeps to well under half of the page until it is resized.
- The mini player rests above chat or under the sidebar in room of its own, and floats only when dragged out or when that place is not on screen.
- Live must be readable at a glance in the sidebar: a red ring on the picture and a red tag with the viewer count (“Live” when the count is hidden), a red dot on the picture in the compact rail, and a grey picture for offline channels. The channel page uses the same red ring with a live tag at its foot; the name stands alone and category, age limit, language and followers share the line below. Cards in a list where everything is live carry no badge.
- Nothing that opens on the channel page takes height from the picture. Channel point rewards open below the first screenful and scroll into view.
- Leave a chart out until it has more than a bar or two to show.
- Use menus, toasts and loading states consistent with the client. Respect reduced motion and reduced transparency. Verify the minimum 1100×680 window, typical 1440×900 desktop and 1920×1080 fullscreen.
