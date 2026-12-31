import { formatDate, formatRupiah } from "../format";
import { LAYOUT } from "./readDividends";
import type { CompanyTotal } from "./yearReport";

interface CompanyEntriesProps {
  company: CompanyTotal;
  year: number;
  fileName: string;
}

/** The entries behind one company's total, each with the row it came from. */
export function CompanyEntries({ company, year, fileName }: CompanyEntriesProps) {
  return (
    <section aria-labelledby="entries-heading" className="min-w-0">
      <h2 id="entries-heading" className="mb-2 flex min-h-8 items-center font-semibold">
        {company.ticker} in {year}
      </h2>
      <div className="overflow-x-auto rounded border border-line bg-surface">
        <table className="w-full text-left text-sm sm:text-base">
          <thead className="border-b border-line text-sm text-muted">
            <tr>
              <th className="px-2 py-2 first:pl-4 sm:px-4 font-medium">Date</th>
              <th className="px-2 py-2 first:pl-4 sm:px-4 text-right font-medium">Amount</th>
              <th className="px-2 py-2 first:pl-4 sm:px-4 font-medium">Source</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {company.dividends.map(({ row, date, amount }) => (
              <tr key={row}>
                <td className="px-2 py-2 first:pl-4 sm:px-4 whitespace-nowrap">
                  {formatDate(date)}
                </td>
                <td className="px-2 py-2 first:pl-4 sm:px-4 text-right whitespace-nowrap tabular-nums">
                  {formatRupiah(amount)}
                </td>
                <td className="px-2 py-2 first:pl-4 sm:px-4">
                  <span className="sm:whitespace-nowrap">
                    {LAYOUT.sheet}, row {row}
                  </span>
                  <span className="block text-sm break-all text-muted">{fileName}</span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-line font-semibold">
            <tr>
              <th className="px-2 py-2 first:pl-4 sm:px-4 font-semibold">Total</th>
              <td className="px-2 py-2 first:pl-4 sm:px-4 text-right whitespace-nowrap tabular-nums">
                {formatRupiah(company.total)}
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
