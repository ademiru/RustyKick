import { useEffect, useRef, useState, type ReactNode } from "react";
import { roleLabel } from "../chat/Badges";
import { FRAMES } from "../chat/frames";
import { minutesText } from "../chat/modActions";
import { UserCard } from "../chat/UserCard";
import { language, locale, t, type Language } from "../lib/i18n";
import { load, save } from "../lib/storage";
import { useStore } from "../lib/store";
import { copyText } from "../state/actions";
import { useGrabs } from "../state/grabs";
import { BOOKMARK } from "../state/kickLinks";
import { hideCategory, hideChannel, library } from "../state/library";
import { NOTIFICATION_DEFAULTS, notifications } from "../state/notifications";
import { picture, PICTURE_DEFAULTS } from "../state/player";
import { prefs } from "../state/prefs";
import { appVersion, showWhatsNew } from "../state/whatsNew";
import { LOOK_KEYS } from "../state/playerLook";
import { toast } from "../state/toasts";
import { IconButton } from "../ui/common";
import { Chips, Field, FieldSearch, Group, Segmented, Switch, WordList } from "../ui/form";
import { Icon, type IconName } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { FontPicker } from "./FontPicker";
import { Grabs } from "./Grabs";
import { NetworkSettings } from "./NetworkSettings";
import { NotificationSettings } from "./NotificationSettings";
import { closePanel, panels, type SettingsTab } from "./panels";
import { MomentsPanel } from "./Moments";
import { LookFields, PlayerLookPanel } from "./PlayerLook";
import { PlayerPanel } from "./PlayerPanel";
import { Choice, DEFAULTS, FitField, LatencyField, pct, PictureFields, Slide, Toggle, type Setting } from "./settingFields";

// ---------------------------------------------------------------- sections

function LanguagePicker() {
  const [next, setNext] = useState<Language>(language);
  const active = useGrabs().some((g) => g.state === "running" || g.state === "paused");
  const apply = () => {
    save("language", next);
    if (load("language", language, (v): v is Language => v === next) !== next) {
      toast(t("Could not save your language.", "Dil tercihi kaydedilemedi."));
      return;
    }
    window.location.reload();
  };
  return (
    <>
      <Field label={t("Language", "Dil")}>
        <Segmented<Language> label={t("Language", "Dil")} value={next}
          options={[["en", "English"], ["tr", "Türkçe"]]} onChange={setNext} />
      </Field>
      {next !== language && (
        <Field label={active ? t("Finish recordings and downloads first.", "Önce kayıt ve indirmeleri bitir.") :
          t("Reloading stops playback.", "Yenileme oynatmayı durdurur.")}>
          <button className="btn btn-primary" type="button" disabled={active} onClick={apply}>
            {t("Apply and reload", "Uygula ve yenile")}
          </button>
        </Field>
      )}
    </>
  );
}

function ThemePicker() {
  const current = useStore(prefs, (s) => s.theme);
  return (
    <div className="theme-picker" role="group" aria-label={t("Theme", "Tema")}>
      {(["kick", "oled", "rust"] as const).map((theme) => (
        <button key={theme} type="button" data-palette={theme} aria-pressed={current === theme} onClick={() => prefs.set({ theme })}>
          <span className="theme-sample" aria-hidden="true"><i /><i /><i /></span>
          <span>{theme === "kick" ? "Kick" : theme === "oled" ? "OLED" : t("Rust", "Pas")}{current === theme && <Icon name="check" size={14} />}</span>
        </button>
      ))}
    </div>
  );
}

