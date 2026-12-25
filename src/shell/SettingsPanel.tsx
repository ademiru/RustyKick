import { useEffect, useRef, useState } from "react";
import { language, t, type Language } from "../lib/i18n";
import { save, load } from "../lib/storage";
import { toast } from "../state/toasts";
import { fmtClock } from "../lib/format";
import { useStore } from "../lib/store";
import { clearFinished, pauseGrab, reveal, stopGrab, useGrabs } from "../state/grabs";
import { copyText } from "../state/actions";
import { BOOKMARK } from "../state/kickLinks";
import { hideCategory, hideChannel, library } from "../state/library";
import { picture, PICTURE_DEFAULTS } from "../state/player";
import { CHAT_DEFAULTS, prefs, VIEW_DEFAULTS, type Prefs } from "../state/prefs";
import { IconButton } from "../ui/common";
import { Chips, Field, Range, Segmented, Switch, WordList } from "../ui/form";
import { Icon } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { roleLabel } from "../chat/Badges";
import { FRAMES } from "../chat/frames";
import { minutesText } from "../chat/modActions";
import { UserCard } from "../chat/UserCard";
import { FontPicker } from "./FontPicker";
import { NetworkSettings } from "./NetworkSettings";
import { NotificationSettings } from "./NotificationSettings";
import { notifications } from "../state/notifications";
import { closePanel, panels, type SettingsTab } from "./panels";

const TABS: readonly (readonly [SettingsTab, string])[] = [
  ["view", t("Appearance", "Görünüm")],
  ["stream", t("Stream", "Yayın")],
  ["chat", t("Chat", "Sohbet")],
  ["filters", t("Filters", "Filtreler")],
];

const pct = (v: number) => language === "tr" ? `%${Math.round(v * 100)}` : `${Math.round(v * 100)}%`;
const px = (v: number) => `${v} px`;

function Toggle({ k, label, hint }: { k: BoolKey; label: string; hint?: string }) {
  const on = useStore(prefs, (s) => s[k]);
  return (
    <Field label={label} hint={hint}>
      <Switch on={on} label={label} onChange={(v) => prefs.set({ [k]: v })} />
    </Field>
  );
}
type BoolKey = { [K in keyof Prefs]: Prefs[K] extends boolean ? K : never }[keyof Prefs];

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

