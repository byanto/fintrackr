import { describe, expect, it } from "vitest";
import { inventedWorkbook } from "../test/inventedWorkbook.ts";
import { workbookFile, type SheetCells } from "../test/workbookFile.ts";
import { readWorkbook, UnreadableWorkbookError } from "../workbook/readWorkbook";
import { readDividends, UnsupportedLayoutError } from "./readDividends";

const HEADINGS: SheetCells = { F4: "Date", G4: "Nominal", H4: "Ticker" };

function readSummary(cells: SheetCells) {
  return readDividends(readWorkbook(workbookFile({ Summary: cells })));
}

/** Reads a list whose only row, row 5, has the given cells. */
function readRow(cells: SheetCells) {
  return readSummary({ ...HEADINGS, ...cells });
}

describe("the dividend list", () => {
  it("is read from columns F to H, without the old cash section", () => {
    const { dividends } = readDividends(readWorkbook(inventedWorkbook()));

    expect(dividends.map((d) => [d.row, d.date, d.ticker, d.amount.toFixed()])).toEqual([
      [5, "2024-05-17", "KOPX", "400000"],
      [6, "2024-12-31", "TEHX", "185500"],
      [7, "2025-01-01", "TEHX", "210000"],
      [8, "2025-05-14", "KOPX", "421562"],
      [9, "2025-06-20", "PADX", "96750"],
      [10, "2025-11-21", "KOPX", "312500"],
      [13, "2026-05-15", "KOPX", "437500"],
      [14, "2099-05-14", "KOPX", "450000"],
      [15, "2026-06-10", "TEHX", "120000"],
      [16, "2026-06-10", "TEHX", "120000"],
      [17, "2024-08-09", "PADX", "90000"],
      [18, "2024-08-09", "PADX", "95000"],
    ]);
  });

  it.each([
    ["13080.000000000002", "13080"],
    ["63188.999999999993", "63189"],
    ["1477.65", "1478"],
    ["1477.5", "1478"],
    ["1478.5", "1478"],
    // Stored a little below 1477.5 by a formula, but still a half.
    ["1477.4999999999998", "1478"],
  ])("rounds %s to %s rupiah, half to even", (number, rupiah) => {
    const { dividends } = readRow({ F5: { date: "2025-05-14" }, G5: { number }, H5: "KOPX" });

    expect(dividends[0]?.amount.toFixed()).toBe(rupiah);
  });

  it.each(["46022", "46022.5", "46022.999999999999"])(
    "reads the date %s as 31 December, whatever its time of day",
    (number) => {
      const { dividends } = readRow({ F5: { number }, G5: 1000, H5: "KOPX" });

      expect(dividends[0]?.date).toBe("2025-12-31");
    },
  );
});

it("accepts numbers with a leading plus and leaves the other rows alone", () => {
  const { dividends } = readSummary({
    ...HEADINGS,
    F5: { number: "+46022" },
    G5: { number: "+100" },
    H5: "KOPX",
    F6: { date: "2025-06-30" },
    G6: { number: "+1.5E+2" },
    H6: "TEHX",
  });

  expect(dividends.map((d) => [d.date, d.amount.toFixed()])).toEqual([
    ["2025-12-31", "100"],
    ["2025-06-30", "150"],
  ]);
});

