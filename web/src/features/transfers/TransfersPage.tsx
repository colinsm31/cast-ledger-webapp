import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useBack } from '../../app/BackContext';
import { useStore } from '../../app/StoreContext';
import { LoadError } from '../../components/LoadError';
import { Spinner } from '../../components/Spinner';
import { formatDateTime } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import {
  fetchTransfers,
  fetchTransfersWaitingAt,
  transferItemCount,
  transferLabel,
  transferProgress,
  type StockTransfer,
} from '../../lib/transfers';
import { TransferProgressBadge } from './TransferProgressBadge';
import { useStoreName } from './useStoreName';

// Transfers between stores: what's on its way here to check in, a button to
// send stock to another store, and every transfer, newest first. Only shown
// once the shop has more than one store.
export function TransfersPage() {
  useBack('/');
  const { store, hasSeveral } = useStore();
  const storeName = useStoreName();
  const [transfers, setTransfers] = useState<StockTransfer[] | null>(null);
  const [waiting, setWaiting] = useState<StockTransfer[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const storeId = store?.id;
  const load = useCallback(async () => {
    if (!storeId) return;
    setLoadError(null);
    try {
      const [latest, waitingHere] = await Promise.all([fetchTransfers(), fetchTransfersWaitingAt(storeId)]);
      setWaiting(waitingHere);
      setTransfers(latest);
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, [storeId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!hasSeveral) return <Navigate to="/" replace />;
  if (loadError) return <LoadError message={loadError} onRetry={() => void load()} />;
  if (!transfers || !store) return <Spinner label="Loading transfers…" />;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Transfers</h1>
        <Link
          to="/transfers/new"
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          + Send stock to another store
        </Link>
      </div>

      {waiting.length > 0 && (
        <section className="space-y-2 rounded-xl border border-violet-200 bg-violet-50 p-4">
          <h2 className="text-sm font-semibold text-violet-900">On the way to {store.name}: check them in when they arrive</h2>
          <ul className="space-y-1">
            {waiting.map((transfer) => (
              <li key={transfer.id}>
                <Link to={`/transfers/${transfer.id}`} className="text-sm text-violet-900 hover:underline">
                  <span className="font-mono font-semibold">{transferLabel(transfer)}</span> from{' '}
                  {storeName(transfer.from_location_id)} · {transferItemCount(transfer)} items · sent{' '}
                  {formatDateTime(transfer.sent_at ?? transfer.created_at)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {transfers.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">No transfers yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {transfers.map((transfer) => (
            <li key={transfer.id}>
              <Link
                to={`/transfers/${transfer.id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50"
              >
                <span className="space-x-2">
                  <span className="font-mono font-medium text-slate-900">{transferLabel(transfer)}</span>
                  <span className="text-slate-700">
                    {storeName(transfer.from_location_id)} → {storeName(transfer.to_location_id)}
                  </span>
                  <TransferProgressBadge progress={transferProgress(transfer)} />
                </span>
                <span className="text-sm text-slate-500">
                  {transferItemCount(transfer)} items ·{' '}
                  {formatDateTime(transfer.received_at ?? transfer.sent_at ?? transfer.cancelled_at ?? transfer.created_at)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
