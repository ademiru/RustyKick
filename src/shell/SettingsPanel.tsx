import { fmtClock } from "../lib/format";
import { useStore } from "../lib/store";
import { clearFinished, pauseGrab, reveal, stopGrab, useGrabs } from "../state/grabs";
import { hideCategory, hideChannel, library } from "../state/library";
import { picture, PICTURE_DEFAULTS } from "../state/player";
import { CHAT_DEFAULTS, prefs, VIEW_DEFAULTS, type Prefs } from "../state/prefs";
import { IconButton } from "../ui/common";
import { Field, Range, Segmented, Switch, WordList } from "../ui/form";
import { Icon } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { UserCard } from "../chat/UserCard";
import { FontPicker } from "./FontPicker";
import { closePanel, panels, type SettingsTab } from "./panels";

const TABS: readonly (readonly [SettingsTab, string])[] = [
  ["view", "Görünüm"],
  ["stream", "Yayın"],
  ["chat", "Sohbet"],
  ["filters", "Filtreler"],
];

const pct = (v: number) => `%${Math.round(v * 100)}`;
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

function ViewTab() {
  const p = useStore(prefs, (s) => s);
  return (
    <>
      <h3>Sinema ve tam ekran</h3>
      <Field label="Sohbetin yeri">
        <Segmented
          label="Sohbetin yeri"
          value={p.theaterChat}
          options={[
            ["side", "Videonun yanında"],
            ["overlay", "Videonun üstünde"],
          ]}
          onChange={(theaterChat) => prefs.set({ theaterChat, theaterChatOpen: true })}
        />
      </Field>
      {p.theaterChat === "overlay" && (
        <Field label="Sohbet zemini">
          <Range label="Sohbet zemini" value={p.overlayOpacity} min={0} max={1} step={0.05} format={pct} onChange={(v) => prefs.set({ overlayOpacity: v })} />
        </Field>
      )}
      <Toggle k="autoTheater" label="Yayınları sinema modunda aç" />
      <h3>Ekran</h3>
      <Field label="Sohbetin tarafı">
        <Segmented
          label="Sohbetin tarafı"
          value={p.chatSide}
          options={[
            ["left", "Sol"],
            ["right", "Sağ"],
          ]}
          onChange={(chatSide) => prefs.set({ chatSide })}
        />
      </Field>
      <Field label="Kanal sayfasında video">
        <Segmented
          label="Kanal sayfasında video"
          value={p.stageSize}
          options={[
            ["fit", "Ekrana sığsın"],
            ["wide", "Tam genişlik"],
          ]}
          onChange={(stageSize) => prefs.set({ stageSize })}
        />
      </Field>
      <Field label="Arayüz boyutu">
        <Segmented
          label="Arayüz boyutu"
          value={p.zoom}
          options={[
            [0, "Otomatik"],
            [0.9, "%90"],
            [1, "%100"],
            [1.15, "%115"],
            [1.3, "%130"],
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
      <h3>Oynatma</h3>
      <Field label="Canlı gecikmesi" hint="Takılma olursa Dengeli ya da Kararlı seç.">
        <Segmented
          label="Canlı gecikmesi"
          value={p.latency}
          options={[
            ["low", "En az"],
            ["balanced", "Dengeli"],
            ["stable", "Kararlı"],
          ]}
          onChange={(latency) => prefs.set({ latency })}
        />
      </Field>
      <Field label="Görüntü oranı">
        <Segmented
          label="Görüntü oranı"
          value={p.fit}
          options={[
            ["contain", "Sığdır"],
            ["cover", "Doldur"],
          ]}
          onChange={(fit) => prefs.set({ fit })}
        />
      </Field>
      <Toggle k="statsOpen" label="Yayın istatistikleri" hint="Gecikme, bit hızı ve atlanan kareleri videoda gösterir." />
      <h3>Görüntü</h3>
      {(
        [
          ["brightness", "Parlaklık"],
          ["contrast", "Kontrast"],
          ["saturation", "Doygunluk"],
        ] as const
      ).map(([k, label]) => (
        <Field key={k} label={label}>
          <Range label={label} value={pic[k]} min={0.5} max={1.5} step={0.05} format={pct} onChange={(v) => picture.set({ [k]: v })} />
        </Field>
      ))}
      <Field label="Yatay çevir">
        <Switch label="Yatay çevir" on={pic.flipX} onChange={(flipX) => picture.set({ flipX })} />
      </Field>
      <Field label="Dikey çevir">
        <Switch label="Dikey çevir" on={pic.flipY} onChange={(flipY) => picture.set({ flipY })} />
      </Field>
    </>
  );
}

function ChatTab() {
  const p = useStore(prefs, (s) => s);
  return (
    <>
      <h3>Yazı</h3>
      <FontPicker value={p.chatFontFamily} onChange={(chatFontFamily) => prefs.set({ chatFontFamily })} />
      <Field label="Yazı boyutu">
        <Range label="Yazı boyutu" value={p.chatFont} min={11} max={22} step={1} format={px} onChange={(chatFont) => prefs.set({ chatFont })} />
      </Field>
      <Field label="Emote boyutu">
        <Range label="Emote boyutu" value={p.chatEmote} min={18} max={56} step={2} format={px} onChange={(chatEmote) => prefs.set({ chatEmote })} />
      </Field>
      <Field label="Satır aralığı">
        <Segmented
          label="Satır aralığı"
          value={p.chatDensity}
          options={[
            ["tight", "Sıkı"],
            ["normal", "Normal"],
            ["airy", "Ferah"],
          ]}
          onChange={(chatDensity) => prefs.set({ chatDensity })}
        />
      </Field>
      <Field label="Genişlik" hint="Sohbetin kenarını sürükleyerek de ayarlanır.">
        <Range label="Genişlik" value={p.chatWidth || 320} min={260} max={640} step={10} format={px} onChange={(chatWidth) => prefs.set({ chatWidth })} />
      </Field>
      <h3>Mesajlar</h3>
      <Toggle k="chatSync" label="Sohbeti videoyla eşitle" hint="Mesajlar, görüntüde o ana gelindiğinde görünür." />
      <Toggle k="chatTimes" label="Saat" />
      <Toggle k="chatBadges" label="Rozetler" />
      <Toggle k="chatColors" label="Renkli kullanıcı adları" />
      <Toggle k="chatStripes" label="Satırları tonla ayır" />
      <Field label="Silinen mesajlar">
        <Segmented
          label="Silinen mesajlar"
          value={p.chatDeleted}
          options={[
            ["label", "“Silindi” yaz"],
            ["dim", "Soluk göster"],
            ["hide", "Gizle"],
          ]}
          onChange={(chatDeleted) => prefs.set({ chatDeleted })}
        />
      </Field>
      <Toggle k="chatNotices" label="Yasaklama ve mod bildirimleri" />
      <Toggle k="chatPinned" label="Sabitlenmiş mesaj" />
      <Toggle k="chatComposer" label="Mesaj yazma alanı" />
    </>
  );
}

function FiltersTab() {
  const p = useStore(prefs, (s) => s);
  const channels = useStore(library, (s) => s.hiddenChannels);
  const categories = useStore(library, (s) => s.hiddenCategories);
  return (
    <>
      <h3>Öne çıkar</h3>
      <Field label="Kelimeler" hint="Adın her zaman vurgulanır." stack>
        <WordList values={p.chatHighlights} placeholder="Kelime ekle" onChange={(chatHighlights) => prefs.set({ chatHighlights })} />
      </Field>
      <Field label="Arkadaşlar" stack>
        <WordList lower values={p.chatFriends} placeholder="Kullanıcı adı ekle" onChange={(chatFriends) => prefs.set({ chatFriends })} />
      </Field>
      <Toggle k="chatSound" label="Benden bahsedilince ses çal" />
      <h3>Gizle</h3>
      <Toggle k="chatHideBots" label="Bot mesajları" />
      <Toggle k="chatHideCommands" label="Komutlar" hint="“!” ile başlayan mesajlar." />
      <Field label="Kelimeler" stack>
        <WordList values={p.chatMutedWords} placeholder="Kelime ekle" onChange={(chatMutedWords) => prefs.set({ chatMutedWords })} />
      </Field>
      <Field label="Kullanıcılar" stack>
        <WordList lower values={p.chatMutedUsers} placeholder="Kullanıcı adı ekle" onChange={(chatMutedUsers) => prefs.set({ chatMutedUsers })} />
      </Field>
      {channels.length + categories.length > 0 && (
        <Field label="Gizlenen kanal ve kategoriler" stack>
          <div className="words">
            {channels.map((c) => (
              <span key={c.slug} className="word">
                {c.name}
                <button type="button" aria-label={`${c.name} kanalını göster`} onClick={() => hideChannel(c, false)}>
                  <Icon name="x" size={10} />
                </button>
              </span>
            ))}
            {categories.map((c) => (
              <span key={c.slug} className="word">
                {c.name}
                <button type="button" aria-label={`${c.name} kategorisini göster`} onClick={() => hideCategory(c, false)}>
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
const STREAM_KEYS = ["latency", "fit", "statsOpen"] as const;
const only = <T extends object, K extends keyof T>(o: T, keys: readonly K[]) =>
  Object.fromEntries(keys.map((k) => [k, o[k]])) as Pick<T, K>;
const without = <T extends object, K extends keyof T>(o: T, keys: readonly K[]) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !(keys as readonly string[]).includes(k))) as Omit<T, K>;

/** Word lists took effort to build, so resetting the filters tab keeps them. */
function reset(tab: SettingsTab) {
  if (tab === "view") prefs.set({ ...without(VIEW_DEFAULTS, STREAM_KEYS), chatSide: CHAT_DEFAULTS.chatSide });
  else if (tab === "stream") {
    prefs.set(only(VIEW_DEFAULTS, STREAM_KEYS));
    picture.set(PICTURE_DEFAULTS);
  } else if (tab === "chat") prefs.set(without(CHAT_DEFAULTS, [...FILTER_KEYS, "chatSide"]));
  else prefs.set(only(CHAT_DEFAULTS, ["chatSound", "chatHideBots", "chatHideCommands"]));
}

function Settings({ tab, anchor }: { tab: SettingsTab; anchor: DOMRect }) {
  return (
    <Popover anchor={anchor} onClose={closePanel} className="settings" label="Ayarlar">
      <header className="settings-head">
        <Segmented
          label="Ayar bölümü"
          value={tab}
          options={TABS}
          onChange={(t) => panels.set({ open: { type: "settings", tab: t, anchor } })}
        />
        <button type="button" className="link" onClick={() => reset(tab)}>
          Varsayılan
        </button>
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
  b >= 1e9 ? `${(b / 1e9).toFixed(2).replace(".", ",")} GB` : `${Math.round(b / 1e6)} MB`;

function Grabs({ anchor }: { anchor: DOMRect }) {
  const list = useGrabs();
  const finished = list.some((g) => g.state === "done" || g.state === "failed");
  return (
    <Popover anchor={anchor} onClose={closePanel} className="grabs" label="Kayıtlar ve indirmeler">
      <header className="settings-head">
        <span className="settings-title">Kayıtlar ve indirmeler</span>
        {finished && (
          <button type="button" className="link" onClick={clearFinished}>
            Bitenleri kaldır
          </button>
        )}
      </header>
      <div className="settings-body">
        {list.length === 0 && <p className="field-hint">Burada bir şey yok</p>}
        {list.map((g) => {
          const active = g.state === "running" || g.state === "paused";
          const status =
            g.state === "failed"
              ? "Kaydedilemedi"
              : `${g.state === "paused" ? "Duraklatıldı · " : ""}${fmtClock(g.seconds)}${g.total && active ? ` / ${fmtClock(g.total)}` : ""} · ${size(g.bytes)}`;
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
                    tip={g.state === "paused" ? "Sürdür" : "Duraklat"}
                    onClick={() => pauseGrab(g.id, g.state !== "paused")}
                  />
                  <IconButton variant="glyph" icon="stop" tip="Bitir" onClick={() => stopGrab(g.id)} />
                </>
              )}
              {g.state === "done" && g.path && (
                <IconButton variant="glyph" icon="folder" tip="Klasörde göster" onClick={() => reveal(g.path!)} />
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
