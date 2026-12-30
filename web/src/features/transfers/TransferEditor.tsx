import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUnsavedChanges } from '../../app/BackContext';
import { useStore } from '../../app/StoreContext';
import { errorMessage } from '../../lib/errors';
import { fetchAvailable } from '../../lib/locations';
import { productLabel } from '../../lib/purchaseOrders';
import { useSettings } from '../../lib/settings';
import { statusText } from '../../lib/unitStatus';
import {
  addTransferFrame,
  addTransferLine,
  cancelTransfer,
  emptyTransferDraft,
  findFrameHere,
  saveTransfer,
  sendTransfer,
  TRANSFER_NOTE_MAX,
  TRANSFERS_PATH,
  transferDraftProblem,
  transferLabel,
  transferStockWarning,
  transferToDraft,
  type StockTransfer,
  type TransferDraft,
} from '../../lib/transfers';
import type { ProductAvailable, ProductUnitStatus } from '../../types/domain';
import { PoProductSearch } from '../purchasing/PoProductSearch';
import { QueuedScanBox } from '../scan/QueuedScanBox';
import { useScanQueue } from '../scan/useScanQueue';

const inputClass =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500';
const SENDABLE_FRAME: ProductUnitStatus[] = ['in_stock', 'demo'];

// A transfer being prepared at this store: where it goes, counted items by
// quantity, racquet frames by barcode, and a note. Saved as a draft, or sent:
// sending takes everything out of this store's stock.
export function TransferEditor({ transfer, onSaved }: { transfer: StockTransfer | null; onSaved: (id: string) => void }) {
  const navigate = useNavigate();
  const { store, stores } = useStore();
  const { settings } = useSettings();
  const [draft, setDraft] = useState<TransferDraft>(() => (transfer ? transferToDraft(transfer) : emptyTransferDraft()));
  // The draft as of the latest change, so a scan that lands before the screen
  // redraws adds to it rather than to an older one.
  const draftRef = useRef(draft);
  // The draft on the server: kept once saved, so sending again after a refused
  // send uses it rather than starting another transfer.
  const [savedId, setSavedId] = useState<string | null>(transfer?.id ?? null);
  const [savedDraft, setSavedDraft] = useState(draft);
  const [stockHere, setStockHere] = useState<Map<string, ProductAvailable> | null>(null);
  const [stockError, setStockError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useUnsavedChanges(JSON.stringify(draft) !== JSON.stringify(savedDraft));

  // For the warnings on each item; the server has the last word when it's sent.
  useEffect(() => {
    let active = true;
    void fetchAvailable().then(({ data, error: err }) => {
      if (!active) return;
      if (err) setStockError(`Couldn't check what's on hand here: ${errorMessage(err)}`);
      else setStockHere(new Map((data ?? []).map((row) => [row.product_id, row])));
    });
    return () => {
      active = false;
    };
  }, []);

  const destinations = stores.filter((candidate) => candidate.id !== store?.id);

  function update(change: (current: TransferDraft) => Partial<TransferDraft>) {
    draftRef.current = { ...draftRef.current, ...change(draftRef.current) };
    setDraft(draftRef.current);
    setMessage(null);
  }

  // A scan refused since Save or Send was last pressed (see save).
  const refusedRef = useRef<string | null>(null);
  function refuseScan(reason: string) {
    refusedRef.current = reason;
    setError(reason);
  }

  // Frames wait their turn in the shared scan queue, so none is lost when two
  // are scanned quickly.
  const frameQueue = useScanQueue<Awaited<ReturnType<typeof findFrameHere>>>({
    lookup: findFrameHere,
    onResult: (code, frame) => {
      if (!frame) {
        refuseScan(`No frame ${code} at ${store?.name ?? 'this store'}.`);
      } else if (!SENDABLE_FRAME.includes(frame.status as ProductUnitStatus)) {
        refuseScan(`Frame ${code} is ${statusText(frame.status as ProductUnitStatus)}, so it can't be sent.`);
      } else if (draftRef.current.frames.some((added) => added.unitId === frame.id)) {
        refuseScan(`Frame ${code} is already on the list.`);
      } else {
        setError(null);
        update((current) => ({ frames: addTransferFrame(current.frames, { unitId: frame.id, label: frame.label }) }));
      }
    },
    onRefuse: refuseScan,
  });

  async function save(send: boolean) {
    setBusy(true);
    refusedRef.current = null;
    await frameQueue.whenIdle();
    if (refusedRef.current) {
      // Scanned just before the click and refused: it would be left out unnoticed.
      setError(refusedRef.current);
      setBusy(false);
      return;
    }
    const toSave = draftRef.current;
    const problem = transferDraftProblem(toSave, { sending: send });
    if (problem) {
      setError(problem);
      setBusy(false);
      return;
    }
    setError(null);
    try {
      const id = await saveTransfer(savedId, toSave);
      setSavedId(id);
      setSavedDraft(toSave);
      if (send) await sendTransfer(id);
      setMessage(send ? null : 'Draft saved.');
      onSaved(id);
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  async function cancel() {
    if (!savedId) {
      navigate(TRANSFERS_PATH);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await cancelTransfer(savedId);
      onSaved(savedId);
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">
        {transfer ? <span className="font-mono">{transferLabel(transfer)}</span> : 'Send stock to another store'}
        <span className="ml-2 text-base font-normal text-slate-500">from {store?.name}</span>
      </h1>

      <label className="block space-y-1">
        <span className="text-sm font-medium text-slate-700">Send to</span>
        <select
          value={draft.toLocationId}
          onChange={(e) => update(() => ({ toLocationId: e.target.value }))}
          className={inputClass}
        >
          <option value="">Choose a store…</option>
          {destinations.map((destination) => (
            <option key={destination.id} value={destination.id}>
              {destination.name}
            </option>
          ))}
        </select>
      </label>

      <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700">Items</h2>
        <PoProductSearch
          vendorId=""
          onPick={(product) => {
            if (product.is_serialized) {
              setError(`${productLabel(product)} is tracked by frame: scan or type each frame's barcode below.`);
              return;
            }
            setError(null);
            update((current) => ({ lines: addTransferLine(current.lines, product.id, productLabel(product)) }));
          }}
        />
        {draft.lines.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {draft.lines.map((line) => (
              <li key={line.productId} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="text-slate-900">
                  {line.label}
                  <StockWarning
                    text={transferStockWarning(line.qtyText, stockHere?.get(line.productId), settings?.block_oversell ?? false)}
                  />
                </span>
                <span className="flex items-center gap-2">
                  <input
                    value={line.qtyText}
                    onChange={(e) =>
                      update((current) => ({
                        lines: current.lines.map((other) =>
                          other.productId === line.productId ? { ...other, qtyText: e.target.value } : other,
                        ),
                      }))
                    }
                    inputMode="decimal"
                    aria-label={`How many ${line.label}`}
                    className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right"
                  />
                  <button
                    onClick={() => update((current) => ({ lines: current.lines.filter((other) => other.productId !== line.productId) }))}
                    className="text-slate-400 hover:text-red-600"
                    aria-label={`Remove ${line.label}`}
                  >
                    ✕
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {stockError && <p className="text-sm text-amber-700">{stockError}</p>}
      </section>

      <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700">Racquet frames</h2>
        <QueuedScanBox
          onCode={(code) => {
            setError(null);
            frameQueue.enqueue(code);
          }}
          label="Frame barcode"
          placeholder="Scan or type a frame's barcode"
          buttonLabel="Add"
          checking={frameQueue.checking}
        />
        {draft.frames.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {draft.frames.map((frame) => (
              <li key={frame.unitId} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="text-slate-900">{frame.label}</span>
                <button
                  onClick={() => update((current) => ({ frames: current.frames.filter((other) => other.unitId !== frame.unitId) }))}
                  className="text-slate-400 hover:text-red-600"
                  aria-label={`Remove ${frame.label}`}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <label className="block space-y-1">
        <span className="text-sm font-medium text-slate-700">Note (optional)</span>
        <textarea
          value={draft.note}
          onChange={(e) => update(() => ({ note: e.target.value }))}
          maxLength={TRANSFER_NOTE_MAX}
          rows={2}
          className={inputClass}
        />
      </label>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {message && <p className="text-sm text-green-700">{message}</p>}

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => void save(true)}
          disabled={busy}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          Send now
        </button>
        <button
          onClick={() => void save(false)}
          disabled={busy}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          Save draft
        </button>
        <button
          onClick={() => void cancel()}
          disabled={busy}
          className="rounded-lg px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
        >
          {savedId ? 'Cancel this transfer' : 'Discard'}
        </button>
      </div>
      <p className="text-xs text-slate-500">
        Sending takes these out of {store?.name}&apos;s stock. They show as on the way until the other store checks them in.
      </p>
    </div>
  );
}

// MARK: - Private Components

function StockWarning({ text }: { text: string | null }) {
  return text ? <span className="block text-xs text-amber-700">{text}</span> : null;
}
