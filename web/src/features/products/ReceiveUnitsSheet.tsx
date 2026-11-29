import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { errorMessage } from '../../lib/errors';
import { UnitBarcodeScanner, type PendingBarcode } from './UnitBarcodeScanner';

// MARK: - ReceiveUnitsSheet
//
// Receiving flow for a serialized product (rackets): the user scans one personal
// barcode per physical unit into the list, or adds a unit with no barcode (the
// barcode is optional and can be filled in later). Submitting creates the units
// via the receive_units RPC.
export function ReceiveUnitsSheet({
  productId,
  productLabel,
  onDone,
  onClose,
}: {
  productId: string;
  productLabel: string;
  onDone: () => Promise<void>;
  onClose: () => void;
}) {
  const [pending, setPending] = useState<PendingBarcode[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Receive waits while scans are still being looked up (4C review 2).
  const [checking, setChecking] = useState(false);

  async function submit() {
    if (pending.length === 0) {
      setError('Scan a barcode or add a unit without one');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.rpc('receive_units', {
      p_product_id: productId,
      p_barcodes: pending,
    });
    setBusy(false);
    if (err) {
      setError(errorMessage(err));
      return;
    }
    setPending([]);
    await onDone();
    onClose();
  }

  const withBarcode = pending.filter((barcode) => barcode !== null).length;
  const withoutBarcode = pending.length - withBarcode;

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/30 sm:items-center">
      <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <div className="mb-3 flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Receive rackets</h2>
            <p className="text-sm text-slate-500">{productLabel}</p>
          </div>
          <button onClick={onClose} className="text-sm text-slate-400 hover:text-slate-600">
            Close
          </button>
        </div>

        <p className="mb-2 text-sm text-slate-600">
          Scan each racket’s barcode, or add one without a barcode. Barcodes are optional: a frame without one can be given one, or a printed label, from its row.
        </p>

        <UnitBarcodeScanner barcodes={pending} onChange={setPending} onCheckingChange={setChecking} />

        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}

        <div className="mt-4 flex items-center justify-between">
          <span className="text-sm text-slate-500">
            {pending.length} to receive
            {withoutBarcode > 0 && ` (${withBarcode} with, ${withoutBarcode} without)`}
          </span>
          <button
            onClick={() => void submit()}
            disabled={busy || checking || pending.length === 0}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? 'Receiving…' : `Receive ${pending.length || ''}`.trim()}
          </button>
        </div>
      </div>
    </div>
  );
}