function ViewTab() {
  const p = useStore(prefs, (s) => s);
  return (
    <>
      <LanguagePicker />
      <h3>{t("Theme", "Tema")}</h3>
      <div className="theme-picker" role="group" aria-label={t("Theme", "Tema")}>
        {(["kick", "oled", "rust"] as const).map((theme) => (
          <button key={theme} type="button" data-palette={theme} aria-pressed={p.theme === theme}
            onClick={() => prefs.set({ theme })}>
            <span className="theme-sample" aria-hidden="true" />
            {theme === "kick" ? "Kick" : theme === "oled" ? "OLED" : t("Rust", "Pas")}
            {p.theme === theme && <Icon name="check" size={14} />}
          </button>
        ))}
      </div>
      <h3>{t("Navigation", "Gezinme")}</h3>
      <Toggle k="livePreviews" label={t("Muted live previews", "Sessiz yayın önizlemeleri")}
        hint={t("Turn off to save data on Home and in the sidebar.", "Ana sayfa ve kenar çubuğunda veri tasarrufu için kapat.")} />
      <Toggle k="sidebarCompact" label={t("Compact sidebar", "Dar kenar çubuğu")} />
      {!p.sidebarCompact && (
        <Field label={t("Sidebar width", "Kenar çubuğu genişliği")}>
          <Range label={t("Sidebar width", "Kenar çubuğu genişliği")} value={p.sidebarWidth}
            min={196} max={340} step={1} format={px} onChange={(sidebarWidth) => prefs.set({ sidebarWidth })} />
        </Field>
      )}
      <h3>{t("Kick links", "Kick bağlantıları")}</h3>
      <Toggle k="kickLinksHere" label={t("Open in KickFlex", "KickFlex'te aç")}
        hint={t("Links in chat and About. Streamer mode always uses the browser.", "Sohbet ve Hakkında'daki bağlantılar. Yayıncı modu hep tarayıcıyı kullanır.")} />
      <Field label={t("Button for your browser", "Tarayıcın için düğme")}
        hint={t("Add a bookmark in your browser and paste this as its address. Click it on any Kick page to continue here.", "Tarayıcında yer imi ekle, adresine bunu yapıştır. Bir Kick sayfasındayken tıklayınca burada açılır.")}>
        <button type="button" className="btn btn-secondary" onClick={() => void copyText(BOOKMARK, t("Copied. Paste it as the bookmark's address.", "Kopyalandı. Yer iminin adresine yapıştır."))}>
          {t("Copy", "Kopyala")}
        </button>
      </Field>
      <h3>{t("Theater and full screen", "Sinema ve tam ekran")}</h3>
      <Field label={t("Chat position", "Sohbetin yeri")}>
        <Segmented
          label={t("Chat position", "Sohbetin yeri")}
          value={p.theaterChat}
          options={[
            ["side", t("Beside video", "Videonun yanında")],
            ["overlay", t("Over video", "Videonun üstünde")],
          ]}
          onChange={(theaterChat) => prefs.set({ theaterChat, theaterChatOpen: true })}
        />
      </Field>
      {p.theaterChat === "overlay" && (
        <Field label={t("Chat background", "Sohbet zemini")}>
          <Range label={t("Chat background", "Sohbet zemini")} value={p.overlayOpacity} min={0} max={1} step={0.05} format={pct} onChange={(v) => prefs.set({ overlayOpacity: v })} />
        </Field>
      )}
      <Toggle k="autoTheater" label={t("Open streams in theater mode", "Yayınları sinema modunda aç")} />
      <Toggle k="miniOnLeave" label={t("Mini player when leaving a channel", "Kanaldan ayrılınca mini oynatıcı")}
        hint={t("Turn off to stop playback when you leave.", "Kapalıysa sayfadan ayrıldığında oynatma durur.")} />
      {p.miniOnLeave && (
        <Field label={t("Mini player position", "Mini oynatıcının yeri")} hint={t("Without room there, it moves to the corner.", "Orada yer yoksa köşeye geçer.")} stack>
          <Segmented
            label={t("Mini player position", "Mini oynatıcının yeri")}
            value={p.miniDock}
            options={[
              ["chat", t("Above chat", "Sohbetin üstü")],
              ["sidebar", t("Under sidebar", "Kenar çubuğunun altı")],
              ["float", t("Floating", "Serbest")],
            ]}
            onChange={(miniDock) => prefs.set({ miniDock })}
          />
        </Field>
      )}
      <NotificationSettings />
      <h3>{t("Display", "Ekran")}</h3>
      <Field label={t("Chat side", "Sohbetin tarafı")}>
        <Segmented
          label={t("Chat side", "Sohbetin tarafı")}
          value={p.chatSide}
          options={[
            ["left", t("Left", "Sol")],
            ["right", t("Right", "Sağ")],
          ]}
          onChange={(chatSide) => prefs.set({ chatSide })}
        />
      </Field>
      <Field label={t("Channel video", "Kanal sayfasında video")}>
        <Segmented
          label={t("Channel video", "Kanal sayfasında video")}
          value={p.stageSize}
          options={[
            ["fit", t("Fit to window", "Ekrana sığsın")],
            ["wide", t("Full width", "Tam genişlik")],
          ]}
          onChange={(stageSize) => prefs.set({ stageSize })}
        />
      </Field>
      <Field label={t("Interface scale", "Arayüz boyutu")}>
        <Segmented
          label={t("Interface scale", "Arayüz boyutu")}
          value={p.zoom}
          options={[
            [0, t("Auto", "Otomatik")],
            [0.9, t("90%", "%90")],
            [1, t("100%", "%100")],
            [1.15, t("115%", "%115")],
            [1.3, t("130%", "%130")],
          ]}
          onChange={(zoom) => prefs.set({ zoom })}
        />
      </Field>
    </>
  );
}

