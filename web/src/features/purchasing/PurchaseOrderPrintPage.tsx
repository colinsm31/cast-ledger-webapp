import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useStore } from '../../app/StoreContext';
import { LoadError } from '../../components/LoadError';
import { PrintToolbar } from '../../components/PrintToolbar';
import { Spinner } from '../../components/Spinner';
import { formatDate } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import { locationAddress } from '../../lib/locations';
import { formatMoney } from '../../lib/money';
import {
  fetchPurchaseOrder,
  poLineTotalCents,
  poLabel,
  poTotal,
  productLabel,
  type PurchaseOrder,
} from '../../lib/purchaseOrders';
import { fromCents } from '../../lib/saleMath';
import { useSettings } from '../../lib/settings';
import { fetchVendor, type Vendor } from '../../lib/vendors';

// A purchase order ready to print or save as a PDF (the print dialog's "Save
// as PDF"), on letter paper. Outside the app's frame, like a receipt, so only
// the order prints. Same content as the emailed order (0123): the address is
// the store it's delivered to, named when there are several (0161).
export function PurchaseOrderPrintPage() {
  const { poId = '' } = useParams<{ poId: string }>();
  const { settings } = useSettings();
  const { allStores, hasSeveral } = useStore();
  const [order, setOrder] = useState<PurchaseOrder | null>(null);
  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const loaded = await fetchPurchaseOrder(poId);
      setVendor(await fetchVendor(loaded.vendor_id));
      setOrder(loaded);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [poId]);

  useEffect(() => {
    void load();
  }, [load]);

  const deliverTo = allStores.find((store) => store.id === order?.location_id);
  const addressLines = (locationAddress(deliverTo, settings?.shop_address ?? null) ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
  const anyCost = order?.po_lines.some((line) => line.unit_cost != null) ?? false;

  return (
    <div className="min-h-screen bg-slate-100 p-4 print:bg-white print:p-0">
      <PrintToolbar
        backTo={`/purchase-orders/${poId}`}
        backLabel="Back to the order"
        layout="letter"
        onPrint={() => window.print()}
        canPrint={Boolean(order)}
      />
      {error ? (
        <div className="mx-auto max-w-2xl">
          <LoadError message={error} onRetry={() => void load()} />
        </div>
      ) : !order || !vendor ? (
        <Spinner label="Loading…" />
      ) : (
        <article className="mx-auto max-w-3xl bg-white p-8 text-sm text-black shadow print:max-w-none print:p-0 print:shadow-none">
          <header className="mb-6 flex justify-between gap-6">
            <div>
              {settings?.shop_name && <h1 className="text-2xl font-bold">{settings.shop_name}</h1>}
              {addressLines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
            <div className="text-right">
              <p className="text-lg font-bold">Purchase order {poLabel(order)}</p>
              <p>{formatDate(order.sent_at ?? new Date().toISOString())}</p>
            </div>
          </header>

          <table className="mb-6">
            <tbody>
              <DetailRow label="Vendor" value={vendor.name} />
              {hasSeveral && deliverTo && <DetailRow label="Ship to" value={deliverTo.name} />}
              {vendor.contact_name && <DetailRow label="Attention" value={vendor.contact_name} />}
              {vendor.account_number && <DetailRow label="Our account" value={vendor.account_number} />}
              {vendor.terms && <DetailRow label="Terms" value={vendor.terms} />}
            </tbody>
          </table>

          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-black text-left">
                <th className="py-1 pr-2">Vendor SKU</th>
                <th className="py-1 pr-2">Item</th>
                <th className="py-1 text-right">Qty</th>
                {anyCost && <th className="py-1 pl-2 text-right">Unit cost</th>}
                {anyCost && <th className="py-1 pl-2 text-right">Total</th>}
              </tr>
            </thead>
            <tbody>
              {order.po_lines.map((line) => (
                <tr key={line.id} className="border-b border-slate-300">
                  <td className="py-1 pr-2 font-mono">{line.vendor_sku ?? ''}</td>
                  <td className="py-1 pr-2">{productLabel(line.products)}</td>
                  <td className="py-1 text-right">{Number(line.qty_ordered)}</td>
                  {anyCost && (
                    <td className="py-1 pl-2 text-right">{line.unit_cost == null ? '' : formatMoney(Number(line.unit_cost))}</td>
                  )}
                  {anyCost && (
                    <td className="py-1 pl-2 text-right">
                      {line.unit_cost == null ? '' : formatMoney(fromCents(poLineTotalCents(line)))}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {anyCost && <p className="mt-3 text-right font-bold">Total {formatMoney(poTotal(order.po_lines))}</p>}
          {order.note && <p className="mt-6 whitespace-pre-line border-t border-black pt-2">{order.note}</p>}
        </article>
      )}
    </div>
  );
}

// MARK: - Private Helpers

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <tr>
      <td className="py-0.5 pr-4 text-slate-600">{label}</td>
      <td className="py-0.5 font-semibold">{value}</td>
    </tr>
  );
}
