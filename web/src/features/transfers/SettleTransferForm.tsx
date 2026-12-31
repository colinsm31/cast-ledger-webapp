import { useRef, useState } from 'react';
import { useUnsavedChanges } from '../../app/BackContext';
import { errorMessage } from '../../lib/errors';
import { productLabel } from '../../lib/purchaseOrders';
import { QueuedScanBox } from '../scan/QueuedScanBox';
import { resolveBarcode, type BarcodeMatch } from '../scan/resolveBarcode';
import { useScanQueue } from '../scan/useScanQueue';
import {
  checkInScan,
  finishTransfer,
  frameLabel,
  lineLeftToCome,
  receiveTransfer,
  settleLinesPayload,
  settleQtyProblem,
  type StockTransfer,
} from '../../lib/transfers';

type Mode = 'receive' | 'finish';

/** What's been entered so far: quantities by line, and frames by id. */
interface Entered {
  typed: Record<string, string>;
  ticked: Set<string>;
}

const COPY: Record<Mode, { title: string; column: string; button: string }> = {
  receive: { title: 'Check in what arrived', column: 'Arrived', button: 'Check in' },
  finish: { title: 'Settle what won’t arrive (admins)', column: 'Came back', button: 'Settle the transfer' },
};

// Receiving (the store it's going to): what arrived, scanned or typed, starting
// from nothing so a short box shows; one button fills in everything. Settling (admins): what came back to the sending store;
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
  const [entered, setEntered] = useState<Entered>({ typed: {}, ticked: new Set() });
  // As of the latest change, for scans that land before the screen redraws.
  const enteredRef = useRef(entered);
  const { typed, ticked } = entered;
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A scan refused since the button was last pressed (see submit).
  const refusedRef = useRef<string | null>(null);
  const copy = COPY[mode];

  function change(next: Partial<Entered>) {
    enteredRef.current = { ...enteredRef.current, ...next };
    setEntered(enteredRef.current);
    setConfirming(false);
  }

  function setQty(lineId: string, text: string) {
    change({ typed: { ...enteredRef.current.typed, [lineId]: text } });
  }

  function toggle(unitId: string) {
    const next = new Set(enteredRef.current.ticked);
    if (next.has(unitId)) next.delete(unitId);
    else next.add(unitId);
    change({ ticked: next });
  }

  function enterEverything() {
    setError(null);
    change({
      typed: Object.fromEntries(openLines.map((line) => [line.id, String(lineLeftToCome(line))])),
      ticked: new Set(openFrames.map((frame) => frame.product_unit_id)),
    });
  }

  function refuseScan(message: string) {
    refusedRef.current = message;
    setError(message);
  }

  const queue = useScanQueue<BarcodeMatch>({
    lookup: resolveBarcode,
    onResult: (code, match) => {
      const scan = checkInScan(
        transfer,
        {
          code,
          productId: match.kind === 'product' ? match.product.id : undefined,
          unitId: match.kind === 'unit' ? match.unitId : undefined,
        },
        enteredRef.current.typed,
        enteredRef.current.ticked,
      );
      if (scan.kind === 'refused') {
        refuseScan(scan.message);
        return;
      }
      setError(null);
      if (scan.kind === 'line') setQty(scan.line.id, String(scan.qty));
      else toggle(scan.unitId);
    },
    onRefuse: refuseScan,
  });

  const anythingEntered = ticked.size > 0 || queue.checking || Object.values(typed).some((text) => text.trim() !== '');
  useUnsavedChanges(anythingEntered && !busy);

  if (openLines.length === 0 && openFrames.length === 0) return null;

  async function submit() {
    // Busy from the click, so a second one while the last scan is looked up
    // can't check the same items in twice.
    setBusy(true);
    refusedRef.current = null;
    if (mode === 'receive') await queue.whenIdle();
    if (refusedRef.current) {
      // Scanned just before the click and refused: it would be left out unnoticed.
      setError(refusedRef.current);
      setBusy(false);
      return;
    }
    const { typed, ticked } = enteredRef.current;
    const problem = openLines.map((line) => settleQtyProblem(typed[line.id] ?? '', line)).find(Boolean);
    if (problem) {
      setError(problem);
      setBusy(false);
      return;
    }
    const lines = settleLinesPayload(openLines, typed);
    const unitIds = [...ticked];
    if (mode === 'receive' && lines.length === 0 && unitIds.length === 0) {
      setError('Enter what arrived.');
      setBusy(false);
      return;
    }
    if (mode === 'finish' && !confirming) {
      setConfirming(true);
      setBusy(false);
      return;
    }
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
      {mode === 'receive' && (
        <>
          <p className="text-sm text-slate-700">
            Scan each item, or type how many arrived. Anything you don&rsquo;t enter stays on the way.
          </p>
          <QueuedScanBox
            onCode={queue.enqueue}
            label="Scan what arrived"
            placeholder="Scan a product's UPC or a frame's barcode"
            buttonLabel="Add"
            checking={queue.checking}
          />
          <button onClick={enterEverything} className="text-sm font-medium text-blue-700 hover:underline">
            Everything arrived
          </button>
        </>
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
                    onChange={(e) => setQty(line.id, e.target.value)}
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
