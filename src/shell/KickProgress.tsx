import { api } from "../api/commands";
import type { Channel } from "../api/types";
import { fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { signIn, useMe } from "../state/auth";
import { usePlayer } from "../state/player";
import { usePresence } from "../state/presence";
import { Icon } from "../ui/Icon";

/** Channel points, and whether watching this stream here is earning Kick level XP right now. */
export function KickProgress({ channel }: { channel: Channel }) {
  const me = useMe();
  const earning = usePresence();
  const here = usePlayer((s) => s.source?.kind === "live" && s.source.channel.slug === channel.slug);
  const { data, error, reload, loading } = useQuery(me ? `points:${channel.slug}:${me.id}` : null,
    () => api.channelPoints(channel.slug), 60_000);

  return (
    <div className="kick-progress">
      {me && <button type="button" className="kick-points" disabled={loading} onClick={reload}
        data-tip={error ? t("Points unavailable. Retry", "Puan alınamadı. Tekrar dene") : t("Refresh channel points", "Kanal puanını yenile")}>
        <Icon name="star" /><strong>{data == null ? (loading ? "…" : "—") : fmtInt(data)}</strong>
        {t("Channel points", "Kanal puanı")}<Icon name="refresh" size={13} />
      </button>}
      {!me ? (
        <button type="button" className="kick-signin" onClick={() => void signIn()}>
          <Icon name="login" />
          {t("Sign in to earn level XP", "Seviye XP'si için giriş yap")}
        </button>
      ) : (
        <span className="kick-xp" data-on={earning && here ? "" : undefined}
          data-tip={t("Kick credits watch time while this player plays the stream.", "Bu oynatıcı yayını oynattıkça Kick izleme süresini sayar.")}>
          <span className="kick-xp-dot" />
          {earning && here ? t("Earning level XP", "Seviye XP'si kazanılıyor") : t("Play to earn level XP", "XP için yayını oynat")}
        </span>
      )}
    </div>
  );
}
