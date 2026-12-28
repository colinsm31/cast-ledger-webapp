import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useBack } from '../../app/BackContext';
import { opensElsewhere } from '../../lib/links';
import { LoadError } from '../../components/LoadError';
import { Spinner } from '../../components/Spinner';
import { fetchCategoryNames } from '../../lib/categoryNames';
import { formatDateTime } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import { useLatestRequest } from '../../lib/latestRequest';
import { useFieldScanCatcher } from '../scan/useFieldScanCatcher';
import { staffLabel } from '../../lib/staff';
import {
  countAreaLabel,
  countLabel,
  countProgress,
  fetchStockCount,
  framesForProduct,
  groupCountLines,
  isClosedCountError,
  lineMatchesSearch,
  setCountedQty,
  setFrameSeen,
  STOCK_COUNTS_PATH,
  seenFrameOutcome,
  type CountScanResult,
  type StockCountDetail,
  type StockCountLine,
} from '../../lib/stockCounts';
import { CountFramesRow, CountQtyRow } from './CountLineRows';
import { CountScanBox, type CountScanHandle } from './CountScanBox';
import { useStore } from '../../app/StoreContext';
import { PostedCountSummary } from './PostedCountSummary';
import { StockCountStatusBadge } from './StockCountStatusBadge';

type LineFilter = 'all' | 'uncounted' | 'counted';

