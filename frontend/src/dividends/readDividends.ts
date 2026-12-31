import Big from "big.js";
import { usesOwnColumn } from "../workbook/formulaReferences";
import type { Cell, Row, Workbook } from "../workbook/readWorkbook";
import { isoDateFromSerial, type IsoDate } from "./isoDate";

/** One row of the dividend list with a usable date, amount and ticker. */
export interface Dividend {
  row: number;
  date: IsoDate;
  /** Whole rupiah. */
  amount: Big;
  ticker: string;
}

/** A filled row that cannot be counted. It keeps whatever could be read. */
export interface UnusableRow {
  row: number;
  date: IsoDate | undefined;
  amount: Big | undefined;
  ticker: string | undefined;
  reasons: string[];
}

export interface DividendHistory {
  dividends: Dividend[];
  unusableRows: UnusableRow[];
}

/** The workbook can be read, but not as a dividend list this app knows. */
export class UnsupportedLayoutError extends Error {}

/**
 * The one supported layout: the dated dividend list in the Summary sheet. The columns are fixed
 * because the same sheet also holds an older cash section with dates and amounts of its own. The
 * list is the unbroken block of rows below its headings. What follows an empty row or another
 * heading may belong to something else, so it is shown for review and never counted.
 */
export const LAYOUT = {
  sheet: "Summary",
  date: { column: "F", heading: "Date" },
  amount: { column: "G", heading: "Nominal" },
  ticker: { column: "H", heading: "Ticker" },
} as const;

/**
 * An IDX code, four letters for a stock or an ETF. It is checked by its form and not against the
 * Index sheet, which no longer has the companies that were sold.
 */
const TICKER = /^[A-Z]{4}$/i;

const FIELDS = [LAYOUT.date, LAYOUT.amount, LAYOUT.ticker];

export function readDividends(workbook: Workbook): DividendHistory {
  const rows = workbook.readSheet(LAYOUT.sheet);
  if (rows === undefined) {
    throw new UnsupportedLayoutError(
      `This workbook has no sheet named ${LAYOUT.sheet}. Its sheets are: ${workbook.sheetNames.join(", ")}.`,
    );
  }

  const history: DividendHistory = { dividends: [], unusableRows: [] };
  const heading = findHeading(rows);
  const tickers = new Set<string>();
  let previous: number | undefined;
  let endReason: string | undefined;
  for (const row of rows) {
    if (row.number <= heading.number || filledCells(row).length === 0) continue;
    const entry = readEntry(row, workbook.countsFrom1904);

    if (endReason === undefined) {
      if (previous !== undefined && row.number > previous + 1) {
        endReason = `Below the end of the dividend list, because row ${previous + 1} is empty. If this is a dividend, move it up into the list.`;
      } else if (startsAnotherSection(row, tickers)) {
        endReason = `Below the end of the dividend list, because row ${row.number} starts another section. If row ${row.number} is meant to be a dividend, correct it.`;
      }
    }
    previous = row.number;

    if (endReason !== undefined) {
      // A title or a heading is no failed dividend, so there is nothing more to say about it.
      const reasons = !hasOnlyTexts(row) && "reasons" in entry ? entry.reasons : [];
      history.unusableRows.push({ ...entry, reasons: [endReason, ...reasons] });
      continue;
    }
    if (entry.ticker !== undefined) tickers.add(entry.ticker);
    if ("reasons" in entry) history.unusableRows.push(entry);
    else history.dividends.push(entry);
  }
  return history;
}

function filledCells(row: Row): Cell[] {
  return FIELDS.flatMap(({ column }) => row.cells.get(column) ?? []);
}

function hasOnlyTexts(row: Row): boolean {
  return filledCells(row).every((cell) => cell.kind === "text");
}

/**
 * Titles and headings are texts, and so is an entry typed in a way the spreadsheet did not
 * understand. A row of texts is taken for an entry only if it has a typed date and a typed amount,
 * or if its ticker was in the list before and the rest does not read like a heading. Anything else
 * ends the list: leaving out dividends is visible, counting interest as dividends is not.
 */
