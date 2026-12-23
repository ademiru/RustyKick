import { useCallback, useState } from "react";
import type { Me } from "../../api/types";
import { t } from "../../lib/i18n";
import { useStore } from "../../lib/store";
import { kickUrl, openExternal } from "../../state/actions";
import { auth, retrySession, signIn, signOut, useAuthReady, useMe } from "../../state/auth";
import { prefs, usePref } from "../../state/prefs";
import { navigate } from "../../state/router";
import { enterStreamer } from "../../state/view";
import { Avatar } from "../../ui/common";
import { Segmented } from "../../ui/form";
import { Icon, type IconName } from "../../ui/Icon";
import { openMenu } from "../../ui/Menu";
import { Popover } from "../../ui/Popover";

function Panel({ me, anchor, onClose }: { me: Me; anchor: HTMLElement; onClose: () => void }) {
  const theme = usePref("theme");
  const item = (icon: IconName, name: string, about: string | null, run: () => void) => (
    <button type="button" onClick={() => { onClose(); run(); }}>
      <Icon name={icon} size={18} />
      <span><b>{name}</b>{about && <span>{about}</span>}</span>
    </button>
  );
  return (
    <Popover anchor={anchor} onClose={onClose} side="bottom" align="end" className="acct" label={t("Account", "Hesap")}>
      <header>
        <Avatar src={me.avatar} name={me.username} size={44} />
        <div><h2>{me.username}</h2><p>kick.com/{me.slug}</p></div>
      </header>
      <div className="acct-items">
        {item("tv", t("My channel", "Kanalım"), null, () => navigate({ name: "channel", slug: me.slug }))}
        {item("chat", t("Streamer mode", "Yayıncı modu"), t("Your chat, requests and events", "Kendi sohbetin, istekler ve etkinlikler"), () => enterStreamer(me.slug))}
        {item("external", t("Profile on kick.com", "kick.com'daki profilim"), null, () => openExternal(kickUrl(me.slug)))}
      </div>
      <div className="acct-theme">
        <span>{t("Theme", "Tema")}</span>
        <Segmented label={t("Theme", "Tema")} value={theme} onChange={(theme) => prefs.set({ theme })}
          options={[["kick", "Kick"], ["oled", "OLED"], ["rust", t("Rust", "Pas")]]} />
      </div>
      <div className="acct-items">{item("logout", t("Sign out", "Çıkış yap"), null, () => void signOut())}</div>
    </Popover>
  );
}

export function AccountButton() {
  const me = useMe();
  const ready = useAuthReady();
  const signingIn = useStore(auth, (s) => s.signingIn);
  const reconnecting = useStore(auth, (s) => s.reconnecting);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  if (me) {
    return (
      <>
        <button type="button" className="tb-account" data-tip={me.username} data-tip-side="bottom" aria-haspopup="dialog" aria-expanded={!!anchor}
          aria-label={t(`Account: ${me.username}`, `Hesap: ${me.username}`)} onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
          <Avatar src={me.avatar} name={me.username} size={34} />
        </button>
        {anchor && <Panel me={me} anchor={anchor} onClose={close} />}
      </>
    );
  }
  if (!ready && !reconnecting) return null;
  return (
    <button type="button" className="tb-login" aria-haspopup="menu" disabled={signingIn}
      onClick={(e) => openMenu(e.currentTarget, [
        ...(reconnecting ? [
          { header: t("Checking your saved session", "Kayıtlı oturum kontrol ediliyor") },
          { label: t("Retry now", "Şimdi tekrar dene"), icon: "refresh" as const, onSelect: retrySession },
          { sep: true as const },
        ] : []),
        { label: t("Continue with Google", "Google ile devam et"), icon: "globe", onSelect: () => void signIn(true) },
        { label: t("Sign in with Kick", "Kick ile giriş yap"), icon: "kick", onSelect: () => void signIn() },
        { sep: true },
        { label: reconnecting ? t("Sign out", "Çıkış yap") : t("Clear saved sign-in", "Kayıtlı girişi temizle"), icon: "logout", onSelect: () => void signOut() },
      ], { align: "end" })}>
      {signingIn ? t("Signing in…", "Giriş yapılıyor…") : reconnecting ? t("Reconnecting…", "Bağlanılıyor…") : t("Sign in", "Giriş yap")}
    </button>
  );
}
