import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { SearchHeader } from "../pages/Search";
import { auth, retrySession, signIn, signOut, useAuthReady, useMe } from "../state/auth";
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
      aria-label={t("KickFlex home", "KickFlex ana sayfa")}
      onClick={() => navigate({ name: "home" })}
    >
      <svg width="117" height="22" viewBox="0 0 140 24" fill="currentColor" aria-hidden="true">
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
  );
}

export function TopBar() {
  const nav = useNav();
  const update = useStore(updates, (s) => s);
  const me = useMe();
  const ready = useAuthReady();
  const signingIn = useStore(auth, (s) => s.signingIn);
  const reconnecting = useStore(auth, (s) => s.reconnecting);
  const sidebarOpen = useStore(prefs, (s) => s.sidebarOpen);

  const account = (el: HTMLElement) => {
    if (!me) {
      openMenu(el, [
        ...(reconnecting ? [
          { header: t("Checking your saved session", "Kayıtlı oturum kontrol ediliyor") },
          { label: t("Retry now", "Şimdi tekrar dene"), icon: "refresh" as const, onSelect: retrySession },
          { sep: true as const },
        ] : []),
        { label: t("Continue with Google", "Google ile devam et"), icon: "globe", onSelect: () => void signIn(true) },
        { label: t("Sign in with Kick", "Kick ile giriş yap"), icon: "kick", onSelect: () => void signIn() },
        { sep: true },
        { label: reconnecting ? t("Sign out", "Çıkış yap") : t("Clear saved sign-in", "Kayıtlı girişi temizle"), icon: "logout", onSelect: () => void signOut() },
      ], { align: "end" });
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
        <IconButton variant="glyph" icon="settings" data-popover-anchor="" aria-keyshortcuts="Control+," tipKey="Ctrl ," tip={t("Settings", "Ayarlar")} tipSide="bottom" onClick={(e) => openSettings(e.currentTarget, "view")} />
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
        ) : ready || reconnecting ? (
          <button
            type="button"
            className="rk-login"
            aria-haspopup="menu"
            disabled={signingIn}
            onClick={(e) => account(e.currentTarget)}
          >
            {signingIn ? t("Signing in…", "Giriş yapılıyor…") : reconnecting ? t("Reconnecting…", "Bağlanılıyor…") : t("Sign in", "Giriş yap")}
          </button>
        ) : null}
        <WindowControls />
      </div>
    </header>
  );
}
