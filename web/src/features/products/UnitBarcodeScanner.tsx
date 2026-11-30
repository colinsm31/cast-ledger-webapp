import { useEffect, useRef, useState } from 'react';
import { resolveBarcode } from '../scan/resolveBarcode';
import { useScanQueue } from '../scan/useScanQueue';
import { barcodeInUseMessage, barcodeListProblem } from './barcodeClash';

/** One frame being received: its scanned barcode, or null for one without a barcode yet. */
export type PendingBarcode = string | null;

/** Changes the list from whatever it is now (React's functional update). */
export type BarcodeListUpdate = (update: (current: PendingBarcode[]) => PendingBarcode[]) => void;

// The scan list for receiving racquets: one personal barcode per frame, or a
// frame with no barcode (it can get one, or a printed label, later). A code
// already in the list or already used elsewhere is refused as it's scanned.
// Scans wait their turn in the shared scan queue (useScanQueue), so a fast
// scanner never loses or doubles a frame (4C review). Every code refused in a
// run of scans stays listed until the next run starts, so a refusal isn't
// wiped by the good scan right after it (4C review 2). Used by a product's
// Receive sheet and by receiving against a purchase order.
export function UnitBarcodeScanner({
  barcodes,
  onChange,
  max,
  autoFocus = true,
  onCheckingChange,
}: {
  barcodes: PendingBarcode[];
  onChange: BarcodeListUpdate;
  /** The most frames that can be added (what's still open on an order). */
  max?: number;
  autoFocus?: boolean;
  /** Told when scans are being looked up, so the page can wait before receiving. */
  onCheckingChange?: (checking: boolean) => void;
}) {
  const [scan, setScan] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const scanRef = useRef<HTMLInputElement>(null);
  // The list as it is now, including frames added since the last render.
  const listRef = useRef(barcodes);

  useEffect(() => {
    listRef.current = barcodes;
  }, [barcodes]);

  function refuse(message: string) {
    setErrors((current) => [...current, message]);
  }

  function add(next: PendingBarcode) {
    listRef.current = [...listRef.current, next];
    onChange((current) => {
      if (next !== null && barcodeListProblem(current, next, max)) return current;
      if (max !== undefined && current.length >= max) return current;
      return [...current, next];
    });
  }

  // Each code is checked against the list as it is by its turn, then looked up.
  const queue = useScanQueue({
    precheck: (code) => barcodeListProblem(listRef.current, code, max),
    lookup: resolveBarcode,
    onResult: (code, match) => {
      const problem = barcodeInUseMessage(match) ?? barcodeListProblem(listRef.current, code, max);
      if (problem) refuse(problem);
      else add(code);
    },
    onRefuse: refuse,
    onCheckingChange,
  });

  function enqueue() {
    const code = scan.trim();
    if (!code) return;
    // Clear the box first, so the next scan isn't wiped when this one finishes.
    setScan('');
    // A new run of scans starts with no refusals showing.
    if (queue.isIdle()) setErrors([]);
    queue.enqueue(code);
    scanRef.current?.focus();
  }

  function addWithoutBarcode() {
    if (max !== undefined && listRef.current.length >= max) {
      setErrors([`All ${max} still open on the order are in the list`]);
      return;
    }
    setErrors([]);
    add(null);
    scanRef.current?.focus();
  }

  return (
    <div>
      <div className="flex gap-2">
        <input
          ref={scanRef}
          autoFocus={autoFocus}
          value={scan}
          onChange={(e) => setScan(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              enqueue();
            }
          }}
          placeholder="Scan or type a barcode"
          aria-label="Scan or type a barcode"
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          onClick={enqueue}
          className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Add
        </button>
      </div>
      <button onClick={addWithoutBarcode} className="mt-2 text-sm font-medium text-blue-600 hover:underline">
        + Add a unit without a barcode
      </button>
      {queue.checking && <p className="mt-2 text-xs text-slate-500">Checking…</p>}

      {errors.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-sm text-red-600">
          {errors.map((message, index) => (
            <li key={index}>{message}</li>
          ))}
        </ul>
      )}

      {barcodes.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {barcodes.map((barcode, index) => (
            <li key={index} className="flex items-center justify-between px-3 py-2 text-sm">
              <span className={barcode ? 'font-mono text-slate-900' : 'italic text-slate-500'}>
                {barcode ?? 'No barcode'}
              </span>
              <button
                onClick={() => {
                  listRef.current = listRef.current.filter((_, i) => i !== index);
                  onChange((current) => current.filter((_, i) => i !== index));
                }}
                className="text-xs font-medium text-slate-400 hover:text-red-600"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
