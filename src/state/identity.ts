import { api, toApiError, type ApiError } from "../api/commands";
import { createLooks } from "./identityLooks";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { toast } from "./toasts";

const REASON: Partial<Record<ApiError["kind"], string>> = {
  rateLimited: t("Kick is limiting changes. Try again in a minute.", "Kick değişiklikleri sınırlıyor. Bir dakika sonra tekrar dene."),
  network: t("The connection dropped. Open this again to see what Kick has.", "Bağlantı koptu. Kick'te ne kaldığını görmek için paneli yeniden aç."),
};

const looks = createLooks({
  read: api.chatIdentity,
  write: api.setChatIdentity,
  refused: (error) => toast(REASON[toApiError(error).kind] ?? t("Kick didn't save this. Your look went back to what it was.", "Kick bunu kaydetmedi. Görünümün eski hâline döndü.")),
});

export const { open: openLook, setColor, toggleBadge, PER_SECTION } = looks;
export const useLook = (channelId: number, userId: number) => useStore(looks.store, (s) => s.map[`${userId}:${channelId}`]);
