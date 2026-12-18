// One consistent icon set: 16×16 grid, 1.5 stroke, round caps and joins.
// Filled glyphs (play, pause, filled heart …) use `fill` and no stroke.

import type { ReactNode } from "react";

const S = (d: string) => <path d={d} />;
const F = (d: string) => <path d={d} fill="currentColor" stroke="none" />;

const ICONS = {
  sidebar: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="2" />
      {S("M6 3v10")}
    </>
  ),
  back: S("M10 3.5 5.5 8l4.5 4.5"),
  forward: S("M6 3.5 10.5 8 6 12.5"),
  chevronDown: S("M4 6l4 4 4-4"),
  chevronRight: S("M6 4l4 4-4 4"),
  refresh: (
    <>
      {S("M13 8a5 5 0 1 1-1.5-3.55")}
      {S("M13 2.5v2.5h-2.5")}
    </>
  ),
  search: (
    <>
      <circle cx="7" cy="7" r="4.25" />
      {S("m10.25 10.25 3.25 3.25")}
    </>
  ),
  user: (
    <>
      <circle cx="8" cy="5.5" r="2.75" />
      {S("M2.75 13.5c.6-2.4 2.7-3.75 5.25-3.75s4.65 1.35 5.25 3.75")}
    </>
  ),
  users: (
    <>
      <circle cx="6" cy="5.75" r="2.5" />
      {S("M1.75 13.25c.5-2.1 2.2-3.25 4.25-3.25s3.75 1.15 4.25 3.25")}
      {S("M10.5 3.5a2.5 2.5 0 0 1 0 4.6")}
      {S("M12 10.25c1.2.45 2 1.45 2.25 3")}
    </>
  ),
  minimize: S("M3.5 8h9"),
  maximize: <rect x="3.5" y="3.5" width="9" height="9" rx="1" />,
  restore: (
    <>
      <rect x="3" y="5" width="8" height="8" rx="1" />
      {S("M5.5 5V4a1 1 0 0 1 1-1H12a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1h-1")}
    </>
  ),
  close: S("M4 4l8 8M12 4l-8 8"),
  x: S("M4.5 4.5l7 7M11.5 4.5l-7 7"),
  home: S("M2.75 7 8 2.75 13.25 7v5.75a.75.75 0 0 1-.75.75H9.5V10h-3v3.5H3.5a.75.75 0 0 1-.75-.75Z"),
  history: (
    <>
      {S("M2.75 8A5.25 5.25 0 1 0 4.3 4.3")}
      {S("M2.5 2.5v2.25h2.25")}
      {S("M8 5.25V8l2 1.5")}
    </>
  ),
  clock: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      {S("M8 5v3l2 1.25")}
    </>
  ),
  heart: S("M8 13.25S2.5 10.1 2.5 6.1A2.85 2.85 0 0 1 8 4.75a2.85 2.85 0 0 1 5.5 1.35c0 4-5.5 7.15-5.5 7.15Z"),
  heartFill: F("M8 13.25S2.5 10.1 2.5 6.1A2.85 2.85 0 0 1 8 4.75a2.85 2.85 0 0 1 5.5 1.35c0 4-5.5 7.15-5.5 7.15Z"),
  grid: (
    <>
      <rect x="2.75" y="2.75" width="4.25" height="4.25" rx="1" />
      <rect x="9" y="2.75" width="4.25" height="4.25" rx="1" />
      <rect x="2.75" y="9" width="4.25" height="4.25" rx="1" />
      <rect x="9" y="9" width="4.25" height="4.25" rx="1" />
    </>
  ),
  clip: (
    <>
      <rect x="2.5" y="3.5" width="11" height="9" rx="1.75" />
      {S("M7 6.25v3.5L9.75 8Z")}
    </>
  ),
  pin: (
    <>
      {S("M6 2.75h4l-.6 3.5 2.1 2.25H4.5l2.1-2.25Z")}
      {S("M8 8.5v4.75")}
    </>
  ),
  sort: (
    <>
      {S("M5 3v10M2.75 10.75 5 13l2.25-2.25")}
      {S("M11 13V3M8.75 5.25 11 3l2.25 2.25")}
    </>
  ),
  more: (
    <>
      <circle cx="3.5" cy="8" r=".9" fill="currentColor" stroke="none" />
      <circle cx="8" cy="8" r=".9" fill="currentColor" stroke="none" />
      <circle cx="12.5" cy="8" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  bell: (
    <>
      {S("M4 11V7a4 4 0 0 1 8 0v4l1 1.25H3Z")}
      {S("M6.75 13.75a1.4 1.4 0 0 0 2.5 0")}
    </>
  ),
  bellOn: (
    <>
      {F("M4 11V7a4 4 0 0 1 8 0v4l1 1.25H3Z")}
      {S("M6.75 13.75a1.4 1.4 0 0 0 2.5 0")}
    </>
  ),
  play: F("M5 3.2v9.6a.7.7 0 0 0 1.06.6l7.7-4.8a.7.7 0 0 0 0-1.2l-7.7-4.8A.7.7 0 0 0 5 3.2Z"),
  pause: (
    <>
      <rect x="4" y="3" width="2.75" height="10" rx=".75" fill="currentColor" stroke="none" />
      <rect x="9.25" y="3" width="2.75" height="10" rx=".75" fill="currentColor" stroke="none" />
    </>
  ),
  back10: (
    <>
      {S("M3 8a5 5 0 1 0 1.6-3.65")}
      {S("M4.25 1.75v2.75H7")}
      <text x="8" y="10.6" textAnchor="middle" fontSize="5.6" fontWeight="600" fill="currentColor" stroke="none">
        10
      </text>
    </>
  ),
  fwd10: (
    <>
      {S("M13 8a5 5 0 1 1-1.6-3.65")}
      {S("M11.75 1.75v2.75H9")}
      <text x="8" y="10.6" textAnchor="middle" fontSize="5.6" fontWeight="600" fill="currentColor" stroke="none">
        10
      </text>
    </>
  ),
  toLive: (
    <>
      {S("M3 4l4 4-4 4")}
      {S("M8.5 4l4 4-4 4")}
    </>
  ),
  quality: (
    <>
      {S("M2.75 5h6M11.75 5h1.5M2.75 11h1.5M7.25 11h6")}
      <circle cx="10.25" cy="5" r="1.5" />
      <circle cx="5.75" cy="11" r="1.5" />
    </>
  ),
  chat: S("M2.75 4.25c0-.83.67-1.5 1.5-1.5h7.5c.83 0 1.5.67 1.5 1.5v5.5c0 .83-.67 1.5-1.5 1.5H7L4.25 13.5v-2.25h0a1.5 1.5 0 0 1-1.5-1.5Z"),
  mini: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="1.75" />
      <rect x="8" y="8" width="4.25" height="3.25" rx=".75" fill="currentColor" stroke="none" />
    </>
  ),
  theater: (
    <>
      <rect x="1.75" y="4" width="12.5" height="8" rx="1.5" />
    </>
  ),
  volume: (
    <>
      {S("M2.5 6.25h2L7.75 3.5v9L4.5 9.75h-2Z")}
      {S("M10.25 5.75a3 3 0 0 1 0 4.5")}
      {S("M12 4a5.5 5.5 0 0 1 0 8")}
    </>
  ),
  volumeLow: (
    <>
      {S("M2.5 6.25h2L7.75 3.5v9L4.5 9.75h-2Z")}
      {S("M10.25 5.75a3 3 0 0 1 0 4.5")}
    </>
  ),
  volumeOff: (
    <>
      {S("M2.5 6.25h2L7.75 3.5v9L4.5 9.75h-2Z")}
      {S("M10.5 6.25l3 3.5M13.5 6.25l-3 3.5")}
    </>
  ),
  fullscreen: S("M2.75 6V3.5a.75.75 0 0 1 .75-.75H6M10 2.75h2.5a.75.75 0 0 1 .75.75V6M13.25 10v2.5a.75.75 0 0 1-.75.75H10M6 13.25H3.5a.75.75 0 0 1-.75-.75V10"),
  fullscreenExit: S("M6 2.75V5.5a.5.5 0 0 1-.5.5H2.75M13.25 6H10.5a.5.5 0 0 1-.5-.5V2.75M10 13.25V10.5a.5.5 0 0 1 .5-.5h2.75M2.75 10H5.5a.5.5 0 0 1 .5.5v2.75"),
  check: S("M3.5 8.25 6.5 11 12.5 5"),
  external: (
    <>
      {S("M9.5 2.75h3.75V6.5")}
      {S("M13.25 2.75 7.5 8.5")}
      {S("M12 9.5v3a.75.75 0 0 1-.75.75h-7.5a.75.75 0 0 1-.75-.75v-7.5a.75.75 0 0 1 .75-.75h3")}
    </>
  ),
  link: (
    <>
      {S("M7 9a2.75 2.75 0 0 0 3.9 0l2-2a2.75 2.75 0 0 0-3.9-3.9l-.75.75")}
      {S("M9 7a2.75 2.75 0 0 0-3.9 0l-2 2A2.75 2.75 0 0 0 7 12.9l.75-.75")}
    </>
  ),
  verified: (
    <>
      {F("M8 1.5l1.6 1.15 1.95-.1.6 1.85 1.6 1.15-.6 1.85.6 1.85-1.6 1.15-.6 1.85-1.95-.1L8 14.5l-1.6-1.15-1.95.1-.6-1.85-1.6-1.15.6-1.85-.6-1.85 1.6-1.15.6-1.85 1.95.1Z")}
      <path d="M5.6 8.1 7.2 9.6l3.2-3.2" stroke="#000" strokeWidth="1.4" />
    </>
  ),
  smile: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      {S("M5.75 9.5a2.75 2.75 0 0 0 4.5 0")}
      <circle cx="6.1" cy="6.6" r=".75" fill="currentColor" stroke="none" />
      <circle cx="9.9" cy="6.6" r=".75" fill="currentColor" stroke="none" />
    </>
  ),
  send: (
    <>
      {S("M8 13V3.5")}
      {S("M4 7.25 8 3.25l4 4")}
    </>
  ),
  reply: (
    <>
      {S("M6.25 4 2.75 7.5 6.25 11")}
      {S("M3 7.5h6.25a4 4 0 0 1 4 4v1")}
    </>
  ),
  slow: (
    <>
      <circle cx="8" cy="8.75" r="4.75" />
      {S("M8 6.25v2.5")}
      {S("M6.5 2.25h3")}
    </>
  ),
  followers: (
    <>
      <circle cx="6.5" cy="5.5" r="2.5" />
      {S("M2.25 13.25c.5-2.1 2.2-3.25 4.25-3.25 1.1 0 2.1.33 2.85.95")}
      {S("m10 11.25 1.5 1.5 2.75-2.75")}
    </>
  ),
  star: S("M8 2.5l1.65 3.4 3.7.5-2.7 2.6.65 3.7L8 10.95 4.7 12.7l.65-3.7-2.7-2.6 3.7-.5Z"),
  copy: (
    <>
      <rect x="5.5" y="5.5" width="7.75" height="7.75" rx="1.25" />
      {S("M10.5 5.5V3.75a1 1 0 0 0-1-1H3.75a1 1 0 0 0-1 1V9.5a1 1 0 0 0 1 1H5.5")}
    </>
  ),
  logout: (
    <>
      {S("M6.5 13.25H3.75a1 1 0 0 1-1-1v-8.5a1 1 0 0 1 1-1H6.5")}
      {S("M10.5 11 13.5 8l-3-3")}
      {S("M13.25 8H6.5")}
    </>
  ),
  login: (
    <>
      {S("M9.5 2.75h2.75a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1H9.5")}
      {S("M6.5 5l3 3-3 3")}
      {S("M9.25 8H2.75")}
    </>
  ),
  eye: (
    <>
      {S("M1.75 8S4 3.75 8 3.75 14.25 8 14.25 8 12 12.25 8 12.25 1.75 8 1.75 8Z")}
      <circle cx="8" cy="8" r="2" />
    </>
  ),
  alert: (
    <>
      {S("M8 2.75 14 13H2Z")}
      {S("M8 6.75v2.75")}
      <circle cx="8" cy="11.25" r=".7" fill="currentColor" stroke="none" />
    </>
  ),
  wifiOff: (
    <>
      {S("M2 6a9 9 0 0 1 3.1-1.85M8 3.75A9 9 0 0 1 14 6")}
      {S("M4.25 8.5a5.75 5.75 0 0 1 2.4-1.3M9.75 7.25a5.75 5.75 0 0 1 2 1.25")}
      {S("M6.5 11a2.25 2.25 0 0 1 3 0")}
      {S("M2.5 2.5l11 11")}
    </>
  ),
  tv: (
    <>
      <rect x="2" y="3.75" width="12" height="8.5" rx="1.5" />
      {S("M5.5 14.25h5")}
    </>
  ),
  film: (
    <>
      <rect x="2.5" y="2.5" width="11" height="11" rx="1.75" />
      {S("M5.25 2.5v11M10.75 2.5v11M2.5 6h2.75M2.5 10h2.75M10.75 6h2.75M10.75 10h2.75")}
    </>
  ),
  globe: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      {S("M2.5 8h11")}
      {S("M8 2.5c1.5 1.6 2.25 3.4 2.25 5.5S9.5 11.9 8 13.5C6.5 11.9 5.75 10.1 5.75 8S6.5 4.1 8 2.5Z")}
    </>
  ),
  settings: (
    <>
      {S("M2.5 4.5h6M12 4.5h1.5M2.5 11.5H4M7.5 11.5h6")}
      <circle cx="10.25" cy="4.5" r="1.75" />
      <circle cx="5.75" cy="11.5" r="1.75" />
    </>
  ),
  camera: (
    <>
      {S("M2.5 6A1.5 1.5 0 0 1 4 4.5h1.2l.9-1.5h3.8l.9 1.5H12A1.5 1.5 0 0 1 13.5 6v5.5A1.5 1.5 0 0 1 12 13H4a1.5 1.5 0 0 1-1.5-1.5Z")}
      <circle cx="8" cy="8.5" r="2.25" />
    </>
  ),
  record: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <circle cx="8" cy="8" r="2.5" fill="currentColor" stroke="none" />
    </>
  ),
  stop: <rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" stroke="none" />,
  download: S("M8 2.75v7M5 7l3 3 3-3M3 12.75h10"),
  folder: S("M2.5 4.75c0-.7.55-1.25 1.25-1.25h2.4l1.4 1.5h4.7c.7 0 1.25.55 1.25 1.25v5c0 .7-.55 1.25-1.25 1.25h-8.5c-.7 0-1.25-.55-1.25-1.25Z"),
  eyeOff: S("M2.5 2.5l11 11M6.6 6.65a2 2 0 0 0 2.8 2.8M4.3 4.5C2.6 5.7 1.75 8 1.75 8S3.75 12.25 8 12.25c1.2 0 2.2-.34 3.05-.83M7 3.8c.33-.03.66-.05 1-.05 4.25 0 6.25 4.25 6.25 4.25s-.5 1.1-1.5 2.2"),
  stats: S("M3 13V8.5M8 13V3M13 13V6"),
  list: S("M2.75 4.5h10.5M2.75 8h10.5M2.75 11.5h6.5"),
  rules: S("M4 2.75h8v10.5H4ZM6.25 5.75h3.5M6.25 8h3.5M6.25 10.25h2"),
  sliders: (
    <>
      <path d="M2 5h6.5M12.5 5H14M2 11h1.5M7.5 11H14" />
      <circle cx="10.5" cy="5" r="2" />
      <circle cx="5.5" cy="11" r="2" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className ? `icon ${className}` : "icon"}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {ICONS[name]}
    </svg>
  );
}
