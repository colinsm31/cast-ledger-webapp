import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { LoadError } from '../../components/LoadError';
import { Spinner } from '../../components/Spinner';
import { formatDate } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import { formatMoney } from '../../lib/money';
import {
  fetchPurchaseOrders,
  isOpenOrder,
  poLabel,
  poProgress,
  poTotal,
  type PurchaseOrder,
} from '../../lib/purchaseOrders';
import { PoProgressBadge } from './PoProgressBadge';

// Every purchase order, newest first: open ones (draft or sent) by default.
export function PurchaseOrdersList() {
  const { isAdmin } = useAuth();
  const [orders, setOrders] = useState<PurchaseOrder[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setOrders(await fetchPurchaseOrders());
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError) return <LoadError message={loadError} onRetry={() => void load()} />;
  if (!orders) return <Spinner label="Loading purchase orders…" />;

  // Staff only see orders that have been sent: a draft isn't ready to receive.
  const visible = isAdmin ? orders : orders.filter((order) => order.status !== 'draft');
  const shown = showAll ? visible : visible.filter(isOpenOrder);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {isAdmin ? (
          <Link
            to="/purchase-orders/new"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            + New purchase order
          </Link>
        ) : (
          <p className="text-sm text-slate-500">Open an order to receive what&apos;s arrived.</p>
        )}
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          Show received, closed and cancelled
        </label>
      </div>
      {shown.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
          {showAll ? 'No purchase orders yet.' : 'No open purchase orders.'}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {shown.map((order) => (
            <li key={order.id}>
              <Link
                to={`/purchase-orders/${order.id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50"
              >
                <span className="space-x-2">
                  <span className="font-mono font-medium text-slate-900">{poLabel(order)}</span>
                  <span className="text-slate-700">{order.vendors?.name}</span>
                  <PoProgressBadge progress={poProgress(order)} />
                </span>
                <span className="text-sm text-slate-500">
                  {order.po_lines.length} line{order.po_lines.length === 1 ? '' : 's'}
                  {isAdmin && ` · ${formatMoney(poTotal(order.po_lines))}`}
                  {' · '}
                  {formatDate(order.sent_at ?? order.created_at)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
