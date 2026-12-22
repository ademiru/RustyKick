import type { ReactNode } from "react";
import type { Activity } from "../api/types";
import { fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import type { IconName } from "../ui/Icon";

type Kind = Exclude<Activity["kind"], "reward">;

export const ACTIVITY_ICON: Record<Kind, IconName> = {
  follow: "heartFill", sub: "star", resub: "star", gift: "gift", kicks: "kick", raid: "users",
};

/** The sentence after the name. */
export function activityText(a: Activity): ReactNode {
  const n = fmtInt(a.amount ?? 0);
  switch (a.kind) {
    case "follow": return t("followed the channel", "takip etti");
    case "sub": return t("subscribed to the channel", "kanala abone oldu");
    case "resub": return t(`resubscribed · ${n} months`, `aboneliğini yeniledi · ${n} ay`);
    case "gift": return a.names.length === 1 && a.amount === 1
      ? <>{t("gifted a sub to ", "abonelik hediye etti: ")}<b>{a.names[0]}</b></>
      : t(`gifted ${n} subs`, `${n} abonelik hediye etti`);
    case "kicks": return <>{t(`sent ${n} KICKs`, `${n} KICKs gönderdi`)}{a.title && <> · <b>{a.title}</b></>}</>;
    case "raid": return a.amount ? t(`is raiding with ${n} viewers`, `${n} izleyiciyle baskın yaptı`) : t("is raiding the channel", "kanala baskın yaptı");
  }
}

export const someone = t("Someone", "Adını gizleyen biri");
export const withoutEmoteCodes = (text: string) => text.replace(/\[emote:\d+:([^\]]*)\]/g, "$1");
