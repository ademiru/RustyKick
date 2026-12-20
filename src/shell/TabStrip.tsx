import { useRef } from "react";
import { api } from "../api/commands";
import type { Channel } from "../api/types";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { openMulti } from "../multi/state";
import { usePlayer } from "../state/player";
import { moveTab, router, selectTab, tabRoute, type Route, type Tab } from "../state/router";
import { openInTab, shutTab } from "../state/tabs";
import { Avatar, IconButton } from "../ui/common";
import { Icon, type IconName } from "../ui/Icon";

function pageOf(route: Exclude<Route, { name: "channel" }>): [IconName, string] {
  switch (route.name) {
    case "home":
      return ["home", t("Home", "Ana sayfa")];
    case "search":
      return ["search", route.q || t("Search", "Ara")];
    case "recent":
      return ["history", t("Recently watched", "Son izlenenler")];
    case "following":
      return ["heart", t("Following", "Takip edilenler")];
    case "categories":
      return ["grid", t("Categories", "Kategoriler")];
    case "category":
      return ["grid", route.slug.replace(/-/g, " ")];
    case "clips":
      return ["clip", t("Clips", "Klipler")];
    case "rewards":
      return ["gift", t("Rewards", "Ödüller")];
    case "multi":
      return ["multi", t("Multi-view", "Çoklu izleme")];
  }
}

function ChannelLabel({ slug }: { slug: string }) {
  // Loaded ahead, so the tab has its name and opens at once.
  const { data } = useQuery<Channel>(`channel:${slug}`, () => api.channelGet(slug), 5 * 60_000);
  const playing = usePlayer((s) => s.source?.channel.slug === slug && s.intent);
  return (
    <>
      <Avatar src={data?.avatar ?? null} name={data?.name ?? slug} size={22} live={!!data?.live} />
      <span className="tab-name">{data?.name ?? slug}</span>
      {playing && <Icon name="volume" size={13} />}
    </>
  );
}

function PageLabel({ route }: { route: Exclude<Route, { name: "channel" }> }) {
  const [icon, name] = pageOf(route);
  return (
    <>
      <Icon name={icon} size={16} />
      <span className="tab-name">{name}</span>
    </>
  );
}

function TabItem({ tab, active, onDrag }: { tab: Tab; active: boolean; onDrag: (id: number, x: number) => void }) {
  const route = tabRoute(tab);
  const moved = useRef(false);
  const close = t("Close tab", "Sekmeyi kapat");

  // Dragging past a neighbour takes its place.
  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    moved.current = false;
    if (e.button !== 0 || (e.target as Element).closest(".tab-x")) return;
    const { clientX: x, pointerId } = e;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId || (!moved.current && Math.abs(ev.clientX - x) < 8)) return;
      moved.current = true;
      onDrag(tab.id, ev.clientX);
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  return (
    <div
      className="tab"
      data-active={active ? "" : undefined}
      onPointerDown={drag}
      onMouseDown={(e) => e.button === 1 && e.preventDefault()}
      onAuxClick={(e) => e.button === 1 && shutTab(tab.id)}
    >
      <button type="button" role="tab" aria-selected={active} className="tab-main" onClick={() => !moved.current && selectTab(tab.id)}>
        {route.name === "channel" ? <ChannelLabel slug={route.slug} /> : <PageLabel route={route} />}
      </button>
      <button type="button" className="tab-x" aria-label={close} data-tip={close} data-tip-key={active ? "Ctrl W" : undefined} data-tip-side="bottom" onClick={() => shutTab(tab.id)}>
        <Icon name="x" size={11} />
      </button>
    </div>
  );
}

/** Open tabs, shown once there are two. */
export function TabStrip() {
  const tabs = useStore(router, (s) => s.tabs);
  const active = useStore(router, (s) => s.active);
  const strip = useRef<HTMLDivElement>(null);
  const channels = [...new Set(tabs.map(tabRoute).flatMap((r) => (r.name === "channel" ? [r.slug] : [])))];

  const onDrag = (id: number, x: number) => {
    const boxes = [...strip.current!.querySelectorAll(".tab")].map((el) => el.getBoundingClientRect());
    const to = boxes.findIndex((b) => x >= b.left && x < b.right);
    if (to >= 0) moveTab(id, to);
  };

  return (
    <div className="tabs">
      <div ref={strip} className="tabs-list" role="tablist" aria-label={t("Tabs", "Sekmeler")}>
        {tabs.map((tab) => <TabItem key={tab.id} tab={tab} active={tab.id === active} onDrag={onDrag} />)}
      </div>
      <IconButton variant="glyph" icon="plus" tip={t("New tab", "Yeni sekme")} tipKey="Ctrl T" tipSide="bottom" onClick={() => openInTab({ name: "home" })} />
      {channels.length > 1 && (
        <button type="button" className="tabs-together" data-tip={t("Open these channels in multi-view", "Bu kanalları çoklu izlemede aç")} data-tip-side="bottom" onClick={() => openMulti(channels)}>
          <Icon name="multi" size={15} />
          {t("Watch together", "Birlikte izle")}
        </button>
      )}
    </div>
  );
}
