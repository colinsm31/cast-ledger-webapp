import { formatMoney } from '../../lib/money';
import {
  countedProductLabel,
  formatDifference,
  type CountReviewRow,
  type ReviewTotals,
  type StockCountLine,
} from '../../lib/stockCounts';

/** The most a reason can be (stock_count_lines.reason). */
export const COUNT_REASON_MAX = 200;

// The counted products of a count with what was expected and the difference,
// valued at cost. While reviewing, each difference can be given a reason
// (always optional); a posted count shows the reasons it was posted with.
export function CountDifferences({
  rows,
  linesById,
  reasons,
  onReasonChange,
}: {
  rows: CountReviewRow[];
  linesById: Record<string, StockCountLine>;
  reasons?: Record<string, string>;
  onReasonChange?: (productId: string, reason: string) => void;
}) {
  if (rows.length === 0) {
    return <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">Nothing to show.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2">Product</th>
            <th className="px-3 py-2 text-right">Counted</th>
            <th className="px-3 py-2 text-right">Expected</th>
            <th className="px-3 py-2 text-right">Difference</th>
            <th className="px-3 py-2 text-right">At cost</th>
            <th className="px-3 py-2">Reason (optional)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => {
            const line = linesById[row.line_id];
            const variance = Number(row.variance ?? 0);
            const tone = variance > 0 ? 'text-green-700' : variance < 0 ? 'text-red-700' : 'text-slate-500';
            return (
              <tr key={row.line_id}>
                <td className="px-3 py-2 text-slate-800">
                  {countedProductLabel(line?.products ?? null)}
                  {row.is_serialized && <span className="ml-1 text-xs text-slate-500">(frames)</span>}
                  {!row.in_area && (
                    <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                      extra
                    </span>
                  )}
                  {row.moved_during_count && (
                    <span
                      title="Sold or received between its first and last scan, so expected may be off"
                      className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800"
                    >
                      moved
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-right">{row.counted_qty == null ? '—' : Number(row.counted_qty)}</td>
                <td className="px-3 py-2 text-right">{row.expected_qty == null ? '—' : Number(row.expected_qty)}</td>
                <td className={`px-3 py-2 text-right font-medium ${tone}`}>{formatDifference(row.variance)}</td>
                <td className={`px-3 py-2 text-right ${tone}`}>
                  {row.unit_cost == null && variance !== 0 ? 'no cost' : formatMoney(Number(row.variance_value ?? 0))}
                </td>
                <td className="px-3 py-2">
                  {onReasonChange ? (
                    variance !== 0 && (
                      <input
                        value={reasons?.[row.product_id] ?? ''}
                        maxLength={COUNT_REASON_MAX}
                        onChange={(e) => onReasonChange(row.product_id, e.target.value)}
                        aria-label={`Reason for ${countedProductLabel(line?.products ?? null)}`}
                        placeholder="(optional)"
                        className="w-full min-w-40 rounded-lg border border-slate-300 px-2 py-1 text-sm"
                      />
                    )
                  ) : (
                    <span className="text-slate-600">{row.reason ?? (variance !== 0 ? '(none)' : '')}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The count's differences added up. */
export function CountTotals({ totals }: { totals: ReviewTotals }) {
  return (
    <p className="text-sm text-slate-700">
      {totals.differences} product{totals.differences === 1 ? '' : 's'} differ
      {totals.differences > 0 && (
        <>
          {' '}
          · {formatDifference(totals.unitsOver)} over, {formatDifference(totals.unitsShort)} short · value at cost{' '}
          <span
            className={`font-semibold ${
              totals.value < 0 ? 'text-red-700' : totals.value > 0 ? 'text-green-700' : 'text-slate-700'
            }`}
          >
            {formatMoney(totals.value)}
          </span>
        </>
      )}
    </p>
  );
}
