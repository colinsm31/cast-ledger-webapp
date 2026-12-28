import { useEffect, useMemo, useState } from 'react';
import { LoadError } from '../../components/LoadError';
import { Spinner } from '../../components/Spinner';
import { errorMessage } from '../../lib/errors';
import {
  countedProductLabel,
  fetchCountFrameChanges,
  fetchCountReview,
  frameChangeText,
  reviewTotals,
  type CountFrameChange,
  type CountReviewRow,
  type StockCountLine,
} from '../../lib/stockCounts';
import { CountDifferences, CountTotals } from './CountDifferences';

// What a posted count changed: each difference as posted (with its reason)
// and the frames it retired, put back in stock or moved here from another store.
export function PostedCountSummary({ countId, lines }: { countId: string; lines: StockCountLine[] }) {
  const [rows, setRows] = useState<CountReviewRow[] | null>(null);
  const [frameChanges, setFrameChanges] = useState<CountFrameChange[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoadError(null);
    void (async () => {
      try {
        const [review, changes] = await Promise.all([fetchCountReview(countId), fetchCountFrameChanges(countId)]);
        if (!active) return;
        setRows(review);
        setFrameChanges(changes);
      } catch (err) {
        if (active) setLoadError(errorMessage(err));
      }
    })();
    return () => {
      active = false;
    };
  }, [countId, attempt]);

  const linesById = useMemo(() => {
    const map: Record<string, StockCountLine> = {};
    for (const line of lines) map[line.id] = line;
    return map;
  }, [lines]);
  const linesByProduct = useMemo(() => {
    const map: Record<string, StockCountLine> = {};
    for (const line of lines) map[line.product_id] = line;
    return map;
  }, [lines]);

  if (loadError) return <LoadError message={loadError} onRetry={() => setAttempt((value) => value + 1)} />;
  if (!rows) return <Spinner label="Loading what the count changed…" />;

  const differences = rows.filter((row) => Number(row.variance ?? 0) !== 0);
  const labelFor = (productId: string | undefined) =>
    countedProductLabel((productId ? linesByProduct[productId]?.products : null) ?? null);

  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold text-slate-800">What the count changed</h2>
      <CountTotals totals={reviewTotals(rows)} />
      {differences.length > 0 && <CountDifferences rows={differences} linesById={linesById} />}
      {frameChanges.length > 0 && (
        <ul className="space-y-0.5 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
          {frameChanges.map((change) => (
            <li key={change.id}>
              <span className={change.product_units?.barcode ? 'font-mono' : 'italic text-slate-500'}>
                {change.product_units?.barcode ?? 'No barcode'}
              </span>{' '}
              · {labelFor(change.product_units?.product_id)}: {frameChangeText(change)}
              {change.reason ? ` (${change.reason})` : ''}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
