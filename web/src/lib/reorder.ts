// Reorder suggestions (0122): low-stock products grouped by default vendor,
// with recent sales and what's already on order. Admins tick lines and turn a
// vendor's group into a new purchase order.

import { csvMoney, toCsv } from './csv';
import type { PoLineDraft } from './purchaseOrders';

/** The sales windows offered, in weeks. */
export const REORDER_WEEK_CHOICES = [4, 8, 12] as const;
export const DEFAULT_REORDER_WEEKS = 8;

export interface ReorderRow {
  product_id: string;
  product: string;
  brand: string | null;
  vendor_id: string | null;
  vendor: string | null;
  vendor_sku: string | null;
  is_serialized: boolean;
  cost: number | null;
  reorder_point: number;
  on_hand: number;
  available: number;
  on_order: number;
  sold: number;
  suggested_qty: number;
}

export interface ReorderGroup {
  /** null for products with no default vendor. */
  vendorId: string | null;
  vendorName: string;
  rows: ReorderRow[];
}

export const NO_VENDOR_LABEL = 'No vendor';

/** Rows grouped by vendor, keeping the report's order (no vendor comes last). */
export function groupByVendor(rows: ReorderRow[]): ReorderGroup[] {
  const groups: ReorderGroup[] = [];
  for (const row of rows) {
    let group = groups.find((existing) => existing.vendorId === row.vendor_id);
    if (!group) {
      group = { vendorId: row.vendor_id, vendorName: row.vendor ?? NO_VENDOR_LABEL, rows: [] };
      groups.push(group);
    }
    group.rows.push(row);
  }
  return groups;
}

/** A line's typed order quantity starts at the suggestion. */
export function initialQty(row: ReorderRow): string {
  return String(Number(row.suggested_qty));
}

/**
 * Lines for a new purchase order from the ticked rows of one group, each
 * with the product's cost and vendor SKU (only when ordering from its own
 * default vendor). Rows with no positive whole/half quantity are skipped.
 */
export function suggestionsToLines(
  rows: ReorderRow[],
  qtyByProduct: Record<string, string>,
  picked: Set<string>,
  vendorId: string,
): PoLineDraft[] {
  return rows.flatMap((row) => {
    if (!picked.has(row.product_id)) return [];
    const qty = Number((qtyByProduct[row.product_id] ?? initialQty(row)).trim());
    if (!Number.isFinite(qty) || qty <= 0) return [];
    return [
      {
        productId: row.product_id,
        label: row.product,
        isSerialized: row.is_serialized,
        qty: String(qty),
        unitCost: row.cost == null ? '' : Number(row.cost).toFixed(2),
        vendorSku: row.vendor_id === vendorId ? (row.vendor_sku ?? '') : '',
        received: 0,
      },
    ];
  });
}

export function reorderCsv(rows: ReorderRow[], weeks: number): string {
  return toCsv(
    ['Vendor', 'Product', 'Vendor SKU', 'Reorder point', 'On hand', 'Available', 'On order', `Sold (${weeks} weeks)`, 'Suggested', 'Unit cost'],
    rows.map((row) => [
      row.vendor ?? NO_VENDOR_LABEL,
      row.product,
      row.vendor_sku,
      row.reorder_point,
      Number(row.on_hand),
      Number(row.available),
      Number(row.on_order),
      Number(row.sold),
      Number(row.suggested_qty),
      csvMoney(row.cost),
    ]),
  );
}