function StreamTab() {
  const p = useStore(prefs, (s) => s);
  const pic = useStore(picture, (s) => s);
  return (
    <>
      <NetworkSettings />
      <h3>{t("Playback", "Oynatma")}</h3>
      <Field label={t("Live latency", "Canlı gecikmesi")} hint={t("Try Balanced or Stable if playback stutters.", "Takılma olursa Dengeli ya da Kararlı seç.")}>
        <Segmented
          label={t("Live latency", "Canlı gecikmesi")}
          value={p.latency}
          options={[
            ["low", t("Lowest", "En az")],
            ["balanced", t("Balanced", "Dengeli")],
            ["stable", t("Stable", "Kararlı")],
          ]}
          onChange={(latency) => prefs.set({ latency })}
        />
      </Field>
      <Field label={t("Video fit", "Görüntü oranı")}>
        <Segmented
          label={t("Video fit", "Görüntü oranı")}
          value={p.fit}
          options={[
            ["contain", t("Fit", "Sığdır")],
            ["cover", t("Fill", "Doldur")],
          ]}
          onChange={(fit) => prefs.set({ fit })}
        />
      </Field>
      <Toggle k="statsOpen" label={t("Stream stats", "Yayın istatistikleri")} hint={t("Show latency, bitrate and dropped frames over the video.", "Gecikme, bit hızı ve atlanan kareleri videoda gösterir.")} />
      <h3>{t("Picture", "Görüntü")}</h3>
      <Toggle k="ambientLight" label={t("Ambient light", "Ortam aydınlatması")}
        hint={t("Extend video colors softly around the player.", "Videonun renklerini oynatıcının çevresine hafifçe yansıt.")} />
      {(
        [
          ["brightness", t("Brightness", "Parlaklık")],
          ["contrast", t("Contrast", "Kontrast")],
          ["saturation", t("Saturation", "Doygunluk")],
        ] as const
      ).map(([k, label]) => (
        <Field key={k} label={label}>
          <Range label={label} value={pic[k]} min={0.5} max={1.5} step={0.05} format={pct} onChange={(v) => picture.set({ [k]: v })} />
        </Field>
      ))}
      <Field label={t("Flip horizontally", "Yatay çevir")}>
        <Switch label={t("Flip horizontally", "Yatay çevir")} on={pic.flipX} onChange={(flipX) => picture.set({ flipX })} />
      </Field>
      <Field label={t("Flip vertically", "Dikey çevir")}>
        <Switch label={t("Flip vertically", "Dikey çevir")} on={pic.flipY} onChange={(flipY) => picture.set({ flipY })} />
      </Field>
    </>
  );
}

