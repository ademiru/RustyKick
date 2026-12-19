import { locale, t } from "../lib/i18n";

const decimal = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const rate = new Intl.NumberFormat(locale);
const percent = new Intl.NumberFormat(locale, { style: "percent" });

export const fmtVolume = percent.format;
export const fmtSpeed = (speed: number) => `${rate.format(speed)}×`;
export const fmtSeconds = (seconds: number) => `${decimal.format(seconds)} ${t("s", "sn")}`;
export const fmtBitrate = (bitsPerSecond: number) => `${decimal.format(bitsPerSecond / 1e6)} ${t("Mbit/s", "Mbit/sn")}`;
