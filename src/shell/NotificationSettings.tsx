import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { notifications, notificationsQuiet } from "../state/notifications";
import { isClockTime } from "../state/quietHours";
import { toast } from "../state/toasts";
import { Field, Group, Switch } from "../ui/form";

function testNotification() {
  toast(notificationsQuiet()
    ? t("Test notification · Quiet hours are active", "Deneme bildirimi · Sessiz saatler etkin")
    : t("This is a test notification.", "Bu bir deneme bildirimidir."));
}

export function NotificationSettings() {
  const { quietEnabled, quietStart, quietEnd } = useStore(notifications, (s) => s);
  const label = t("Quiet hours", "Sessiz saatler");
  return (
    <Group title={t("Notifications", "Bildirimler")}>
      <Field label={label} hint={t("Mute live alerts and mention sounds.", "Yayın bildirimlerini ve bahsetme seslerini sustur.")}>
        <Switch label={label} on={quietEnabled} onChange={(quietEnabled) => notifications.set({ quietEnabled })} />
      </Field>
      {quietEnabled && (
        <Field label={t("Local time", "Yerel saat")} hint={quietStart === quietEnd ? t("Muted all day", "Tüm gün sessiz") : undefined}>
          <input className="btn btn-secondary tnum" type="time" aria-label={t("Quiet hours start", "Sessiz saatlerin başlangıcı")}
            value={quietStart} onChange={({ target }) => {
              if (isClockTime(target.value)) notifications.set({ quietStart: target.value });
            }} />
          <span aria-hidden="true"> – </span>
          <input className="btn btn-secondary tnum" type="time" aria-label={t("Quiet hours end", "Sessiz saatlerin bitişi")}
            value={quietEnd} onChange={({ target }) => {
              if (isClockTime(target.value)) notifications.set({ quietEnd: target.value });
            }} />
        </Field>
      )}
      <Field label={t("Test notification", "Deneme bildirimi")}>
        <button type="button" className="btn btn-secondary" onClick={testNotification}>{t("Show", "Göster")}</button>
      </Field>
    </Group>
  );
}
