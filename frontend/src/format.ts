import type Big from "big.js";
import type { IsoDate } from "./dividends/isoDate";

const rupiahFormat = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

const dateFormat = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const timeFormat = new Intl.DateTimeFormat("id-ID", { timeStyle: "medium" });

/** `1250000` as `Rp 1.250.000`. */
export function formatRupiah(amount: Big): string {
  // Intl formats a decimal string exactly. Converting to a number first could change its digits.
  return rupiahFormat.format(amount.toFixed() as `${number}`);
}

/** `2025-05-14` as `14 Mei 2025`. */
export function formatDate(date: IsoDate): string {
  return dateFormat.format(new Date(`${date}T00:00:00Z`));
}

/** A moment as `22.41.05`, on the clock of this computer. */
export function formatTime(moment: Date): string {
  return timeFormat.format(moment);
}
