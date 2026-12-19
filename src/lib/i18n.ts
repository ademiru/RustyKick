import { load } from "./storage";

export type Language = "en" | "tr";
export const language = load<Language>("language", "en", (value): value is Language => value === "en" || value === "tr");
export const locale = language === "tr" ? "tr-TR" : "en-US";

/** Locale is selected before modules create their static menus and formatters. */
export function t(en: string, tr: string): string {
  return language === "tr" ? tr : en;
}
