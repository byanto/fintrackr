import { formatDate, formatRupiah } from "../format";
import type { CompanySort, CompanyTotal } from "./yearReport";

interface CompanyListProps {
  companies: CompanyTotal[];
  sort: CompanySort;
  onSort: (sort: CompanySort) => void;
  selected: string;
  onSelect: (ticker: string) => void;
}

/** The direction people usually expect first. The button next to it reverses it. */
const FIRST_DIRECTION = { amount: "desc", paymentDate: "desc", name: "asc" } as const;

export function CompanyList({ companies, sort, onSort, selected, onSelect }: CompanyListProps) {
  const opposite = sort.direction === "asc" ? "desc" : "asc";

  function sortBy(by: CompanySort["by"]) {
    onSort({ by, direction: FIRST_DIRECTION[by] });
  }

  return (
    <section aria-labelledby="companies-heading">
      <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-x-3">
        <h2 id="companies-heading" className="font-semibold">
          Companies
        </h2>
        <div className="flex items-center gap-1.5 text-sm">
          <label className="flex items-center gap-1.5 text-muted">
            Sort by
            <select
              value={sort.by}
              onChange={(event) => sortBy(event.target.value as CompanySort["by"])}
              className="h-8 rounded border border-control bg-surface px-1 text-ink"
            >
              <option value="amount">Amount</option>
              <option value="paymentDate">Payment date</option>
              <option value="name">Name</option>
            </select>
          </label>
          <button
            aria-label={`${sort.direction.toUpperCase()}, change to ${opposite.toUpperCase()}`}
            title={`Change to ${opposite.toUpperCase()}`}
            onClick={() => onSort({ ...sort, direction: opposite })}
            className="h-8 w-13 rounded border border-control bg-surface hover:bg-page"
          >
            {sort.direction.toUpperCase()}
          </button>
        </div>
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded border border-line bg-surface">
        {companies.map(({ ticker, total, dividends, latestPayment }) => (
          <li key={ticker}>
            <button
              aria-pressed={ticker === selected}
              onClick={() => onSelect(ticker)}
              className="flex min-h-11 w-full flex-wrap items-center justify-between gap-x-4 px-4 py-2 text-left -outline-offset-2! hover:bg-page aria-pressed:bg-selected aria-pressed:font-semibold"
            >
              <span>
                {ticker}
                <span className="block text-sm font-normal text-muted">
                  {dividends.length > 1 ? `Latest of ${dividends.length}:` : "Paid"}{" "}
                  {formatDate(latestPayment)}
                </span>
              </span>
              <span className="tabular-nums">{formatRupiah(total)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
