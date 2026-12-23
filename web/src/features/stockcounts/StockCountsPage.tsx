import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useBack } from '../../app/BackContext';
import { LoadError } from '../../components/LoadError';
import { Spinner } from '../../components/Spinner';
import { formatDateTime } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import { staffLabel } from '../../lib/staff';
import { fetchCategoryNames } from '../../lib/categoryNames';
import { countAreaLabel, countLabel, fetchStockCounts, type StockCount } from '../../lib/stockCounts';
import { StockCountStatusBadge } from './StockCountStatusBadge';
import { useStore } from '../../app/StoreContext';

// Stock counts: this store's open one (if any) to carry on with, a button to
// start one, and every earlier count, newest first. Each store counts its own
// stock, one open count at a time (0162).
export function StockCountsPage() {
  useBack('/');
  const { store, hasSeveral, otherStoreName } = useStore();
  const [counts, setCounts] = useState<StockCount[] | null>(null);
  const [categoryNames, setCategoryNames] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [loaded, names] = await Promise.all([fetchStockCounts(), fetchCategoryNames()]);
      setCounts(loaded);
      setCategoryNames(names);
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError) return <LoadError message={loadError} onRetry={() => void load()} />;
  if (!counts) return <Spinner label="Loading stock counts…" />;

  const open = counts.find((count) => count.status === 'open' && count.location_id === store?.id) ?? null;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Stock counts</h1>

      {open ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4">
          <div className="text-sm text-slate-700">
            <span className="font-mono font-semibold text-slate-900">{countLabel(open)}</span> is open:{' '}
            {countAreaLabel(open, categoryNames)}. Only one count {hasSeveral ? 'per store ' : ''}can be open at a time.
          </div>
          <Link
            to={`/stock-counts/${open.id}`}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Carry on counting
          </Link>
        </div>
      ) : (
        <Link
          to="/stock-counts/new"
          className="inline-block rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          + Start a count
        </Link>
      )}

      {counts.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">No stock counts yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {counts.map((count) => (
            <li key={count.id}>
              <Link
                to={`/stock-counts/${count.id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50"
              >
                <span className="space-x-2">
                  <span className="font-mono font-medium text-slate-900">{countLabel(count)}</span>
                  <span className="text-slate-700">{countAreaLabel(count, categoryNames)}</span>
                  {otherStoreName(count.location_id) && (
                    <span className="text-xs text-slate-500">at {otherStoreName(count.location_id)}</span>
                  )}
                  <StockCountStatusBadge status={count.status} />
                </span>
                <span className="text-sm text-slate-500">
                  {formatDateTime(count.posted_at ?? count.cancelled_at ?? count.started_at)}
                  {staffLabel(count.started_by) ? ` · started by ${staffLabel(count.started_by)}` : ''}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
