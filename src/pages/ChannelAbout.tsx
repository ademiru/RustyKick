import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../api/commands";
import type { Channel, ChannelAbout as About, ChannelPanel, Social } from "../api/types";
import { fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { copyText, openExternal } from "../state/actions";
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
        <button key={at} type="button" className="rich-link" onClick={() => openExternal(token)}>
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
          <Icon name="external" size={12} />
        </span>
      )}
    </>
  );
  const link = panel.link;
  return link ? (
    <button type="button" className="panel" onClick={() => openExternal(link)} title={link}>
      {body}
    </button>
  ) : (
    <div className="panel">{body}</div>
  );
}

/** Who the streamer is, where else to find them and what they play, in one card. */
export function ChannelAbout({ ch }: { ch: Channel }) {
  const open = usePref("aboutOpen");
  const about = useQuery<About>(open ? `about:${ch.slug}` : null, () => api.channelAbout(ch.slug), 5 * 60_000);
  const tiers = [...ch.subscriberBadges].reverse();
  const panels = about.data?.panels ?? [];
  const waiting = about.loading && !about.data;
  const side = waiting || panels.length > 0;
  const main = !!ch.bio || ch.socials.length > 0 || ch.recentCategories.length > 0 || tiers.length > 0;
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
