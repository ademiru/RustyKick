import { locale, t } from "./i18n";

const intFmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" });
const dateShortFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
const rel = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

/** `9.222` */
export function fmtInt(n: number): string {
  return intFmt.format(n);
}

/** `950`, `9,2 B`, `468,9 B`, `1,2 Mn`: compact form for followers and view counts. */
export function fmtCompact(n: number): string {
  if (n < 1_000) return intFmt.format(n);
  if (n < 999_950) return `${oneDecimal.format(n / 1_000)}${t("K", " B")}`;
  return `${oneDecimal.format(n / 1_000_000)}${t("M", " Mn")}`;
}

/** Uptime / long durations: `6 sa 10 dk`, `42 dk`, `2 gün 3 sa`. */
export function fmtSpan(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60_000));
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return h ? t(`${d}d ${h}h`, `${d} gün ${h} sa`) : t(`${d}d`, `${d} gün`);
  if (h > 0) return m ? t(`${h}h ${m}m`, `${h} sa ${m} dk`) : t(`${h}h`, `${h} sa`);
  return t(`${m}m`, `${m} dk`);
}

export function uptime(startedAt: string, now = Date.now()): string {
  return fmtSpan(now - Date.parse(startedAt));
}

/** Media clock: `1:25`, `1:25:03`. */
export function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const ss = String(sec).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function fmtDate(iso: string): string {
  const d = new Date(iso);
  return d.getFullYear() === new Date().getFullYear() ? dateShortFmt.format(d) : dateFmt.format(d);
}

/** `şimdi`, `5 dk önce`, `dün`, `3 gün önce`, falling back to a date. */
export function fmtAgo(iso: string | number, now = Date.now()): string {
  const timestamp = typeof iso === "number" ? iso : Date.parse(iso);
  const sec = Math.round((timestamp - now) / 1000);
  const abs = Math.abs(sec);
  if (abs < 45) return t("now", "şimdi");
  if (abs < 3600) return rel.format(Math.round(sec / 60), "minute");
  if (abs < 86_400) return rel.format(Math.round(sec / 3600), "hour");
  if (abs < 86_400 * 30) return rel.format(Math.round(sec / 86_400), "day");
  return dateFmt.format(new Date(timestamp));
}

export const LANGUAGES: Record<string, string> = {
  tr: "Türkçe",
  en: "English",
  es: "Español",
  ar: "العربية",
  de: "Deutsch",
  fr: "Français",
  pt: "Português",
  ru: "Русский",
  it: "Italiano",
  pl: "Polski",
  ja: "日本語",
  hi: "हिन्दी",
};
