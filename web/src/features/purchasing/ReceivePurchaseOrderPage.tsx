import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useBack, useConfirmLeave, useUnsavedChanges } from '../../app/BackContext';
import { useDialog } from '../../components/Dialog';
import { LoadError } from '../../components/LoadError';
import { useStore } from '../../app/StoreContext';
import { Spinner } from '../../components/Spinner';
import { errorMessage } from '../../lib/errors';
import {
  emptyReceiveLine,
  fetchPurchaseOrder,
  lineOpenQty,
  poLabel,
  productLabel,
  receiveEntered,
  receiveLineQty,
  receiveProblem,
  receivePurchaseOrder,
  type PurchaseOrder,
  type ReceiveLineDraft,
} from '../../lib/purchaseOrders';
import { UnitBarcodeScanner } from '../products/UnitBarcodeScanner';

const inputClass =
  'w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500';
const NOTE_MAX = 500;

// Checking in a delivery against its order (any staff member): how many of each
// line arrived, one scan per racquet frame, and the cost if it changed (0127).
export function ReceivePurchaseOrderPage() {
  const { poId = '' } = useParams<{ poId: string }>();
  const navigate = useNavigate();
  const { confirm } = useDialog();
  const { otherStoreName } = useStore();
  const orderPath = `/purchase-orders/${poId}`;
  useBack(orderPath);

  const [order, setOrder] = useState<PurchaseOrder | null>(null);
  const [drafts, setDrafts] = useState<Record<string, ReceiveLineDraft>>({});
  const [note, setNote] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Racquet lines whose scans are still being looked up: Receive waits for them.
  const [checkingLines, setCheckingLines] = useState<Set<string>>(new Set());
  const anythingEntered = receiveEntered(order?.po_lines ?? [], drafts, note);
  useUnsavedChanges(anythingEntered && !busy);
  const confirmLeave = useConfirmLeave();

  function setLineChecking(lineId: string, checking: boolean) {
    setCheckingLines((current) => {
      const next = new Set(current);
      if (checking) next.add(lineId);
      else next.delete(lineId);
      return next;
    });
  }

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const loaded = await fetchPurchaseOrder(poId);
      setOrder(loaded);
      setDrafts(Object.fromEntries(loaded.po_lines.map((line) => [line.id, emptyReceiveLine(line)])));
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, [poId]);

  useEffect(() => {
    void load();
  }, [load]);

  function updateDraft(lineId: string, patch: Partial<ReceiveLineDraft>) {
    setDrafts((current) => ({ ...current, [lineId]: { ...current[lineId], ...patch } }));
  }

  function fillAllOpen() {
    if (!order) return;
    setDrafts((current) =>
      Object.fromEntries(
        order.po_lines.map((line) => {
          const draft = current[line.id];
          // Racquets still need each frame scanned, so only counted lines fill in.
          if (line.products?.is_serialized) return [line.id, draft];
          return [line.id, { ...draft, qty: String(lineOpenQty(line, order.status)) }];
        }),
      ),
    );
  }

  async function submit() {
    if (!order) return;
    const problem = receiveProblem(order, drafts);
    if (problem) {
      setError(problem);
      return;
    }
    const units = order.po_lines.reduce((sum, line) => sum + receiveLineQty(line, drafts[line.id]), 0);
    const ok = await confirm({
      title: `Receive ${units} item${units === 1 ? '' : 's'} on ${poLabel(order)}?`,
      message: "They go into stock now. A delivery can't be undone here (fix a mistake with a stock adjustment).",
      confirmLabel: 'Receive',
      cancelLabel: 'Back',
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await receivePurchaseOrder(order, drafts, note);
      navigate(orderPath, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  if (loadError) return <LoadError message={loadError} onRetry={() => void load()} />;
  if (!order) return <Spinner label="Loading…" />;
  if (order.status !== 'sent') {
    return (
      <p className="text-sm text-slate-600">
        {order.status === 'draft'
          ? `${poLabel(order)} is still a draft; an admin marks it sent before it's received.`
          : `${poLabel(order)} is ${order.status}; nothing more can be received on it.`}
      </p>
    );
  }

  const openLines = order.po_lines.filter((line) => lineOpenQty(line, order.status) > 0);
  // Checked in here, it still goes into the store the order is for (0161).
  const deliveredElsewhere = otherStoreName(order.location_id);

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Receive {poLabel(order)}</h1>
        <p className="text-sm text-slate-500">{order.vendors?.name}</p>
      </div>
      {deliveredElsewhere && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {poLabel(order)} is for {deliveredElsewhere}: what you check in goes into {deliveredElsewhere}'s stock, not this store's.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">Enter how many of each arrived. Leave a line empty if none came.</p>
        <button onClick={fillAllOpen} className="text-sm font-medium text-blue-600 hover:underline">
          Fill in everything still open
        </button>
      </div>

      <ul className="space-y-3">
        {openLines.map((line) => {
          const draft = drafts[line.id];
          const open = lineOpenQty(line, order.status);
          const label = productLabel(line.products);
          return (
            <li key={line.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium text-slate-900">{label}</p>
                <p className="text-sm text-slate-500">
                  {line.vendor_sku && <span className="font-mono">{line.vendor_sku} · </span>}
                  {Number(line.qty_received)} of {Number(line.qty_ordered)} in · <span className="font-medium">{open} open</span>
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                {!line.products?.is_serialized && (
                  <label className="block w-28 space-y-1">
                    <span className="text-xs font-medium text-slate-500">Arrived</span>
                    <input
                      aria-label={`How many ${label} arrived`}
                      value={draft.qty}
                      inputMode="decimal"
                      onChange={(e) => updateDraft(line.id, { qty: e.target.value })}
                      className={`${inputClass} text-right`}
                    />
                  </label>
                )}
                <label className="block w-28 space-y-1">
                  <span className="text-xs font-medium text-slate-500">Unit cost</span>
                  <input
                    aria-label={`Unit cost of ${label}`}
                    value={draft.unitCost}
                    inputMode="decimal"
                    onChange={(e) => updateDraft(line.id, { unitCost: e.target.value })}
                    className={`${inputClass} text-right`}
                  />
                </label>
              </div>
              {line.products?.is_serialized && (
                <div className="space-y-1">
                  <p className="text-sm text-slate-600">
                    Scan each frame&apos;s barcode ({draft.barcodes.length} of {open}).
                  </p>
                  <UnitBarcodeScanner
                    barcodes={draft.barcodes}
                    max={open}
                    autoFocus={false}
                    onChange={(update) =>
                      setDrafts((current) => ({
                        ...current,
                        [line.id]: { ...current[line.id], barcodes: update(current[line.id].barcodes) },
                      }))
                    }
                    onCheckingChange={(checking) => setLineChecking(line.id, checking)}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <label className="block space-y-1">
        <span className="text-xs font-medium text-slate-500">Note (optional, e.g. packing slip number)</span>
        <input value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} className={inputClass} />
      </label>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-2">
        <button
          onClick={() => void submit()}
          disabled={busy || checkingLines.size > 0}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? 'Receiving…' : 'Receive'}
        </button>
        <button
          onClick={async () => {
            if (await confirmLeave()) navigate(orderPath);
          }}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
