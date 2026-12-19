# RustyKick interface

RustyKick is a live-streaming client. Its visual hierarchy follows the viewer’s task: find a live channel, watch, participate in chat. The interface defaults to English; Turkish is available in Appearance. Use the selected locale for counts and durations.

## Discover

- Keep search, history navigation, settings, account level and window controls in the top bar. Search has one input; `Ctrl+K` and `/` focus it.
- Use the sidebar for navigation, pinned channels and real live channels. Don’t substitute zero for a hidden audience count.
- Feature a live stream with a real thumbnail, channel, category, audience and one primary viewing action. The viewer chooses the next stream; no background autoplay. Show thumbnail cards for broadcasts, categories and resume history.

## Watch

- Put the video first and keep controls on that video, including the movable mini player. Don’t reserve a bottom strip. Continue playback when moving between channel, theater, fullscreen and mini views.
- Keep the stream title, live audience, category, broadcaster and actions close to the video. Allow the chat to be resized, hidden, moved to the opposite side or overlaid in theater mode.
- Display Kick’s own level and channel point balances. Keep unavailable balances distinct from zero. Don’t imply that the custom player awards XP. The official Kick player opens visibly in a private window, with the local player paused.
- Respect badge selections and channel-specific subscriber artwork. Reserve the image size before it loads. Preserve the user’s chat font, density and emote preferences.

## Visual system

- Kick is the default: charcoal panels, lime green actions and red live indicators. OLED uses black surfaces and neutral controls. Rust uses brown panels and copper highlights. Themes change the interface, not video colors.
- Use Segoe UI Variable, tabular numbers, compact rounded controls and clear keyboard focus. Use Kick glyphs for matching platform actions and local artwork for desktop-specific controls. Keep labels and tooltips accessible without relying on color.
- Use menus, toasts and loading states consistent with the client. Respect reduced motion and reduced transparency. Verify the minimum 1100×680 window, typical 1440×900 desktop and 1920×1080 fullscreen.
