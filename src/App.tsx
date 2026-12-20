import { useEffect, useLayoutEffect, useRef } from "react";
import { ChatPanel, useChatTargetSync } from "./chat/ChatPanel";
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
import { initChatEvents } from "./state/chat";
import { initLiveWatch } from "./state/live";
import { initGrabs } from "./state/grabs";
import { prefs, usePref } from "./state/prefs";
import { setScroller, useEntry, type Route } from "./state/router";
import { MiniPlayer } from "./shell/Overlays";
import { ChestDrop } from "./shell/ChestDrop";
import { PanelHost } from "./shell/SettingsPanel";
import { useShortcuts } from "./shell/shortcuts";
import { VideoSurface } from "./shell/VideoSurface";
import { Sidebar } from "./shell/Sidebar";
import { TopBar } from "./shell/TopBar";
import { useChatShown, useCinema, useZoom } from "./state/view";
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
    case "channel":
      return <ChannelPage slug={route.slug} />;
  }
}

function Island() {
  const entry = useEntry();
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
  const cinema = useCinema();
  const showChat = useChatShown();
  const overlay = usePref("theaterChat") === "overlay" && cinema;
  const side = usePref("chatSide");
  const fit = usePref("fit");
  const stage = usePref("stageSize");
  const theme = usePref("theme");

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const offs = [initAuth(), initChatEvents(), initLiveWatch(), initGrabs(), initPresence()];
    return () => offs.forEach((off) => off());
  }, []);

  useChatTargetSync();
  useShortcuts();
  useZoom();

  return (
    <div
      className="app"
      data-cinema={cinema ? "" : undefined}
      data-chat-side={side}
      data-fit={fit}
      data-stage={stage}
    >
      {!cinema && <TopBar />}
      <div className="body">
        {sidebarOpen && !cinema && <Sidebar />}
        <Island />
        {showChat && <ChatPanel overlay={overlay} />}
      </div>
      {!cinema && <MiniPlayer />}
      <PanelHost />
      <MenuHost />
      <TooltipHost />
      <ToastHost />
      <ChestDrop />
    </div>
  );
}
