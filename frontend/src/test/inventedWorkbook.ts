import { workbookFile, type SheetCells } from "./workbookFile.ts";

/**
 * An invented broker workbook. Tickers, dates and amounts are made up. The Summary sheet has the
 * dividend list in F to H, beside an older cash section whose dates and amounts must be ignored.
 */
export const inventedSummary: SheetCells = {
  A1: "Summary",
  A3: "Cash (old)",
  F3: "Dividends",
  A4: "Date",
  B4: "Amount",
  C4: "Note",
  F4: "Date",
  G4: "Nominal",
  H4: "Ticker",

  A5: { date: "2025-01-10" },
  B5: 99_000_000,
  C5: "Old dividend total, not reliable",

  F5: { date: "2024-05-17" },
  G5: { formula: "1250*320", result: 400_000 },
  H5: "KOPX",
  F6: { date: "2024-12-31" },
  G6: { formula: "700*265", result: 185_500 },
  H6: "TEHX",
  F7: { date: "2025-01-01" },
  G7: { formula: "800*262.5", result: 210_000 },
  H7: "TEHX",
  F8: { date: "2025-05-14" },
  G8: { formula: "1250*337.25", result: 421_562.5 },
  H8: "KOPX",
  // PADX is missing from Index: the shares were sold, the dividend was still received.
  F9: { date: "2025-06-20" },
  G9: { number: "96750.125" },
  H9: "PADX",
  F10: { date: "2025-11-21" },
  G10: { formula: "1250*250", result: 312_500 },
  H10: "KOPX",
  // Saved without its result, so the amount is unknown.
  F11: { date: "2025-12-19" },
  G11: { formula: "800*150" },
  H11: "TEHX",
  G12: 75_000,
  H12: "PADX",
  F13: { date: "2026-05-15" },
  G13: { formula: "1250*350", result: 437_500 },
  H13: "KOPX",
  F14: { date: "2099-05-14" },
  G14: 450_000,
  H14: "KOPX",
  // The same payment twice, once typed and once calculated.
  F15: { date: "2026-06-10" },
  G15: { formula: "800*150", result: 120_000 },
  H15: "TEHX",
  F16: { date: "2026-06-10" },
  G16: 120_000,
  H16: "TEHX",
  // The same company on the same day with two different amounts.
  F17: { date: "2024-08-09" },
  G17: { formula: "300*300", result: 90_000 },
  H17: "PADX",
  F18: { date: "2024-08-09" },
  G18: 95_000,
  H18: "PADX",
  // A total and another section below the list. Neither is a dividend.
  F19: { date: "2025-12-31" },
  G19: { formula: "SUM(G5:G18)", result: 3_133_812.625 },
  H19: "Total",
  F21: "Interest",
  F22: { date: "2025-06-30" },
  G22: 12_500,
  H22: "BANK",
};

export function inventedWorkbook(): Uint8Array<ArrayBuffer> {
  return workbookFile({
    Index: { A1: "Ticker", B1: "Shares", A2: "KOPX", B2: 1250, A3: "TEHX", B3: 800 },
    Summary: inventedSummary,
  });
}
