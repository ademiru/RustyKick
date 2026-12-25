import { useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import { ChatPanel, useChatTargetSync } from "./chat/ChatPanel";
import { EventStrip } from "./chat/EventStrip";
import { Deck, PanelsButton } from "./chat/Deck";
import { StreamerBar } from "./chat/StreamerBar";
import { useStore } from "./lib/store";
import { CategoryPage, Categories } from "./pages/Categories";
import { ChannelPage } from "./pages/Channel";
import { Clips } from "./pages/Clips";
import { Following } from "./pages/Following";
import { Home } from "./pages/Home";
import { Recent } from "./pages/Recent";
import { Rewards } from "./pages/Rewards";
import { Search } from "./pages/Search";
import { initAuth } from "./state/auth";
import { initPresence } from "./state/presence";
import { initXpSession } from "./state/xpSession";
import { initChatEvents } from "./state/chat";
import { initLiveWatch } from "./state/live";
import { initGrabs } from "./state/grabs";
import { initKickLinks } from "./state/kickLinks";
import { prefs, usePref } from "./state/prefs";
import { router, setScroller, useEntry, type Route } from "./state/router";
import { MultiPage } from "./multi/MultiPage";
import { initTabClicks } from "./state/tabs";
import { TabStrip } from "./shell/TabStrip";
import { PodcastCard } from "./shell/PodcastCard";
import { usePodcastDesk } from "./state/podcastDesk";
import { MiniPlayer } from "./shell/Overlays";
import { player, stop } from "./state/player";
import { useNetworkWarnings } from "./shell/NetworkSettings";
import { ChestDrop } from "./shell/ChestDrop";
import { PanelHost } from "./shell/SettingsPanel";
import { useShortcuts } from "./shell/shortcuts";
import { WhatsNewHost } from "./shell/WhatsNew";
import { VideoSurface } from "./shell/VideoSurface";
import { Sidebar } from "./shell/Sidebar";
import { TopBar } from "./shell/TopBar";
import { useChatShown, useCinema, useStreamer, useWide, useZoom } from "./state/view";
import { MenuHost } from "./ui/Menu";
import { ToastHost } from "./ui/Toasts";
import { TooltipHost } from "./ui/Tooltip";

function PageFor({ route }: { route: Route }) {
  switch (route.name) {
    case "home":
      return <Home />;
    case "search":
      return <Search q={route.q} />;
    case "recent":
      return <Recent />;
    case "following":
      return <Following />;
    case "categories":
      return <Categories />;
    case "category":
      return <CategoryPage slug={route.slug} />;
    case "clips":
      return <Clips />;
    case "rewards":
      return <Rewards />;
    case "multi":
      return <MultiPage />;
    case "channel":
      return <ChannelPage slug={route.slug} />;
  }
}

function Island() {
  const entry = useEntry();
  const miniOnLeave = usePref("miniOnLeave");
  const podcast = usePref("podcast");
  useLayoutEffect(() => {
    const playing = player.get().source;
    if (playing && !miniOnLeave && !podcast && (entry.route.name !== "channel" || entry.route.slug !== playing.channel.slug)) {
      stop();
    }
  }, [entry.route, miniOnLeave, podcast]);
  const scroller = useRef<HTMLDivElement>(null);
  const cinema = useCinema();

  useLayoutEffect(() => {
    setScroller(scroller.current);
    return () => setScroller(null);
  }, []);

  // Restore the remembered scroll position when returning to a history entry.
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = entry.scroll;
  }, [entry.key, entry.scroll]);

  return (
    <main className="island">
      <div ref={scroller} className="island-scroll" data-hidden={cinema ? "" : undefined}>
        <div key={entry.key} className="page-fade">
          <PageFor route={entry.route} />
        </div>
      </div>
      {cinema && <VideoSurface slot="cinema" className="cinema" />}
    </main>
  );
}

export default function App() {
  const sidebarOpen = useStore(prefs, (s) => s.sidebarOpen);
  const sidebarWidth = useStore(prefs, (s) => s.sidebarWidth);
  const cinema = useCinema();
  const wide = useWide();
  const streamer = useStreamer();
  const tabs = useStore(router, (s) => s.tabs.length > 1) && !wide && !streamer;
  const showChat = useChatShown();
  const overlay = usePref("theaterChat") === "overlay" && cinema && !streamer;
  const side = usePref("chatSide");
  const fit = usePref("fit");
  const stage = usePref("stageSize");
  const theme = usePref("theme");
  const podcast = usePref("podcast");
  const desk = usePodcastDesk();

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const offs = [initAuth(), initChatEvents(), initLiveWatch(), initGrabs(), initPresence(), initXpSession(), initTabClicks(), initKickLinks()];
    return () => offs.forEach((off) => off());
  }, []);

  useChatTargetSync();
  useNetworkWarnings();
  useShortcuts(streamer);
  useZoom(desk);

  if (desk) return <PodcastCard desk />;

  return (
    <div
      className="app"
      style={{ "--sidebar": `${sidebarWidth}px` } as CSSProperties}
      data-cinema={wide && !streamer ? "" : undefined}
      data-streamer={streamer ? "" : undefined}
      data-tabs={tabs ? "" : undefined}
      data-chat-side={streamer ? "right" : side}
      data-fit={fit}
      data-stage={stage}
    >
      {streamer ? <StreamerBar><PanelsButton /></StreamerBar> : !wide && <TopBar />}
      {streamer && <EventStrip />}
      {tabs && <TabStrip />}
      <div className="body">
        {sidebarOpen && !wide && !streamer && <Sidebar />}
        {streamer ? <Deck /> : <Island />}
        {!streamer && showChat && <ChatPanel overlay={overlay} streamer={false} />}
      </div>
      {!cinema && !streamer && (podcast ? <PodcastCard /> : <MiniPlayer />)}
      <PanelHost />
      <MenuHost />
      <TooltipHost />
      <ToastHost />
      <ChestDrop />
      <WhatsNewHost />
    </div>
  );
}
