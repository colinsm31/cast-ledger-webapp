import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { LoadError } from '../../components/LoadError';
import { PrintToolbar } from '../../components/PrintToolbar';
import { Spinner } from '../../components/Spinner';
import { formatDate } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import { formatMoney } from '../../lib/money';
import { fetchPurchaseOrder, poLabel, poTotal, productLabel, type PurchaseOrder } from '../../lib/purchaseOrders';
import { useSettings } from '../../lib/settings';
import { supabase } from '../../lib/supabase';
import type { Vendor } from '../../lib/vendors';

// A purchase order ready to print or save as a PDF (the print dialog's "Save
// as PDF"), on letter paper. Outside the app's frame, like a receipt, so only
// the order prints. Same content as the emailed order (0123).
export function PurchaseOrderPrintPage() {
  const { poId = '' } = useParams<{ poId: string }>();
  const { settings } = useSettings();
  const [order, setOrder] = useState<PurchaseOrder | null>(null);
  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const loaded = await fetchPurchaseOrder(poId);
      const { data, error: vendorError } = await supabase.from('vendors').select('*').eq('id', loaded.vendor_id).single();
      if (vendorError) throw vendorError;
      setVendor(data as Vendor);
      setOrder(loaded);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [poId]);

  useEffect(() => {
    void load();
  }, [load]);

  const addressLines = (settings?.shop_address ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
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
                      {line.unit_cost == null ? '' : formatMoney(Number(line.qty_ordered) * Number(line.unit_cost))}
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
