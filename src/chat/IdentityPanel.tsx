import { useEffect, useRef } from "react";
import { api, toApiError } from "../api/commands";
import type { Channel, IdentityBadge, Me } from "../api/types";
import { nameColor } from "../lib/color";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { openLook, PER_SECTION, setColor, toggleBadge, useLook } from "../state/identity";
import { ErrorState, IconButton, Skel } from "../ui/common";
import { GlassLens } from "../ui/Glass";
import { Icon } from "../ui/Icon";
import { badgeLabel, BadgeRow } from "./Badges";
import "./identity.css";

const title = t("Name color and badges", "İsim rengi ve rozetler");
/** The colors Kick offers, ordered as a spectrum. */
const COLORS = [
  "#FF2C56", "#FF4117", "#FFA600", "#FFAE76", "#E4D88F", "#E5FFAB", "#BDFF28", "#4CFF75",
  "#55FFC7", "#00F1FF", "#6F87FF", "#AAA9FF", "#E26EFF", "#FF55B3", "#FEA0CF", "#FFFFFF",
];

function Swatches({ value, onChange }: { value: string | null; onChange: (color: string) => void }) {
  const now = value?.toUpperCase() ?? null;
  // A color from before Kick fixed its list stays choosable.
  const colors = now && !COLORS.includes(now) ? [now, ...COLORS] : COLORS;
  const columns = Math.ceil(colors.length / 2);
  const at = Math.max(0, colors.indexOf(now ?? ""));
  const label = t("Name color", "İsim rengi");
  return (
    <div className="id-colors" role="radiogroup" aria-label={label} style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
      {colors.map((color, i) => (
        <button key={color} type="button" role="radio" aria-checked={color === now} aria-label={`${label} ${color}`} tabIndex={i === at ? 0 : -1}
          onClick={() => onChange(color)}
          onKeyDown={(e) => {
            const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : e.key === "ArrowDown" ? columns : e.key === "ArrowUp" ? -columns : 0;
            const next = colors[i + by];
            if (!by || !next) return;
            e.preventDefault();
            (e.currentTarget.parentElement!.children[i + by] as HTMLElement).focus();
            onChange(next);
          }}>
          <span style={{ background: color }}>{color === now && <Icon name="check" size={16} />}</span>
        </button>
      ))}
    </div>
  );
}

function Badges({ name, empty, list, art, onToggle }: {
  name: string; empty: string; list: IdentityBadge[]; art: Channel["subscriberBadges"] | undefined; onToggle: (key: string) => void;
}) {
  const worn = list.filter((b) => b.selected).length;
  const full = worn >= PER_SECTION;
  return (
    <section>
      <h3>{name}{list.length > 0 && <span className="tnum" data-full={full ? "" : undefined}>{worn}/{PER_SECTION}</span>}</h3>
      {list.length ? (
        <div className="id-badges">
          {list.map((b) => {
            const label = badgeLabel(b.badge);
            const blocked = full && !b.selected;
            return (
              <button key={b.key} type="button" aria-pressed={b.selected} aria-disabled={blocked || undefined} onClick={() => !blocked && onToggle(b.key)}
                data-tip={blocked ? t(`Take one off first: Kick shows ${PER_SECTION} at a time`, `Önce birini çıkar: Kick aynı anda ${PER_SECTION} rozet gösterir`) : undefined}>
                <BadgeRow badges={[b.badge]} subscriberBadges={art} />
                <span>{label}</span>
                {b.selected && <Icon name="check" size={14} />}
              </button>
            );
          })}
        </div>
      ) : <p>{empty}</p>}
    </section>
  );
}

export function IdentityPanel({ me, channelId, slug, name, anchor, onClose }: {
  me: Me; channelId: number; slug: string; name: string; anchor: HTMLElement | null; onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const look = useLook(channelId, me.id);
  const { data: channel } = useQuery<Channel>(`channel:${slug}`, () => api.channelGet(slug), 5 * 60_000);
  useEffect(() => void openLook(channelId, me.id), [channelId, me.id]);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    const down = (e: PointerEvent) => {
      const target = e.target instanceof Node ? e.target : null;
      if (target && (ref.current?.contains(target) || anchor?.contains(target))) return;
      onClose();
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [onClose, anchor]);

  const now = look?.now;
  const art = channel?.subscriberBadges;
  const saving = !!look && look.now !== look.saved;
  return (
    <div ref={ref} className="emote-picker glass identity" role="dialog" aria-label={title} tabIndex={-1} onKeyDown={(e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
      anchor?.focus();
    }}>
      <header>
        <h2>{t("Your chat look", "Sohbet görünümün")}</h2>
        <span className="id-state" role="status">{!now ? "" : saving ? t("Saving…", "Kaydediliyor…") : <><Icon name="check" size={13} />{t("Saved", "Kayıtlı")}</>}</span>
        <IconButton variant="glyph" icon="close" tip={t("Close", "Kapat")} tipKey="Esc" onClick={onClose} />
      </header>
      {now ? (
        <>
          <div className="id-preview" aria-label={t("Preview", "Önizleme")}>
            <BadgeRow badges={now.badges.filter((b) => b.selected).map((b) => b.badge)} subscriberBadges={art} />
            <b style={{ color: nameColor(now.color, me.username) }}>{me.username}</b>
            <span>{t("Hello chat", "Selam sohbet")}</span>
          </div>
          <div className="id-body">
            <section>
              <h3>{t("Name color", "İsim rengi")}</h3>
              <Swatches value={now.color} onChange={(color) => setColor(channelId, me.id, color)} />
              <p>{t("Only in this channel. KickFlex softens it a little; kick.com shows it as picked.", "Yalnızca bu kanalda geçerli. KickFlex rengi biraz yumuşatır; kick.com seçtiğin gibi gösterir.")}</p>
            </section>
            <Badges name={t(`Badges in ${name}`, `${name} rozetleri`)} list={now.badges.filter((b) => b.channel)} art={art} onToggle={(key) => toggleBadge(channelId, me.id, key)}
              empty={t("None in this channel yet. Subscribing, gifting subs or a role from the streamer adds them.", "Bu kanalda henüz yok. Abonelik, hediye abonelik veya yayıncının verdiği rol rozet kazandırır.")} />
            <Badges name={t("Your Kick badges", "Kick rozetlerin")} list={now.badges.filter((b) => !b.channel)} art={art} onToggle={(key) => toggleBadge(channelId, me.id, key)}
              empty={t("Levels, chests and events add badges here.", "Seviye, sandık ve etkinlikler buraya rozet ekler.")} />
          </div>
        </>
      ) : look?.error && !look.busy ? (
        <ErrorState error={toApiError(look.error)} onRetry={() => void openLook(channelId, me.id)} compact />
      ) : (
        <div className="id-body" aria-busy="true"><Skel h={40} r={8} /><Skel h={84} r={8} /><Skel h={110} r={8} /></div>
      )}
      <GlassLens />
    </div>
  );
}

/** Opens the panel; wears your color here once it is known. */
export function IdentityButton({ me, channelId, open, onToggle, buttonRef }: {
  me: Me; channelId: number; open: boolean; onToggle: () => void; buttonRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const color = useLook(channelId, me.id)?.now?.color;
  return (
    <button ref={buttonRef} type="button" className="id-button" aria-label={title} aria-haspopup="dialog" aria-expanded={open} data-tip={open ? undefined : title} onClick={onToggle}>
      <span className="msg-badges"><span className="chat-badge" data-art="chat_identity" /></span>
      {color && <i style={{ background: nameColor(color, me.username) }} />}
    </button>
  );
}