function View() {
  const compact = useStore(prefs, (s) => s.sidebarCompact);
  return (
    <>
      <Group title={t("Look", "Görünüş")}>
        <Field label={t("Theme", "Tema")} stack><ThemePicker /></Field>
        <LanguagePicker />
        <Choice k="zoom" label={t("Interface scale", "Arayüz boyutu")} options={[
          [0, t("Auto", "Otomatik")], [0.9, pct(0.9)], [1, pct(1)], [1.15, pct(1.15)], [1.3, pct(1.3)],
        ]} />
      </Group>
      <Group title={t("Sidebar", "Kenar çubuğu")}>
        <Toggle k="sidebarPreviews" label={t("Preview on hover", "Üzerine gelince önizleme")}
          hint={t("Point at a live channel to see its stream, muted.", "Canlı bir kanalın üzerine gelince yayını sessiz gösterir.")} />
        <Toggle k="sidebarCompact" label={t("Compact sidebar", "Dar kenar çubuğu")} />
        {!compact && <Slide k="sidebarWidth" label={t("Sidebar width", "Kenar çubuğu genişliği")} min={196} max={340} />}
      </Group>
      <Group title={t("Home and lists", "Ana sayfa ve listeler")}>
        <Toggle k="livePreviews" label={t("Preview on Home and stream cards", "Ana sayfada ve yayın kartlarında önizleme")}
          hint={t("Turn off to save data.", "Veri tasarrufu için kapat.")} />
      </Group>
    </>
  );
}

function Player() {
  return (
    <>
      <Group title={t("Playback", "Oynatma")}>
        <LatencyField hint={t("Try Balanced or Stable if playback stutters.", "Takılma olursa Dengeli ya da Kararlı seç.")} />
        <Toggle k="statsOpen" label={t("Stream stats", "Yayın istatistikleri")} hint={t("Show latency, bitrate and dropped frames over the video.", "Gecikme, bit hızı ve atlanan kareleri videoda gösterir.")} />
      </Group>
      <Group title={t("Size", "Boyut")}>
        <Choice k="stageSize" label={t("Video on the channel page", "Kanal sayfasında video")}
          options={[["fit", t("Fit to window", "Ekrana sığsın")], ["wide", t("Full width", "Tam genişlik")]]} />
        <FitField />
      </Group>
      <Group title={t("Picture", "Görüntü")}>
        <Toggle k="ambientLight" label={t("Ambient light", "Ortam aydınlatması")}
          hint={t("Extend video colors softly around the player.", "Videonun renklerini oynatıcının çevresine hafifçe yansıt.")} />
        <PictureFields />
      </Group>
      <LookFields />
    </>
  );
}

function Theater() {
  const over = useStore(prefs, (s) => s.theaterChat);
  const mini = useStore(prefs, (s) => s.miniOnLeave);
  const label = t("Chat position", "Sohbetin yeri");
  return (
    <>
      <Group title={t("Theater and full screen", "Sinema ve tam ekran")}>
        <Toggle k="autoTheater" label={t("Open streams in theater mode", "Yayınları sinema modunda aç")} />
        <Field label={label}>
          <Segmented label={label} value={over} options={[["side", t("Beside video", "Videonun yanında")], ["overlay", t("Over video", "Videonun üstünde")]]}
            onChange={(theaterChat) => prefs.set({ theaterChat, theaterChatOpen: true })} />
        </Field>
        {over === "overlay" && <Slide k="overlayOpacity" label={t("Chat background", "Sohbet zemini")} min={0} max={1} step={0.05} format={pct} />}
      </Group>
      <Group title={t("Mini player", "Mini oynatıcı")}>
        <Toggle k="miniOnLeave" label={t("Keep playing when leaving a channel", "Kanaldan ayrılınca oynatmaya devam et")}
          hint={t("Turn off to stop playback when you leave.", "Kapalıysa sayfadan ayrıldığında oynatma durur.")} />
        {mini && <Choice k="miniDock" stack label={t("Position", "Yeri")} hint={t("Without room there, it moves to the corner.", "Orada yer yoksa köşeye geçer.")}
          options={[["chat", t("Above chat", "Sohbetin üstü")], ["sidebar", t("Under sidebar", "Kenar çubuğunun altı")], ["float", t("Floating", "Serbest")]]} />}
      </Group>
    </>
  );
}

