import Big from "big.js";
import { expect, it } from "vitest";
import type { Dividend } from "./readDividends";
import { reportYear, sortCompanies, yearsOf, type CompanySort } from "./yearReport";

const TODAY = "2025-12-30";

function dividend(row: number, date: string, amount: string, ticker = "KOPX"): Dividend {
  return { row, date, amount: new Big(amount), ticker };
}

it("puts 31 December and 1 January in different years", () => {
  const history = {
    dividends: [dividend(5, "2024-12-31", "100"), dividend(6, "2025-01-01", "200")],
    unusableRows: [],
  };

  expect(yearsOf(history)).toEqual([2025, 2024]);
  expect(reportYear(history, 2024, TODAY).total.toFixed()).toBe("100");
  expect(reportYear(history, 2025, TODAY).total.toFixed()).toBe("200");
});

it("adds up the rows to the companies and the companies to the year", () => {
  const history = {
    dividends: [
      dividend(5, "2025-01-02", "100"),
      dividend(6, "2025-01-03", "200"),
      dividend(7, "2025-01-04", "300", "TEHX"),
    ],
    unusableRows: [],
  };

  const { total, companies } = reportYear(history, 2025, TODAY);

  expect(total.toFixed()).toBe("600");
  expect(companies.map((c) => [c.ticker, c.total.toFixed()])).toEqual([
    ["KOPX", "300"],
    ["TEHX", "300"],
  ]);
});

it("counts a payment dated today and leaves out one dated tomorrow", () => {
  const history = {
    dividends: [dividend(5, "2025-12-30", "100"), dividend(6, "2025-12-31", "200")],
    unusableRows: [],
  };

  const report = reportYear(history, 2025, TODAY);

  expect(report.total.toFixed()).toBe("100");
  expect(report.future.map(({ row }) => row)).toEqual([6]);
});

it("shows a row without a date in every year", () => {
  const undated = { row: 7, date: undefined, amount: new Big(5), ticker: "KOPX", reasons: [] };
  const history = {
    dividends: [dividend(5, "2024-05-14", "100"), dividend(6, "2025-05-14", "200")],
    unusableRows: [undated],
  };

  expect(reportYear(history, 2024, TODAY).unusableRows).toEqual([undated]);
  expect(reportYear(history, 2025, TODAY).unusableRows).toEqual([undated]);
});

it("leaves out every row of a possible duplicate and names the other row", () => {
  const history = {
    dividends: [
      dividend(5, "2025-05-14", "100"),
      dividend(6, "2025-06-10", "1210"),
      dividend(7, "2025-06-10", "1210"),
    ],
    unusableRows: [],
  };

  const report = reportYear(history, 2025, TODAY);

  expect(report.total.toFixed()).toBe("100");
  expect(report.unusableRows.map(({ row }) => row)).toEqual([6, 7]);
  expect(report.unusableRows[0]?.reasons[0]).toContain("as row 7.");
});

it("counts rows that differ in date or ticker", () => {
  const history = {
    dividends: [
      dividend(5, "2025-06-10", "100"),
      dividend(6, "2025-06-11", "100"),
      dividend(8, "2025-06-10", "100", "TEHX"),
    ],
    unusableRows: [],
  };

  expect(reportYear(history, 2025, TODAY).total.toFixed()).toBe("300");
});

it("leaves out rows with the same date and ticker but different amounts", () => {
  const history = {
    dividends: [
      dividend(5, "2025-05-14", "100"),
      dividend(6, "2025-06-10", "900"),
      dividend(7, "2025-06-10", "950"),
    ],
    unusableRows: [],
  };

  const report = reportYear(history, 2025, TODAY);

  expect(report.total.toFixed()).toBe("100");
  expect(report.unusableRows.map(({ row, reasons }) => [row, reasons[0]])).toEqual([
    [6, "Conflicting amounts: same date and ticker as row 7, but a different amount."],
    [7, "Conflicting amounts: same date and ticker as row 6, but a different amount."],
  ]);
});

it("sorts companies by amount, payment date or name in both directions", () => {
  const history = {
    dividends: [
      dividend(5, "2025-01-15", "300", "PADX"),
      dividend(6, "2025-02-10", "150", "TEHX"),
      dividend(7, "2025-03-01", "100", "KOPX"),
      dividend(8, "2025-09-01", "50", "TEHX"),
      dividend(9, "2025-09-01", "100", "BATX"),
    ],
    unusableRows: [],
  };
  const { companies } = reportYear(history, 2025, TODAY);
  const tickers = (by: CompanySort["by"], direction: CompanySort["direction"]) =>
    sortCompanies(companies, { by, direction }).map(({ ticker }) => ticker);

  expect(tickers("amount", "desc")).toEqual(["PADX", "TEHX", "BATX", "KOPX"]);
  expect(tickers("amount", "asc")).toEqual(["BATX", "KOPX", "TEHX", "PADX"]);
  expect(tickers("paymentDate", "desc")).toEqual(["BATX", "TEHX", "KOPX", "PADX"]);
  expect(tickers("paymentDate", "asc")).toEqual(["PADX", "KOPX", "BATX", "TEHX"]);
  expect(tickers("name", "asc")).toEqual(["BATX", "KOPX", "PADX", "TEHX"]);
  expect(tickers("name", "desc")).toEqual(["TEHX", "PADX", "KOPX", "BATX"]);
});
