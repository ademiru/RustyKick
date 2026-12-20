import { useEffect, useState } from "react";
import { t } from "../lib/i18n";
import { useXpSession, XP_STEP_MS } from "../state/xpSession";

/** "XP" filling up towards the next time Kick counts, and what this stream has brought so far. */
export function XpMeter({ on }: { on: boolean }) {
  const { since, total } = useXpSession();
  // Picks the step up where it is, wherever this appears.
  const [delay, setDelay] = useState(0);
  useEffect(() => setDelay(since ? -((Date.now() - since) % XP_STEP_MS) : 0), [since]);
  return (
    <>
      <b key={since} className="xp-fill" data-on={on && since ? "" : undefined} style={{ animationDuration: `${XP_STEP_MS}ms`, animationDelay: `${delay}ms` }}>XP</b>
      {on && total > 0 && <span key={total} className="xp-total tnum">+{total}</span>}
    </>
  );
}

/** Covers its parent for a moment when XP lands on the account. */
export function XpFlash({ on }: { on: boolean }) {
  const { last } = useXpSession();
  const [shown, setShown] = useState(last?.at);
  useEffect(() => {
    if (!last || last.at === shown) return;
    const id = window.setTimeout(() => setShown(last.at), 2400);
    return () => window.clearTimeout(id);
  }, [last, shown]);
  if (!on || !last || last.at === shown) return null;
  return (
    <span key={last.at} className="xp-flash tnum" role="status">
      {last.level ? t(`Level ${last.level}!`, `Seviye ${last.level}!`) : `+${last.amount} XP`}
    </span>
  );
}

export const xpTip = (total: number) =>
  total
    ? t(`+${total} XP from this stream so far. Kick counts every two minutes.`, `Bu yayından şu ana dek +${total} XP. Kick iki dakikada bir sayar.`)
    : t("Earning. Kick counts every two minutes; the letters fill until then.", "Kazanılıyor. Kick iki dakikada bir sayar; harfler o ana dek dolar.");
