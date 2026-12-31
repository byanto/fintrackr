import { formatDate, formatRupiah } from "../format";
import { LAYOUT, type Dividend, type UnusableRow } from "./readDividends";

interface ExcludedRowsProps {
  future: Dividend[];
  unusableRows: UnusableRow[];
}

/** The rows left out of the total. A future payment is expected; the others need a look. */
export function ExcludedRows({ future, unusableRows }: ExcludedRowsProps) {
  if (future.length === 0 && unusableRows.length === 0) return null;

  return (
    <section id="excluded" aria-labelledby="excluded-heading" className="scroll-mt-4 space-y-4">
      <h2 id="excluded-heading" className="font-semibold">
        Not in the total
      </h2>
      {unusableRows.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-medium">Rows to check</h3>
          <RowList rows={unusableRows} />
        </div>
      )}
      {future.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-medium">Future payments</h3>
          <RowList
            rows={future.map((dividend) => ({
              ...dividend,
              reasons: ["The date is still in the future."],
            }))}
          />
        </div>
      )}
    </section>
  );
}

function RowList({ rows }: { rows: UnusableRow[] }) {
  return (
    <ul className="divide-y divide-line rounded border border-line bg-surface">
      {rows.map(({ row, date, ticker, amount, reasons }) => (
        <li key={row} className="px-4 py-2 sm:grid sm:grid-cols-[12rem_1fr] sm:gap-4">
          <p className="font-medium">
            {LAYOUT.sheet}, row {row}
          </p>
          <div className="min-w-0 wrap-anywhere">
            <p>{reasons.join(" ")}</p>
            <p className="flex flex-wrap gap-x-4 text-sm text-muted tabular-nums">
              {date && <span>Date: {formatDate(date)}</span>}
              {ticker && <span>Ticker: {ticker}</span>}
              {amount && <span>Amount: {formatRupiah(amount)}</span>}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