describe("a row that cannot be counted", () => {
  const date = { date: "2025-05-14" };

  it.each<[string, SheetCells, string]>([
    ["a missing date", { G5: 1000, H5: "KOPX" }, "Date (F5) is empty."],
    [
      "a date typed as text",
      { F5: "14/05/2025", G5: 1000, H5: "KOPX" },
      "Date (F5) is not a date.",
    ],
    ["a bare year", { F5: 2025, G5: 1000, H5: "KOPX" }, "Date (F5) is not a date."],
    ["a missing amount", { F5: date, H5: "KOPX" }, "Nominal (G5) is empty."],
    [
      "an amount typed as text",
      { F5: date, G5: "1.250,50", H5: "KOPX" },
      "Nominal (G5) is not at least Rp 1.",
    ],
    ["a zero amount", { F5: date, G5: 0, H5: "KOPX" }, "Nominal (G5) is not at least Rp 1."],
    [
      "a formula without a result",
      { F5: date, G5: { formula: "2*500" }, H5: "KOPX" },
      "Nominal (G5) is a formula without a saved result.",
    ],
    ["a missing ticker", { F5: date, G5: 1000 }, "Ticker (H5) is empty."],
    [
      "a formula whose saved result is blank",
      { F5: date, G5: { type: "n", value: " ", formula: "2*500" }, H5: "KOPX" },
      "Nominal (G5) is a formula without a saved result.",
    ],
    [
      "a number the file format does not allow",
      { F5: date, G5: { number: "0x1F" }, H5: "KOPX" },
      'Nominal (G5) contains "0x1F", which is not a valid number.',
    ],
    [
      "an error value",
      { F5: date, G5: { type: "e", value: "#REF!", formula: "1/0" }, H5: "KOPX" },
      "Nominal (G5) shows the error #REF!.",
    ],
    [
      "a logical value as ticker",
      { F5: date, G5: 1000, H5: { type: "b", value: "1" } },
      "Ticker (H5) is the logical value TRUE.",
    ],
    [
      "a logical value as amount",
      { F5: date, G5: { type: "b", value: "0" }, H5: "KOPX" },
      "Nominal (G5) is the logical value FALSE.",
    ],
    [
      "an unknown cell type",
      { F5: date, G5: 1000, H5: { type: "d", value: "2025-05-14" } },
      'Ticker (H5) has the unsupported cell type "d".',
    ],
  ])("explains %s", (_, cells, reason) => {
    const { dividends, unusableRows } = readRow(cells);

    expect(dividends).toEqual([]);
    expect(unusableRows).toMatchObject([{ row: 5, reasons: [reason] }]);
  });

  it("is not made of formulas that show an empty text", () => {
    const blank = { formula: 'IF(A5="","",A5)', result: "" };

    expect(readRow({ F5: blank, G5: blank, H5: blank })).toEqual({
      dividends: [],
      unusableRows: [],
    });
  });
});

describe("a number format", () => {
  const date = { date: "2025-05-14" };

  it("reveals a date in the amount column, as when two columns were swapped", () => {
    const { dividends, unusableRows } = readRow({ F5: 46000, G5: date, H5: "KOPX" });

    expect(dividends).toEqual([]);
    expect(unusableRows).toMatchObject([
      { row: 5, reasons: ["Nominal (G5) is formatted as a date or time, not as an amount."] },
    ]);
  });

  it.each([14, 22, 46, "yyyy\\-mm\\-dd", "[$-421]d mmmm yyyy;@", 'd "de" mmm', "[h]:mm"])(
    "%s in the amount column is not counted",
    (format) => {
      expect(readRow({ F5: date, G5: { number: "45791", format }, H5: "KOPX" }).dividends).toEqual(
        [],
      );
    },
  );

  it.each([
    0,
    3,
    44,
    "General",
    '"Rp"#,##0',
    "[$Rp-421]#,##0.00",
    '_-"Rp"* #,##0_-;[Red]-"Rp"* #,##0_-',
    '#,##0" dividends"',
    "\\d#,##0",
    "0.00E+00",
  ])("%s in the amount column is counted", (format) => {
    const { dividends } = readRow({ F5: date, G5: { number: "45791", format }, H5: "KOPX" });

    expect(dividends[0]?.amount.toFixed()).toBe("45791");
  });

  it("is not needed for a date in the date column", () => {
    const { dividends } = readRow({ F5: 45791, G5: 100, H5: "KOPX" });

    expect(dividends[0]?.date).toBe("2025-05-14");
  });
});