function startsAnotherSection(row: Row, tickersAbove: ReadonlySet<string>): boolean {
  if (!hasOnlyTexts(row)) return false;
  const textAt = ({ column }: { column: string }) => {
    const cell = row.cells.get(column);
    return cell?.kind === "text" ? cell.text : "";
  };
  const amount = textAt(LAYOUT.amount);
  const ticker = textAt(LAYOUT.ticker);

  const hasTypedDate = /\d\D+\d/.test(textAt(LAYOUT.date));
  if (hasTypedDate && /\d/.test(amount)) return false;

  // A capitalised word such as "Bank" is a heading, even if BANK is a ticker above.
  const isCode = ticker === ticker.toUpperCase() || ticker === ticker.toLowerCase();
  const isKnownTicker = isCode && tickersAbove.has(ticker.toUpperCase());
  // Words where the amount belongs are a heading too, unless the row has a date. A year does not
  // make them an amount, as in "Total 2025".
  const hasAmountHeading =
    amount !== "" && !hasTypedDate && !/\d/.test(amount.replaceAll(/\b(19|20)\d\d\b/g, ""));
  return !isKnownTicker || hasAmountHeading;
}

function findHeading(rows: readonly Row[]): Row {
  const headings = rows.filter((row) =>
    FIELDS.every(({ column, heading }) => {
      const cell = row.cells.get(column);
      return cell?.kind === "text" && cell.text.toLowerCase() === heading.toLowerCase();
    }),
  );
  const [heading, second] = headings;
  if (heading === undefined) {
    throw new UnsupportedLayoutError(
      `No dividend list found in ${LAYOUT.sheet}. One row needs the headings ${FIELDS.map(({ column, heading }) => `${heading} in column ${column}`).join(", ")}.`,
    );
  }
  if (second !== undefined) {
    throw new UnsupportedLayoutError(
      `${LAYOUT.sheet} has more than one dividend list. The headings are in rows ${headings.map((row) => row.number).join(" and ")}, so it is unclear which list to use.`,
    );
  }
  return heading;
}

function readEntry(row: Row, countsFrom1904: boolean): Dividend | UnusableRow {
  const reasons: string[] = [];

  /** Reads one cell. `note` adds a problem with it to the reasons. */
  function read<T>(
    { column, heading }: { column: string; heading: string },
    convert: (cell: Cell, note: (problem: string) => undefined) => T | undefined,
  ): T | undefined {
    const note = (problem: string) => {
      reasons.push(`${heading} (${column}${row.number}) ${problem}.`);
      return undefined;
    };
    const cell = row.cells.get(column);
    if (cell === undefined) return note("is empty");
    if (cell.kind === "unusable") return note(cell.problem);
    return convert(cell, note);
  }

  // The heading says that this column holds dates, so a date format is not required here.
  const date = read(LAYOUT.date, (cell, note) => {
    const value = cell.kind === "number" ? isoDateFromSerial(cell.raw, countsFrom1904) : undefined;
    return value ?? note("is not a date");
  });
  const amount = read(LAYOUT.amount, (cell, note) => {
    if (cell.kind === "number" && cell.isDate) {
      return note("is formatted as a date or time, not as an amount");
    }
    const value = cell.kind === "number" ? wholeRupiah(cell.raw) : undefined;
    if (cell.kind === "number" && isSubtotal(cell.formula)) {
      note("is calculated from other rows of the list, so it looks like a subtotal");
    }
    return value ?? note("is not at least Rp 1");
  });
  const ticker = read(LAYOUT.ticker, (cell, note) =>
    cell.kind === "text" && TICKER.test(cell.text)
      ? cell.text.toUpperCase()
      : note("is not a ticker of four letters"),
  );

  if (date === undefined || amount === undefined || ticker === undefined || reasons.length > 0) {
    return { row: row.number, date, amount, ticker, reasons };
  }
  return { row: row.number, date, amount, ticker };
}

function isSubtotal(formula: string | undefined): boolean {
  return formula !== undefined && usesOwnColumn(formula, LAYOUT.sheet, LAYOUT.amount.column);
}

/**
 * Rounds a cell to whole rupiah, half to even, as the backend's Money does (ADR-007). A spreadsheet
 * calculates with about 15 digits and may save 2.5 as 2.4999999999999996. The digits after the
 * 15th are dropped first, so they never decide which way a half is rounded.
 */
function wholeRupiah(raw: string): Big | undefined {
  const amount = new Big(raw).prec(15).round(0, Big.roundHalfEven);
  return amount.gt(0) ? amount : undefined;
}
