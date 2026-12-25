import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../api/commands";
import type { Channel, ChannelAbout as About, ChannelPanel, ChannelStanding, Social } from "../api/types";
import { useStanding } from "../chat/role";
import { fmtDate, fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { copyText, openExternal } from "../state/actions";
import { openLink, opensHere } from "../state/kickLinks";
import { prefs, usePref } from "../state/prefs";
import { navigate } from "../state/router";
import { Avatar, Img, Skel, Verified } from "../ui/common";
import { Icon, type IconName } from "../ui/Icon";

const SOCIAL: Record<Social["platform"], { icon: IconName; name: string }> = {
  instagram: { icon: "instagram", name: "Instagram" },
  x: { icon: "xSocial", name: "X" },
  youtube: { icon: "youtube", name: "YouTube" },
  tiktok: { icon: "tiktok", name: "TikTok" },
  discord: { icon: "discord", name: "Discord" },
  facebook: { icon: "facebook", name: "Facebook" },
};

const TOKEN = /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;

/** Kick's free text with its links opening in the browser and e-mail addresses copied on click. */
function RichText({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index;
    if (at > last) parts.push(text.slice(last, at));
    const token = m[0];
    parts.push(
      token.includes("://") ? (
        <button key={at} type="button" className="rich-link" onClick={() => openLink(token)}>
          {token.replace(/^https?:\/\/(www\.)?/, "")}
        </button>
      ) : (
        <button
          key={at}
          type="button"
          className="rich-link"
          data-tip={t("Copy address", "Adresi kopyala")}
          onClick={() => void copyText(token, t("Address copied", "Adres kopyalandı"))}
        >
          {token}
          <Icon name="copy" size={12} />
        </button>
      ),
    );
    last = at + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

function Bio({ text }: { text: string }) {
  const el = useRef<HTMLParagraphElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const p = el.current!;
    const measure = () => setLong(p.scrollHeight > p.clientHeight + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(p);
    return () => ro.disconnect();
  }, [text]);
  return (
    <div className="about-bio">
      <p ref={el} data-open={open ? "" : undefined}>
        <RichText text={text} />
      </p>
      {(long || open) && (
        <button type="button" className="about-more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t("Show less", "Daha az") : t("Read more", "Devamını oku")}
          <Icon name="chevronDown" size={12} />
        </button>
      )}
    </div>
  );
}

const host = (url: string) => URL.parse(url)?.hostname.replace(/^www\./, "") ?? url;

function Panel({ panel }: { panel: ChannelPanel }) {
  const body = (
    <>
      {panel.image && <Img src={panel.image} className="panel-art" alt={panel.title} />}
      {(panel.title || panel.description) && (
        <span className="panel-copy">
          {panel.title && <strong>{panel.title}</strong>}
          {panel.description && <span>{panel.description}</span>}
        </span>
      )}
      {panel.link && (
        <span className="panel-host">
          {host(panel.link)}
          <Icon name={opensHere(panel.link) ? "forward" : "external"} size={12} />
        </span>
      )}
    </>
  );
  const link = panel.link;
  return link ? (
    <button type="button" className="panel" onClick={() => openLink(link)} title={link}>
      {body}
    </button>
  ) : (
    <div className="panel">{body}</div>
  );
}

/** "1 year 3 months", "4 months", "12 days": how long since `iso`. */
function duration(iso: string) {
  const from = new Date(iso);
  const now = new Date();
  const months = (now.getFullYear() - from.getFullYear()) * 12 + now.getMonth() - from.getMonth() - (now.getDate() < from.getDate() ? 1 : 0);
  if (months < 1) {
    const days = Math.max(1, Math.floor((now.getTime() - from.getTime()) / 86_400_000));
    return t(`${days} ${days === 1 ? "day" : "days"}`, `${days} gün`);
  }
  const y = Math.floor(months / 12);
  const m = months % 12;
  const en = [y && `${y} ${y === 1 ? "year" : "years"}`, m && `${m} ${m === 1 ? "month" : "months"}`].filter(Boolean).join(" ");
  const tr = [y && `${y} yıl`, m && `${m} ay`].filter(Boolean).join(" ");
  return t(en, tr);
}

/** The viewer's history with this channel: since when they follow, their subscription, their gifts. */
function Standing({ data }: { data: ChannelStanding }) {
  const sub = data.subscription;
  return (
    <div className="about-you">
      <h3>{t("You and this channel", "Sen ve bu kanal")}</h3>
      <div>
        {data.followingSince && (
          <span className="kick-fact" data-tip={t(`Following since ${fmtDate(data.followingSince)}`, `${fmtDate(data.followingSince)} tarihinden beri takipte`)}>
            <Icon name="heartFill" size={14} />
            {t(`Following · ${duration(data.followingSince)}`, `Takipte · ${duration(data.followingSince)}`)}
          </span>
        )}
        {(sub || data.subscribedMonths > 0) && (
          <span className="kick-fact" data-on={sub ? "" : undefined}
            data-tip={sub && data.subscriptionEnds ? t(`Ends ${fmtDate(data.subscriptionEnds)}`, `${fmtDate(data.subscriptionEnds)} tarihinde bitiyor`) : undefined}>
            <Icon name="kick" size={14} />
            {sub === "paid" ? t("Paid subscription", "Ücretli abonelik")
              : sub === "gift" ? t("Gift subscription", "Hediye abonelik")
              : sub ? t("Subscribed", "Abone")
              : t("Former subscriber", "Eski abone")}
            {data.subscribedMonths > 0 && <b>{t(`${data.subscribedMonths} mo`, `${data.subscribedMonths} ay`)}</b>}
          </span>
        )}
        {data.giftedSubs > 0 && (
          <span className="kick-fact">
            <Icon name="gift" size={14} />
            {t(`${fmtInt(data.giftedSubs)} subs gifted`, `${fmtInt(data.giftedSubs)} abonelik hediye ettin`)}
          </span>
        )}
        {sub === "paid" && (
          <button type="button" className="kick-manage" onClick={() => openExternal("https://kick.com/transactions/subscriptions")}
            data-tip={t("Manage paid subscriptions on kick.com", "Ücretli aboneliklerini kick.com’da yönet")}>
            {t("Manage subscriptions", "Abonelikleri yönet")}
            <Icon name="external" size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

/** Who the streamer is, where else to find them, what they play and your history with them, in one card. */
export function ChannelAbout({ ch }: { ch: Channel }) {
  const open = usePref("aboutOpen");
  const about = useQuery<About>(open ? `about:${ch.slug}` : null, () => api.channelAbout(ch.slug), 5 * 60_000);
  const { data: standing } = useStanding(ch);
  const you = !!standing && (!!standing.followingSince || !!standing.subscription || standing.subscribedMonths > 0 || standing.giftedSubs > 0);
  const tiers = [...ch.subscriberBadges].reverse();
  const panels = about.data?.panels ?? [];
  const waiting = about.loading && !about.data;
  const side = waiting || panels.length > 0;
  const main = !!ch.bio || ch.socials.length > 0 || ch.recentCategories.length > 0 || tiers.length > 0 || you;
  if (!main && !side) return null;

  const facts = [
    t(`${fmtInt(ch.followers)} followers`, `${fmtInt(ch.followers)} takipçi`),
    ch.affiliate && t("Kick affiliate", "Kick ortağı"),
    tiers.length > 0 && t(`${tiers.length} subscriber badges`, `${tiers.length} abone rozeti`),
  ].filter(Boolean);

  return (
    <section className="about" data-open={open ? "" : undefined} aria-label={t(`About ${ch.name}`, `${ch.name} hakkında`)}>
      <button type="button" className="about-head" aria-expanded={open} onClick={() => prefs.set({ aboutOpen: !open })}>
        <Avatar src={ch.avatar} name={ch.name} size={40} />
        <span className="about-title">
          <h2>
            {t(`About ${ch.name}`, `${ch.name} hakkında`)}
            {ch.verified && <Verified size={15} />}
          </h2>
          <span>{facts.join(" · ")}</span>
        </span>
        <Icon name="chevronDown" size={16} />
      </button>

      {open && (
        <div className="about-body">
          {main && (
            <div className="about-main">
              {ch.bio ? <Bio text={ch.bio} /> : <p className="about-empty">{t("No bio yet.", "Henüz açıklama yok.")}</p>}
              {ch.socials.length > 0 && (
                <div className="about-socials">
                  {ch.socials.map((s) => (
                    <button
                      key={s.platform}
                      type="button"
                      className="social"
                      data-platform={s.platform}
                      data-tip={`${SOCIAL[s.platform].name} · ${s.url.replace(/^https:\/\/(www\.)?/, "")}`}
                      onClick={() => openExternal(s.url)}
                    >
                      <Icon name={SOCIAL[s.platform].icon} size={16} />
                      <span>{s.handle}</span>
                    </button>
                  ))}
                </div>
              )}
              {you && <Standing data={standing} />}
              {ch.recentCategories.length > 0 && (
                <div className="about-cats">
                  <h3>{t("Streams lately", "Son yayınladıkları")}</h3>
                  <div>
                    {ch.recentCategories.map((c) => (
                      <button key={c.id} type="button" className="about-cat" onClick={() => navigate({ name: "category", slug: c.slug })}>
                        <Img src={c.thumbnail} />
                        <span>{c.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {tiers.length > 0 && (
                <div className="about-tiers">
                  <h3>{t("Subscriber badges", "Abone rozetleri")}</h3>
                  <ol>
                    {tiers.map((tier) => (
                      <li key={tier.months}>
                        <img src={tier.src} alt="" draggable={false} />
                        <span>{tier.months < 12 || tier.months % 12 ? t(`${tier.months} mo`, `${tier.months} ay`) : t(`${tier.months / 12} yr`, `${tier.months / 12} yıl`)}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}

          {side && (
            <div className="about-panels">
              {waiting
                ? [0, 1, 2].map((i) => <Skel key={i} w="100%" h={132} r={10} />)
                : panels.map((p) => <Panel key={p.id} panel={p} />)}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
