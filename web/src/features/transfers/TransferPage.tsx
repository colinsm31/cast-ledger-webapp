import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useBack, useGuardedLink } from '../../app/BackContext';
import { useStore } from '../../app/StoreContext';
import { useAuth } from '../../auth/AuthContext';
import { LoadError } from '../../components/LoadError';
import { Spinner } from '../../components/Spinner';
import { formatDateTime } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import { productLabel } from '../../lib/purchaseOrders';
import { staffLabel } from '../../lib/staff';
import {
  fetchTransfer,
  frameLabel,
  lineLeftToCome,
  TRANSFERS_PATH,
  transferLabel,
  transferProgress,
  type StockTransfer,
} from '../../lib/transfers';
import { TransferEditor } from './TransferEditor';
import { TransferProgressBadge } from './TransferProgressBadge';
import { SettleTransferForm } from './SettleTransferForm';
import { useStoreName } from './useStoreName';

// One transfer. A draft at this store is edited here; once sent, the store
// it's going to checks in what arrived, and an admin can settle what won't.
export function TransferPage() {
  useBack(TRANSFERS_PATH);
  const { transferId } = useParams<{ transferId: string }>();
  const navigate = useNavigate();
  const { store, hasSeveral } = useStore();
  const { isAdmin } = useAuth();
  const storeName = useStoreName();
  const guardedLink = useGuardedLink();
  const [transfer, setTransfer] = useState<StockTransfer | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!transferId) return;
    setLoadError(null);
    try {
      setTransfer(await fetchTransfer(transferId));
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, [transferId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!hasSeveral) return <Navigate to="/" replace />;
  if (!transferId) {
    return <TransferEditor transfer={null} onSaved={(id) => navigate(`/transfers/${id}`, { replace: true })} />;
  }
  if (loadError) return <LoadError message={loadError} onRetry={() => void load()} />;
  if (!transfer || !store) return <Spinner label="Loading the transfer…" />;

  if (transfer.status === 'draft' && transfer.from_location_id === store.id) {
    return <TransferEditor key={transfer.id} transfer={transfer} onSaved={() => void load()} />;
  }

  const fromName = storeName(transfer.from_location_id);
  const toName = storeName(transfer.to_location_id);
  const isHere = transfer.to_location_id === store.id;
  // The forms start again from what's still on the way after each check-in.
  const settleKey = [
    ...transfer.stock_transfer_lines.map(lineLeftToCome),
    ...transfer.stock_transfer_units.map((frame) => frame.outcome),
  ].join();

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <span className="font-mono">{transferLabel(transfer)}</span>
            <TransferProgressBadge progress={transferProgress(transfer)} />
          </h1>
          <p className="text-sm text-slate-600">
            {fromName} → {toName}
          </p>
        </div>
        {transfer.status !== 'draft' && transfer.status !== 'cancelled' && (
          <Link
            to={`/transfers/${transfer.id}/print`}
            onClick={guardedLink(`/transfers/${transfer.id}/print`)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Packing list
          </Link>
        )}
      </div>

      <TransferTimeline transfer={transfer} />
      {transfer.status === 'draft' && (
        <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
          This draft is being prepared at {fromName}: change or send it there.
        </p>
      )}
      {transfer.note && <p className="text-sm text-slate-700">Note: {transfer.note}</p>}

      <TransferItems transfer={transfer} />

      {transfer.status === 'sent' && isHere && (
        <SettleTransferForm key={`receive-${settleKey}`} mode="receive" transfer={transfer} otherStoreName={fromName} onDone={() => void load()} />
      )}
      {transfer.status === 'sent' && !isHere && (
        <p className="rounded-lg bg-violet-50 p-3 text-sm text-violet-900">On its way: {toName} checks it in when it arrives.</p>
      )}
      {transfer.status === 'sent' && isAdmin && (
        <SettleTransferForm key={`finish-${settleKey}`} mode="finish" transfer={transfer} otherStoreName={fromName} onDone={() => void load()} />
      )}
    </div>
  );
}

// MARK: - Private Components

function TransferTimeline({ transfer }: { transfer: StockTransfer }) {
  const by = (staff: StockTransfer['sent_by']) => (staffLabel(staff) ? ` by ${staffLabel(staff)}` : '');
  return (
    <ul className="space-y-0.5 text-sm text-slate-600">
      <li>Started {formatDateTime(transfer.created_at)}{by(transfer.created_by)}</li>
      {transfer.sent_at && <li>Sent {formatDateTime(transfer.sent_at)}{by(transfer.sent_by)}</li>}
      {transfer.received_at && <li>Finished {formatDateTime(transfer.received_at)}{by(transfer.received_by)}</li>}
      {transfer.cancelled_at && <li>Cancelled {formatDateTime(transfer.cancelled_at)}</li>}
    </ul>
  );
}

function TransferItems({ transfer }: { transfer: StockTransfer }) {
  const sent = transfer.status !== 'draft' && transfer.status !== 'cancelled';
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      {transfer.stock_transfer_lines.length > 0 && (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
              <th className="py-1 font-medium">Item</th>
              <th className="py-1 text-right font-medium">Sent</th>
              {sent && <th className="py-1 text-right font-medium">Arrived</th>}
              {sent && <th className="py-1 text-right font-medium">Back</th>}
              {sent && <th className="py-1 text-right font-medium">Lost</th>}
              {sent && <th className="py-1 text-right font-medium">On the way</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {transfer.stock_transfer_lines.map((line) => (
              <tr key={line.id}>
                <td className="py-1.5 text-slate-900">{productLabel(line.products)}</td>
                <td className="py-1.5 text-right">{Number(line.qty_sent)}</td>
                {sent && <td className="py-1.5 text-right">{Number(line.qty_received)}</td>}
                {sent && <td className="py-1.5 text-right">{Number(line.qty_returned)}</td>}
                {sent && <td className="py-1.5 text-right">{Number(line.qty_lost)}</td>}
                {sent && <td className="py-1.5 text-right font-medium">{lineLeftToCome(line)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {transfer.stock_transfer_units.length > 0 && (
        <ul className="space-y-1 text-sm">
          {transfer.stock_transfer_units.map((frame) => (
            <li key={frame.product_unit_id} className="flex justify-between gap-3">
              <span className="text-slate-900">
                {frameLabel(frame)}
                {frame.status_before === 'demo' && <span className="text-slate-500"> (demo)</span>}
              </span>
              {sent && <span className="text-slate-600">{frame.outcome ?? 'on the way'}</span>}
            </li>
          ))}
        </ul>
      )}
      {transfer.stock_transfer_lines.length === 0 && transfer.stock_transfer_units.length === 0 && (
        <p className="text-sm text-slate-500">Nothing on this transfer.</p>
      )}
    </section>
  );
}
