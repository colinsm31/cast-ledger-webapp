// Reorder suggestions (0122): low-stock products grouped by default vendor,
// with recent sales and what's already on order. Admins tick lines and turn a
// vendor's group into a new purchase order.

import { csvMoney, toCsv } from './csv';
import { PO_LINE_QTY_MAX, type PoLineDraft } from './purchaseOrders';
import { parseNumberField } from './numberInput';

/** The sales windows offered, in weeks. */
export const REORDER_WEEK_CHOICES = [4, 8, 12] as const;
export const DEFAULT_REORDER_WEEKS = 8;

export interface ReorderRow {
  product_id: string;
  product: string;
  brand: string | null;
  vendor_id: string | null;
  vendor: string | null;
  /** null when the product has no default vendor (0124). */
  vendor_is_active: boolean | null;
  vendor_sku: string | null;
  is_serialized: boolean;
  cost: number | null;
  reorder_point: number;
  on_hand: number;
  available: number;
  on_order: number;
  /** Sent from another store and not in yet (0161). */
  on_the_way: number;
  /** What the other stores have, for one store's list (0161). */
  other_stores: number;
  sold: number;
  suggested_qty: number;
}

export interface ReorderGroup {
  /** null for products with no default vendor. */
  vendorId: string | null;
  vendorName: string;
  /** False for an inactive default vendor: the group picks another to order from. */
  vendorActive: boolean;
  rows: ReorderRow[];
}

export const NO_VENDOR_LABEL = 'No vendor';

/** Rows grouped by vendor, keeping the report's order (no vendor comes last). */
export function groupByVendor(rows: ReorderRow[]): ReorderGroup[] {
  const groups: ReorderGroup[] = [];
  for (const row of rows) {
    let group = groups.find((existing) => existing.vendorId === row.vendor_id);
    if (!group) {
      group = {
        vendorId: row.vendor_id,
        vendorName: row.vendor ?? NO_VENDOR_LABEL,
        vendorActive: row.vendor_is_active !== false,
        rows: [],
      };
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
 * Lines for a purchase order from the ticked rows of one group, each with the
 * product's cost and vendor SKU (only when ordering from its own default
 * vendor). Every ticked row needs a quantity of more than 0, in whole units for
 * racquets and whole or half units otherwise; the first that hasn't one is
 * named (4C review: a bad row was silently left off).
 */
export function suggestionsToLines(
  rows: ReorderRow[],
  qtyByProduct: Record<string, string>,
  picked: Set<string>,
  vendorId: string,
): { lines: PoLineDraft[] } | { error: string } {
  const lines: PoLineDraft[] = [];
  for (const row of rows) {
    if (!picked.has(row.product_id)) continue;
    const typed = qtyByProduct[row.product_id] ?? initialQty(row);
    const parsed = parseNumberField(typed, `${row.product} quantity`, row.is_serialized ? 'whole' : 'halves', {
      max: PO_LINE_QTY_MAX,
    });
    if ('error' in parsed) return { error: parsed.error };
    if (parsed.value == null || parsed.value <= 0) {
      return { error: `${row.product}: enter a quantity of 1 or more, or untick it.` };
    }
    lines.push({
      productId: row.product_id,
      label: row.product,
      isSerialized: row.is_serialized,
      qty: String(parsed.value),
      unitCost: row.cost == null ? '' : Number(row.cost).toFixed(2),
      vendorSku: row.vendor_id === vendorId ? (row.vendor_sku ?? '') : '',
      received: 0,
    });
  }
  if (lines.length === 0) return { error: 'Tick at least one product to order.' };
  return { lines };
}

/** The list as a spreadsheet; with several stores it adds what's on the way and at the other stores. */
export function reorderCsv(rows: ReorderRow[], weeks: number, withStores = false): string {
  const storeHeaders = withStores ? ['On the way', 'Other stores'] : [];
  return toCsv(
    ['Vendor', 'Product', 'Vendor SKU', 'Reorder point', 'On hand', 'Available', 'On order', ...storeHeaders,
     `Sold (${weeks} weeks)`, 'Suggested', 'Unit cost'],
    rows.map((row) => [
      row.vendor ?? NO_VENDOR_LABEL,
      row.product,
      row.vendor_sku,
      row.reorder_point,
      Number(row.on_hand),
      Number(row.available),
      Number(row.on_order),
      ...(withStores ? [Number(row.on_the_way), Number(row.other_stores)] : []),
      Number(row.sold),
      Number(row.suggested_qty),
      csvMoney(row.cost),
    ]),
  );
}
