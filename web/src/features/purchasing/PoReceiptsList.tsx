import { formatDateTime } from '../../lib/dates';
import { productLabel, type PoReceipt, type PurchaseOrder } from '../../lib/purchaseOrders';
import { staffLabel } from '../../lib/staff';

// The deliveries checked in against an order, oldest first: who, when, and
// how many of each line (at what cost, for admins).
export function PoReceiptsList({
  order,
  receipts,
  showCosts,
}: {
  order: Pick<PurchaseOrder, 'po_lines'>;
  receipts: PoReceipt[];
  showCosts: boolean;
}) {
  const lineLabel = (lineId: string) =>
    productLabel(order.po_lines.find((line) => line.id === lineId)?.products ?? null);

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-700">Deliveries</h2>
      <ul className="divide-y divide-slate-100">
        {receipts.map((receipt) => (
          <li key={receipt.id} className="space-y-1 py-2 text-sm">
            <p className="text-slate-500">
              {formatDateTime(receipt.received_at)}
              {staffLabel(receipt.received_by_staff) && ` · ${staffLabel(receipt.received_by_staff)}`}
              {receipt.note && ` · ${receipt.note}`}
            </p>
            <ul className="pl-3 text-slate-800">
              {receipt.po_receipt_lines.map((line) => (
                <li key={line.po_line_id}>
                  {Number(line.qty)} × {lineLabel(line.po_line_id)}
                  {showCosts && line.unit_cost != null && ` at $${Number(line.unit_cost).toFixed(2)}`}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
