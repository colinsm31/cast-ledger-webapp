import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { useScanQueue } from '../scan/useScanQueue';
import { useScannerCapture } from '../scan/useScannerCapture';
import { isClosedCountError, scanIntoCount, scanResultMessage, type CountScanResult } from '../../lib/stockCounts';

/** How many recent scans stay listed under the box. */
const RECENT_SCANS_SHOWN = 8;

interface RecentScan {
  id: number;
  message: string;
  warning: boolean;
}

/** What the counting screen can do with the scan box. */
export interface CountScanHandle {
  /** Count a code scanned into another field on the screen (a quantity box, the filter). */
  send: (code: string) => void;
  /** Resolves once every scan sent so far has been counted or refused. */
  whenIdle: () => Promise<void>;
}

// The scan box of a count. Each code is sent to the server in turn (the
// shared scan queue), so a fast scanner never loses or doubles a scan; a scan
// cut off by the screen remounting isn't sent again, since the server may
// have counted it already. Scans made with the focus elsewhere on the page,
// or on a checkbox, are caught too, as long as no dialog is open; text boxes
// on the counting screen hand theirs over through `handleRef`.
export function CountScanBox({
  countId,
  onCounted,
  onCountClosed,
  handleRef,
}: {
  countId: string;
  onCounted: (result: CountScanResult) => void;
  /** A scan was refused because the count was posted or cancelled meanwhile. */
  onCountClosed: () => void;
  handleRef?: Ref<CountScanHandle>;
}) {
  const [scan, setScan] = useState('');
  const [recent, setRecent] = useState<RecentScan[]>([]);
  const scanRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(0);

  function remember(message: string, warning: boolean) {
    nextId.current += 1;
    const entry = { id: nextId.current, message, warning };
    setRecent((current) => [entry, ...current].slice(0, RECENT_SCANS_SHOWN));
  }

  const queue = useScanQueue<CountScanResult>({
    lookup: (code) => scanIntoCount(countId, code),
    lookupChangesData: true,
    onResult: (_code, result) => {
      const warning = !result.in_area || (result.kind === 'unit' && (result.already_seen || result.unit_status !== 'in_stock'));
      remember(scanResultMessage(result), warning);
      onCounted(result);
    },
    onRefuse: (message, error) => {
      remember(message, true);
      if (isClosedCountError(error)) onCountClosed();
    },
  });

  function send(code: string) {
    const trimmed = code.trim();
    if (!trimmed) return;
    queue.enqueue(trimmed);
  }

  useScannerCapture(send, scanRef);
  useImperativeHandle(handleRef, () => ({ send, whenIdle: queue.whenIdle }));

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex gap-2">
        <input
          ref={scanRef}
          autoFocus
          value={scan}
          onChange={(e) => setScan(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              const code = scan;
              // Clear the box first, so the next scan isn't wiped when this one finishes.
              setScan('');
              send(code);
            }
          }}
          placeholder="Scan a product's UPC or a frame's label"
          aria-label="Scan a barcode to count"
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          onClick={() => {
            const code = scan;
            setScan('');
            send(code);
            scanRef.current?.focus();
          }}
          className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Count
        </button>
      </div>
      {queue.checking && <p className="mt-2 text-xs text-slate-500">Counting…</p>}
      {recent.length > 0 && (
        <ul className="mt-3 space-y-0.5 text-sm" aria-label="Recent scans">
          {recent.map((entry) => (
            <li key={entry.id} className={entry.warning ? 'text-amber-700' : 'text-slate-700'}>
              {entry.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
