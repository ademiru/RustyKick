import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { fmtClock } from "../lib/format";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { useGrabs } from "../state/grabs";
import { prefs } from "../state/prefs";
import { updates, updateNow } from "../state/updates";
import { refresh, refreshing } from "../state/refresh";
import { navigate, pagesAhead, travel, useNav } from "../state/router";
import { IconButton } from "../ui/common";
import { Icon } from "../ui/Icon";
import { openMenu } from "../ui/Menu";
import { pageOf } from "./pages";
import { openGrabs, openSettings } from "./panels";
import { AccountButton } from "./topbar/Account";
import { CommandBar } from "./topbar/CommandBar";
import { InboxButton } from "./topbar/Inbox";
import { LevelButton } from "./topbar/Level";

const win = getCurrentWindow();

function Wordmark() {
  return (
    <button
      className="rk-brand"
      type="button"
      aria-label={t("KickFlex home", "KickFlex ana sayfa")}
      onClick={() => navigate({ name: "home" })}
    >
      <svg width="112" height="21" viewBox="0 0 140 24" fill="currentColor" aria-hidden="true">
        <g transform="translate(3 2) skewX(-6)">
          <path d="M0 0h6v7l5-7h7l-7 10 7 10h-7l-5-7v7H0Zm19 0h6v20h-6Zm11 0h10v5h-7v10h7v5H30l-3-3V3Zm12 0h6v7l5-7h6l-6 10 6 10h-6l-5-7v7h-6Z" />
          <path fill="var(--accent)" d="M63 0h14v5h-8v3h7v5h-7v7h-6Zm17 0h6v15h8v5H80Zm17 0h14v5h-8v2.5h7v5h-7V15h8v5H97Zm17 0h6l4 6 4-6h6l-7 10 7 10h-6l-4-6-4 6h-6l7-10Z" />
        </g>
      </svg>
    </button>
  );
}

export function WindowControls() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let alive = true;
    let unlisten: (() => void) | null = null;
    const sync = () =>
      win
        .isMaximized()
        .then((m) => alive && setMaximized(m))
        .catch(() => {});
    sync();
    win
      .onResized(sync)
      .then((fn) => (alive ? (unlisten = fn) : fn()))
      .catch(() => {});
    return () => {
      alive = false;
      unlisten?.();
    };
  }, []);

  return (
    <div className="wincontrols">
      <button type="button" className="winbtn" aria-label={t("Minimize", "Simge durumuna küçült")} onClick={() => void win.minimize()}>
        <Icon name="minimize" size={14} />
      </button>
      <button
        type="button"
        className="winbtn"
        aria-label={maximized ? t("Restore", "Önceki boyut") : t("Maximize", "Ekranı kapla")}
        onClick={() => void win.toggleMaximize()}
      >
        <Icon name={maximized ? "restore" : "maximize"} size={14} />
      </button>
      <button type="button" className="winbtn winbtn-close" aria-label={t("Close", "Kapat")} onClick={() => void win.close()}>
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}

/** Back or forward; a right click lists the pages that way. */
function Travel({ way, can }: { way: -1 | 1; can: boolean }) {
  const tip = way < 0 ? t("Back", "Geri") : t("Forward", "İleri");
  return (
    <button type="button" className="tb-seg" disabled={!can} aria-label={tip}
      data-tip={t(`${tip} · Right-click for the list`, `${tip} · Liste için sağ tıkla`)} data-tip-key={way < 0 ? "Alt ←" : "Alt →"} data-tip-side="bottom"
      onClick={() => travel(way)}
      onContextMenu={(e) => {
        e.preventDefault();
        openMenu(e.currentTarget, pagesAhead(way).map((route, i) => {
          const [icon, label] = route.name === "channel" ? ["tv" as const, route.slug] : pageOf(route);
          return { icon, label, onSelect: () => travel(way * (i + 1)) };
        }));
      }}>
      <Icon name={way < 0 ? "back" : "forward"} size={18} />
    </button>
  );
}

/** What is being recorded or downloaded, wherever you are. */
function Saving() {
  const list = useGrabs();
  const active = list.filter((g) => g.state === "running" || g.state === "paused");
  if (!list.length) return null;
  const live = active.find((g) => g.kind === "live");
  const first = live ?? active[0];
  const label = t("Recordings and downloads", "Kayıtlar ve indirmeler");
  return (
    <button type="button" className="tb-saving tnum" data-live={live ? "" : undefined} data-popover-anchor="" data-tip={label} data-tip-side="bottom"
      aria-label={`${label} · ${active.length}`} onClick={(e) => openGrabs(e.currentTarget)}>
      <Icon name={live ? "record" : active.length ? "download" : "check"} size={16} />
      {first && (first.total ? `${Math.floor((100 * first.seconds) / first.total)}%` : fmtClock(first.seconds))}
      {active.length > 1 && <span>+{active.length - 1}</span>}
    </button>
  );
}

function Update() {
  const { version, installing } = useStore(updates, (s) => s);
  if (!version) return null;
  return (
    <button className="tb-update" type="button" disabled={installing} onClick={updateNow} data-tip-side="bottom"
      aria-label={installing ? t("Installing…", "Kuruluyor…") : t(`Update to ${version}`, `${version} sürümüne güncelle`)}
      data-tip={t(`Restart now to install ${version}, or the update will install when you quit.`,
        `${version} sürümü için şimdi yeniden başlat. Beklersen kapanışta kurulur.`)}>
      <Icon name="download" size={16} />
      <span>{installing ? t("Installing…", "Kuruluyor…") : t("Update", "Güncelle")}</span>
    </button>
  );
}

function RefreshButton() {
  const busy = useStore(refreshing, (s) => s.busy);
  const label = t("Refresh", "Yenile");
  return (
    <button type="button" className="tb-seg tb-refresh" aria-label={label} aria-busy={busy} data-tip={busy ? t("Refreshing", "Yenileniyor") : label} data-tip-key="F5" data-tip-side="bottom" onClick={() => void refresh()}>
      <Icon name="refresh" size={17} />
    </button>
  );
}

export function TopBar() {
  const nav = useNav();
  const sidebarOpen = useStore(prefs, (s) => s.sidebarOpen);
  return (
    <header className="topbar tb" data-tauri-drag-region>
      <div className="tb-side" data-tauri-drag-region>
        <IconButton
          variant="glyph"
          icon="sidebar"
          className="tb-btn"
          aria-expanded={sidebarOpen}
          tip={sidebarOpen ? t("Hide sidebar", "Kenar çubuğunu gizle") : t("Show sidebar", "Kenar çubuğunu göster")}
          tipSide="bottom"
          onClick={() => prefs.set({ sidebarOpen: !sidebarOpen })}
        />
        <Wordmark />
        <div className="tb-travel">
          <Travel way={-1} can={!!(nav & 1)} />
          <Travel way={1} can={!!(nav & 2)} />
          <RefreshButton />
        </div>
      </div>
      <CommandBar />
      <div className="tb-side tb-end" data-tauri-drag-region>
        <Update />
        <Saving />
        <div className="tb-group">
          <InboxButton />
          <IconButton variant="glyph" icon="settings" className="tb-btn" data-popover-anchor="" aria-keyshortcuts="Control+," tipKey="Ctrl ,"
            tip={t("Settings", "Ayarlar")} tipSide="bottom" onClick={(e) => openSettings(e.currentTarget, "view")} />
        </div>
        <LevelButton />
        <AccountButton />
        <WindowControls />
      </div>
    </header>
  );
}
