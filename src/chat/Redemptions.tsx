import { useEffect, useState } from "react";
import type { Redemption } from "../api/types";
import { nameColor } from "../lib/color";
import { fmtInt } from "../lib/format";
import { locale, t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { openUser } from "../shell/panels";
import { useMe } from "../state/auth";
import { decide, decided, useRedemptions } from "../state/redemptions";
import { Button, EmptyState, ErrorState, IconButton, SignInState, Skel } from "../ui/common";
import { Icon } from "../ui/Icon";
import { openMenu } from "../ui/Menu";
import { useCanModerate, useChatStanding } from "./role";
import "./studio.css";

const clock = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });

function useWaiting(slug: string | null) {
  const query = useRedemptions(slug);
  const gone = useStore(decided, (s) => s.gone);
  return { ...query, items: query.data?.items.filter((r) => !gone.has(r.id)) };
}

export function RedemptionCount({ slug }: { slug: string }) {
  const staff = useCanModerate();
  const { items, data } = useWaiting(staff ? slug : null);
  return !!items?.length && <span className="panel-count tnum">{fmtInt(items.length)}{data?.more && "+"}</span>;
}

function Row({ r, slug }: { r: Redemption; slug: string }) {
  const busy = useStore(decided, (s) => s.busy.has(r.id));
  return (
    <li className="rq-row" aria-busy={busy}>
      <div>
        <b dir="auto">{r.reward}</b>
        {r.text && <p dir="auto">{r.text}</p>}
        <span className="rq-by">
          <button type="button" style={{ color: nameColor(r.color, r.username) }} onClick={(e) => openUser(e.currentTarget, r.username, slug)}>{r.username}</button>
          <time className="tnum" dateTime={r.at}>{clock.format(Date.parse(r.at))}</time>
        </span>
      </div>
      <IconButton icon="x" variant="glyph" disabled={busy} tip={t("Reject and give the points back", "Reddet, puanı iade et")} onClick={() => void decide(slug, [r.id], false)} />
      <IconButton icon="check" variant="glyph" className="rq-yes" disabled={busy} tip={t("Accept", "Onayla")} onClick={() => void decide(slug, [r.id], true)} />
    </li>
  );
}

/** Everything listed at once; the second press decides. */
function Bulk({ slug, ids }: { slug: string; ids: string[] }) {
  const [armed, setArmed] = useState<"accept" | "reject" | null>(null);
  const n = ids.length;
  const button = (what: "accept" | "reject", name: string, sure: string) => (
    <Button data-confirm={armed === what ? what : undefined} onBlur={() => setArmed(null)} onClick={() => {
      if (armed === what) void decide(slug, ids, what === "accept");
      setArmed(armed === what ? null : what);
    }}>{armed === what ? sure : name}</Button>
  );
  return (
    <footer className="rq-bulk">
      {button("reject", t("Reject all", "Tümünü reddet"), t(`Give back points for ${n}?`, `${n} talebin puanı iade edilsin mi?`))}
      {button("accept", t("Accept all", "Tümünü onayla"), t(`Accept ${n}?`, `${n} talep onaylansın mı?`))}
    </footer>
  );
}

function Queue({ slug }: { slug: string }) {
  const { items, data, error, reload } = useWaiting(slug);
  const [only, setOnly] = useState<string | null>(null);
  // New requests announce themselves; this catches what another moderator settled.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) reload();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [reload]);
  if (!items) return error ? <ErrorState error={error} onRetry={reload} /> : <div className="rq-wait"><Skel h={52} r={8} /><Skel h={52} r={8} /></div>;
  const rewards = [...new Set(items.map((r) => r.reward))].sort((a, b) => a.localeCompare(b, locale));
  const picked = only !== null && rewards.includes(only) ? only : null;
  const shown = picked === null ? items : items.filter((r) => r.reward === picked);
  if (!items.length) return (
    <EmptyState icon="gift" title={t("No requests waiting", "Bekleyen talep yok")}
      body={t("Rewards that need your approval appear here when a viewer redeems them.", "Onayını bekleyen ödüller, izleyici kullandığında burada görünür.")} />
  );
  return (
    <div className="rq">
      {rewards.length > 1 && (
        <div className="q-controls">
          <button type="button" className="q-limit" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, [
            { label: t("All rewards", "Tüm ödüller"), checked: picked === null, onSelect: () => setOnly(null) },
            ...rewards.map((name) => ({ label: name, checked: name === picked, onSelect: () => setOnly(name) })),
          ])}><span>{picked ?? t("All rewards", "Tüm ödüller")}</span><Icon name="chevronDown" size={12} /></button>
        </div>
      )}
      <div className="queue-feed" tabIndex={0}>
        <ol>{shown.map((r) => <Row key={r.id} r={r} slug={slug} />)}</ol>
        {data?.more && <p className="rq-more">{t("More are waiting; they follow as you go.", "Dahası var; bunlar bittikçe gelir.")}</p>}
      </div>
      {shown.length > 1 && <Bulk slug={slug} ids={shown.map((r) => r.id)} />}
    </div>
  );
}

export function Redemptions({ slug }: { slug: string }) {
  const me = useMe();
  const standing = useChatStanding();
  const staff = useCanModerate();
  if (!me) return <SignInState title={t("Sign in to see requests", "Talepleri görmek için giriş yap")} body={t("Kick shows them to the channel's owner and moderators.", "Kick bunları kanal sahibine ve moderatörlere gösterir.")} />;
  if (!standing) return <div className="rq-wait"><Skel h={52} r={8} /></div>;
  if (!staff) return <EmptyState icon="gift" title={t("Only for the channel's team", "Yalnızca kanal ekibine açık")} body={t("Kick shows reward requests to the owner and moderators.", "Kick ödül taleplerini kanal sahibine ve moderatörlere gösterir.")} />;
  return <Queue key={slug} slug={slug} />;
}