function Chat() {
  const p = useStore(prefs, (s) => s);
  return (
    <>
      <Group title={t("Text", "Yazı")}>
        <FontPicker value={p.chatFontFamily} onChange={(chatFontFamily) => prefs.set({ chatFontFamily })} />
        <Slide k="chatFont" label={t("Font size", "Yazı boyutu")} min={11} max={22} />
        <Slide k="chatEmote" label={t("Emote size", "Emote boyutu")} min={18} max={56} step={2} />
        <Choice k="chatDensity" label={t("Line spacing", "Satır aralığı")} options={[["tight", t("Compact", "Sıkı")], ["normal", "Normal"], ["airy", t("Spacious", "Ferah")]]} />
      </Group>
      <Group title={t("Names and rows", "İsimler ve satırlar")}>
        <Toggle k="chatColors" label={t("Colored usernames", "Renkli kullanıcı adları")} />
        <Toggle k="chatTimes" label={t("Timestamps", "Saat")} />
        <Toggle k="chatStripes" label={t("Alternate row colors", "Satırları tonla ayır")} />
        <Toggle k="chatBadges" label={t("Badges", "Rozetler")} />
        {p.chatBadges && <Choice k="chatBadgeLimit" label={t("Badges per message", "Mesaj başına rozet")} hint={t("The rest wait behind “+2”; point at it to see them.", "Kalanı “+2” olarak görünür; üzerine gelince adları çıkar.")}
          options={[[2, "2"], [3, "3"], [0, t("All", "Hepsi")]]} />}
      </Group>
      <Group title={t("Panel", "Panel")}>
        <Choice k="chatSide" label={t("Side", "Tarafı")} options={[["left", t("Left", "Sol")], ["right", t("Right", "Sağ")]]} />
        <Slide k="chatWidth" label={t("Width", "Genişlik")} hint={t("You can also drag the edge of the chat panel.", "Sohbetin kenarını sürükleyerek de ayarlanır.")} min={260} max={640} step={10} unset={320} />
        <Toggle k="chatPinned" label={t("Pinned message", "Sabitlenmiş mesaj")} />
        <Toggle k="chatGifters" label={t("Top sub gifters", "En çok abonelik hediye edenler")} />
        <Toggle k="chatComposer" label={t("Message box", "Mesaj yazma alanı")} />
      </Group>
    </>
  );
}

function Messages() {
  return (
    <>
      <Group title={t("Flow", "Akış")}>
        <Toggle k="chatQuiet" label={t("Quiet chat", "Sade sohbet")} hint={t("Hides one person's repeats within 15 seconds and messages of 5 or more emotes. Mentions, replies and friends stay.", "Aynı kişinin 15 saniye içindeki tekrarlarını ve 5'ten çok emoteden oluşan mesajları gizler. Bahsetmeler, yanıtlar ve arkadaşlar kalır.")} />
        <Toggle k="chatSync" label={t("Sync chat to video", "Sohbeti videoyla eşitle")} hint={t("Show each message when playback reaches that moment.", "Mesajlar, görüntüde o ana gelindiğinde görünür.")} />
      </Group>
      <Group title={t("Events", "Olaylar")}>
        <Toggle k="chatActivity" label={t("Rewards, subs and raids", "Ödül, abonelik ve baskınlar")} hint={t("Also shows gifted subs and KICKs.", "Hediye abonelikleri ve KICKs'leri de gösterir.")} />
        <Toggle k="chatNotices" label={t("Ban and moderation notices", "Yasaklama ve mod bildirimleri")} />
        <Choice k="chatDeleted" stack label={t("Deleted messages", "Silinen mesajlar")}
          options={[["label", t("Show “Deleted”", "“Silindi” yaz")], ["dim", t("Dim", "Soluk göster")], ["hide", t("Hide", "Gizle")]]} />
      </Group>
    </>
  );
}

