import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useBack, useConfirmLeave, useGuardedLink, useUnsavedChanges } from '../../app/BackContext';
import { useLatestRequest } from '../../lib/latestRequest';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../auth/AuthContext';
import { useDialog } from '../../components/Dialog';
import { LoadError } from '../../components/LoadError';
import { Spinner } from '../../components/Spinner';
import { formatDateTime } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import { formatMoney } from '../../lib/money';
import {
  draftTotal,
  fetchPoReceipts,
  fetchPurchaseOrder,
  lineOpenQty,
  lineToDraft,
  mergeLineDrafts,
  poDraftProblem,
  poLabel,
  poProgress,
  poTotal,
  PO_NOTE_MAX,
  PURCHASE_ORDERS_TAB,
  productToLineDraft,
  savePurchaseOrder,
  setPurchaseOrderStatus,
  type OrderableProduct,
  type PoReceipt,
  type PoLineDraft,
  type PurchaseOrder,
  type PurchaseOrderAction,
} from '../../lib/purchaseOrders';
import { fetchVendors, type Vendor } from '../../lib/vendors';
import { PoProductSearch } from './PoProductSearch';
import { PoProgressBadge } from './PoProgressBadge';
import { PoReceiptsList } from './PoReceiptsList';
import { EmailPurchaseOrder } from './EmailPurchaseOrder';
import { NotificationLog } from '../../components/NotificationLog';
import { useStore } from '../../app/StoreContext';
import { useStoreName } from '../transfers/useStoreName';

const inputClass =
  'w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500';

