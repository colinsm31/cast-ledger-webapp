import { useState } from 'react';
import { errorMessage } from '../../lib/errors';
import { productLabel } from '../../lib/purchaseOrders';
import {
  finishTransfer,
  frameLabel,
  lineLeftToCome,
  receiveTransfer,
  settleLinesPayload,
  settleQtyProblem,
  type StockTransfer,
} from '../../lib/transfers';

type Mode = 'receive' | 'finish';

const COPY: Record<Mode, { title: string; column: string; button: string }> = {
  receive: { title: 'Check in what arrived', column: 'Arrived', button: 'Check in' },
  finish: { title: 'Settle what won’t arrive (admins)', column: 'Came back', button: 'Settle the transfer' },
};

// Receiving (the store it's going to): what arrived, starting from everything
// still on the way. Settling (admins): what came back to the sending store;
// the rest still on the way is written off there as lost, after a second click.
export function SettleTransferForm({
  mode,
  transfer,
  otherStoreName,
  onDone,
}: {
  mode: Mode;
  transfer: StockTransfer;
  /** The sending store. */
  otherStoreName: string;
  onDone: () => void;
}) {
  const openLines = transfer.stock_transfer_lines.filter((line) => lineLeftToCome(line) > 0);
  const openFrames = transfer.stock_transfer_units.filter((frame) => frame.outcome === null);
  const startAll = mode === 'receive';
  const [typed, setTyped] = useState<Record<string, string>>(() =>
    Object.fromEntries(openLines.map((line) => [line.id, startAll ? String(lineLeftToCome(line)) : ''])),
  );
  const [ticked, setTicked] = useState<Set<string>>(
    () => new Set(startAll ? openFrames.map((frame) => frame.product_unit_id) : []),
  );
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copy = COPY[mode];

  if (openLines.length === 0 && openFrames.length === 0) return null;

  function toggle(unitId: string) {
    setTicked((current) => {
      const next = new Set(current);
      if (next.has(unitId)) next.delete(unitId);
      else next.add(unitId);
      return next;
    });
    setConfirming(false);
  }

  async function submit() {
    const problem = openLines.map((line) => settleQtyProblem(typed[line.id] ?? '', line)).find(Boolean);
    if (problem) {
      setError(problem);
      return;
    }
    const lines = settleLinesPayload(openLines, typed);
    const unitIds = [...ticked];
    if (mode === 'receive' && lines.length === 0 && unitIds.length === 0) {
      setError('Enter what arrived.');
      return;
    }
    if (mode === 'finish' && !confirming) {
      setConfirming(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (mode === 'receive') await receiveTransfer(transfer.id, lines, unitIds);
      else await finishTransfer(transfer.id, lines, unitIds);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <section
      className={`space-y-3 rounded-xl border p-4 ${mode === 'receive' ? 'border-blue-200 bg-blue-50' : 'border-orange-200 bg-orange-50'}`}
    >
      <h2 className="text-sm font-semibold text-slate-800">{copy.title}</h2>
      {mode === 'finish' && (
        <p className="text-sm text-slate-700">
          Enter what came back to {otherStoreName}. Everything else still on the way is written off there as lost.
        </p>
      )}
      {openLines.length > 0 && (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
              <th className="py-1 font-medium">Item</th>
              <th className="py-1 text-right font-medium">On the way</th>
              <th className="py-1 text-right font-medium">{copy.column}</th>
            </tr>
          </thead>
          <tbody>
            {openLines.map((line) => (
              <tr key={line.id}>
                <td className="py-1 text-slate-900">{productLabel(line.products)}</td>
                <td className="py-1 text-right">{lineLeftToCome(line)}</td>
                <td className="py-1 text-right">
                  <input
                    value={typed[line.id] ?? ''}
                    onChange={(e) => {
                      setTyped((current) => ({ ...current, [line.id]: e.target.value }));
                      setConfirming(false);
                    }}
                    inputMode="decimal"
                    aria-label={`${copy.column}: ${productLabel(line.products)}`}
                    className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {openFrames.length > 0 && (
        <ul className="space-y-1 text-sm">
          {openFrames.map((frame) => (
            <li key={frame.product_unit_id}>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={ticked.has(frame.product_unit_id)}
                  onChange={() => toggle(frame.product_unit_id)}
                />
                <span className="text-slate-900">{frameLabel(frame)}</span>
                <span className="text-slate-500">{copy.column.toLowerCase()}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {confirming && (
        <p className="text-sm font-medium text-orange-900">
          Anything not entered as came back is written off as lost. Click again to settle.
        </p>
      )}
      <button
        onClick={() => void submit()}
        disabled={busy}
        className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
          mode === 'receive' ? 'bg-blue-600 hover:bg-blue-700' : 'bg-orange-600 hover:bg-orange-700'
        }`}
      >
        {confirming ? 'Yes, settle it' : copy.button}
      </button>
    </section>
  );
}
