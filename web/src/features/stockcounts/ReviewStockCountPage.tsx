import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useBack, useGuardedLink, useUnsavedChanges } from '../../app/BackContext';
import { useDialog } from '../../components/Dialog';
import { LoadError } from '../../components/LoadError';
import { Spinner } from '../../components/Spinner';
import { fetchCategoryNames } from '../../lib/categoryNames';
import { errorMessage } from '../../lib/errors';
import { formatMoney } from '../../lib/money';
import {
  cancelStockCount,
  countAreaLabel,
  countedProductLabel,
  countLabel,
  fetchCountReview,
  fetchStockCount,
  FRAME_OUTCOME_LABEL,
  postResultMessage,
  postStockCount,
  reviewTotals,
  STOCK_COUNTS_PATH,
  type CountReviewRow,
  type FrameOutcome,
  type StockCountDetail,
  type StockCountLine,
} from '../../lib/stockCounts';
import { CountDifferences, CountTotals } from './CountDifferences';

/** The frame outcomes listed on the review, in this order (found frames aren't). */
const LISTED_OUTCOMES: FrameOutcome[] = ['missing', 'back_in_stock', 'check', 'new'];

// An admin reviews an open count: what differs and by how much at cost,
// products nobody counted (leave them, or count them as 0), and what happens
// to each racquet frame. Reasons are optional. Posting records every
// difference as an adjustment from the count.
export function ReviewStockCountPage() {
  const { countId = '' } = useParams();
  const countPath = `/stock-counts/${countId}`;
  useBack(countPath);
  const navigate = useNavigate();
  const dialog = useDialog();
  const guardedLink = useGuardedLink();
  const [detail, setDetail] = useState<StockCountDetail | null>(null);
  const [rows, setRows] = useState<CountReviewRow[]>([]);
  const [categoryNames, setCategoryNames] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [zeroIds, setZeroIds] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const anythingEntered = zeroIds.length > 0 || Object.values(reasons).some((reason) => reason.trim());
  useUnsavedChanges(anythingEntered && !busy);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [loaded, review, names] = await Promise.all([
        fetchStockCount(countId),
        fetchCountReview(countId),
        fetchCategoryNames(),
      ]);
      setDetail(loaded);
      setRows(review);
      setCategoryNames(names);
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, [countId]);

  useEffect(() => {
    void load();
  }, [load]);

  const linesById = useMemo(() => {
    const map: Record<string, StockCountLine> = {};
    for (const line of detail?.lines ?? []) map[line.id] = line;
    return map;
  }, [detail]);

  if (loadError) return <LoadError message={loadError} onRetry={() => void load()} />;
  if (!detail) return <Spinner label="Working out the differences…" />;

  const { count, frames } = detail;
  if (count.status !== 'open') {
    return (
      <p className="mx-auto max-w-3xl text-sm text-slate-600">
        {countLabel(count)} is {count.status}. <Link to={countPath} className="text-blue-600 hover:underline">See the count</Link>
      </p>
    );
  }

  const counted = rows.filter((row) => row.counted_qty != null || row.is_serialized);
  const shownRows = showAll ? counted : counted.filter((row) => Number(row.variance ?? 0) !== 0);
  const uncounted = rows.filter((row) => !row.is_serialized && row.counted_qty == null);
  const totals = reviewTotals(rows);

  function labelFor(productId: string): string {
    const line = detail?.lines.find((item) => item.product_id === productId);
    return countedProductLabel(line?.products ?? null);
  }

  async function post() {
    setError(null);
    const confirmed = await dialog.confirm({
      title: `Post ${countLabel(count)}?`,
      message:
        `${totals.differences} counted product${totals.differences === 1 ? '' : 's'} differ ` +
        `(${formatMoney(totals.value)} at cost)` +
        (zeroIds.length > 0 ? `, and ${zeroIds.length} uncounted product${zeroIds.length === 1 ? '' : 's'} will be set to 0` : '') +
        `. Stock is changed to match, and the count can't be changed after.`,
      confirmLabel: 'Post the count',
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      const result = await postStockCount(count.id, zeroIds, reasons);
      await dialog.alert({ title: 'Count posted', message: postResultMessage(countLabel(count), result) });
      navigate(countPath, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function cancel() {
    setError(null);
    const confirmed = await dialog.confirm({
      title: `Cancel ${countLabel(count)}?`,
      message: 'Nothing in stock is changed, and what was counted is kept with the cancelled count.',
      confirmLabel: 'Cancel the count',
      cancelLabel: 'Keep it open',
      tone: 'danger',
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      await cancelStockCount(count.id);
      navigate(STOCK_COUNTS_PATH, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Review {countLabel(count)}</h1>
        <p className="text-sm text-slate-600">
          {countAreaLabel(count, categoryNames)}. Expected is what was on hand when each product was counted, so sales
          made since don&apos;t show as shortages.
        </p>
      </div>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-800">Differences</h2>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
            Show every counted product
          </label>
        </div>
        <CountTotals totals={totals} />
        <CountDifferences
          rows={shownRows}
          linesById={linesById}
          reasons={reasons}
          onReasonChange={(productId, reason) => setReasons((current) => ({ ...current, [productId]: reason }))}
        />
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-800">Not counted ({uncounted.length})</h2>
          {uncounted.length > 0 && (
            <button
              onClick={() =>
                setZeroIds(zeroIds.length === uncounted.length ? [] : uncounted.map((row) => row.product_id))
              }
              className="text-sm font-medium text-blue-600 hover:underline"
            >
              {zeroIds.length === uncounted.length ? 'Leave all of these as they are' : 'Count all of these as 0'}
            </button>
          )}
        </div>
        <p className="text-sm text-slate-600">
          Left as they are unless ticked. A ticked product counts as 0, and whatever stock it shows is taken off.
          {zeroIds.length > 0 && ` ${zeroIds.length} ticked.`}
        </p>
        {uncounted.length > 0 && (
          <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
            {uncounted.map((row) => (
              <li key={row.line_id} className="px-3 py-2 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={zeroIds.includes(row.product_id)}
                    onChange={() =>
                      setZeroIds((current) =>
                        current.includes(row.product_id)
                          ? current.filter((id) => id !== row.product_id)
                          : [...current, row.product_id],
                      )
                    }
                  />
                  Count {labelFor(row.product_id)} as 0
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>

      {frames.some((frame) => frame.outcome !== 'found') && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-slate-800">Racquet frames</h2>
          {LISTED_OUTCOMES.map((outcome) => {
            const listed = frames.filter((frame) => frame.outcome === outcome);
            if (listed.length === 0) return null;
            return (
              <div key={outcome} className="rounded-xl border border-slate-200 bg-white p-3">
                <h3 className="text-sm font-semibold text-slate-700">
                  {FRAME_OUTCOME_LABEL[outcome]} ({listed.length})
                </h3>
                <ul className="mt-1 space-y-0.5 text-sm text-slate-700">
                  {listed.map((frame) => (
                    <li key={frame.product_unit_id}>
                      <span className={frame.barcode ? 'font-mono' : 'italic text-slate-500'}>
                        {frame.barcode ?? 'No barcode'}
                      </span>{' '}
                      · {labelFor(frame.product_id)}
                      {outcome === 'check' && ` (marked ${frame.status.replace('_', ' ')})`}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          <p className="text-xs text-slate-500">
            A missing frame can be put back in stock later from its product page if it turns up.
          </p>
        </section>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => void post()}
          disabled={busy}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? 'Working…' : 'Post the count'}
        </button>
        <Link
          to={countPath}
          onClick={guardedLink(countPath)}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Back to counting
        </Link>
        <button
          onClick={() => void cancel()}
          disabled={busy}
          className="ml-auto rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
        >
          Cancel the count
        </button>
      </div>
    </div>
  );
}
