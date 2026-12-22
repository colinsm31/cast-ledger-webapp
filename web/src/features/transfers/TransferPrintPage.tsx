import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { LoadError } from '../../components/LoadError';
import { PrintToolbar } from '../../components/PrintToolbar';
import { Spinner } from '../../components/Spinner';
import { formatDate } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import { productLabel } from '../../lib/purchaseOrders';
import { useSettings } from '../../lib/settings';
import { fetchTransfer, frameLabel, transferLabel, type StockTransfer } from '../../lib/transfers';
import { useStoreName } from './useStoreName';

// A packing list to put in the box: where it's from and going, every item and
// frame sent, and a column to tick on arrival. Outside the app's frame, like
// a purchase order, so only the list prints.
export function TransferPrintPage() {
  const { transferId = '' } = useParams<{ transferId: string }>();
  const { settings } = useSettings();
  const storeName = useStoreName();
  const [transfer, setTransfer] = useState<StockTransfer | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setTransfer(await fetchTransfer(transferId));
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [transferId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="min-h-screen bg-slate-100 p-4 print:bg-white print:p-0">
      <PrintToolbar
        backTo={`/transfers/${transferId}`}
        backLabel="Back to the transfer"
        layout="letter"
        onPrint={() => window.print()}
        canPrint={Boolean(transfer)}
      />
      {error ? (
        <div className="mx-auto max-w-2xl">
          <LoadError message={error} onRetry={() => void load()} />
        </div>
      ) : !transfer ? (
        <Spinner label="Loading…" />
      ) : (
        <article className="mx-auto max-w-3xl space-y-6 bg-white p-8 text-sm text-black shadow print:max-w-none print:p-0 print:shadow-none">
          <header className="flex justify-between gap-6">
            <div>
              {settings?.shop_name && <p className="font-semibold">{settings.shop_name}</p>}
              <h1 className="text-2xl font-bold">Packing list {transferLabel(transfer)}</h1>
            </div>
            <div className="text-right">
              <p>
                From <strong>{storeName(transfer.from_location_id)}</strong>
              </p>
              <p>
                To <strong>{storeName(transfer.to_location_id)}</strong>
              </p>
              <p>Sent {formatDate(transfer.sent_at ?? transfer.created_at)}</p>
            </div>
          </header>

          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-black text-left">
                <th className="py-1">Item</th>
                <th className="py-1 text-right">Sent</th>
                <th className="w-24 py-1 text-right">Arrived</th>
              </tr>
            </thead>
            <tbody>
              {transfer.stock_transfer_lines.map((line) => (
                <tr key={line.id} className="border-b border-slate-300">
                  <td className="py-1.5">{productLabel(line.products)}</td>
                  <td className="py-1.5 text-right">{Number(line.qty_sent)}</td>
                  <td className="py-1.5" />
                </tr>
              ))}
              {transfer.stock_transfer_units.map((frame) => (
                <tr key={frame.product_unit_id} className="border-b border-slate-300">
                  <td className="py-1.5">{frameLabel(frame)}</td>
                  <td className="py-1.5 text-right">1</td>
                  <td className="py-1.5" />
                </tr>
              ))}
            </tbody>
          </table>

          {transfer.note && <p>Note: {transfer.note}</p>}
          <p className="pt-8">Checked in by: ______________________ Date: ____________</p>
        </article>
      )}
    </div>
  );
}
