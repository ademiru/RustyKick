import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { auth, signIn, signOut, useMe } from "../state/auth";
import { prefs } from "../state/prefs";
import { updates, updateNow } from "../state/updates";
import { back, forward, navigate, refresh, useNav } from "../state/router";
import { Avatar, IconButton } from "../ui/common";
import { Icon } from "../ui/Icon";
import { openSettings } from "./panels";
import { openMenu } from "../ui/Menu";
import { kickUrl, openExternal } from "../state/actions";

const win = getCurrentWindow();

export function TopBar() {
  const nav = useNav();
  const update = useStore(updates, (s) => s);
  const me = useMe();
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
    <div className="topbar" data-tauri-drag-region>
      <div className="topbar-group">
        <IconButton
          variant="glyph"
          icon="sidebar"
          tip={sidebarOpen ? t("Hide sidebar", "Kenar çubuğunu gizle") : t("Show sidebar", "Kenar çubuğunu göster")}
          tipSide="bottom"
          onClick={() => prefs.set({ sidebarOpen: !sidebarOpen })}
        />
        <IconButton variant="glyph" icon="back" tip={t("Back", "Geri")} tipKey="Alt ←" tipSide="bottom" disabled={!(nav & 1)} onClick={back} />
        <IconButton variant="glyph" icon="forward" tip={t("Forward", "İleri")} tipKey="Alt →" tipSide="bottom" disabled={!(nav & 2)} onClick={forward} />
        <IconButton variant="glyph" icon="refresh" tip={t("Refresh", "Yenile")} tipKey="F5" tipSide="bottom" onClick={refresh} />
      </div>
      <div className="topbar-fill" data-tauri-drag-region />
      {update.version && (
        <button
          className="update-ready"
          type="button"
          data-tip={t(
            "Restart now to update, or the update will install when you quit.",
            "Şimdi yeniden başlat ve güncelle. Beklersen kapanışta kurulur.",
          )}
          data-tip-side="bottom"
          disabled={update.installing}
          onClick={updateNow}
        >
          <Icon name="download" size={13} />
          {update.installing ? t("Installing…", "Kuruluyor…") : t(`Update · ${update.version}`, `Güncelle · ${update.version}`)}
        </button>
      )}
      <div className="topbar-group">
        <IconButton variant="glyph" icon="search" tip={t("Search", "Ara")} tipKey="Ctrl K" tipSide="bottom" onClick={() => navigate({ name: "search" })} />
        <IconButton variant="glyph" icon="settings" tip={t("Settings", "Ayarlar")} tipSide="bottom" onClick={(e) => openSettings(e.currentTarget, "view")} />
        {me ? (
          <button
            type="button"
            className="ibtn ibtn-glyph topbar-account"
            data-tip={me.username}
            data-tip-side="bottom"
            aria-label={t("Account", "Hesap")}
            onClick={(e) => account(e.currentTarget)}
          >
            <Avatar src={me.avatar} name={me.username} size={16} />
          </button>
        ) : (
          <IconButton
            variant="glyph"
            icon="user"
            tip={signingIn ? t("Sign-in window open", "Giriş penceresi açık") : t("Sign in", "Giriş yap")}
            tipSide="bottom"
            onClick={(e) => account(e.currentTarget)}
          />
        )}
      </div>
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
    </div>
  );
}
