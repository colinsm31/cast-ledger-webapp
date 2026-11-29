import { useRef, useState } from 'react';
import { errorMessage } from '../../lib/errors';
import { resolveBarcode } from '../scan/resolveBarcode';
import { barcodeCanonical, barcodeInUseMessage } from './barcodeClash';

/** One frame being received: its scanned barcode, or null for one without a barcode yet. */
export type PendingBarcode = string | null;

// The scan list for receiving racquets: one personal barcode per frame, or a
// frame with no barcode (it can get one, or a printed label, later). A code
// already in the list or already used elsewhere is refused as it's scanned.
// Used by a product's Receive sheet and by receiving against a purchase order.
export function UnitBarcodeScanner({
  barcodes,
  onChange,
  max,
  autoFocus = true,
}: {
  barcodes: PendingBarcode[];
  onChange: (next: PendingBarcode[]) => void;
  /** The most frames that can be added (what's still open on an order). */
  max?: number;
  autoFocus?: boolean;
}) {
  const [scan, setScan] = useState('');
  const [error, setError] = useState<string | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);
  const full = max !== undefined && barcodes.length >= max;

  async function addBarcode() {
    const code = scan.trim();
    if (!code) return;
    if (full) {
      setError(`All ${max} still open on the order are in the list`);
      return;
    }
    if (barcodes.some((existing) => existing && barcodeCanonical(existing) === barcodeCanonical(code))) {
      setError(`Barcode ${code} is already in this list`);
      return;
    }
    // A code means one thing: say so now rather than when the list is submitted.
    try {
      const inUse = barcodeInUseMessage(await resolveBarcode(code));
      if (inUse) {
        setError(inUse);
        return;
      }
    } catch (err) {
      setError(errorMessage(err));
      return;
    }
    setError(null);
    onChange([...barcodes, code]);
    setScan('');
    scanRef.current?.focus();
  }

  function addWithoutBarcode() {
    if (full) {
      setError(`All ${max} still open on the order are in the list`);
      return;
    }
    setError(null);
    onChange([...barcodes, null]);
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
              void addBarcode();
            }
          }}
          placeholder="Scan or type a barcode"
          aria-label="Scan or type a barcode"
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          onClick={() => void addBarcode()}
          className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Add
        </button>
      </div>
      <button onClick={addWithoutBarcode} className="mt-2 text-sm font-medium text-blue-600 hover:underline">
        + Add a unit without a barcode
      </button>

      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}

      {barcodes.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {barcodes.map((barcode, index) => (
            <li key={index} className="flex items-center justify-between px-3 py-2 text-sm">
              <span className={barcode ? 'font-mono text-slate-900' : 'italic text-slate-500'}>
                {barcode ?? 'No barcode'}
              </span>
              <button
                onClick={() => onChange(barcodes.filter((_, i) => i !== index))}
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
