import { StrictMode } from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { initUpdates } from "./state/updates";
import { language } from "./lib/i18n";
import App from "./App";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/navigation.css";
import "./styles/topbar.css";
import "./styles/discovery.css";
import "./styles/watch.css";
import "./styles/player.css";
import "./styles/badges.css";
import "./styles/progress.css";
import "./styles/rewards.css";
import "./styles/following.css";
import "./multi/multi.css";
import "./chat/frames.css";
import "./styles/motion.css";

document.documentElement.lang = language;
void initUpdates();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Show the (hidden, frameless) window once the first frame with real UI is painted.
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    void getCurrentWindow().show();
  }),
);

// The app draws its own menus; the webview's context menu would be out of place.
window.addEventListener("contextmenu", (e) => {
  const t = e.target;
  if (t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
  e.preventDefault();
});
