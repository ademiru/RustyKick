import { useMemo, useState } from "react";
import { api } from "../api/commands";
import { nameColor } from "../lib/color";
import { fmtAgo, fmtInt, fmtSpan } from "../lib/format";
import { locale, t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { openUser } from "../shell/panels";
import { log, logVersion, roleOf, type Role } from "../state/chatLog";
import { chatTools, type ToolTab } from "../state/chatTools";
import { usePlayer } from "../state/player";
import { useNow } from "../ui/common";
import { Segmented } from "../ui/form";
import { Icon } from "../ui/Icon";
import { Tokens } from "./Message";

const TABS: readonly (readonly [ToolTab, string])[] = [
  ["log", t("Log", "Kayıt")],
  ["people", t("People", "Topluluk")],
  ["stats", t("Stats", "İstatistik")],
  ["mod", t("Moderation", "Moderasyon")],
];

const ROLE_LABEL: Record<Role, string> = {
  broadcaster: t("Broadcaster", "Yayıncı"),
  moderator: t("Moderators", "Moderatörler"),
  vip: "VIP",
  og: "OG",
  subscriber: t("Subscribers", "Aboneler"),
  viewer: t("Viewers", "İzleyiciler"),
};
const ROLE_ORDER = Object.keys(ROLE_LABEL) as Role[];

const hm = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });
const percent = new Intl.NumberFormat(locale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const clockTime = (at: string | number) => hm.format(new Date(at));
const fold = (s: string) => s.toLocaleLowerCase(locale);

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="tool-search">
      <Icon name="search" size={14} />
      <input autoFocus value={value} placeholder={placeholder} spellCheck={false} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

const SHOWN = 200;

function Log({ slug }: { slug: string }) {
  const version = useStore(logVersion, (s) => s.v);
  const { query, user } = useStore(chatTools, (s) => s);
  const [role, setRole] = useState<"all" | Role | "deleted">("all");
  const found = useMemo(() => {
    const q = fold(query.trim());
    const who = user?.toLowerCase();
    const out = [];
    for (let i = log.entries.length - 1; i >= 0 && out.length < SHOWN; i--) {
      const { m, deleted } = log.entries[i];
      if (who && m.user.username.toLowerCase() !== who) continue;
      if (role === "deleted" ? !deleted : role !== "all" && roleOf(m) !== role) continue;
      if (q && !fold(m.user.username).includes(q) && !fold(m.tokens.map((t) => ("text" in t ? t.text : t.emote.name)).join("")).includes(q)) continue;
      out.push(log.entries[i]);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, query, user, role]);

  return (
    <>
      <SearchBox value={query} placeholder={t("Search messages or users", "Mesaj ya da kullanıcı ara")} onChange={(q) => chatTools.set({ query: q })} />
      <div className="tool-filter">
        {user && (
          <span className="word">
            {user}
            <button type="button" aria-label={t("Remove user filter", "Kullanıcı süzgecini kaldır")} onClick={() => chatTools.set({ user: null })}>
              <Icon name="x" size={10} />
            </button>
          </span>
        )}
        <Segmented
          label={t("Filter", "Süzgeç")}
          value={role}
          options={[
            ["all", t("All", "Hepsi")],
            ["moderator", t("Mods", "Mod")],
            ["vip", "VIP"],
            ["subscriber", t("Subs", "Abone")],
            ["deleted", t("Deleted", "Silinen")],
          ]}
          onChange={setRole}
        />
      </div>
      <div className="tool-list">
        {found.length === 0 && <p className="chat-empty">{log.total
          ? t("No matching messages", "Eşleşen mesaj yok")
          : t("No messages since you joined the chat", "Sohbete katıldığından beri mesaj gelmedi")}</p>}
        {found.map(({ m, deleted }) => (
          <div key={m.id} className="msg" data-logged="" data-deleted={deleted ? "" : undefined}>
            <span className="msg-time tnum">{clockTime(m.at)}</span>
            <button
              type="button"
              className="msg-name"
              style={{ color: nameColor(m.user.color, m.user.username) }}
              onClick={(e) => openUser(e.currentTarget, m.user.username, slug)}
            >
              {m.user.username}
            </button>
            <span className="msg-text">
              <Tokens tokens={m.tokens} />
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

const ACTIVE_MS = 5 * 60_000;

function People({ slug }: { slug: string }) {
  useStore(logVersion, (s) => s.v);
  const [q, setQ] = useState("");
  const now = useNow(10_000);
  const needle = fold(q.trim());
  const people = [...log.people.values()];
  const all = needle ? people.filter((p) => fold(p.username).includes(needle)) : people;
  return (
    <>
      <SearchBox value={q} placeholder={t("Find a user", "Kullanıcı bul")} onChange={setQ} />
      <div className="tool-list">
        {all.length === 0 && <p className="chat-empty">{needle
          ? t("No matching users", "Bu adla yazan yok")
          : t("People who chat will appear here", "Yazanlar burada listelenir")}</p>}
        {ROLE_ORDER.map((role) => {
          const list = all.filter((p) => p.role === role).sort((a, b) => b.last - a.last);
          if (!list.length) return null;
          return (
            <section key={role}>
              <h3 className="tool-head">
                {ROLE_LABEL[role]} <span className="tnum">{fmtInt(list.length)}</span>
              </h3>
              {list.slice(0, 150).map((p) => (
                <button key={p.username} type="button" className="person" data-away={now - p.last > ACTIVE_MS ? "" : undefined} onClick={(e) => openUser(e.currentTarget, p.username, slug)}>
                  <span className="person-name" style={{ color: nameColor(p.color, p.username) }}>
                    {p.username}
                  </span>
                  <span className="field-hint tnum">
                    {fmtInt(p.count)} {t(p.count === 1 ? "message" : "messages", "mesaj")} · {fmtAgo(p.last, now)}
                  </span>
                </button>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}

function Stats({ slug }: { slug: string }) {
  useStore(logVersion, (s) => s.v);
  const now = useNow(1000);
  const viewers = usePlayer((s) => (s.source?.kind === "live" && s.source.channel.slug === slug ? s.source.live.viewers : 0));
  const active = [...log.people.values()].filter((p) => now - p.last < ACTIVE_MS).length;
  const share = viewers ? percent.format(active / viewers) : null;
  const duration = fmtSpan(Math.max(60_000, now - log.since));
  const lastMinute = log.entries.filter((e) => now - Date.parse(e.m.at) < 60_000).length;
  const bars = log.minutes.slice(-30);
  const peak = Math.max(1, ...bars);
  const top = [...log.people.values()].sort((a, b) => b.count - a.count).slice(0, 10);
  const emotes = [...log.emotes.values()].sort((a, b) => b.count - a.count).slice(0, 12);
  return (
    <div className="tool-list tool-stats">
      <p className="field-hint">{t(`Since you joined the chat · ${duration}`, `Sohbete katıldığından beri · ${duration}`)}</p>
      <dl className="figures tnum">
        <div>
          <dd>{fmtInt(log.total)}</dd>
          <dt>{t(log.total === 1 ? "message" : "messages", "mesaj")}</dt>
        </div>
        <div>
          <dd>{fmtInt(lastMinute)}</dd>
          <dt>{t("in the last minute", "son dakikada")}</dt>
        </div>
        <div>
          <dd>{fmtInt(active)}</dd>
          <dt>{share
            ? t(`active in chat · ${share} of viewers`, `yazan · izleyiciye oranı ${share}`)
            : t("active in chat in the last 5 min", "son 5 dakikada yazan")}</dt>
        </div>
      </dl>
      {bars.length > 1 && (
        <section>
          <h3 className="tool-head">{t("Messages per minute", "Dakikadaki mesaj")}</h3>
          <div className="minutes">
            {bars.map((n, i) => {
              const minutes = bars.length - 1 - i;
              const when = minutes ? t(`${minutes} min ago`, `${minutes} dk önce`) : t("This minute", "Bu dakika");
              return (
                <span key={i} data-tip={`${when}: ${fmtInt(n)} ${t(n === 1 ? "message" : "messages", "mesaj")}`}>
                  <i style={{ transform: `scaleY(${Math.max(0.03, n / peak)})` }} />
                </span>
              );
            })}
          </div>
        </section>
      )}
      {top.length > 0 && (
        <section>
          <h3 className="tool-head">{t("Top chatters", "En çok yazanlar")}</h3>
          {top.map((p, i) => (
            <button key={p.username} type="button" className="person" onClick={(e) => openUser(e.currentTarget, p.username, slug)}>
              <span className="person-name" style={{ color: nameColor(p.color, p.username) }}>
                {i + 1}. {p.username}
              </span>
              <span className="field-hint tnum">{fmtInt(p.count)}</span>
            </button>
          ))}
        </section>
      )}
      {emotes.length > 0 && (
        <section>
          <h3 className="tool-head">{t("Most used emotes", "En çok kullanılan emote'lar")}</h3>
          <div className="top-emotes">
            {emotes.map((e) => (
              <span key={e.name} data-tip={e.name}>
                <img src={e.src} alt={e.name} />
                <span className="field-hint tnum">{fmtInt(e.count)}</span>
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Moderation({ slug }: { slug: string }) {
  useStore(logVersion, (s) => s.v);
  const now = useNow(1000);
  const rules = useQuery<string>(`rules:${slug}`, () => api.chatRules(slug), 10 * 60_000);
  const deleted = log.entries.filter((e) => e.deleted).length;
  return (
    <div className="tool-list tool-stats">
      <section>
        <h3 className="tool-head">{t("Chat rules", "Sohbet kuralları")}</h3>
        <p className="rules">{rules.data || (rules.loading ? "…" : rules.error
          ? t("Couldn't load rules", "Kurallar alınamadı")
          : t("This channel hasn't posted any rules.", "Bu kanal kural yazmamış."))}</p>
      </section>
      <section>
        <h3 className="tool-head">
          {t("Bans and timeouts", "Yasaklama ve susturmalar")} <span className="tnum">{fmtInt(log.actions.length)}</span>
        </h3>
        {log.actions.length === 0 && <p className="field-hint">{t("None since you joined the chat.", "Sohbete katıldığından beri olmadı.")}</p>}
        {[...log.actions].reverse().map((a, i) => (
          <button key={i} type="button" className="person" onClick={(e) => openUser(e.currentTarget, a.username, slug)}>
            <span className="person-name">{a.username}</span>
            <span className="field-hint tnum">
              {a.permanent ? t("Permanent ban", "Kalıcı yasak")
                : a.until && a.until > now ? `${Math.ceil((a.until - now) / 60_000)} ${t("min left", "dk kaldı")}`
                : t("Timeout ended", "Susturma bitti")} · {clockTime(a.at)}
            </span>
          </button>
        ))}
      </section>
      {deleted > 0 && (
        <p className="field-hint">
          {t(`${deleted} ${deleted === 1 ? "message was" : "messages were"} deleted. Select “Deleted” in the Log to read ${deleted === 1 ? "it" : "them"}.`,
            `${deleted} mesaj silindi. Kayıt bölümünde “Silinen” ile okuyabilirsin.`)}
        </p>
      )}
    </div>
  );
}

/** Takes the place of the message list while open; chat keeps collecting underneath. */
export function ChatTools({ slug }: { slug: string }) {
  const tab = useStore(chatTools, (s) => s.tab);
  if (!tab) return null;
  return (
    <div className="chat-tools">
      <Segmented label={t("Chat tools", "Sohbet araçları")} value={tab} options={TABS} onChange={(next) => chatTools.set({ tab: next })} />
      {tab === "log" && <Log slug={slug} />}
      {tab === "people" && <People slug={slug} />}
      {tab === "stats" && <Stats slug={slug} />}
      {tab === "mod" && <Moderation slug={slug} />}
    </div>
  );
}