function ChatTab() {
  const p = useStore(prefs, (s) => s);
  return (
    <>
      <h3>{t("Text", "Yazı")}</h3>
      <FontPicker value={p.chatFontFamily} onChange={(chatFontFamily) => prefs.set({ chatFontFamily })} />
      <Field label={t("Font size", "Yazı boyutu")}>
        <Range label={t("Font size", "Yazı boyutu")} value={p.chatFont} min={11} max={22} step={1} format={px} onChange={(chatFont) => prefs.set({ chatFont })} />
      </Field>
      <Field label={t("Emote size", "Emote boyutu")}>
        <Range label={t("Emote size", "Emote boyutu")} value={p.chatEmote} min={18} max={56} step={2} format={px} onChange={(chatEmote) => prefs.set({ chatEmote })} />
      </Field>
      <Field label={t("Line spacing", "Satır aralığı")}>
        <Segmented
          label={t("Line spacing", "Satır aralığı")}
          value={p.chatDensity}
          options={[
            ["tight", t("Compact", "Sıkı")],
            ["normal", "Normal"],
            ["airy", t("Spacious", "Ferah")],
          ]}
          onChange={(chatDensity) => prefs.set({ chatDensity })}
        />
      </Field>
      <Field label={t("Width", "Genişlik")} hint={t("You can also drag the edge of the chat panel.", "Sohbetin kenarını sürükleyerek de ayarlanır.")}>
        <Range label={t("Width", "Genişlik")} value={p.chatWidth || 320} min={260} max={640} step={10} format={px} onChange={(chatWidth) => prefs.set({ chatWidth })} />
      </Field>
      <h3>{t("Framed messages", "Çerçeveli mesajlar")}</h3>
      <Field label={t("Moderator messages", "Moderatör mesajları")} hint={t("A labelled frame, so they are never lost in a fast chat.", "Etiketli bir çerçeve; hızlı sohbette gözden kaçmaz.")}>
        <Switch label={t("Moderator messages", "Moderatör mesajları")} on={p.chatFrames.includes("moderator")}
          onChange={(on) => prefs.set({ chatFrames: on ? [...p.chatFrames, "moderator"] : p.chatFrames.filter((f) => f !== "moderator") })} />
      </Field>
      <Field label={t("Other badges", "Diğer rozetler")} hint={t("Off until you pick a badge.", "Rozet seçmedikçe kapalıdır.")} stack>
        <Chips label={t("Other badges", "Diğer rozetler")} values={p.chatFrames} options={FRAMES.filter((f) => f !== "moderator").map((f) => [f as string, roleLabel(f)] as const)}
          onChange={(chatFrames) => prefs.set({ chatFrames })} />
      </Field>
      <h3>{t("Streamer mode", "Yayıncı modu")}</h3>
      <Toggle k="streamerCards" label={t("Message cards", "Kutucuklu mesajlar")}
        hint={t("Separate messages and align names for reading at a distance. Regular chat stays unchanged.", "Uzaktan okumak için mesajları ayırır ve isimleri hizalar. Normal sohbet değişmez.")} />
      <Field label={t("Card text size", "Kutucuk yazı boyutu")}>
        <Range label={t("Card text size", "Kutucuk yazı boyutu")} value={p.streamerFont} min={14} max={30} step={1} format={px} onChange={(streamerFont) => prefs.set({ streamerFont })} />
      </Field>
      <h3>{t("Messages", "Mesajlar")}</h3>
      <Toggle k="chatSync" label={t("Sync chat to video", "Sohbeti videoyla eşitle")} hint={t("Show each message when playback reaches that moment.", "Mesajlar, görüntüde o ana gelindiğinde görünür.")} />
      <Toggle k="chatTimes" label={t("Timestamps", "Saat")} />
      <Toggle k="chatBadges" label={t("Badges", "Rozetler")} />
      {p.chatBadges && (
        <Field label={t("Badges per message", "Mesaj başına rozet")} hint={t("The rest wait behind “+2”; point at it to see them.", "Kalanı “+2” olarak görünür; üzerine gelince adları çıkar.")}>
          <Segmented label={t("Badges per message", "Mesaj başına rozet")} value={p.chatBadgeLimit}
            options={[[2, "2"], [3, "3"], [0, t("All", "Hepsi")]]} onChange={(chatBadgeLimit) => prefs.set({ chatBadgeLimit })} />
        </Field>
      )}
      <Toggle k="chatColors" label={t("Colored usernames", "Renkli kullanıcı adları")} />
      <Toggle k="chatStripes" label={t("Alternate row colors", "Satırları tonla ayır")} />
      <Field label={t("Deleted messages", "Silinen mesajlar")}>
        <Segmented
          label={t("Deleted messages", "Silinen mesajlar")}
          value={p.chatDeleted}
          options={[
            ["label", t("Show “Deleted”", "“Silindi” yaz")],
            ["dim", t("Dim", "Soluk göster")],
            ["hide", t("Hide", "Gizle")],
          ]}
          onChange={(chatDeleted) => prefs.set({ chatDeleted })}
        />
      </Field>
      <Toggle k="chatNotices" label={t("Ban and moderation notices", "Yasaklama ve mod bildirimleri")} />
      <Toggle k="chatActivity" label={t("Rewards, subs and raids", "Ödül, abonelik ve baskınlar")} hint={t("Also shows gifted subs and KICKs.", "Hediye abonelikleri ve KICKs'leri de gösterir.")} />
      <Toggle k="chatQuiet" label={t("Quiet chat", "Sade sohbet")} hint={t("Hide repeats by the same sender for 15 seconds and messages made up of 5 or more emotes. Keep mentions, replies and friends.", "Aynı kişinin 15 saniye içindeki tekrarlarını ve yalnızca 5 veya daha fazla emoteden oluşan mesajları gizler. Bahsetmeler, yanıtlar ve arkadaşlar kalır.")} />
      <Toggle k="chatPinned" label={t("Pinned message", "Sabitlenmiş mesaj")} />
      <Toggle k="chatGifters" label={t("Top sub gifters", "En çok abonelik hediye edenler")} />
      <Toggle k="chatComposer" label={t("Message box", "Mesaj yazma alanı")} />
      <h3>{t("Moderation", "Moderasyon")}</h3>
      <Field label={t("Quick buttons on messages", "Mesajlarda hızlı düğmeler")} hint={t("Delete, time out or ban with one click. Only in channels you moderate.", "Tek tıkla sil, sustur ya da yasakla. Yalnızca moderatör olduğun kanallarda görünür.")} stack>
        <Segmented label={t("Quick buttons on messages", "Mesajlarda hızlı düğmeler")} value={p.modButtons}
          options={[["hover", t("On hover", "Üzerine gelince")], ["always", t("Always", "Her zaman")], ["off", t("Off", "Kapalı")]]}
          onChange={(modButtons) => prefs.set({ modButtons })} />
      </Field>
      {p.modButtons !== "off" && (
        <Field label={t("Timeouts offered (up to 3)", "Susturma süreleri (en çok 3)")} stack>
          <Chips label={t("Timeouts offered", "Susturma süreleri")} values={p.modTimes} max={3}
            options={[1, 5, 10, 30, 60, 1440, 10080].map((m) => [m, minutesText(m)] as const)}
            onChange={(times) => prefs.set({ modTimes: times.sort((a, b) => a - b) })} />
        </Field>
      )}
    </>
  );
}