// One purchase order. Admins build and edit it while it's a draft or sent, and
// send, close or cancel it; everyone sees what's ordered, received and open.
export function PurchaseOrderPage() {
  const { poId } = useParams<{ poId: string }>();
  const isNew = !poId;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Lines handed over from the reorder suggestions: a new order starts with
  // them; an existing draft adds them to its own lines once it has loaded.
  const location = useLocation();
  const handedState = location.state as { lines?: PoLineDraft[]; addLines?: PoLineDraft[]; deliverTo?: string | null } | null;
  const handedLines = isNew ? (handedState?.lines ?? []) : [];
  const linesToAdd = useRef<PoLineDraft[]>(isNew ? [] : (handedState?.addLines ?? []));
  // A vendor in the address must be an id (a mistyped link starts with none).
  const vendorParam = searchParams.get('vendor') ?? '';
  const startingVendor = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vendorParam) ? vendorParam : '';
  const { isAdmin } = useAuth();
  const { confirm } = useDialog();
  const { store, stores, hasSeveral } = useStore();
  const storeName = useStoreName();
  useBack(PURCHASE_ORDERS_TAB);

  const [order, setOrder] = useState<PurchaseOrder | null>(null);
  const [receipts, setReceipts] = useState<PoReceipt[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [vendorId, setVendorId] = useState(startingVendor);
  const [lines, setLines] = useState<PoLineDraft[]>(handedLines);
  const [note, setNote] = useState('');
  // The store it's delivered to: this register's for a new order (0161).
  // A new order from one store's reorder list goes to that store.
  const [deliverTo, setDeliverTo] = useState((isNew && handedState?.deliverTo) || store?.id || '');
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailCount, setEmailCount] = useState(0);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [vendorList, loaded, receiptList] = await Promise.all([
        isAdmin ? fetchVendors() : Promise.resolve([] as Vendor[]),
        poId ? fetchPurchaseOrder(poId) : Promise.resolve(null),
        poId ? fetchPoReceipts(poId) : Promise.resolve([] as PoReceipt[]),
      ]);
      setVendors(vendorList);
      // A vendor named in the address that isn't an active vendor starts with none.
      if (!poId) {
        setVendorId((current) => (vendorList.some((vendor) => vendor.id === current && vendor.is_active) ? current : ''));
      }
      setReceipts(receiptList);
      if (loaded) {
        setOrder(loaded);
        setVendorId(loaded.vendor_id);
        setNote(loaded.note ?? '');
        setDeliverTo(loaded.location_id);
        // Lines handed over are added on every load until they're saved, so a
        // second load (React runs effects twice in development) can't drop them.
        // Only a draft takes the handed lines; one sent or closed meanwhile doesn't.
        const adding = loaded.status === 'draft' ? linesToAdd.current : [];
        if (loaded.status !== 'draft' && linesToAdd.current.length > 0) {
          linesToAdd.current = [];
          setError(`${poLabel(loaded)} is no longer a draft, so the lines from Reorder weren't added.`);
        }
        setLines(mergeLineDrafts(loaded.po_lines.map(lineToDraft), adding));
        setDirty(adding.length > 0);
      }
    } catch (err) {
      setLoadError(errorMessage(err));
    }
    setLoading(false);
  }, [poId, isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  // Forget the handed lines in the browser's history, so reloading the page
  // doesn't add them a second time (they're held in linesToAdd until saved).
  useEffect(() => {
    if (handedState?.addLines) navigate(location.pathname, { replace: true, state: null });
  }, [handedState, navigate, location.pathname]);

  const editable = isAdmin && (isNew || order?.status === 'draft' || order?.status === 'sent');
  useUnsavedChanges(Boolean(editable) && (dirty || (isNew && lines.length > 0)));
  const confirmLeave = useConfirmLeave();
  const guardedLink = useGuardedLink();
  const startSkuRequest = useLatestRequest();

  // A new vendor's codes for the products on the order: each product's vendor
  // SKU when it's usually ordered from that vendor, otherwise none. Changing
  // vendor again before the codes arrive throws the older answer away.
  async function refillVendorSkus(nextVendorId: string) {
    const isLatest = startSkuRequest();
    const ids = lines.map((line) => line.productId);
    if (!nextVendorId || ids.length === 0) {
      setLines((current) => current.map((line) => ({ ...line, vendorSku: '' })));
      return;
    }
    const { data, error: skuError } = await supabase
      .from('products')
      .select('id, vendor_id, vendor_sku')
      .in('id', ids);
    if (!isLatest()) return;
    if (skuError) {
      setError(`Couldn't fill in the vendor's codes: ${errorMessage(skuError)}`);
      return;
    }
    const byId = new Map((data ?? []).map((row) => [row.id as string, row as { vendor_id: string | null; vendor_sku: string | null }]));
    setLines((current) =>
      current.map((line) => {
        const product = byId.get(line.productId);
        return { ...line, vendorSku: product?.vendor_id === nextVendorId ? (product.vendor_sku ?? '') : '' };
      }),
    );
  }

  function changeLines(next: PoLineDraft[]) {
    setLines(next);
    setDirty(true);
  }

  function updateLine(index: number, patch: Partial<PoLineDraft>) {
    changeLines(lines.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  function addProduct(product: OrderableProduct) {
    const existing = lines.findIndex((line) => line.productId === product.id);
    if (existing >= 0) {
      const qty = Number(lines[existing].qty) || 0;
      updateLine(existing, { qty: String(qty + 1) });
      return;
    }
    changeLines([...lines, productToLineDraft(product, vendorId)]);
  }

  async function save(): Promise<string | null> {
    const problem = poDraftProblem(vendorId, lines, note);
    if (problem) {
      setError(problem);
      return null;
    }
    setBusy(true);
    setError(null);
    try {
      const id = await savePurchaseOrder(order?.id ?? null, vendorId, lines, note, hasSeveral ? deliverTo || null : null);
      linesToAdd.current = [];
      setBusy(false);
      if (isNew) {
        navigate(`/purchase-orders/${id}`, { replace: true });
      } else {
        await load();
      }
      return id;
    } catch (err) {
      setBusy(false);
      setError(errorMessage(err));
      return null;
    }
  }

  async function runAction(action: PurchaseOrderAction) {
    if (!order) return;
    const label = poLabel(order);
    const questions: Record<PurchaseOrderAction, { title: string; message: string; confirmLabel: string }> = {
      send: {
        title: `Mark ${label} sent?`,
        message: 'Use this when you have sent the order to the vendor yourself (by phone, their website, or a printout).',
        confirmLabel: 'Mark sent',
      },
      close: {
        title: `Close ${label}?`,
        message: "Stop waiting for the rest: what hasn't come in is dropped from the order. This can't be undone.",
        confirmLabel: 'Close order',
      },
      cancel: {
        title: `Cancel ${label}?`,
        message: "Nothing has been received on it. A cancelled order can't be reopened.",
        confirmLabel: 'Cancel order',
      },
    };
    if (dirty) {
      setError('Save your changes first.');
      return;
    }
    const ok = await confirm({ ...questions[action], tone: action === 'send' ? 'default' : 'danger', cancelLabel: 'Back' });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await setPurchaseOrderStatus(order.id, action);
    } catch (err) {
      setError(errorMessage(err));
    }
    await load();
    setBusy(false);
  }

  if (loading) return <Spinner label="Loading…" />;
  if (loadError) return <LoadError message={loadError} onRetry={() => void load()} />;
  if (!isNew && !order) return null;
  if (isNew && !isAdmin) {
    return <p className="text-sm text-slate-600">Only an admin can create purchase orders.</p>;
  }

  const progress = order ? poProgress(order) : 'draft';
  const anythingReceived = order?.po_lines.some((line) => Number(line.qty_received) > 0) ?? false;
  const vendorChoices = vendors.filter((vendor) => vendor.is_active || vendor.id === vendorId);
  const vendorName = order?.vendors?.name ?? vendors.find((vendor) => vendor.id === vendorId)?.name ?? '';

  return (
    <div className="max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold text-slate-900">{order ? poLabel(order) : 'New purchase order'}</h1>
        {order && <PoProgressBadge progress={progress} />}
      </div>
      {order && (
        <p className="text-sm text-slate-500">
          Created {formatDateTime(order.created_at)}
          {order.sent_at && ` · sent ${formatDateTime(order.sent_at)}`}
          {order.closed_at && ` · ${order.status} ${formatDateTime(order.closed_at)}`}
        </p>
      )}

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        {editable && !anythingReceived ? (
          <label className="block max-w-sm space-y-1">
            <span className="text-xs font-medium text-slate-500">Vendor *</span>
            <select
              value={vendorId}
              onChange={(e) => {
                // The other vendor's SKUs don't apply to this one (4C review 2: refill
                // them from the products this vendor usually supplies).
                if (e.target.value !== vendorId) void refillVendorSkus(e.target.value);
                setVendorId(e.target.value);
                setDirty(true);
              }}
              className={inputClass}
            >
              <option value="">Choose</option>
              {vendorChoices.map((vendor) => (
                <option key={vendor.id} value={vendor.id}>
                  {vendor.name}
                  {vendor.is_active ? '' : ' (inactive)'}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="text-sm">
            <span className="text-slate-500">Vendor: </span>
            {isAdmin ? (
              <Link
                to={`/vendors/${vendorId}`}
                onClick={guardedLink(`/vendors/${vendorId}`)}
                className="font-medium text-blue-700 hover:underline"
              >
                {vendorName}
              </Link>
            ) : (
              <span className="font-medium text-slate-900">{vendorName}</span>
            )}
          </p>
        )}

        {hasSeveral &&
          (editable && !anythingReceived ? (
            <label className="block max-w-sm space-y-1">
              <span className="text-xs font-medium text-slate-500">Deliver to</span>
              <select
                value={deliverTo}
                onChange={(e) => {
                  setDeliverTo(e.target.value);
                  setDirty(true);
                }}
                className={inputClass}
              >
                {stores.map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {choice.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="text-sm">
              <span className="text-slate-500">Delivered to: </span>
              <span className="font-medium text-slate-900">{storeName(deliverTo)}</span>
            </p>
          ))}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="py-2 pr-2 font-medium">Product</th>
                <th className="py-2 pr-2 font-medium">Vendor SKU</th>
                <th className="w-20 py-2 pr-2 text-right font-medium">Qty</th>
                <th className="w-24 py-2 pr-2 text-right font-medium">Unit cost</th>
                {order && order.status !== 'draft' && <th className="py-2 pr-2 text-right font-medium">Received</th>}
                {order && order.status !== 'draft' && <th className="py-2 pr-2 text-right font-medium">Open</th>}
                {editable && <th className="w-8" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((line, index) => {
                const saved = order?.po_lines.find((row) => row.product_id === line.productId);
                return (
                  <tr key={line.productId}>
                    <td className="py-2 pr-2 text-slate-900">{line.label}</td>
                    <td className="py-2 pr-2">
                      {editable ? (
                        <input
                          aria-label={`Vendor SKU for ${line.label}`}
                          value={line.vendorSku}
                          maxLength={60}
                          onChange={(e) => updateLine(index, { vendorSku: e.target.value })}
                          className={inputClass}
                        />
                      ) : (
                        <span className="font-mono text-slate-600">{line.vendorSku}</span>
                      )}
                    </td>
                    <td className="py-2 pr-2 text-right">
                      {editable ? (
                        <input
                          aria-label={`Quantity of ${line.label}`}
                          value={line.qty}
                          inputMode={line.isSerialized ? 'numeric' : 'decimal'}
                          onChange={(e) => updateLine(index, { qty: e.target.value })}
                          className={`${inputClass} text-right`}
                        />
                      ) : (
                        line.qty
                      )}
                    </td>
                    <td className="py-2 pr-2 text-right">
                      {editable ? (
                        <input
                          aria-label={`Unit cost of ${line.label}`}
                          value={line.unitCost}
                          inputMode="decimal"
                          onChange={(e) => updateLine(index, { unitCost: e.target.value })}
                          className={`${inputClass} text-right`}
                        />
                      ) : line.unitCost ? (
                        `$${line.unitCost}`
                      ) : (
                        '—'
                      )}
                    </td>
                    {order && order.status !== 'draft' && (
                      <td className="py-2 pr-2 text-right">{saved ? Number(saved.qty_received) : 0}</td>
                    )}
                    {order && order.status !== 'draft' && (
                      <td className="py-2 pr-2 text-right font-medium">{saved ? lineOpenQty(saved, order.status) : '—'}</td>
                    )}
                    {editable && (
                      <td className="py-2 text-right">
                        {line.received === 0 && (
                          <button
                            aria-label={`Remove ${line.label}`}
                            onClick={() => changeLines(lines.filter((_, i) => i !== index))}
                            className="rounded px-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            ✕
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
              {lines.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-3 text-slate-500">
                    No products yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="text-right text-sm text-slate-700">
          Total at unit cost:{' '}
          <span className="font-semibold">{editable ? draftTotal(lines) : formatMoney(poTotal(order?.po_lines ?? []))}</span>
        </p>

        {editable && vendorId && <PoProductSearch vendorId={vendorId} onPick={addProduct} />}
        {editable && !vendorId && <p className="text-sm text-slate-500">Choose a vendor, then add products.</p>}

        {editable ? (
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-500">Note (printed on the order)</span>
            <textarea
              value={note}
              maxLength={PO_NOTE_MAX}
              rows={2}
              onChange={(e) => {
                setNote(e.target.value);
                setDirty(true);
              }}
              className={inputClass}
            />
          </label>
        ) : (
          order?.note && <p className="text-sm text-slate-700">Note: {order.note}</p>
        )}
      </section>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex flex-wrap gap-2">
        {order?.status === 'sent' && (
          <button
            onClick={() => (dirty ? setError('Save your changes first.') : navigate(`/purchase-orders/${order.id}/receive`))}
            disabled={busy}
            className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
          >
            Receive delivery
          </button>
        )}
        {editable && (
          <button
            onClick={() => void save()}
            disabled={busy || (!isNew && !dirty)}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? 'Saving…' : isNew ? 'Save draft' : 'Save changes'}
          </button>
        )}
        {isAdmin && order?.status === 'draft' && (
          <button
            onClick={() => void runAction('send')}
            disabled={busy}
            className="rounded-lg border border-blue-300 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
          >
            Mark sent
          </button>
        )}
        {isAdmin && order && (order.status === 'draft' || order.status === 'sent') && !anythingReceived && (
          <button
            onClick={() => void runAction('cancel')}
            disabled={busy}
            className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            Cancel order
          </button>
        )}
        {isAdmin && order?.status === 'sent' && anythingReceived && (
          <button
            onClick={() => void runAction('close')}
            disabled={busy}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Close short
          </button>
        )}
        {order && (
          <Link
            to={`/purchase-orders/${order.id}/print`}
            onClick={guardedLink(`/purchase-orders/${order.id}/print`)}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Print / PDF
          </Link>
        )}
        <button
          onClick={async () => {
            if (await confirmLeave()) navigate(PURCHASE_ORDERS_TAB);
          }}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
        >
          {isNew ? 'Cancel' : 'Done'}
        </button>
      </div>
      {isAdmin && order && (order.status === 'draft' || order.status === 'sent') && (
        <EmailPurchaseOrder
          key={`${order.id}:${order.vendor_id}`}
          order={order}
          vendorEmail={vendors.find((vendor) => vendor.id === order.vendor_id)?.email ?? ''}
          unsavedChanges={dirty}
          onQueued={() => {
            setEmailCount((count) => count + 1);
            void load();
          }}
        />
      )}
      {order && receipts.length > 0 && <PoReceiptsList order={order} receipts={receipts} />}
      {isAdmin && order && (
        <NotificationLog
          filter={{ purchaseOrderId: order.id }}
          title="Emails to the vendor"
          refreshKey={emailCount}
          emptyText="Not emailed yet."
        />
      )}
    </div>
  );
}
