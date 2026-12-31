import { useState } from "react";
import type { OpenedWorkbook } from "../App";
import { formatRupiah, formatTime } from "../format";
import { CompanyEntries } from "./CompanyEntries";
import { CompanyList } from "./CompanyList";
import { ExcludedRows } from "./ExcludedRows";
import { calendarDay } from "./isoDate";
import {
  reportYear,
  sortCompanies,
  yearsOf,
  type CompanySort,
  type CompanyTotal,
  type YearReport,
} from "./yearReport";

interface DividendReportProps {
  workbook: OpenedWorkbook | undefined;
  isReading: boolean;
}

/** Stays on the page without a workbook, so the choices survive a file that could not be read. */
export function DividendReport({ workbook, isReading }: DividendReportProps) {
  const [chosenYear, setChosenYear] = useState<number>();
  const [chosenTicker, setChosenTicker] = useState<string>();
  const [sort, setSort] = useState<CompanySort>({ by: "amount", direction: "desc" });

  // Everything shown is worked out from the workbook and the choices on every render. A stored
  // total could go stale when the workbook is replaced; a derived one cannot.
  const view = workbook && viewOf(workbook, chosenYear, chosenTicker);

  return (
    <>
      {/* Screen readers announce a change only in an element that was there before it. The text is
          replaced while reading, so opening the same workbook again is announced as well. */}
      <p role="status" className="sr-only">
        {isReading ? "Reading the workbook." : view && summaryOf(view)}
      </p>
      <p role="status" className="sr-only">
        {!isReading &&
          view?.selected &&
          `${view.selected.ticker} in ${view.year}: ${formatRupiah(view.selected.total)}. Counted rows: ${view.selected.dividends.length}.`}
      </p>

      {view && <TotalPanel workbook={workbook} view={view} onYear={setChosenYear} />}
      {workbook && view?.selected && view.year !== undefined && (
        <div className="grid items-start gap-6 lg:grid-cols-[20rem_1fr]">
          <CompanyList
            companies={sortCompanies(view.report.companies, sort)}
            sort={sort}
            onSort={setSort}
            selected={view.selected.ticker}
            onSelect={setChosenTicker}
          />
          <CompanyEntries company={view.selected} year={view.year} fileName={workbook.fileName} />
        </div>
      )}
      {view && <ExcludedRows future={view.report.future} unusableRows={view.report.unusableRows} />}
    </>
  );
}

interface View {
  years: number[];
  /** Undefined when no row has a readable date. */
  year: number | undefined;
  report: YearReport;
  countedRows: number;
  selected: CompanyTotal | undefined;
}

/** A choice the workbook does not have falls back to the latest year and the largest company. */
function viewOf(
  { history, openedAt }: OpenedWorkbook,
  chosenYear: number | undefined,
  chosenTicker: string | undefined,
): View {
  const today = calendarDay(openedAt);
  const years = yearsOf(history);
  const latest = years.find((year) => reportYear(history, year, today).companies.length > 0);
  const year = years.find((option) => option === chosenYear) ?? latest ?? years[0];
  const report = reportYear(history, year, today);
  return {
    years,
    year,
    report,
    countedRows: report.companies.reduce((rows, { dividends }) => rows + dividends.length, 0),
    selected: report.companies.find(({ ticker }) => ticker === chosenTicker) ?? report.companies[0],
  };
}

const NO_YEAR = "The dividend list has no row with a readable date, so there is no year to report.";

function summaryOf({ year, report, countedRows }: View): string {
  if (year === undefined) return NO_YEAR;
  const total = countedRows === 0 ? "no counted payments" : formatRupiah(report.total);
  const toCheck = report.unusableRows.length;
  return `Reported dividends in ${year}: ${total}. Counted rows: ${countedRows}. Rows to check: ${toCheck}.`;
}

interface TotalPanelProps {
  workbook: OpenedWorkbook;
  view: View;
  onYear: (year: number) => void;
}

function TotalPanel({ workbook, view, onYear }: TotalPanelProps) {
  const { years, year, report, countedRows } = view;
  const source = `${workbook.broker}, ${workbook.fileName}, opened at ${formatTime(workbook.openedAt)}.`;
  const toCheck = report.unusableRows.length;

  if (year === undefined) {
    return (
      <div className="rounded border border-line bg-surface p-4">
        <p>{NO_YEAR}</p>
        <p className="mt-1 text-sm wrap-anywhere text-muted">{source}</p>
      </div>
    );
  }

  return (
    <section aria-labelledby="total-heading" className="rounded border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="total-heading" className="font-medium">
            Reported dividends in {year}
          </h2>
          <p data-testid="year-total" className="text-3xl font-semibold tabular-nums">
            {countedRows === 0 ? "No counted payments" : formatRupiah(report.total)}
          </p>
          <p className="mt-1 text-sm wrap-anywhere text-muted">
            {source} Counted rows: {countedRows}. Not checked against bank statements.
          </p>
        </div>
        <label className="text-sm font-medium">
          Year
          <select
            value={year}
            onChange={(event) => onYear(Number(event.target.value))}
            className="mt-1 block h-10 w-28 rounded border border-control bg-surface px-2 text-base font-normal"
          >
            {years.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
      </div>
      {toCheck > 0 && (
        <p className="mt-3 rounded border border-warning-line bg-warning-surface px-3 py-2 text-sm text-warning">
          <strong>This total may be incomplete.</strong> Rows left out that need a check: {toCheck}.{" "}
          <a href="#excluded" className="underline">
            See which and why
          </a>
        </p>
      )}
    </section>
  );
}
