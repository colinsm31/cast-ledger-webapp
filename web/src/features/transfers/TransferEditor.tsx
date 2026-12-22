import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../../app/StoreContext';
import { errorMessage } from '../../lib/errors';
import { productLabel } from '../../lib/purchaseOrders';
import { statusText } from '../../lib/unitStatus';
import {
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
  transferToDraft,
  type StockTransfer,
  type TransferDraft,
} from '../../lib/transfers';
import type { ProductUnitStatus } from '../../types/domain';
import { PoProductSearch } from '../purchasing/PoProductSearch';

const inputClass =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500';
const SENDABLE_FRAME: ProductUnitStatus[] = ['in_stock', 'demo'];

// A transfer being prepared at this store: where it goes, counted items by
// quantity, racquet frames by barcode, and a note. Saved as a draft, or sent:
// sending takes everything out of this store's stock.
export function TransferEditor({ transfer, onSaved }: { transfer: StockTransfer | null; onSaved: (id: string) => void }) {
  const navigate = useNavigate();
  const { store, stores } = useStore();
  const [draft, setDraft] = useState<TransferDraft>(() => (transfer ? transferToDraft(transfer) : emptyTransferDraft()));
  const [frameCode, setFrameCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const destinations = stores.filter((candidate) => candidate.id !== store?.id);

  function update(changes: Partial<TransferDraft>) {
    setDraft((current) => ({ ...current, ...changes }));
    setMessage(null);
  }

  async function addFrame() {
    const code = frameCode.trim();
    if (!code) return;
    setError(null);
    try {
      const frame = await findFrameHere(code);
      if (!frame) {
        setError(`No frame ${code} at ${store?.name ?? 'this store'}.`);
      } else if (!SENDABLE_FRAME.includes(frame.status as ProductUnitStatus)) {
        setError(`Frame ${code} is ${statusText(frame.status as ProductUnitStatus)}, so it can't be sent.`);
      } else if (draft.frames.some((added) => added.unitId === frame.id)) {
        setError(`Frame ${code} is already on the list.`);
      } else {
        update({ frames: [...draft.frames, { unitId: frame.id, label: frame.label }] });
        setFrameCode('');
      }
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function save(send: boolean) {
    const problem = transferDraftProblem(draft, { sending: send });
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const id = await saveTransfer(transfer?.id ?? null, draft);
      if (send) await sendTransfer(id);
      setMessage(send ? null : 'Draft saved.');
      onSaved(id);
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  async function cancel() {
    if (!transfer) {
      navigate(TRANSFERS_PATH);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await cancelTransfer(transfer.id);
      onSaved(transfer.id);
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
          onChange={(e) => update({ toLocationId: e.target.value })}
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
            update({ lines: addTransferLine(draft.lines, product.id, productLabel(product)) });
          }}
        />
        {draft.lines.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {draft.lines.map((line) => (
              <li key={line.productId} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="text-slate-900">{line.label}</span>
                <span className="flex items-center gap-2">
                  <input
                    value={line.qtyText}
                    onChange={(e) =>
                      update({
                        lines: draft.lines.map((other) => (other === line ? { ...other, qtyText: e.target.value } : other)),
                      })
                    }
                    inputMode="decimal"
                    aria-label={`How many ${line.label}`}
                    className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right"
                  />
                  <button
                    onClick={() => update({ lines: draft.lines.filter((other) => other !== line) })}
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
      </section>

      <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700">Racquet frames</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void addFrame();
          }}
          className="flex gap-2"
        >
          <input
            value={frameCode}
            onChange={(e) => setFrameCode(e.target.value)}
            placeholder="Scan or type a frame's barcode"
            aria-label="Frame barcode"
            className={inputClass}
          />
          <button
            type="submit"
            className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Add
          </button>
        </form>
        {draft.frames.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {draft.frames.map((frame) => (
              <li key={frame.unitId} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="text-slate-900">{frame.label}</span>
                <button
                  onClick={() => update({ frames: draft.frames.filter((other) => other !== frame) })}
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
          onChange={(e) => update({ note: e.target.value })}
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
          {transfer ? 'Cancel this transfer' : 'Discard'}
        </button>
      </div>
      <p className="text-xs text-slate-500">
        Sending takes these out of {store?.name}&apos;s stock. They show as on the way until the other store checks them in.
      </p>
    </div>
  );
}
