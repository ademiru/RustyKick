import { t } from "../lib/i18n";
import type { Route } from "../state/router";
import type { IconName } from "../ui/Icon";

/** The icon and name of every page but a channel, which has its own. */
export function pageOf(route: Exclude<Route, { name: "channel" }>): [IconName, string] {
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