// One stock count. While it's open: scan into it, type numbers, tick frames.
// What the system expected isn't shown while counting (a blind count; the
// server gives staff only the frames they've seen).
export function StockCountPage() {
  useBack(STOCK_COUNTS_PATH);
  const { isAdmin } = useAuth();
  const { otherStoreName } = useStore();
  const navigate = useNavigate();
  const { countId = '' } = useParams();
  const [detail, setDetail] = useState<StockCountDetail | null>(null);
  const [categoryNames, setCategoryNames] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<LineFilter>('all');
  const [search, setSearch] = useState('');
  const scanBoxRef = useRef<CountScanHandle>(null);
  // Bumped by every change made on this screen (a scan, a typed number, a
  // tick), so a load that started before one doesn't put the old figures back.
  const changeRef = useRef(0);
  // Typed numbers still being saved, which "Done counting" waits for.
  const savesRef = useRef(new Set<Promise<unknown>>());
  const startRequest = useLatestRequest();

  const load = useCallback(async () => {
    const isLatest = startRequest();
    setLoadError(null);
    try {
      for (;;) {
        const changesBefore = changeRef.current;
        const [loaded, names] = await Promise.all([fetchStockCount(countId), fetchCategoryNames()]);
        if (!isLatest()) return;
        // Something changed here while loading: load again, so it's included.
        if (changeRef.current !== changesBefore) continue;
        setDetail(loaded);
        setCategoryNames(names);
        return;
      }
    } catch (err) {
      if (isLatest()) setLoadError(errorMessage(err));
    }
  }, [countId, startRequest]);

  useEffect(() => {
    void load();
  }, [load]);

  // A scan updates its line or frame here; one the screen doesn't have yet
  // (an extra product, a frame that isn't in stock) reloads the count.
  const detailRef = useRef(detail);
  detailRef.current = detail;
  const applyScan = useCallback(
    (result: CountScanResult) => {
      changeRef.current += 1;
      const current = detailRef.current;
      if (!current) return;
      const known =
        result.kind === 'product'
          ? current.lines.some((line) => line.product_id === result.product_id)
          : current.frames.some((frame) => frame.product_unit_id === result.unit_id);
      if (!known) {
        void load();
        return;
      }
      setDetail((latest) => {
        if (!latest) return latest;
        if (result.kind === 'product') {
          return {
            ...latest,
            lines: latest.lines.map((line) =>
              line.product_id === result.product_id
                ? { ...line, counted_qty: Number(result.counted_qty), counted_at: line.counted_at ?? new Date().toISOString() }
                : line,
            ),
          };
        }
        return {
          ...latest,
          frames: latest.frames.map((frame) =>
            frame.product_unit_id === result.unit_id
              ? { ...frame, seen: true, outcome: seenFrameOutcome(frame, latest.count.location_id) }
              : frame,
          ),
        };
      });
    },
    [load],
  );

  // A change the server refused because the count was posted or cancelled
  // meanwhile reloads the screen, which then shows it closed.
  const reloadIfClosed = useCallback(
    (err: unknown) => {
      if (isClosedCountError(err)) void load();
    },
    [load],
  );

  const saveQty = useCallback(
    async (productId: string, qty: number | null) => {
      changeRef.current += 1;
      const save = (async () => {
        // Scans already queued go first, so a typed number isn't added to by one sent before it.
        await scanBoxRef.current?.whenIdle();
        await setCountedQty(countId, productId, qty);
      })();
      savesRef.current.add(save);
      try {
        await save;
      } catch (err) {
        reloadIfClosed(err);
        throw err;
      } finally {
        savesRef.current.delete(save);
      }
      changeRef.current += 1;
      setDetail((current) =>
        current
          ? {
              ...current,
              lines: current.lines.map((line) =>
                line.product_id === productId
                  ? { ...line, counted_qty: qty, counted_at: qty == null ? null : new Date().toISOString() }
                  : line,
              ),
            }
          : current,
      );
    },
    [countId, reloadIfClosed],
  );

  const saveSeen = useCallback(
    async (unitId: string, seen: boolean) => {
      changeRef.current += 1;
      try {
        await setFrameSeen(countId, unitId, seen);
      } catch (err) {
        reloadIfClosed(err);
        throw err;
      }
      // Unticking changes what posting will do (missing, or received since the count began).
      await load();
    },
    [countId, load, reloadIfClosed],
  );

  const sendScan = useCallback((code: string) => scanBoxRef.current?.send(code), []);
  const catchSearchScan = useFieldScanCatcher(sendScan);

  // Numbers still being saved finish before the review loads, so it includes them.
  async function goToReview(path: string) {
    await Promise.allSettled([...savesRef.current, scanBoxRef.current?.whenIdle()]);
    navigate(path);
  }

  const groups = useMemo(() => {
    if (!detail) return [];
    const isCounted = (line: StockCountLine) =>
      line.products?.is_serialized
        ? framesForProduct(detail.frames, line.product_id).some((frame) => frame.seen)
        : line.counted_qty != null;
    const shown = detail.lines.filter(
      (line) =>
        lineMatchesSearch(line, search) &&
        (filter === 'all' || (filter === 'counted' ? isCounted(line) : !isCounted(line))),
    );
    return groupCountLines(shown);
  }, [detail, filter, search]);

  if (loadError) return <LoadError message={loadError} onRetry={() => void load()} />;
  if (!detail) return <Spinner label="Loading the count…" />;

  const { count, lines, frames } = detail;
  const progress = countProgress(lines, frames);
  const isOpen = count.status === 'open';
  // Another store's count can be looked at (and posted by an admin) but only counted at that store (0162).
  const countedElsewhere = otherStoreName(count.location_id);
  const canCount = isOpen && !countedElsewhere;
  // Staff counting an open count aren't told how many frames there are.
  const showFrameTotals = isAdmin || !isOpen;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="space-x-2 text-2xl font-bold text-slate-900">
          <span className="font-mono">{countLabel(count)}</span>
          <StockCountStatusBadge status={count.status} />
        </h1>
        <button
          onClick={() => void load()}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Refresh
        </button>
      </div>
      <p className="text-sm text-slate-600">
        {countAreaLabel(count, categoryNames)} · started {formatDateTime(count.started_at)}
        {staffLabel(count.started_by) ? ` by ${staffLabel(count.started_by)}` : ''}
        {count.note ? ` · ${count.note}` : ''}
      </p>

      {!isOpen && (
        <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          {count.status === 'posted'
            ? `Posted ${formatDateTime(count.posted_at ?? count.started_at)}.`
            : `Cancelled ${formatDateTime(count.cancelled_at ?? count.started_at)}; nothing was changed.`}
        </p>
      )}

      {count.status === 'posted' && <PostedCountSummary countId={count.id} lines={lines} />}

      {isOpen && countedElsewhere && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {countLabel(count)} is counting {countedElsewhere}'s stock. Switch to {countedElsewhere} to count in it.
        </p>
      )}

      {canCount && (
        <CountScanBox
          countId={count.id}
          onCounted={applyScan}
          onCountClosed={() => void load()}
          handleRef={scanBoxRef}
        />
      )}

      {isOpen &&
        (isAdmin ? (
          <Link
            to={`/stock-counts/${count.id}/review`}
            onClick={(e) => {
              if (opensElsewhere(e)) return;
              e.preventDefault();
              void goToReview(`/stock-counts/${count.id}/review`);
            }}
            className="inline-block rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700"
          >
            Done counting: review and post
          </Link>
        ) : (
          <p className="text-sm text-slate-600">When the counting is done, an admin reviews the differences and posts the count.</p>
        ))}

      <p className="text-sm text-slate-600">
        {progress.productsCounted} of {progress.products} product{progress.products === 1 ? '' : 's'} counted
        {progress.frames > 0 || progress.framesSeen > 0
          ? showFrameTotals
            ? ` · ${progress.framesSeen} of ${progress.frames} frame${progress.frames === 1 ? '' : 's'} seen`
            : ` · ${progress.framesSeen} frame${progress.framesSeen === 1 ? '' : 's'} seen`
          : ''}
        . Other registers&apos; scans show after Refresh.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (canCount) catchSearchScan(e, search, setSearch);
          }}
          placeholder="Find a product"
          aria-label="Find a product in the count"
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as LineFilter)}
          aria-label="Which products to show"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="all">All products</option>
          <option value="uncounted">Not counted yet</option>
          <option value="counted">Counted</option>
        </select>
      </div>

      {groups.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">No products to show.</p>
      ) : (
        groups.map((group) => (
          <details key={group.category} open className="rounded-xl border border-slate-200 bg-white">
            <summary className="cursor-pointer px-4 py-2 font-semibold text-slate-800">{group.category}</summary>
            {group.brands.map((brandGroup) => (
              <div key={brandGroup.brand} className="border-t border-slate-100">
                <h3 className="px-4 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {brandGroup.brand}
                </h3>
                <ul className="divide-y divide-slate-100 px-1 pb-1">
                  {brandGroup.lines.map((line) =>
                    line.products?.is_serialized ? (
                      <CountFramesRow
                        key={line.id}
                        line={line}
                        frames={framesForProduct(frames, line.product_id)}
                        onSetSeen={saveSeen}
                        readOnly={!canCount}
                        showTotal={showFrameTotals}
                      />
                    ) : (
                      <CountQtyRow key={line.id} line={line} onSave={saveQty} onScan={sendScan} readOnly={!canCount} />
                    ),
                  )}
                </ul>
              </div>
            ))}
          </details>
        ))
      )}
    </div>
  );
}
