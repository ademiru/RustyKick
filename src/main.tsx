import { StrictMode } from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import App from "./App";
import "./styles/tokens.css";
import "./styles/app.css";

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
