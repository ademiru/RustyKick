import { version } from "../../package.json";
import { createStore, useStore } from "../lib/store";
import { arrayOf, isBool, isNum, isStr, load, persist, save } from "../lib/storage";
import { isDeck, PRESETS, type Deck } from "./deckLayout";
import type { LatencyMode } from "../player/liveSync";

export type PinSort = "added" | "live" | "name" | "manual";
export type ChatInTheater = "side" | "overlay";
export type Side = "right" | "left";
export type Fit = "contain" | "cover";
export type StageSize = "fit" | "wide";
export type Density = "tight" | "normal" | "airy";
export type DeletedStyle = "label" | "dim" | "hide";
/** Parts of the player that can be put away. */
export type PlayerPart = "delay" | "skip" | "camera" | "record" | "moments" | "podcast" | "chat" | "pip" | "theater" | "title";
/** Where the small player rests: above chat, at the foot of the sidebar, or wherever it is dragged. */
export type MiniDock = "chat" | "sidebar" | "float";

const oneOf =
  <T extends string>(...values: T[]) =>
  (v: unknown): v is T =>
    values.some((x) => x === v);
const between =
  (min: number, max: number) =>
  (v: unknown): v is number =>
    isNum(v) && v >= min && v <= max;

/** What the settings panel edits; "Varsayılana dön" restores one of these groups. */
export const VIEW_DEFAULTS = {
  theme: "kick" as "kick" | "oled" | "rust",
  sidebarWidth: 232,
  sidebarCompact: false,
  /** Moving pictures on Home and on stream cards. */
  livePreviews: true,
  /** The card with a moving picture beside a hovered sidebar channel. */
  sidebarPreviews: true,
  /** Kick addresses in chat and About open here instead of the browser. */
  kickLinksHere: true,
  ambientLight: false,
  /** Put away, the timeline leaves a small handle in its place. */
  timelineOpen: true,
  barPlace: "top" as "top" | "bottom",
  barLook: "island" as "island" | "bare",
  barThickness: 4,
  /** "accent" follows the theme; otherwise #rrggbb. */
  barColor: "accent",
  /** A wave over the live timeline shows how busy chat was at each moment. */
  chatPulse: false,
  pulseShape: "wave" as "wave" | "line" | "bars",
  pulseHeight: 18,
  controlSize: 36,
  glassTint: 0.36,
  glassBlur: 10,
  playColor: "accent",
  /** Seconds without the pointer moving before the controls go. */
  controlsHide: 2.5,
  playerHidden: [] as PlayerPart[],
  latency: "low" as LatencyMode,
  fit: "contain" as Fit,
  stageSize: "fit" as StageSize,
  autoTheater: false,
  miniOnLeave: true,
  /** Where chat goes while theater or fullscreen fills the window. */
  theaterChat: "side" as ChatInTheater,
  overlayOpacity: 0.6,
  statsOpen: false,
  miniDock: "chat" as MiniDock,
  /** Corner player: distance from the right and bottom edges, or null for the page's corner. */
  miniBox: null as [number, number] | null,
  miniWidth: 320,
  /** Interface zoom; 0 = chosen from the window's size. */
  zoom: 0,
};

export const CHAT_DEFAULTS = {
  chatSide: "right" as Side,
  /** Pixels; 0 = follows the window's width. */
  chatWidth: 0,
  chatFont: 13,
  /** Installed font family; empty = the app's own. */
  chatFontFamily: "",
  chatEmote: 28,
  chatDensity: "normal" as Density,
  chatTimes: false,
  chatBadges: true,
  /** Badges shown before "+N"; 0 = all. */
  chatBadgeLimit: 3,
  chatColors: true,
  chatStripes: false,
  streamerCards: false,
  streamerFont: 18,
  /** Seconds an event floats across the streamer strip. */
  streamerEventTime: 20,
  songLimit: 0,
  chatDeleted: "label" as DeletedStyle,
  chatNotices: true,
  chatPinned: true,
  chatGifters: true,
  chatQuiet: false,
  chatPinCollapsed: false,
  chatHideBots: false,
  chatHideCommands: false,
  /** Holds messages back until the video reaches the moment they were written. */
  chatSync: false,
  chatMutedUsers: [] as string[],
  chatMutedWords: [] as string[],
  chatHighlights: [] as string[],
  /** Usernames whose messages stand out. */
  chatFriends: [] as string[],
  chatSound: false,
  chatComposer: true,
  /** Rewards, subs, gifts, KICKs and raids among the messages. */
  chatActivity: true,
  /** Badge types whose messages stand in their own frame. */
  chatFrames: [] as string[],
  /** Moderators: one-click buttons on messages, and the timeouts (minutes) they offer. */
  modButtons: "hover" as "hover" | "always" | "off",
  modTimes: [1, 10, 60],
};

