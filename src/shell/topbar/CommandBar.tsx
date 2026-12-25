import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../../api/commands";
import type { Channel, SearchResult } from "../../api/types";
import { fmtCompact } from "../../lib/format";
import { t } from "../../lib/i18n";
import { parseKickLink, type KickTarget } from "../../lib/kickLink";
import { useQuery } from "../../lib/query";
import { useStore } from "../../lib/store";
import { useFollowed } from "../../pages/shared";
import { addSearch, library, removeSearch, useVisible, type ChannelRef } from "../../state/library";
import { openExternal } from "../../state/actions";
import { openKick } from "../../state/kickLinks";
import { navigate, replaceRoute, useEntry, type Route } from "../../state/router";
import { openInTab } from "../../state/tabs";
import { Avatar, Img, Verified } from "../../ui/common";
import { Icon, type IconName } from "../../ui/Icon";
import { pageOf } from "../pages";
import { commands } from "./commands";
import { best } from "./match";

type Option = {
  id: string;
  group: string;
  lead: ReactNode;
  name: ReactNode;
  meta?: ReactNode;
  keys?: string;
  /** Pages can also open in a tab of their own. */
  route?: Route;
  run: () => void;
};

const glyph = (name: IconName) => <span className="cmd-glyph"><Icon name={name} size={18} /></span>;
const viewers = (n: number) => t(`${fmtCompact(n)} watching`, `${fmtCompact(n)} izliyor`);

/** A pasted Kick address: what it is, and the browser as the other way. */
function linkOptions(target: KickTarget): Option[] {
  const group = t("Kick link", "Kick bağlantısı");
  const [icon, name]: [IconName, string] =
    target.kind === "clip" ? ["clip", t("Play this clip", "Bu klibi oynat")]
    : target.kind === "vod" ? ["play", t(`Play this broadcast from ${target.slug}`, `${target.slug} kanalının bu yayınını oynat`)]
    : target.route.name === "channel" ? ["play", t(`Open ${target.route.slug}`, `${target.route.slug} kanalını aç`)]
    : [pageOf(target.route)[0], t(`Open ${pageOf(target.route)[1]}`, `Aç: ${pageOf(target.route)[1]}`)];
  return [
    { id: "link", group, lead: glyph(icon), name, route: target.kind === "page" ? target.route : undefined, run: () => openKick(target) },
    { id: "link:browser", group, lead: glyph("external"), name: t("Open in browser", "Tarayıcıda aç"), run: () => openExternal(target.url) },
  ];
}

/** Where you are, shown in the field until you type. */
function Here({ route }: { route: Route }) {
  const slug = route.name === "channel" ? route.slug : null;
  const { data } = useQuery<Channel>(slug ? `channel:${slug}` : null, () => api.channelGet(slug!), 5 * 60_000);
  if (route.name !== "channel") {
    const [icon, name] = pageOf(route);
    return <span className="cmd-here"><Icon name={icon} size={16} /><b>{name}</b></span>;
  }
  return (
    <span className="cmd-here" data-live={data?.live ? "" : undefined}>
      <Avatar src={data?.avatar ?? null} name={data?.name ?? route.slug} size={22} />
      <b>{data?.name ?? route.slug}</b>
      {data?.live && <i aria-label={t("Live", "Canlı")} />}
    </span>
  );
}