function FiltersTab() {
  const p = useStore(prefs, (s) => s);
  const channels = useStore(library, (s) => s.hiddenChannels);
  const categories = useStore(library, (s) => s.hiddenCategories);
  return (
    <>
      <h3>{t("Highlight", "Öne çıkar")}</h3>
      <Field label={t("Words", "Kelimeler")} hint={t("Your name is always highlighted.", "Adın her zaman vurgulanır.")} stack>
        <WordList values={p.chatHighlights} placeholder={t("Add a word", "Kelime ekle")} onChange={(chatHighlights) => prefs.set({ chatHighlights })} />
      </Field>
      <Field label={t("Friends", "Arkadaşlar")} stack>
        <WordList lower values={p.chatFriends} placeholder={t("Add a username", "Kullanıcı adı ekle")} onChange={(chatFriends) => prefs.set({ chatFriends })} />
      </Field>
      <Toggle k="chatSound" label={t("Play a sound when mentioned", "Benden bahsedilince ses çal")} />
      <h3>{t("Hide", "Gizle")}</h3>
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
            {channels.map((c) => (
              <span key={c.slug} className="word">
                {c.name}
                <button type="button" aria-label={t(`Show channel ${c.name}`, `${c.name} kanalını göster`)} onClick={() => hideChannel(c, false)}>
                  <Icon name="x" size={10} />
                </button>
              </span>
            ))}
            {categories.map((c) => (
              <span key={c.slug} className="word">
                {c.name}
                <button type="button" aria-label={t(`Show category ${c.name}`, `${c.name} kategorisini göster`)} onClick={() => hideCategory(c, false)}>
                  <Icon name="x" size={10} />
                </button>
              </span>
            ))}
          </div>
        </Field>
      )}
    </>
  );
}

const FILTER_KEYS = ["chatHighlights", "chatFriends", "chatSound", "chatHideBots", "chatHideCommands", "chatMutedWords", "chatMutedUsers"] as const;
const STREAM_KEYS = ["latency", "fit", "statsOpen", "ambientLight"] as const;
const only = <T extends object, K extends keyof T>(o: T, keys: readonly K[]) =>
  Object.fromEntries(keys.map((k) => [k, o[k]])) as Pick<T, K>;
const without = <T extends object, K extends keyof T>(o: T, keys: readonly K[]) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !(keys as readonly string[]).includes(k))) as Omit<T, K>;

/** Word lists took effort to build, so resetting the filters tab keeps them. */
function reset(tab: SettingsTab) {
  if (tab === "view") {
    prefs.set({ ...without(VIEW_DEFAULTS, STREAM_KEYS), chatSide: CHAT_DEFAULTS.chatSide });
    notifications.set({ quietEnabled: false, quietStart: "22:00", quietEnd: "08:00" });
  } else if (tab === "stream") {
    prefs.set(only(VIEW_DEFAULTS, STREAM_KEYS));
    picture.set(PICTURE_DEFAULTS);
  } else if (tab === "chat") prefs.set(without(CHAT_DEFAULTS, [...FILTER_KEYS, "chatSide"]));
  else prefs.set(only(CHAT_DEFAULTS, ["chatSound", "chatHideBots", "chatHideCommands"]));
}