const strings = arrayOf(isStr);
const isColor = (v: unknown): v is string => v === "accent" || (isStr(v) && /^#[0-9a-f]{6}$/i.test(v));
const isBox = (v: unknown): v is [number, number] | null => v === null || (arrayOf(isNum)(v) && v.length === 2);

// The Kick look became the default after OLED and Rust; everyone starts on it once,
// and a theme picked afterwards sticks.
if (!load("kickDefault", false, isBool)) {
  save("theme", VIEW_DEFAULTS.theme);
  save("kickDefault", true);
  // A first start: everything is new, so there is no update to explain.
  save("seenVersion", version);
}

export const prefs = createStore({
  sidebarOpen: load("sidebarOpen", true, isBool),
  sidebarWidth: load("sidebarWidth", VIEW_DEFAULTS.sidebarWidth, between(196, 340)),
  sidebarCompact: load("sidebarCompact", VIEW_DEFAULTS.sidebarCompact, isBool),
  livePreviews: load("livePreviews", VIEW_DEFAULTS.livePreviews, isBool),
  // One switch used to cover both; whoever turned it off keeps both off.
  sidebarPreviews: load("sidebarPreviews", load("livePreviews", VIEW_DEFAULTS.sidebarPreviews, isBool), isBool),
  kickLinksHere: load("kickLinksHere", VIEW_DEFAULTS.kickLinksHere, isBool),
  ambientLight: load("ambientLight", VIEW_DEFAULTS.ambientLight, isBool),
  timelineOpen: load("timelineOpen", VIEW_DEFAULTS.timelineOpen, isBool),
  barPlace: load("barPlace", VIEW_DEFAULTS.barPlace, oneOf("top", "bottom")),
  barLook: load("barLook", VIEW_DEFAULTS.barLook, oneOf("island", "bare")),
  barThickness: load("barThickness", VIEW_DEFAULTS.barThickness, between(2, 12)),
  barColor: load("barColor", VIEW_DEFAULTS.barColor, isColor),
  pulseShape: load("pulseShape", VIEW_DEFAULTS.pulseShape, oneOf("wave", "line", "bars")),
  pulseHeight: load("pulseHeight", VIEW_DEFAULTS.pulseHeight, between(10, 40)),
  controlSize: load("controlSize", VIEW_DEFAULTS.controlSize, between(30, 48)),
  glassTint: load("glassTint", VIEW_DEFAULTS.glassTint, between(0, 0.95)),
  glassBlur: load("glassBlur", VIEW_DEFAULTS.glassBlur, between(0, 24)),
  playColor: load("playColor", VIEW_DEFAULTS.playColor, isColor),
  controlsHide: load("controlsHide", VIEW_DEFAULTS.controlsHide, between(1, 10)),
  playerHidden: load("playerHidden", VIEW_DEFAULTS.playerHidden, arrayOf(oneOf<PlayerPart>("delay", "skip", "camera", "record", "moments", "podcast", "chat", "pip", "theater", "title"))),
  chatPulse: load("chatPulse", VIEW_DEFAULTS.chatPulse, isBool),
  chatOpen: load("chatOpen", true, isBool),
  /** Sound without the picture. */
  podcast: load("podcast", false, isBool),
  /** Podcast card: distance from the right and bottom edges, or null for the page's corner. */
  podcastBox: load("podcastBox", null, isBox),
  volume: load("volume", 0.8, between(0, 1)),
  muted: load("muted", false, isBool),
  /** Preferred video height in pixels; 0 = automatic. */
  quality: load("quality", 0, isNum),
  /** Last measured connection speed (bit/s), so streams start at the right quality. */
  bandwidth: load("bandwidth", 20_000_000, between(1, 1e11)),
  pinSort: load("pinSort", "added", oneOf<PinSort>("added", "live", "name", "manual")),
  pinsOpen: load("pinsOpen", true, isBool),
  followedOpen: load("followedOpen", true, isBool),
  /** Sidebar recommendations can be folded away; the setting stays. */
  suggestedOpen: load("suggestedOpen", true, isBool),
  aboutOpen: load("aboutOpen", true, isBool),
  followView: load("followView", "grid", oneOf<"grid" | "list">("grid", "list")),
  /** Finished reward chests open by themselves. */
  autoChests: load("autoChests", true, isBool),

  theme: load("theme", VIEW_DEFAULTS.theme, oneOf("kick", "oled", "rust")),
  latency: load("latency", VIEW_DEFAULTS.latency, oneOf<LatencyMode>("low", "balanced", "stable")),
  fit: load("fit", VIEW_DEFAULTS.fit, oneOf<Fit>("contain", "cover")),
  stageSize: load("stageSize", VIEW_DEFAULTS.stageSize, oneOf<StageSize>("fit", "wide")),
  autoTheater: load("autoTheater", VIEW_DEFAULTS.autoTheater, isBool),
  miniOnLeave: load("miniOnLeave", VIEW_DEFAULTS.miniOnLeave, isBool),
  theaterChat: load("theaterChat", VIEW_DEFAULTS.theaterChat, oneOf<ChatInTheater>("side", "overlay")),
  theaterChatOpen: load("theaterChatOpen", true, isBool),
  overlayOpacity: load("overlayOpacity", VIEW_DEFAULTS.overlayOpacity, between(0, 1)),
  statsOpen: load("statsOpen", VIEW_DEFAULTS.statsOpen, isBool),
  // Someone who already placed the player by hand keeps it there.
  miniDock: load("miniDock", load("miniBox", null, isBox) ? "float" : VIEW_DEFAULTS.miniDock, oneOf<MiniDock>("chat", "sidebar", "float")),
  miniBox: load("miniBox", VIEW_DEFAULTS.miniBox, isBox),
  miniWidth: load("miniWidth", VIEW_DEFAULTS.miniWidth, between(200, 3000)),
  zoom: load("zoom", VIEW_DEFAULTS.zoom, between(0, 2)),

  chatSide: load("chatSide", CHAT_DEFAULTS.chatSide, oneOf<Side>("right", "left")),
  chatWidth: load("chatWidth", CHAT_DEFAULTS.chatWidth, between(0, 640)),
  chatFont: load("chatFont", CHAT_DEFAULTS.chatFont, between(11, 22)),
  chatFontFamily: load("chatFontFamily", CHAT_DEFAULTS.chatFontFamily, isStr),
  chatEmote: load("chatEmote", CHAT_DEFAULTS.chatEmote, between(18, 56)),
  chatDensity: load("chatDensity", CHAT_DEFAULTS.chatDensity, oneOf<Density>("tight", "normal", "airy")),
  chatTimes: load("chatTimes", CHAT_DEFAULTS.chatTimes, isBool),
  chatBadges: load("chatBadges", CHAT_DEFAULTS.chatBadges, isBool),
  chatBadgeLimit: load("chatBadgeLimit", CHAT_DEFAULTS.chatBadgeLimit, between(0, 9)),
  chatColors: load("chatColors", CHAT_DEFAULTS.chatColors, isBool),
  chatStripes: load("chatStripes", CHAT_DEFAULTS.chatStripes, isBool),
  streamerCards: load("streamerCards", CHAT_DEFAULTS.streamerCards, isBool),
  streamerFont: load("streamerFont", CHAT_DEFAULTS.streamerFont, between(14, 30)),
  /** Panels of streamer mode and where they are. */
  deck: load<Deck>("deck", PRESETS.streamer, isDeck),
  streamerEventTime: load("streamerEventTime", CHAT_DEFAULTS.streamerEventTime, between(5, 60)),
  /** Songs one viewer may have waiting in streamer mode; 0 is no limit. */
  songLimit: load("songLimit", CHAT_DEFAULTS.songLimit, between(0, 10)),
  chatDeleted: load("chatDeleted", CHAT_DEFAULTS.chatDeleted, oneOf<DeletedStyle>("label", "dim", "hide")),
  chatNotices: load("chatNotices", CHAT_DEFAULTS.chatNotices, isBool),
  chatPinned: load("chatPinned", CHAT_DEFAULTS.chatPinned, isBool),
  chatGifters: load("chatGifters", CHAT_DEFAULTS.chatGifters, isBool),
  chatGiftersOpen: load("chatGiftersOpen", false, isBool),
  chatQuiet: load("chatQuiet", CHAT_DEFAULTS.chatQuiet, isBool),
  chatPinCollapsed: load("chatPinCollapsed", CHAT_DEFAULTS.chatPinCollapsed, isBool),
  chatHideBots: load("chatHideBots", CHAT_DEFAULTS.chatHideBots, isBool),
  chatHideCommands: load("chatHideCommands", CHAT_DEFAULTS.chatHideCommands, isBool),
  chatSync: load("chatSync", CHAT_DEFAULTS.chatSync, isBool),
  chatMutedUsers: load("chatMutedUsers", CHAT_DEFAULTS.chatMutedUsers, strings),
  chatMutedWords: load("chatMutedWords", CHAT_DEFAULTS.chatMutedWords, strings),
  chatHighlights: load("chatHighlights", CHAT_DEFAULTS.chatHighlights, strings),
  chatFriends: load("chatFriends", CHAT_DEFAULTS.chatFriends, strings),
  chatSound: load("chatSound", CHAT_DEFAULTS.chatSound, isBool),
  chatComposer: load("chatComposer", CHAT_DEFAULTS.chatComposer, isBool),
  chatActivity: load("chatActivity", CHAT_DEFAULTS.chatActivity, isBool),
  chatFrames: load("chatFrames", CHAT_DEFAULTS.chatFrames, strings),
  modButtons: load("modButtons", CHAT_DEFAULTS.modButtons, oneOf("hover", "always", "off")),
  modTimes: load("modTimes", CHAT_DEFAULTS.modTimes, arrayOf(between(1, 10_080))),
});

export type Prefs = ReturnType<typeof prefs.get>;
export function usePref<K extends keyof Prefs>(key: K): Prefs[K] {
  return useStore(prefs, (s) => s[key]);
}

persist(prefs);
