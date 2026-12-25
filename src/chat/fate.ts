import { t } from "../lib/i18n";
import type { Fate } from "../state/outbox";

/** The rules Kick's moderation names; its feed also spells some as `is_spam-TRUE`. */
const RULES: Record<string, string> = {
  bullying: t("bullying", "zorbalık"),
  drugs: t("drugs", "uyuşturucu"),
  gibberish: t("gibberish", "anlamsız metin"),
  hate: t("hate", "nefret söylemi"),
  self_harm: t("self-harm", "kendine zarar verme"),
  sexual: t("sexual content", "cinsel içerik"),
  spam: t("spam", "spam"),
  violence: t("violence", "şiddet"),
  weapons: t("weapons", "silah"),
};

export function ruleText(rule: string) {
  const name = rule.toLowerCase().replace(/^is_/, "").replace(/-true$/, "");
  return RULES[name] ?? name.replace(/_/g, " ");
}

export function fateText({ by, rules }: Fate): string {
  const broke = rules.length ? ` · ${t("Rule", "Kural")}: ${[...new Set(rules.map(ruleText))].join(", ")}` : "";
  switch (by) {
    case "withheld": return t("Kick's moderation blocked this. No one else saw it.", "Kick'in moderasyonu engelledi. Senden başka kimse görmedi.") + broke;
    case "automatic": return t("Deleted by Kick's automatic moderation", "Kick'in otomatik moderasyonu sildi") + broke;
    case "person": return t("Deleted by a moderator or bot", "Bir moderatör veya bot sildi") + broke;
    case "you": return t("You deleted this", "Bu mesajı sen sildin");
    case "missing": return t("Kick accepted this but didn't show it in chat. It gave no reason.", "Kick mesajı aldı ama sohbette göstermedi. Neden bildirmedi.");
    case "unconfirmed": return t("Not seen in chat. Kick didn't confirm whether it was posted.", "Sohbette görünmedi. Kick yayınlanıp yayınlanmadığını doğrulamadı.");
  }
}
