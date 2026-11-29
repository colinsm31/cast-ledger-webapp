import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../../lib/errors';
import { resolveBarcode } from '../scan/resolveBarcode';
import { barcodeInUseMessage, barcodeListProblem } from './barcodeClash';

/** One frame being received: its scanned barcode, or null for one without a barcode yet. */
export type PendingBarcode = string | null;

/** Changes the list from whatever it is now (React's functional update). */
export type BarcodeListUpdate = (update: (current: PendingBarcode[]) => PendingBarcode[]) => void;

// The scan list for receiving racquets: one personal barcode per frame, or a
// frame with no barcode (it can get one, or a printed label, later). A code
// already in the list or already used elsewhere is refused as it's scanned.
// Scans that arrive while one is being looked up wait their turn, so a fast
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
  const [checking, setChecking] = useState(false);
  const scanRef = useRef<HTMLInputElement>(null);
  // The list as it is now, including frames added since the last render.
  const listRef = useRef(barcodes);
  const queueRef = useRef<string[]>([]);
  const workingRef = useRef(false);
  const mountedRef = useRef(true);
  const onCheckingChangeRef = useRef(onCheckingChange);

  useEffect(() => {
    listRef.current = barcodes;
  }, [barcodes]);
  useEffect(() => {
    onCheckingChangeRef.current = onCheckingChange;
  }, [onCheckingChange]);

  function setCheckingBoth(value: boolean) {
    setChecking(value);
    onCheckingChangeRef.current?.(value);
  }

  // Set on every mount: React's development mode (and Fast Refresh) unmount
  // and mount again. A lookup cut off by that leaves the queue marked busy, so
  // the flag is reset and anything still queued is looked up again.
  useEffect(() => {
    mountedRef.current = true;
    workingRef.current = false;
    if (queueRef.current.length > 0) void drainQueue();
    return () => {
      mountedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  // Look up queued codes one at a time, each against the list as it is by then.
  async function drainQueue() {
    if (workingRef.current) return;
    workingRef.current = true;
    setCheckingBoth(true);
    while (queueRef.current.length > 0) {
      const code = queueRef.current[0];
      const before = barcodeListProblem(listRef.current, code, max);
      if (before) {
        queueRef.current.shift();
        refuse(before);
        continue;
      }
      try {
        const inUse = barcodeInUseMessage(await resolveBarcode(code));
        // Unmounted mid-lookup: the code stays queued for the next mount.
        if (!mountedRef.current) return;
        queueRef.current.shift();
        const after = inUse ?? barcodeListProblem(listRef.current, code, max);
        if (after) refuse(after);
        else add(code);
      } catch (err) {
        if (!mountedRef.current) return;
        queueRef.current.shift();
        refuse(`${code}: ${errorMessage(err)}`);
      }
    }
    workingRef.current = false;
    setCheckingBoth(false);
  }

  function enqueue() {
    const code = scan.trim();
    if (!code) return;
    // Clear the box first, so the next scan isn't wiped when this one finishes.
    setScan('');
    // A new run of scans starts with no refusals showing.
    if (!workingRef.current && queueRef.current.length === 0) setErrors([]);
    queueRef.current.push(code);
    void drainQueue();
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
      {checking && <p className="mt-2 text-xs text-slate-500">Checking…</p>}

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
