import { useState } from "react";
import { api } from "../api/commands";
import type { ChannelAbout, GiftBoard, GiftPeriod } from "../api/types";
import { fmtCompact, fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useMe } from "../state/auth";
import { prefs, usePref } from "../state/prefs";
import { Icon } from "../ui/Icon";

const PERIOD: Record<GiftPeriod, () => string> = {
  week: () => t("This week", "Bu hafta"),
  month: () => t("This month", "Bu ay"),
  all: () => t("All time", "Tüm zamanlar"),
};

/**
 * Who gifted the most subs, folded into one line over the chat: the top three at a glance,
 * the full board and the other periods one click away.
 */
export function GiftLeaders({ slug }: { slug: string }) {
  const about = useQuery<ChannelAbout>(`about:${slug}`, () => api.channelAbout(slug), 5 * 60_000);
  const boards = about.data?.gifters ?? [];
  const open = usePref("chatGiftersOpen");
  const [picked, setPicked] = useState<GiftPeriod | null>(null);
  const me = useMe()?.username.toLowerCase();
  if (!boards.length) return null;

  // All time reads best at a glance; the shorter periods are a tab away.
  const board: GiftBoard = boards.find((b) => b.period === picked) ?? boards[boards.length - 1];
  const top = board.entries.slice(0, 3);

  return (
    <section className="gifts" data-open={open ? "" : undefined} aria-label={t("Top sub gifters", "En çok abonelik hediye edenler")}>
      <button
        type="button"
        className="gifts-bar"
        aria-expanded={open}
        data-tip={open ? undefined : t("Top sub gifters", "En çok abonelik hediye edenler")}
        onClick={() => prefs.set({ chatGiftersOpen: !open })}
      >
        <Icon name="gift" size={15} />
        {open ? (
          <span className="gifts-title">{t("Top sub gifters", "En çok abonelik hediye edenler")}</span>
        ) : (
          <span className="gifts-peek">
            {top.map((g, i) => (
              <span key={g.username} data-rank={i + 1} data-me={g.username.toLowerCase() === me ? "" : undefined}>
                <b>{g.username}</b>
                <i className="tnum">{fmtCompact(g.quantity)}</i>
              </span>
            ))}
          </span>
        )}
        <Icon name="chevronDown" size={13} />
      </button>

      {open && (
        <div className="gifts-board">
          {boards.length > 1 && (
            <div className="gifts-periods" role="tablist">
              {boards.map((b) => (
                <button
                  key={b.period}
                  type="button"
                  role="tab"
                  aria-selected={b.period === board.period}
                  onClick={() => setPicked(b.period)}
                >
                  {PERIOD[b.period]()}
                </button>
              ))}
            </div>
          )}
          <ol key={board.period}>
            {board.entries.map((g, i) => (
              <li key={g.username} data-rank={i + 1} data-me={g.username.toLowerCase() === me ? "" : undefined}>
                <span className="gifts-rank tnum">{i === 0 ? <Icon name="trophy" size={13} /> : i + 1}</span>
                <span className="gifts-name">{g.username}</span>
                {g.username.toLowerCase() === me && <span className="gifts-you">{t("you", "sen")}</span>}
                <span className="gifts-count tnum">{fmtInt(g.quantity)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
