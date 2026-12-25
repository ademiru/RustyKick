import { version } from "../../package.json";
import { t } from "../lib/i18n";
import { isStr, load, save } from "../lib/storage";
import { createStore } from "../lib/store";
import { unseenNotes } from "../lib/unseenNotes";
import type { IconName } from "../ui/Icon";

export type Notes = { version: string; items: { icon: IconName; title: string; text: string }[] };

/** Newest first. Every release adds its own on top; without them nothing is announced. */
const NOTES: Notes[] = [
  {
    version: "0.2.1",
    items: [
      { icon: "star", title: t("A new logo", "Yeni logo"),
        text: t("KickFlex has its own pixel mark now, on the taskbar and in the setup. The name at the top is drawn the same way: the second K reaches out and becomes the F.", "KickFlex'in artık kendi piksel logosu var; görev çubuğunda ve kurulumda onu görürsün. Üstteki yazı da aynı dille çizildi: ikinci K kolunu uzatıp F'ye dönüşüyor.") },
      { icon: "chat", title: t("New messages stays on top", "Yeni mesajlar düğmesi hep üstte"),
        text: t("While you read back in chat, the message under the pointer covered the button. It no longer does.", "Sohbette geriye bakarken fareyle üstüne geldiğin mesaj bu düğmeyi örtüyordu. Artık örtmüyor.") },
    ],
  },
  {
    version: "0.2.0",
    items: [
      { icon: "podcast", title: t("Podcast mode", "Podcast modu"),
        text: t("Press A or the headphones: the picture goes and a small card you can drag anywhere plays the sound, using about 97% less data than 1080p. It can also leave the app and float over your desktop.", "A tuşuna veya kulaklığa bas: görüntü gider, sesi istediğin yere sürükleyebildiğin küçük bir kart çalar. 1080p'ye göre yaklaşık %97 daha az internet kullanır. İstersen uygulamadan çıkıp masaüstünde yüzer.") },
      { icon: "star", title: t("Highlights", "Öne çıkan anlar"),
        text: t("When chat suddenly speeds up, the moment is kept behind the star on the player. Click it to watch it again.", "Sohbet birden hızlanınca o an oynatıcıdaki yıldızın altında saklanır. Tıklayıp yeniden izle.") },
      { icon: "check", title: t("Lighter on your computer", "Bilgisayarını daha az yorar"),
        text: t("Small animations kept the whole page redrawing. Watching now takes clearly less of the processor.", "Küçük animasyonlar bütün sayfayı durmadan yeniden çizdiriyordu. İzlerken işlemci artık belirgin biçimde daha az çalışıyor.") },
      { icon: "eye", title: t("No more brightness jumps", "Parlaklık artık zıplamıyor"),
        text: t("On HDR screens the picture changed brightness whenever the controls appeared. It stays the same now.", "HDR ekranlarda denetimler belirince görüntünün parlaklığı değişiyordu. Artık sabit kalıyor.") },
      { icon: "user", title: t("Straight to the channel", "Tek tıkla kanala"),
        text: t("Click a streamer's name or picture in theater, chat, podcast or multi-view to open their channel.", "Sinemada, sohbette, podcast'te veya çoklu izlemede yayıncının adına ya da resmine tıklayınca kanalı açılır.") },
    ],
  },
  {
    version: "0.1.20",
    items: [
      { icon: "play", title: t("A new player", "Yeni oynatıcı"),
        text: t("Controls float in separate pieces of glass with play in the middle. A click pauses at once, and a paused picture stays clear.", "Denetimler ayrı cam adacıklarda, oynat düğmesi ortada. Tıklayınca video hemen durur, durdurduğun kare açık kalır.") },
      { icon: "sliders", title: t("Make it yours", "Kendine göre ayarla"),
        text: t("The button at the end of the timeline changes its place and color, the size of the buttons, which of them show, and the glass. The arrow beside it hides the timeline.", "Zaman çizgisinin ucundaki düğmeyle çizginin yerini ve rengini, düğmelerin boyunu, hangilerinin görüneceğini ve camı değiştir. Yanındaki ok çizgiyi gizler.") },
      { icon: "stats", title: t("Chat pulse", "Sohbet nabzı"),
        text: t("Turn it on in the same panel: a wave rises on the live timeline where chat got busy. Click it to go back.", "Aynı panelden aç: sohbet hareketlenince canlı çizgide bir dalga yükselir. Tıklayıp o ana dön.") },
      { icon: "clock", title: t("Sleep timer", "Uyku zamanlayıcısı"),
        text: t("The gear on the player can pause it after 15 minutes to 2 hours.", "Oynatıcıdaki dişliden 15 dakika ile 2 saat arasında seç, süre dolunca video durur.") },
      { icon: "sidebar", title: t("A tidier sidebar", "Derli toplu sol panel"),
        text: t("Everything lines up, every group folds, and previews no longer close before they load.", "Her şey aynı hizada, bütün gruplar katlanıyor. Önizlemeler artık yüklenmeden kapanmıyor.") },
      { icon: "settings", title: t("New settings, search and profile card", "Yeni ayarlar, arama ve profil kartı"),
        text: t("Settings can be searched and reset by section. Menus stay open until you close them.", "Ayarlarda arama yapabilir, bölümleri tek tek sıfırlayabilirsin. Menüler sen kapatana kadar açık kalır.") },
    ],
  },
];

export const appVersion = version;
export const whatsNew = createStore({ open: unseenNotes(NOTES, version, load("seenVersion", "", isStr)) });

export const showWhatsNew = () => whatsNew.set({ open: NOTES.slice(0, 1) });
export function closeWhatsNew() {
  save("seenVersion", version);
  whatsNew.set({ open: [] });
}