describe("where the dividend list ends", () => {
  const payment = { F5: { date: "2025-05-14" }, G5: 100, H5: "KOPX" };

  it("does not count a dated total row, whatever it is called", () => {
    const { dividends, unusableRows } = readSummary({
      ...HEADINGS,
      ...payment,
      F6: { date: "2025-12-31" },
      G6: 100,
      H6: "Total",
    });

    expect(dividends.map(({ row }) => row)).toEqual([5]);
    expect(unusableRows).toMatchObject([
      { row: 6, reasons: ["Ticker (H6) is not a ticker of four letters."] },
    ]);
  });

  it.each([
    "SUM(G5:G5)",
    "SUM($G$5:$G$5)",
    "SUM(g5:g5)",
    "SUM($g$5:$g$5)",
    "SUMIF(H:H,H5,G:G)",
    "SUM(F5:H5)",
    "Summary!G5*1",
    "SUM('summary'!G5:G5)",
  ])("does not count a subtotal calculated with %s, even under a ticker", (formula) => {
    const { dividends, unusableRows } = readSummary({
      ...HEADINGS,
      ...payment,
      F6: { date: "2025-12-31" },
      G6: { formula, result: 100 },
      H6: "KOPX",
    });

    expect(dividends.map(({ row }) => row)).toEqual([5]);
    expect(unusableRows[0]?.reasons).toEqual([
      "Nominal (G6) is calculated from other rows of the list, so it looks like a subtotal.",
    ]);
  });

  it.each([
    "KOPX!G12*1250",
    "SUM('KOPX 2025'!$G$3:$G$9)",
    "SUM(JanSummary!G5)",
    "SUM('Jan Summary'!G5)",
    "SUM('Budi''s Summary'!G5:G9)",
    "SUM([1]Summary!G5)",
    "Übersicht!G5*2",
    "SUM(KOPX!G3:KOPX!G9)",
    "AG5*2",
    "LOG10(A5)",
    'IF(A5="G5",100,0)',
  ])("counts an amount calculated with %s", (formula) => {
    const { dividends } = readRow({
      F5: { date: "2025-05-14" },
      G5: { formula, result: 100 },
      H5: "KOPX",
    });

    expect(dividends).toHaveLength(1);
  });

  it("does not count rows below an empty row, even when they look like dividends", () => {
    const { dividends, unusableRows } = readSummary({
      ...HEADINGS,
      ...payment,
      F7: { date: "2025-06-30" },
      G7: 55,
      H7: "BANK",
    });

    expect(dividends.map(({ row }) => row)).toEqual([5]);
    expect(unusableRows).toMatchObject([{ row: 7, date: "2025-06-30", ticker: "BANK" }]);
    expect(unusableRows[0]?.reasons[0]).toContain("because row 6 is empty");
  });

  it.each<[string, SheetCells]>([
    ["a title", { F6: "Interest" }],
    ["a title with a year", { F6: "2025 Interest" }],
    ["a title in the amount column", { G6: "Interest" }],
    ["a title in the ticker column", { H6: "Interest" }],
    ["a title that looks like a ticker", { H6: "Bank" }],
    ["other headings", { F6: "Date", G6: "Interest", H6: "Bank" }],
    ["other headings without a date", { G6: "Interest", H6: "Bank" }],
    ["a title across two columns", { F6: "Interest", H6: "Bank" }],
    ["headings with a year", { F6: "Interest 2025", G6: "Total 2025", H6: "Bank" }],
  ])("does not count rows below %s without an empty row between", (_, heading) => {
    const { dividends, unusableRows } = readSummary({
      ...HEADINGS,
      ...payment,
      ...heading,
      F7: { date: "2025-06-30" },
      G7: 55,
      H7: "BANK",
    });

    expect(dividends.map(({ row }) => row)).toEqual([5]);
    expect(unusableRows.map(({ row }) => row)).toEqual([6, 7]);
    expect(unusableRows[1]?.reasons[0]).toContain("because row 6 starts another section");
  });

  it("goes on after a row that only has a mistake in it", () => {
    const { dividends } = readSummary({
      ...HEADINGS,
      F5: "14/05/2025",
      G5: "1.250,50",
      H5: "KOPX",
      F6: "tbd",
      H6: "KOPX",
      F7: { date: "2025-06-30" },
      G7: 55,
      H7: "KOPX",
    });

    expect(dividends.map(({ row }) => row)).toEqual([7]);
  });

  it.each<[string, SheetCells]>([
    ["a date and an amount typed as text", { F6: "May 1, 2025", G6: "Rp 500", H6: "PADX" }],
    ["a typed amount that could be a year", { F6: "May 1, 2025", G6: "Rp 2000", H6: "PADX" }],
    ["texts next to a ticker from above", { F6: "14/05/2025", G6: "pending", H6: "kopx" }],
    ["only a ticker from above", { H6: "KOPX" }],
    ["a text and an amount without its result", { F6: "tbd", G6: { formula: "2*500" } }],
  ])("goes on after a row with %s", (_, mistake) => {
    const { dividends, unusableRows } = readSummary({
      ...HEADINGS,
      ...payment,
      ...mistake,
      F7: { date: "2025-06-30" },
      G7: 55,
      H7: "TEHX",
    });

    expect(dividends.map(({ row }) => row)).toEqual([5, 7]);
    expect(unusableRows.map(({ row }) => row)).toEqual([6]);
  });

  it.each<[string, SheetCells]>([
    ["other headings", { F6: "Date", G6: "Interest", H6: "Bank" }],
    ["other headings in capitals", { F6: "DATE", G6: "INTEREST", H6: "BANK" }],
    ["other headings without a date", { G6: "Interest", H6: "Bank" }],
    ["other headings without a date, in capitals", { G6: "INTEREST", H6: "BANK" }],
    ["headings with a year", { F6: "Interest 2025", G6: "Total 2025", H6: "Bank" }],
    ["headings with a year, in capitals", { F6: "INTEREST 2025", G6: "TOTAL 2025", H6: "BANK" }],
    ["headings with a date", { F6: "As of 31 Dec 2025", G6: "Interest", H6: "Bank" }],
    ["a title across two columns", { F6: "Interest", H6: "Bank" }],
    ["a title in the ticker column", { H6: "Bank" }],
    ["a title in the date column", { F6: "2025 Interest" }],
    ["a title in the amount column", { G6: "Interest" }],
  ])("ends at %s, even when a company above has the ticker BANK", (_, heading) => {
    const { dividends, unusableRows } = readSummary({
      ...HEADINGS,
      ...payment,
      H5: "BANK",
      ...heading,
      F7: { date: "2025-06-30" },
      G7: 55,
      H7: "BANK",
    });

    expect(dividends.map(({ row }) => row)).toEqual([5]);
    expect(unusableRows.map(({ row, reasons }) => [row, reasons.length])).toEqual([
      [6, 1],
      [7, 1],
    ]);
    for (const { reasons } of unusableRows) {
      expect(reasons[0]).toContain("because row 6 starts another section");
    }
  });

  it.each<[string, SheetCells]>([
    ["no date and a typed amount", { G6: "Rp 500", H6: "KOPX" }],
    ["an open date and a typed amount", { F6: "tbd", G6: "1.250,50", H6: "KOPX" }],
    ["a typed date and an open amount", { F6: "May 1, 2025", G6: "pending", H6: "KOPX" }],
    ["a typed date and no amount", { F6: "14/05/2025", H6: "KOPX" }],
  ])("goes on after a row of a known company with %s", (_, mistake) => {
    const { dividends, unusableRows } = readSummary({
      ...HEADINGS,
      ...payment,
      ...mistake,
      F7: { date: "2025-06-30" },
      G7: 55,
      H7: "TEHX",
    });

    expect(dividends.map(({ row }) => row)).toEqual([5, 7]);
    expect(unusableRows.map(({ row }) => row)).toEqual([6]);
  });

  it("keeps the other reasons of a row below its end", () => {
    const { unusableRows } = readSummary({
      ...HEADINGS,
      ...payment,
      F7: { date: "2025-06-30" },
      G7: { formula: "2*500" },
      H7: "KOPX",
      F9: "Interest",
    });

    expect(unusableRows.map(({ reasons }) => reasons.slice(1))).toEqual([
      ["Nominal (G7) is a formula without a saved result."],
      // A title is no failed dividend, so nothing is said about its missing amount and ticker.
      [],
    ]);
  });

  it("may start below an empty row", () => {
    const { dividends } = readSummary({
      ...HEADINGS,
      F6: { date: "2025-06-30" },
      G6: 55,
      H6: "KOPX",
    });

    expect(dividends.map(({ row }) => row)).toEqual([6]);
  });
});

describe("an unsupported file", () => {
  it("names the sheets when Summary is missing", () => {
    const workbook = readWorkbook(workbookFile({ Index: { A1: "Ticker" } }));

    expect(() => readDividends(workbook)).toThrow("Its sheets are: Index.");
  });

  it("is explained when the headings are in other columns", () => {
    expect(() => readSummary({ E4: "Date", F4: "Nominal", G4: "Ticker" })).toThrow(
      UnsupportedLayoutError,
    );
  });

  it("is explained when there are two dividend lists", () => {
    expect(() => readSummary({ ...HEADINGS, F20: "Date", G20: "Nominal", H20: "Ticker" })).toThrow(
      "The headings are in rows 4 and 20",
    );
  });

  it("is explained when it is not a workbook", () => {
    expect(() => readWorkbook(new TextEncoder().encode("Date,Amount"))).toThrow(
      UnreadableWorkbookError,
    );
  });
});