function Moderation() {
  const p = useStore(prefs, (s) => s);
  const mods = t("Moderator messages", "Moderatör mesajları");
  const others = t("Other badges", "Diğer rozetler");
  const times = t("Timeouts offered (up to 3)", "Susturma süreleri (en çok 3)");
  return (
    <>
      <Group title={t("Framed messages", "Çerçeveli mesajlar")}>
        <Field label={mods} hint={t("A labelled frame, so they are never lost in a fast chat.", "Etiketli bir çerçeve; hızlı sohbette gözden kaçmaz.")}>
          <Switch label={mods} on={p.chatFrames.includes("moderator")}
            onChange={(on) => prefs.set({ chatFrames: on ? [...p.chatFrames, "moderator"] : p.chatFrames.filter((f) => f !== "moderator") })} />
        </Field>
        <Field label={others} hint={t("Off until you pick a badge.", "Rozet seçmedikçe kapalıdır.")} stack>
          <Chips label={others} values={p.chatFrames} options={FRAMES.filter((f) => f !== "moderator").map((f) => [f as string, roleLabel(f)] as const)}
            onChange={(chatFrames) => prefs.set({ chatFrames })} />
        </Field>
      </Group>
      <Group title={t("Moderating", "Moderatörlük")}>
        <Choice k="modButtons" stack label={t("Quick buttons on messages", "Mesajlarda hızlı düğmeler")} hint={t("Delete, time out or ban with one click. Only in channels you moderate.", "Tek tıkla sil, sustur ya da yasakla. Yalnızca moderatör olduğun kanallarda görünür.")}
          options={[["hover", t("On hover", "Üzerine gelince")], ["always", t("Always", "Her zaman")], ["off", t("Off", "Kapalı")]]} />
        {p.modButtons !== "off" && (
          <Field label={times} stack>
            <Chips label={times} values={p.modTimes} max={3} options={[1, 5, 10, 30, 60, 1440, 10080].map((m) => [m, minutesText(m)] as const)}
              onChange={(picked) => prefs.set({ modTimes: picked.sort((a, b) => a - b) })} />
          </Field>
        )}
      </Group>
      <Group title={t("Streamer mode", "Yayıncı modu")}>
        <Toggle k="streamerCards" label={t("Message cards", "Kutucuklu mesajlar")}
          hint={t("Separate messages and align names for reading at a distance. Regular chat stays unchanged.", "Uzaktan okumak için mesajları ayırır ve isimleri hizalar. Normal sohbet değişmez.")} />
        <Slide k="streamerFont" label={t("Card text size", "Kutucuk yazı boyutu")} min={14} max={30} />
      </Group>
    </>
  );
}

function Filters() {
  const p = useStore(prefs, (s) => s);
  const channels = useStore(library, (s) => s.hiddenChannels);
  const categories = useStore(library, (s) => s.hiddenCategories);
  const word = (name: string, label: string, show: () => void) => (
    <span key={label} className="word">{name}<button type="button" aria-label={label} onClick={show}><Icon name="x" size={10} /></button></span>
  );
  return (
    <>
      <Group title={t("Highlight", "Öne çıkar")}>
        <Field label={t("Words", "Kelimeler")} hint={t("Your name is always highlighted.", "Adın her zaman vurgulanır.")} stack>
          <WordList values={p.chatHighlights} placeholder={t("Add a word", "Kelime ekle")} onChange={(chatHighlights) => prefs.set({ chatHighlights })} />
        </Field>
        <Field label={t("Friends", "Arkadaşlar")} stack>
          <WordList lower values={p.chatFriends} placeholder={t("Add a username", "Kullanıcı adı ekle")} onChange={(chatFriends) => prefs.set({ chatFriends })} />
        </Field>
        <Toggle k="chatSound" label={t("Play a sound when mentioned", "Benden bahsedilince ses çal")} />
      </Group>
      <Group title={t("Hide", "Gizle")}>
        <Toggle k="chatHideBots" label={t("Bot messages", "Bot mesajları")} />
        <Toggle k="chatHideCommands" label={t("Commands", "Komutlar")} hint={t("Messages starting with “!”.", "“!” ile başlayan mesajlar.")} />
        <Field label={t("Words", "Kelimeler")} stack>
          <WordList values={p.chatMutedWords} placeholder={t("Add a word", "Kelime ekle")} onChange={(chatMutedWords) => prefs.set({ chatMutedWords })} />
        </Field>
        <Field label={t("Users", "Kullanıcılar")} stack>
          <WordList lower values={p.chatMutedUsers} placeholder={t("Add a username", "Kullanıcı adı ekle")} onChange={(chatMutedUsers) => prefs.set({ chatMutedUsers })} />
        </Field>
        {channels.length + categories.length > 0 && (
          <Field label={t("Hidden channels and categories", "Gizlenen kanal ve kategoriler")} stack>
            <div className="words">
              {channels.map((c) => word(c.name, t(`Show channel ${c.name}`, `${c.name} kanalını göster`), () => hideChannel(c, false)))}
              {categories.map((c) => word(c.name, t(`Show category ${c.name}`, `${c.name} kategorisini göster`), () => hideCategory(c, false)))}
            </div>
          </Field>
        )}
      </Group>
    </>
  );
}

