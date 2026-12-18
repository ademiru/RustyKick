import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useStore } from "../lib/store";
import { auth, signIn, signOut, useMe } from "../state/auth";
import { prefs } from "../state/prefs";
import { back, forward, navigate, refresh, useNav } from "../state/router";
import { Avatar, IconButton } from "../ui/common";
import { Icon } from "../ui/Icon";
import { openMenu } from "../ui/Menu";
import { kickUrl, openExternal } from "../state/actions";

const win = getCurrentWindow();

export function TopBar() {
  const nav = useNav();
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
        { label: "Profilim (kick.com)", icon: "external", onSelect: () => openExternal(kickUrl(me.slug)) },
        { sep: true },
        { label: "Çıkış yap", icon: "logout", onSelect: () => void signOut() },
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
          tip={sidebarOpen ? "Kenar çubuğunu gizle" : "Kenar çubuğunu göster"}
          tipSide="bottom"
          onClick={() => prefs.set({ sidebarOpen: !sidebarOpen })}
        />
        <IconButton variant="glyph" icon="back" tip="Geri" tipKey="Alt ←" tipSide="bottom" disabled={!(nav & 1)} onClick={back} />
        <IconButton variant="glyph" icon="forward" tip="İleri" tipKey="Alt →" tipSide="bottom" disabled={!(nav & 2)} onClick={forward} />
        <IconButton variant="glyph" icon="refresh" tip="Yenile" tipKey="F5" tipSide="bottom" onClick={refresh} />
      </div>
      <div className="topbar-fill" data-tauri-drag-region />
      <div className="topbar-group">
        <IconButton variant="glyph" icon="search" tip="Ara" tipKey="Ctrl K" tipSide="bottom" onClick={() => navigate({ name: "search" })} />
        {me ? (
          <button
            type="button"
            className="ibtn ibtn-glyph topbar-account"
            data-tip={me.username}
            data-tip-side="bottom"
            aria-label="Hesap"
            onClick={(e) => account(e.currentTarget)}
          >
            <Avatar src={me.avatar} name={me.username} size={16} />
          </button>
        ) : (
          <IconButton
            variant="glyph"
            icon="user"
            tip={signingIn ? "Giriş penceresi açık" : "Giriş yap"}
            tipSide="bottom"
            onClick={(e) => account(e.currentTarget)}
          />
        )}
      </div>
      <div className="wincontrols">
        <button type="button" className="winbtn" aria-label="Simge durumuna küçült" onClick={() => void win.minimize()}>
          <Icon name="minimize" size={14} />
        </button>
        <button
          type="button"
          className="winbtn"
          aria-label={maximized ? "Önceki boyut" : "Ekranı kapla"}
          onClick={() => void win.toggleMaximize()}
        >
          <Icon name={maximized ? "restore" : "maximize"} size={14} />
        </button>
        <button type="button" className="winbtn winbtn-close" aria-label="Kapat" onClick={() => void win.close()}>
          <Icon name="close" size={14} />
        </button>
      </div>
    </div>
  );
}
