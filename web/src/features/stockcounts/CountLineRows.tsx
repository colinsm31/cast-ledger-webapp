import { useEffect, useRef, useState } from 'react';
import { useFieldScanCatcher } from '../scan/useFieldScanCatcher';
import { errorMessage } from '../../lib/errors';
import { parseNumberField } from '../../lib/numberInput';
import {
  countedProductLabel,
  STOCK_COUNT_QTY_MAX,
  type StockCountFrame,
  type StockCountLine,
} from '../../lib/stockCounts';

/** "extra" tag for a product counted from outside the count's area. */
function ExtraTag({ line }: { line: StockCountLine }) {
  if (line.in_area) return null;
  return (
    <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">extra</span>
  );
}

// A product counted by quantity: what's been counted, which can be typed over
// (whole or half units) or cleared. Saved when the box loses focus or on
// Enter, but not when the whole window does (another app or tab): what's
// typed waits there. A scan made while the box has focus is counted as a
// scan (onScan), not saved as the number. Only a number actually typed is
// saved: focusing the box and leaving it never writes the number it showed
// over scans made meanwhile.
export function CountQtyRow({
  line,
  onSave,
  onScan,
  readOnly,
}: {
  line: StockCountLine;
  onSave: (productId: string, qty: number | null) => Promise<void>;
  onScan: (code: string) => void;
  readOnly: boolean;
}) {
  const label = countedProductLabel(line.products);
  const saved = line.counted_qty == null ? '' : String(Number(line.counted_qty));
  const [text, setText] = useState(saved);
  // True once something is typed (not on focus): until then scans keep
  // updating the box, and leaving it saves nothing.
  const [editing, setEditing] = useState(false);
  // The number the box showed when typing began.
  const typedFrom = useRef(saved);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const catchScan = useFieldScanCatcher(onScan);

  // Scans from this or another register change the number while it isn't being typed.
  useEffect(() => {
    if (!editing) setText(saved);
  }, [saved, editing]);

  async function commit() {
    if (!editing || text.trim() === saved) {
      setEditing(false);
      return;
    }
    const parsed = parseNumberField(text, label, 'halves', { max: STOCK_COUNT_QTY_MAX });
    if ('error' in parsed) {
      setError(parsed.error);
      setText(saved);
      setEditing(false);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onSave(line.product_id, parsed.value);
    } catch (err) {
      setError(errorMessage(err));
      setText(saved);
    } finally {
      // Still "editing" until the save is done, so the old number doesn't flash back meanwhile.
      setBusy(false);
      setEditing(false);
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
      <span className="text-slate-800">
        {label}
        <ExtraTag line={line} />
      </span>
      <span className="flex items-center gap-2">
        {error && <span className="text-xs text-red-600">{error}</span>}
        <input
          value={text}
          disabled={busy || readOnly}
          inputMode="decimal"
          placeholder="Not counted"
          aria-label={`${label} counted`}
          onChange={(e) => {
            if (!editing) typedFrom.current = saved;
            setEditing(true);
            setText(e.target.value);
          }}
          onBlur={() => {
            // The window lost focus (another app or tab): keep what's typed, unsaved.
            if (!document.hasFocus()) return;
            void commit();
          }}
          onKeyDown={(e) => {
            // A scan's characters are taken back out; if nothing else was
            // typed, the box goes back to following the saved number.
            if (
              catchScan(e, text, (value) => {
                setText(value);
                if (value.trim() === typedFrom.current) setEditing(false);
              })
            )
              return;
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right text-sm"
        />
      </span>
    </li>
  );
}

// A racquet counted frame by frame: how many of its frames have been seen,
// and the frames themselves, which can be ticked by hand (a frame without a
// barcode) or unticked (a mis-scan). Staff counting an open count are only
// given the frames they've seen and frames without a barcode (a blind count),
// so "x of y" shows only when the total is known (showTotal).
export function CountFramesRow({
  line,
  frames,
  onSetSeen,
  readOnly,
  showTotal,
}: {
  line: StockCountLine;
  frames: StockCountFrame[];
  onSetSeen: (unitId: string, seen: boolean) => Promise<void>;
  readOnly: boolean;
  showTotal: boolean;
}) {
  const label = countedProductLabel(line.products);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seen = frames.filter((frame) => frame.seen).length;

  async function toggle(frame: StockCountFrame) {
    setError(null);
    try {
      await onSetSeen(frame.product_unit_id, !frame.seen);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <li className="px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-slate-800">
          {label}
          <ExtraTag line={line} />
        </span>
        <button onClick={() => setOpen((value) => !value)} className="text-sm font-medium text-blue-600 hover:underline">
          {showTotal
            ? `${seen} of ${frames.length} frame${frames.length === 1 ? '' : 's'} seen`
            : `${seen} frame${seen === 1 ? '' : 's'} seen`}{' '}
          {open ? '▲' : '▼'}
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {open && (
        <ul className="mt-2 space-y-1 pl-3">
          {frames.length === 0 && (
            <li className="text-slate-500">{showTotal ? 'No frames in stock.' : 'No frames seen yet.'}</li>
          )}
          {frames.map((frame) => (
            <li key={frame.product_unit_id}>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={frame.seen}
                  disabled={readOnly}
                  onChange={() => void toggle(frame)}
                />
                <span className={frame.barcode ? 'font-mono text-slate-800' : 'italic text-slate-500'}>
                  {frame.barcode ?? 'No barcode'}
                </span>
                {frame.status !== 'in_stock' && (
                  <span className="text-xs text-amber-700">marked {frame.status.replace('_', ' ')}</span>
                )}
              </label>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