function App() {
  return (
    <>
      <NetworkSettings />
      <NotificationSettings />
      <Group title={t("Kick links", "Kick bağlantıları")}>
        <Toggle k="kickLinksHere" label={t("Open in KickFlex", "KickFlex'te aç")}
          hint={t("Links in chat and About. Streamer mode always uses the browser.", "Sohbet ve Hakkında'daki bağlantılar. Yayıncı modu hep tarayıcıyı kullanır.")} />
        <Field label={t("Button for your browser", "Tarayıcın için düğme")}
          hint={t("Add a bookmark in your browser and paste this as its address. Click it on any Kick page to continue here.", "Tarayıcında yer imi ekle, adresine bunu yapıştır. Bir Kick sayfasındayken tıklayınca burada açılır.")}>
          <button type="button" className="btn btn-secondary" onClick={() => void copyText(BOOKMARK, t("Copied. Paste it as the bookmark's address.", "Kopyalandı. Yer iminin adresine yapıştır."))}>
            <Icon name="copy" size={14} />{t("Copy", "Kopyala")}
          </button>
        </Field>
      </Group>
      <Group title={`KickFlex ${appVersion}`}>
        <Field label={t("What's new in this version", "Bu sürümdeki yenilikler")}>
          <button type="button" className="btn btn-secondary" onClick={() => (closePanel(), showWhatsNew())}>{t("Show", "Göster")}</button>
        </Field>
      </Group>
    </>
  );
}

/** Every section with what its reset restores. Word lists took effort to build, so Filters keeps them. */
const SECTIONS: { id: SettingsTab; icon: IconName; name: string; body: () => ReactNode; keys: readonly Setting[] }[] = [
  { id: "view", icon: "sliders", name: t("Appearance", "Görünüm"), body: View, keys: ["theme", "zoom", "sidebarWidth", "sidebarCompact", "sidebarPreviews", "livePreviews"] },
  { id: "player", icon: "play", name: t("Player", "Oynatıcı"), body: Player, keys: [...LOOK_KEYS, "latency", "statsOpen", "stageSize", "fit", "ambientLight"] },
  { id: "theater", icon: "theater", name: t("Theater and mini", "Sinema ve mini"), body: Theater, keys: ["autoTheater", "theaterChat", "overlayOpacity", "miniOnLeave", "miniDock", "miniBox", "miniWidth"] },
  { id: "chat", icon: "chat", name: t("Chat look", "Sohbet görünümü"), body: Chat, keys: ["chatFontFamily", "chatFont", "chatEmote", "chatDensity", "chatColors", "chatTimes", "chatStripes", "chatBadges", "chatBadgeLimit", "chatSide", "chatWidth", "chatPinned", "chatPinCollapsed", "chatGifters", "chatComposer"] },
  { id: "messages", icon: "list", name: t("Messages", "Mesajlar"), body: Messages, keys: ["chatQuiet", "chatSync", "chatActivity", "chatNotices", "chatDeleted"] },
  { id: "moderation", icon: "shield", name: t("Mods and streamers", "Mod ve yayıncı"), body: Moderation, keys: ["chatFrames", "modButtons", "modTimes", "streamerCards", "streamerFont", "streamerEventTime", "songLimit"] },
  { id: "filters", icon: "eyeOff", name: t("Filters", "Filtreler"), body: Filters, keys: ["chatSound", "chatHideBots", "chatHideCommands"] },
  { id: "app", icon: "globe", name: t("App and connection", "Uygulama ve bağlantı"), body: App, keys: ["kickLinksHere"] },
];

