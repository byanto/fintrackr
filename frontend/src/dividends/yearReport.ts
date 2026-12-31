import Big from "big.js";
import { yearOf, type IsoDate } from "./isoDate";
import type { Dividend, DividendHistory, UnusableRow } from "./readDividends";

export interface CompanyTotal {
  ticker: string;
  total: Big;
  /** The rows behind the total, oldest first. */
  dividends: Dividend[];
  /** The payment date to sort by when a company paid more than once in the year. */
  latestPayment: IsoDate;
}

export interface CompanySort {
  by: "amount" | "paymentDate" | "name";
  direction: "asc" | "desc";
}

export interface YearReport {
  total: Big;
  /** Largest total first. */
  companies: CompanyTotal[];
  /** Dated after today, so not in the total. */
  future: Dividend[];
  /** Not in the total. A row without a readable date shows up in every year. */
  unusableRows: UnusableRow[];
}

/** Every year with a readable date, newest first. */
export function yearsOf(history: DividendHistory): number[] {
  const dates = [...history.dividends, ...history.unusableRows].flatMap(({ date }) => date ?? []);
  return [...new Set(dates.map(yearOf))].sort((a, b) => b - a);
}

/** Without a year, only the rows without a readable date are left to report. */
export function reportYear(
  history: DividendHistory,
  year: number | undefined,
  today: IsoDate,
): YearReport {
  const inYear = history.dividends
    .filter((dividend) => yearOf(dividend.date) === year)
    .sort((a, b) => a.date.localeCompare(b.date) || a.row - b.row);
  const due = inYear.filter((dividend) => dividend.date <= today);
  const unclear = findUnclear(due);
  const counted = due.filter(({ row }) => !unclear.some((other) => other.row === row));

  const companies = [...Map.groupBy(counted, (dividend) => dividend.ticker)].map(
    ([ticker, dividends]) => ({
      ticker,
      total: sum(dividends),
      dividends,
      latestPayment: dividends.reduce((latest, { date }) => (date > latest ? date : latest), ""),
    }),
  );

  return {
    total: sum(counted),
    companies: sortCompanies(companies, { by: "amount", direction: "desc" }),
    future: inYear.filter((dividend) => dividend.date > today),
    unusableRows: [
      ...history.unusableRows.filter(({ date }) => date === undefined || yearOf(date) === year),
      ...unclear,
    ].sort((a, b) => a.row - b.row),
  };
}

/** Companies with an equal amount or date are ordered by name, A to Z in both directions. */
export function sortCompanies(
  companies: readonly CompanyTotal[],
  { by, direction }: CompanySort,
): CompanyTotal[] {
  const byName = (a: CompanyTotal, b: CompanyTotal) => a.ticker.localeCompare(b.ticker);
  const ascending = {
    amount: (a: CompanyTotal, b: CompanyTotal) => a.total.cmp(b.total),
    paymentDate: (a: CompanyTotal, b: CompanyTotal) =>
      a.latestPayment.localeCompare(b.latestPayment),
    name: byName,
  }[by];
  const sign = direction === "asc" ? 1 : -1;
  return companies.toSorted((a, b) => sign * ascending(a, b) || byName(a, b));
}

/**
 * Rows with the same date and ticker. With equal amounts, one may have been typed twice. With
 * different amounts, one may be wrong. The workbook cannot tell whether every payment was received,
 * so none of these rows counts until the workbook is corrected.
 */
function findUnclear(dividends: readonly Dividend[]): UnusableRow[] {
  const groups = Map.groupBy(dividends, ({ date, ticker }) => `${date} ${ticker}`);
  return [...groups.values()]
    .filter((group) => group.length > 1)
    .flatMap((group) =>
      group.map((dividend) => {
        const others = group.filter((other) => other !== dividend);
        const equal = others.filter((other) => other.amount.eq(dividend.amount));
        const different = others.filter((other) => !other.amount.eq(dividend.amount));
        const reasons: string[] = [];
        if (equal.length > 0) {
          reasons.push(
            `Possible duplicate: same date, ticker and amount as row ${rowNumbers(equal)}.`,
          );
        }
        if (different.length > 0) {
          reasons.push(
            `Conflicting amounts: same date and ticker as row ${rowNumbers(different)}, but a different amount.`,
          );
        }
        reasons.push(
          "Keep only the correct row, or combine the rows if every payment was received.",
        );
        return { ...dividend, reasons };
      }),
    );
}

function rowNumbers(dividends: readonly Dividend[]): string {
  return dividends.map(({ row }) => row).join(" and ");
}

function sum(dividends: readonly Dividend[]): Big {
  return dividends.reduce((total, dividend) => total.plus(dividend.amount), new Big(0));
}