function Settings({ tab, anchor }: { tab: SettingsTab; anchor: DOMRect }) {
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    const trigger = document.activeElement;
    const node = header.current!;
    // The portal is hidden until Popover measures and positions it.
    const frame = requestAnimationFrame(() => {
      node.querySelector<HTMLButtonElement>('[role="radio"][aria-checked="true"]')?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(frame);
      if (trigger instanceof HTMLElement && document.activeElement === document.body) trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <Popover anchor={anchor} onClose={closePanel} className="settings" label={t("Settings", "Ayarlar")}>
      <header className="settings-head" ref={header}>
        <div className="settings-bar">
          <h2>{t("Settings", "Ayarlar")}</h2>
          <button type="button" className="link" onClick={() => reset(tab)}>
            {t("Reset section", "Bölümü sıfırla")}
          </button>
          <IconButton variant="glyph" icon="close" tip={t("Close settings", "Ayarları kapat")} tipKey="Esc" onClick={closePanel} />
        </div>
        <Segmented
          label={t("Settings section", "Ayar bölümü")}
          value={tab}
          options={TABS}
          onChange={(t) => panels.set({ open: { type: "settings", tab: t, anchor } })}
        />
      </header>
      <div className="settings-body" key={tab}>
        {tab === "view" && <ViewTab />}
        {tab === "stream" && <StreamTab />}
        {tab === "chat" && <ChatTab />}
        {tab === "filters" && <FiltersTab />}
      </div>
    </Popover>
  );
}

const size = (b: number) =>
  b >= 1e9 ? `${(b / 1e9).toFixed(2).replace(".", t(".", ","))} GB` : `${Math.round(b / 1e6)} MB`;

function Grabs({ anchor }: { anchor: DOMRect }) {
  const list = useGrabs();
  const finished = list.some((g) => g.state === "done" || g.state === "failed");
  return (
    <Popover anchor={anchor} onClose={closePanel} className="grabs" label={t("Recordings and downloads", "Kayıtlar ve indirmeler")}>
      <header className="settings-head">
        <h2>{t("Recordings and downloads", "Kayıtlar ve indirmeler")}</h2>
        {finished && (
          <button type="button" className="link" onClick={clearFinished}>
            {t("Clear finished", "Bitenleri kaldır")}
          </button>
        )}
      </header>
      <div className="settings-body">
        {list.length === 0 && <p className="field-hint">{t("Nothing here yet", "Burada bir şey yok")}</p>}
        {list.map((g) => {
          const active = g.state === "running" || g.state === "paused";
          const status =
            g.state === "failed"
              ? t("Save failed", "Kaydedilemedi")
              : `${g.state === "paused" ? t("Paused · ", "Duraklatıldı · ") : ""}${fmtClock(g.seconds)}${g.total && active ? ` / ${fmtClock(g.total)}` : ""} · ${size(g.bytes)}`;
          return (
            <div key={g.id} className="grab">
              <div className="field-text">
                <span className="grab-title">{g.title || g.slug}</span>
                <span className="field-hint tnum">
                  {g.slug} · {status}
                </span>
                {active && g.total && <span className="grab-bar" style={{ ["--p" as string]: String(Math.min(1, g.seconds / g.total)) }} />}
              </div>
              {active && (
                <>
                  <IconButton
                    variant="glyph"
                    icon={g.state === "paused" ? "play" : "pause"}
                    tip={g.state === "paused" ? t("Resume", "Sürdür") : t("Pause", "Duraklat")}
                    onClick={() => pauseGrab(g.id, g.state !== "paused")}
                  />
                  <IconButton variant="glyph" icon="stop" tip={t("Stop", "Bitir")} onClick={() => stopGrab(g.id)} />
                </>
              )}
              {g.state === "done" && g.path && (
                <IconButton variant="glyph" icon="folder" tip={t("Show in folder", "Klasörde göster")} onClick={() => reveal(g.path!)} />
              )}
            </div>
          );
        })}
      </div>
    </Popover>
  );
}

export function PanelHost() {
  const open = useStore(panels, (s) => s.open);
  if (!open) return null;
  if (open.type === "settings") return <Settings tab={open.tab} anchor={open.anchor} />;
  if (open.type === "grabs") return <Grabs anchor={open.anchor} />;
  return <UserCard key={open.username} {...open} />;
}