export function CommandBar() {
  const { route, key } = useEntry();
  const searching = route.name === "search";
  const [q, setQ] = useState(searching ? route.q ?? "" : "");
  const [asked, setAsked] = useState(q.trim());
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [prevKey, setPrevKey] = useState(key);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  if (prevKey !== key) {
    // Another page: the field starts over, or takes the query of the search page it came to.
    setPrevKey(key);
    setQ(searching ? route.q ?? "" : "");
    setAsked(searching ? (route.q ?? "").trim() : "");
    setOpen(false);
  }
  const text = q.trim();
  const link = useMemo(() => parseKickLink(text), [text]);

  useEffect(() => {
    // An address is opened, not searched for.
    if (link) return;
    const id = window.setTimeout(() => setAsked(text), 200);
    return () => window.clearTimeout(id);
  }, [text, link]);

  // The search page shows its results as you type, and keeps the query for Back.
  const shown = searching ? route.q ?? "" : null;
  useEffect(() => {
    if (shown !== null && asked !== shown && asked === text) replaceRoute({ name: "search", q: asked || undefined });
    // A query set elsewhere (a recent search on the page) arrives through `shown` below.
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (shown !== null) setQ((now) => (now.trim() === shown ? now : shown));
  }, [shown]);

  const found = useQuery<SearchResult>(asked.length >= 2 ? `search:${asked.toLowerCase()}` : null, () => api.search(asked), 60_000);
  const results = text === asked && asked.length >= 2 ? found.data : undefined;
  const followed = useFollowed().data;
  const searches = useStore(library, (s) => s.searches);
  const pinned = useStore(library, (s) => s.pinned);
  const recent = useStore(library, (s) => s.recent);
  const visible = useVisible();
  const slug = route.name === "channel" ? route.slug : null;
  const active = open && (!searching || !!link);

  const options = useMemo((): Option[] => {
    if (!active) return [];
    if (link) return linkOptions(link);
    const channel = (c: ChannelRef, group: string, live: { viewers: number | null; about: string | null } | null, verified = false): Option => ({
      id: `channel:${c.slug}`,
      group,
      lead: <Avatar src={c.avatar} name={c.name} size={32} />,
      name: <>{c.name}{verified && <Verified size={13} />}</>,
      meta: live ? <><i className="cmd-live">{t("LIVE", "CANLI")}</i>{live.about && <span>{live.about}</span>}{live.viewers !== null && <span className="tnum">{viewers(live.viewers)}</span>}</> : undefined,
      route: { name: "channel", slug: c.slug },
      run: () => {
        if (text) addSearch(text);
        navigate({ name: "channel", slug: c.slug });
      },
    });
    const live = (followed ?? []).filter((c) => c.live && visible.channel({ slug: c.slug, category: c.live.category }));
    const liveOf = (slug: string) => {
      const l = live.find((c) => c.slug === slug)?.live;
      return l ? { viewers: l.viewers, about: l.category?.name ?? null } : null;
    };
    const act = (c: ReturnType<typeof commands>[number]): Option =>
      ({ id: c.id, group: t("Commands", "Komutlar"), lead: glyph(c.icon), name: c.name, keys: c.keys, route: c.route, run: c.run });

    if (!text) {
      const top = [...live].sort((a, b) => b.live!.viewers - a.live!.viewers).slice(0, 6);
      return [
        ...top.map((c) => channel(c, t("Live now, from your follows", "Takip ettiklerinden canlı"), liveOf(c.slug))),
        ...commands(slug).slice(0, 6).map(act),
      ];
    }

    const known = new Map<string, ChannelRef>();
    for (const c of [...pinned, ...(followed ?? []), ...recent.map((r) => (r.type === "channel" ? r : r.channel))]) {
      if (!known.has(c.slug)) known.set(c.slug, c);
    }
    const yours = best([...known.values()], (c) => [c.name, c.slug], text, 4);
    const seen = new Set(yours.map((c) => c.slug));
    const doable = best(commands(slug), (c) => [c.name, c.other], text, 4).map(act);
    return [
      ...yours.map((c) => channel(c, t("Your channels", "Kanalların"), liveOf(c.slug))),
      ...(results?.channels ?? []).filter((c) => !seen.has(c.slug)).slice(0, 5).map((c) =>
        channel(c, t("Channels", "Kanallar"), c.isLive ? { viewers: null, about: null } : null, c.verified)),
      ...(results?.categories ?? []).slice(0, 3).map((c): Option => ({
        id: `category:${c.slug}`,
        group: t("Categories", "Kategoriler"),
        lead: <Img src={c.thumbnail} className="cmd-box" />,
        name: c.name,
        meta: c.viewers ? <span className="tnum">{viewers(c.viewers)}</span> : undefined,
        route: { name: "category", slug: c.slug },
        run: () => {
          addSearch(text);
          navigate({ name: "category", slug: c.slug });
        },
      })),
      ...doable,
      {
        id: "all",
        group: "",
        lead: glyph("search"),
        name: t(`All results for “${text}”`, `“${text}” için tüm sonuçlar`),
        route: { name: "search", q: text },
        run: () => {
          addSearch(text);
          navigate({ name: "search", q: text });
        },
      },
    ];
  }, [active, text, link, followed, visible, slug, pinned, recent, results]);

  const index = Math.min(at, options.length - 1);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [index, options]);

  const leave = () => {
    setOpen(false);
    input.current?.blur();
  };
  const choose = (option: Option, aside: boolean) => {
    if (aside && option.route) {
      openInTab(option.route, false);
      return;
    }
    leave();
    setQ(searching ? q : "");
    option.run();
  };
  const step = (by: number) => {
    setOpen(true);
    if (options.length) setAt((index + by + options.length) % options.length);
  };

  let group = "";
  const label = t("Search, run a command or paste a Kick link", "Ara, komut çalıştır ya da Kick bağlantısı yapıştır");
  return (
    <div className="cmd" data-open={active ? "" : undefined} role="search"
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <div className="cmd-field" onPointerDown={(e) => {
        if (e.target === input.current || (e.target as Element).closest("button")) return;
        e.preventDefault();
        input.current?.focus();
      }}>
        {active || searching || text ? <Icon name="search" size={18} /> : <Here route={route} />}
        <input
          id="global-search"
          ref={input}
          value={q}
          autoFocus={searching}
          role="combobox"
          aria-label={label}
          aria-expanded={active}
          aria-controls="cmd-list"
          aria-autocomplete="list"
          aria-activedescendant={active && options[index] ? `cmd-${index}` : undefined}
          placeholder={active || searching ? label : t("Search or run a command", "Ara veya komut çalıştır")}
          autoComplete="off"
          spellCheck={false}
          onFocus={() => { setOpen(true); setAt(0); }}
          onClick={() => setOpen(true)}
          onChange={(e) => { setQ(e.target.value); setAt(0); setOpen(true); }}
          onPaste={(e) => {
            // A pasted address has one meaning; nothing is left to choose.
            const target = parseKickLink(e.clipboardData.getData("text/plain"));
            if (!target) return;
            e.preventDefault();
            leave();
            setQ("");
            openKick(target);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              if (q) setQ("");
              else leave();
            } else if (searching && !link) {
              if (e.key !== "Enter") return;
              e.preventDefault();
              const top = results?.channels[0];
              if (!top) return setAsked(text);
              addSearch(text);
              navigate({ name: "channel", slug: top.slug });
            } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              step(e.key === "ArrowDown" ? 1 : -1);
            } else if (e.key === "Enter" && options[index]) {
              e.preventDefault();
              choose(options[index], e.ctrlKey);
            }
          }}
        />
        {q ? (
          <button type="button" className="cmd-clear" aria-label={t("Clear search", "Aramayı temizle")} onClick={() => { setQ(""); input.current?.focus(); }}>
            <Icon name="x" size={15} />
          </button>
        ) : !active && <kbd>Ctrl K</kbd>}
      </div>
      {active && (
        <div className="cmd-drop" onPointerDown={(e) => e.preventDefault()}>
          {!text && searches.length > 0 && (
            <div className="cmd-recent" aria-label={t("Recent searches", "Son aramalar")}>
              {searches.slice(0, 5).map((s) => (
                <span key={s}>
                  <button type="button" tabIndex={-1} onClick={() => { setQ(s); setAt(0); }}><Icon name="history" size={14} />{s}</button>
                  <button type="button" tabIndex={-1} aria-label={t(`Remove ${s} from recent searches`, `${s} aramasını sil`)} onClick={() => removeSearch(s)}><Icon name="x" size={11} /></button>
                </span>
              ))}
            </div>
          )}
          <div className="cmd-list" id="cmd-list" role="listbox" aria-label={label} ref={list}>
            {options.map((o, i) => {
              const head = o.group !== group && o.group;
              group = o.group;
              return (
                <div key={o.id} role="presentation">
                  {head && <h3 role="presentation">{head}</h3>}
                  <button type="button" role="option" id={`cmd-${i}`} tabIndex={-1} aria-selected={i === index} className="cmd-option"
                    onPointerMove={() => setAt(i)}
                    onAuxClick={(e) => { if (e.button === 1) choose(o, true); }}
                    onClick={(e) => choose(o, e.ctrlKey)}>
                    {o.lead}
                    <span className="cmd-name">{o.name}</span>
                    {o.meta && <span className="cmd-meta">{o.meta}</span>}
                    {o.keys && <kbd>{o.keys}</kbd>}
                  </button>
                </div>
              );
            })}
            {text.length >= 2 && !link && !results && !found.error && <p className="cmd-note">{t("Searching Kick…", "Kick'te aranıyor…")}</p>}
            {text.length >= 2 && !link && !results && found.error && <p className="cmd-note">{t("Kick didn't answer the search. Your channels and commands still work.", "Kick aramaya yanıt vermedi. Kanalların ve komutlar çalışmaya devam ediyor.")}</p>}
          </div>
          <footer>
            <span><kbd>↑</kbd><kbd>↓</kbd>{t("choose", "seç")}</span>
            <span><kbd>Enter</kbd>{t("open", "aç")}</span>
            <span><kbd>Ctrl Enter</kbd>{t("in a new tab", "yeni sekmede")}</span>
            <span><kbd>Esc</kbd>{t("close", "kapat")}</span>
          </footer>
        </div>
      )}
    </div>
  );
}
