import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import logo from "../../src-tauri/icons/rustykick.png";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { SearchHeader } from "../pages/Search";
import { auth, signIn, signOut, useAuthReady, useMe } from "../state/auth";
import { prefs } from "../state/prefs";
import { updates, updateNow } from "../state/updates";
import { back, forward, navigate, refresh, useNav } from "../state/router";
import { Avatar, IconButton } from "../ui/common";
import { Icon } from "../ui/Icon";
import { openSettings } from "./panels";
import { openMenu } from "../ui/Menu";
import { kickUrl, openExternal } from "../state/actions";
import { AccountLevel } from "./AccountLevel";

const win = getCurrentWindow();

function Wordmark() {
  return (
    <button
      className="rk-brand"
      type="button"
      aria-label={t("RustyKick home", "RustyKick ana sayfa")}
      onClick={() => navigate({ name: "home" })}
    >
      <img src={logo} alt="" draggable={false} width={34} height={34} />
      <svg width="128" height="22" viewBox="0 0 153 24" fill="currentColor" aria-hidden="true">
        <g transform="translate(3 2) skewX(-6)">
          <path fillRule="evenodd" d="M0 20V0h13l3 3v7l-3 3 4 7h-7l-4-7v7Zm6-16v5h4V4Z" />
          <path d="M18 0h6v15h4V0h6v17l-3 3H21l-3-3Zm21 0h13v5H42v2l10 3v7l-3 3H36v-5h10v-2L36 10V3Zm15 0h16v5h-5v15h-6V5h-5Zm17 0h6l3 7 3-7h6l-6 13v7h-6v-7Z" />
          <path fill="var(--accent)" d="M91 0h6v7l5-7h7l-7 10 7 10h-7l-5-7v7h-6Zm19 0h6v20h-6Zm11 0h10v5h-7v10h7v5h-10l-3-3V3Zm12 0h6v7l5-7h6l-6 10 6 10h-6l-5-7v7h-6Z" />
        </g>
      </svg>
    </button>
  );
}

export function TopBar() {
  const nav = useNav();
  const update = useStore(updates, (s) => s);
  const me = useMe();
  const ready = useAuthReady();
  const signingIn = useStore(auth, (s) => s.signingIn);
  const sidebarOpen = useStore(prefs, (s) => s.sidebarOpen);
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

  const account = (el: HTMLElement) => {
    if (!me) {
      void signIn();
      return;
    }
    openMenu(
      el,
      [
        { header: me.username },
        { label: t("My profile (kick.com)", "Profilim (kick.com)"), icon: "external", onSelect: () => openExternal(kickUrl(me.slug)) },
        { sep: true },
        { label: t("Sign out", "Çıkış yap"), icon: "logout", onSelect: () => void signOut() },
      ],
      { align: "end" },
    );
  };

  return (
    <header className="topbar" data-tauri-drag-region>
      <div className="rk-navigation" data-tauri-drag-region>
        <div className="rk-brand-group" data-tauri-drag-region>
          <Wordmark />
          <IconButton
            variant="glyph"
            icon="sidebar"
            aria-expanded={sidebarOpen}
            tip={sidebarOpen ? t("Hide sidebar", "Kenar çubuğunu gizle") : t("Show sidebar", "Kenar çubuğunu göster")}
            tipSide="bottom"
            onClick={() => prefs.set({ sidebarOpen: !sidebarOpen })}
          />
        </div>
        <IconButton variant="glyph" icon="back" tip={t("Back", "Geri")} tipKey="Alt ←" tipSide="bottom" disabled={!(nav & 1)} onClick={back} />
        <IconButton variant="glyph" icon="forward" tip={t("Forward", "İleri")} tipKey="Alt →" tipSide="bottom" disabled={!(nav & 2)} onClick={forward} />
        <IconButton variant="glyph" icon="refresh" tip={t("Refresh", "Yenile")} tipKey="F5" tipSide="bottom" onClick={refresh} />
      </div>
      <SearchHeader />
      <div className="rk-actions" data-tauri-drag-region>
        {update.version && (
          <button
            className="update-ready"
            type="button"
            aria-label={update.installing ? t("Installing…", "Kuruluyor…") : t(`Update to ${update.version}`, `${update.version} sürümüne güncelle`)}
            data-tip={t(
              `Restart now to install ${update.version}, or the update will install when you quit.`,
              `${update.version} sürümü için şimdi yeniden başlat. Beklersen kapanışta kurulur.`,
            )}
            data-tip-side="bottom"
            disabled={update.installing}
            onClick={updateNow}
          >
            <Icon name="download" size={17} />
            <span>{update.installing ? t("Installing…", "Kuruluyor…") : t(`Update · ${update.version}`, `Güncelle · ${update.version}`)}</span>
          </button>
        )}
        <IconButton variant="glyph" icon="settings" tip={t("Settings", "Ayarlar")} tipSide="bottom" onClick={(e) => openSettings(e.currentTarget, "view")} />
        {me ? (
          <>
            <AccountLevel />
            <button
              type="button"
              className="rk-account"
              data-tip={me.username}
              data-tip-side="bottom"
              aria-label={t(`Account: ${me.username}`, `Hesap: ${me.username}`)}
              aria-haspopup="menu"
              onClick={(e) => account(e.currentTarget)}
            >
              <Avatar src={me.avatar} name={me.username} size={32} />
              <Icon name="chevronDown" size={14} />
            </button>
          </>
        ) : ready ? (
          <button
            type="button"
            className="rk-login"
            disabled={signingIn}
            onClick={(e) => account(e.currentTarget)}
          >
            {signingIn ? t("Signing in…", "Giriş yapılıyor…") : t("Sign in", "Giriş yap")}
          </button>
        ) : null}
        <div className="wincontrols">
          <button type="button" className="winbtn" aria-label={t("Minimize", "Simge durumuna küçült")} onClick={() => void win.minimize()}>
            <Icon name="minimize" size={15} />
          </button>
          <button
            type="button"
            className="winbtn"
            aria-label={maximized ? t("Restore", "Önceki boyut") : t("Maximize", "Ekranı kapla")}
            onClick={() => void win.toggleMaximize()}
          >
            <Icon name={maximized ? "restore" : "maximize"} size={15} />
          </button>
          <button type="button" className="winbtn winbtn-close" aria-label={t("Close", "Kapat")} onClick={() => void win.close()}>
            <Icon name="close" size={15} />
          </button>
        </div>
      </div>
    </header>
  );
}