function reset({ id, name, keys }: (typeof SECTIONS)[number]) {
  const pick = (from: typeof DEFAULTS) => Object.fromEntries(keys.map((k) => [k, from[k]]));
  const before = { prefs: pick(prefs.get()), picture: picture.get(), notifications: notifications.get() };
  prefs.set(pick(DEFAULTS));
  if (id === "player") picture.set(PICTURE_DEFAULTS);
  if (id === "app") notifications.set(NOTIFICATION_DEFAULTS);
  toast(t(`${name}: back to defaults`, `${name}: varsayılana döndü`), {
    label: t("Undo", "Geri al"),
    run: () => {
      prefs.set(before.prefs);
      if (id === "player") picture.set(before.picture);
      if (id === "app") notifications.set(before.notifications);
    },
  }, 8000);
}

function Settings({ tab, anchor }: { tab: SettingsTab; anchor: DOMRect }) {
  const nav = useRef<HTMLElement>(null);
  const [q, setQ] = useState("");
  const find = q.trim().toLocaleLowerCase(locale);
  const section = SECTIONS.find((s) => s.id === tab)!;
  useEffect(() => {
    const trigger = document.activeElement;
    const node = nav.current!;
    // The portal is hidden until Popover measures and positions it.
    const frame = requestAnimationFrame(() => node.querySelector<HTMLButtonElement>("[aria-current]")?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(frame);
      if (trigger instanceof HTMLElement && document.activeElement === document.body) trigger.focus({ preventScroll: true });
    };
  }, []);
  const go = (id: SettingsTab) => {
    setQ("");
    panels.set({ open: { type: "settings", tab: id, anchor } });
  };
  return (
    <Popover anchor={anchor} onClose={closePanel} className="settings" label={t("Settings", "Ayarlar")}>
      <nav className="set-nav" ref={nav} aria-label={t("Settings sections", "Ayar bölümleri")} onKeyDown={(e) => {
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        const buttons = [...nav.current!.querySelectorAll<HTMLButtonElement>("button")];
        const at = buttons.indexOf(e.target as HTMLButtonElement);
        e.preventDefault();
        buttons[(at + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length].focus();
      }}>
        <h2>{t("Settings", "Ayarlar")}</h2>
        <label className="tool-search">
          <Icon name="search" size={15} />
          <input value={q} placeholder={t("Find a setting", "Ayar bul")} spellCheck={false} onChange={(e) => setQ(e.target.value)} />
        </label>
        {SECTIONS.map((s) => (
          <button key={s.id} type="button" aria-current={!find && s.id === tab ? "page" : undefined} onClick={() => go(s.id)}>
            <Icon name={s.icon} size={17} />{s.name}
          </button>
        ))}
      </nav>
      <div className="set-main">
        <header className="panel-head">
          <h2>{find ? t("Results", "Sonuçlar") : section.name}</h2>
          {!find && <button type="button" className="link" onClick={() => reset(section)}>{t("Reset section", "Bölümü sıfırla")}</button>}
          <IconButton variant="glyph" icon="close" tip={t("Close settings", "Ayarları kapat")} tipKey="Esc" onClick={closePanel} />
        </header>
        <div className="set-body" key={find ? "find" : tab}>
          {find ? (
            <FieldSearch.Provider value={find}>
              {SECTIONS.map(({ id, body: Body }) => <Body key={id} />)}
              <p className="set-none">{t("No setting matches.", "Eşleşen ayar yok.")}</p>
            </FieldSearch.Provider>
          ) : <section.body />}
        </div>
      </div>
    </Popover>
  );
}

export function PanelHost() {
  const open = useStore(panels, (s) => s.open);
  if (!open) return null;
  if (open.type === "settings") return <Settings tab={open.tab} anchor={open.anchor} />;
  if (open.type === "moments") return <MomentsPanel anchor={open.anchor} />;
  if (open.type === "playerLook") return <PlayerLookPanel anchor={open.anchor} />;
  if (open.type === "player") return <PlayerPanel anchor={open.anchor} />;
  if (open.type === "grabs") return <Grabs anchor={open.anchor} />;
  return <UserCard key={open.username} {...open} />;
}
