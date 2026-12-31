import Big from "big.js";

/** A calendar day such as `2025-12-31`. It has no time and no time zone, and sorts as text. */
export type IsoDate = string;

const MS_PER_DAY = 86_400_000;

/**
 * A spreadsheet stores a date as a count of days. The conversion stays in UTC, so 31 December never
 * becomes 1 January of another year because of the time zone. The time of day is cut off from the
 * decimal digits, since a JavaScript number would round 46022.999999999999 up to the next day.
 * Returns undefined for a number that cannot be the date of a dividend, such as a bare year.
 */
export function isoDateFromSerial(raw: string, countsFrom1904: boolean): IsoDate | undefined {
  const dayZero = countsFrom1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const days = Number(new Big(raw).round(0, Big.roundDown).toFixed());
  const date = new Date(dayZero + days * MS_PER_DAY);
  const year = date.getUTCFullYear();
  // A number too large for a date gives NaN here, which fails this check too.
  if (!(year >= 1990 && year < 2100)) return undefined;
  return date.toISOString().slice(0, 10);
}

/** The day of a moment on the calendar of this computer. */
export function calendarDay(now: Date): IsoDate {
  const twoDigits = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${twoDigits(now.getMonth() + 1)}-${twoDigits(now.getDate())}`;
}

export function yearOf(date: IsoDate): number {
  return Number(date.slice(0, 4));
}
