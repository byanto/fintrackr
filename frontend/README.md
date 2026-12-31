# Fintrackr frontend

The dividend dashboard answers one question: how much dividend income did I report in a year, and which spreadsheet rows does the figure come from?

I still enter my transactions in a spreadsheet. The dashboard opens an `.xlsx` export, adds up the dated dividend list for a year and shows the rows behind each company's total. It needs no backend.

## Run it

You need Node 22.22.2 or later and [pnpm](https://pnpm.io/installation).

```bash
cd frontend
pnpm install
pnpm dev
```

Open http://localhost:5173, enter a broker label and choose [`samples/invented-dividends.xlsx`](samples/invented-dividends.xlsx). Everything in that file is invented.

## Your data

The browser reads the workbook in memory and forgets it when you reload or close the tab. Nothing is uploaded or stored.

Keep real exports out of this repository. `.gitignore` skips every spreadsheet file here except the invented sample.

## Supported workbook

The file is an `.xlsx` workbook with a sheet named `Summary`. The dividend list has these headings in one row, at any height:

| Column | Heading | Content |
| --- | --- | --- |
| F | `Date` | the payment date, stored as a date |
| G | `Nominal` | the amount in rupiah, typed or calculated |
| H | `Ticker` | the IDX code, four letters |

Columns A to E and the other sheets are not read, so a company counts even if it is missing from today's holdings.

The list is the unbroken block of rows below the headings. It ends at the first empty row, or where another section starts. A row with nothing but texts starts another section, unless it looks like a mistyped dividend. That is the case if it has a typed date and amount, or if its ticker is already in the list above. A capitalised word such as "Bank" does not count as a ticker here, and words in the amount column of a row without a date are a heading. Rows further down are listed under "Rows to check" and not counted.

If `Summary` or the headings are missing, or the headings appear twice, the dashboard explains what it expected and shows no total.

### What is left out of the total

These rows are listed with their row number and the reason:

- the date, amount or ticker is missing or cannot be read
- the amount is formatted as a date, for example because two columns were swapped
- the amount is a formula saved without its result (open the file in a spreadsheet program and save it again)
- the amount is calculated from other amounts in column G, like a subtotal
- two rows have the same date and ticker, whether the amounts match or not
- the date is still in the future

Each amount is rounded to whole rupiah before it is added up, half to even, like `Money` in the backend ([ADR-007](../docs/adr/0007-currency-scale-and-rounding-policy.md)). The total is called "reported" because nobody has checked it against bank statements yet.

## Checks

```bash
pnpm check   # types, unit tests and production build
pnpm e2e     # browser journeys with accessibility checks, against the production build
```

Before the first `pnpm e2e`, install the browser with `pnpm exec playwright install chromium`.

`pnpm sample` writes the invented workbook again after a change in `src/test/inventedWorkbook.ts`.

## How it is built

| File in `src/` | What it does |
| --- | --- |
| `workbook/readWorkbook.ts` | turns the file into cells and knows nothing about dividends, helped by the other files in `workbook/` |
| `dividends/readDividends.ts` | finds the dividend list and separates usable from unusable rows |
| `dividends/yearReport.ts` | adds up a year and sets aside future, duplicate and conflicting rows |
| `App.tsx` | holds the opened workbook |
| `dividends/DividendReport.tsx` | works out what to show from the workbook and the choices |

Only the last two use React.
