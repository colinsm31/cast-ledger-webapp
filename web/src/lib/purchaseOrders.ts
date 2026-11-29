// Purchase orders (0120): one order to one vendor, numbered PO-1001 and up.
// Admins create, edit, send, close and cancel them; staff receive against
// them (0121). Saved only through save_purchase_order and
// set_purchase_order_status.

import { supabase } from './supabase';
import { formatMoney, hasSubCent, roundCents } from './money';
import { parseNumberField } from './numberInput';

export type PurchaseOrderStatus = 'draft' | 'sent' | 'closed' | 'cancelled';
export type PurchaseOrderAction = 'send' | 'close' | 'cancel';

/** The database's largest line quantity (po_lines.qty_ordered, 0120). */
export const PO_LINE_QTY_MAX = 99_999;
export const PO_NOTE_MAX = 1000;

/** Where Back and Done go from an order. */
export const PURCHASE_ORDERS_TAB = '/purchasing?tab=orders';

export interface PoLine {
  id: string;
  line_no: number;
  product_id: string;
  vendor_sku: string | null;
  qty_ordered: number;
  unit_cost: number | null;
  qty_received: number;
  products: { brand: string | null; name: string; is_serialized: boolean } | null;
}

export interface PurchaseOrder {
  id: string;
  number: number;
  vendor_id: string;
  status: PurchaseOrderStatus;
  note: string | null;
  created_at: string;
  sent_at: string | null;
  closed_at: string | null;
  vendors: { name: string } | null;
  po_lines: PoLine[];
}

const PO_COLUMNS =
  'id, number, vendor_id, status, note, created_at, sent_at, closed_at, vendors(name), ' +
  'po_lines(id, line_no, product_id, vendor_sku, qty_ordered, unit_cost, qty_received, products(brand, name, is_serialized))';

/** "PO-1001". */
export function poLabel(order: Pick<PurchaseOrder, 'number'>): string {
  return `PO-${order.number}`;
}

/** What's still to come on a line (nothing once the order is closed or cancelled). */
export function lineOpenQty(line: Pick<PoLine, 'qty_ordered' | 'qty_received'>, status: PurchaseOrderStatus): number {
  if (status === 'closed' || status === 'cancelled') return 0;
  return Math.max(0, Number(line.qty_ordered) - Number(line.qty_received));
}

export type PoProgress = 'draft' | 'sent' | 'partly received' | 'received' | 'closed short' | 'cancelled';

/** How far along an order is, worked out from its status and lines. */
export function poProgress(order: Pick<PurchaseOrder, 'status' | 'po_lines'>): PoProgress {
  if (order.status === 'draft' || order.status === 'cancelled') return order.status;
  const received = order.po_lines.reduce((sum, line) => sum + Number(line.qty_received), 0);
  const ordered = order.po_lines.reduce((sum, line) => sum + Number(line.qty_ordered), 0);
  if (order.status === 'closed') return received >= ordered ? 'received' : 'closed short';
  return received > 0 ? 'partly received' : 'sent';
}

/** Whether an order is still waiting on something (shown in the "Open" list). */
export function isOpenOrder(order: Pick<PurchaseOrder, 'status'>): boolean {
  return order.status === 'draft' || order.status === 'sent';
}

/** The order's value at its unit costs (lines with no cost count as $0). */
export function poTotal(lines: Pick<PoLine, 'qty_ordered' | 'unit_cost'>[]): number {
  return roundCents(lines.reduce((sum, line) => sum + Number(line.qty_ordered) * Number(line.unit_cost ?? 0), 0));
}

export function productLabel(product: { brand: string | null; name: string } | null): string {
  if (!product) return 'Unknown product';
  return [product.brand, product.name].filter(Boolean).join(' ');
}

// MARK: - Editing

/** A line on the order form, as typed. */
export interface PoLineDraft {
  productId: string;
  label: string;
  isSerialized: boolean;
  qty: string;
  unitCost: string;
  vendorSku: string;
  /** Already received (an edit can't go below it). */
  received: number;
}

export function lineToDraft(line: PoLine): PoLineDraft {
  return {
    productId: line.product_id,
    label: productLabel(line.products),
    isSerialized: line.products?.is_serialized ?? false,
    qty: String(Number(line.qty_ordered)),
    unitCost: line.unit_cost == null ? '' : Number(line.unit_cost).toFixed(2),
    vendorSku: line.vendor_sku ?? '',
    received: Number(line.qty_received),
  };
}

/** The first thing wrong with the order form, or null when it can be saved. */
export function poDraftProblem(vendorId: string, lines: PoLineDraft[], note: string): string | null {
  if (!vendorId) return 'Choose a vendor.';
  if (lines.length === 0) return 'Add at least one product.';
  if (note.trim().length > PO_NOTE_MAX) return `Note: keep it to ${PO_NOTE_MAX} characters.`;
  for (const line of lines) {
    const qty = parseNumberField(line.qty, `${line.label} quantity`, line.isSerialized ? 'whole' : 'halves', {
      max: PO_LINE_QTY_MAX,
    });
    if ('error' in qty) return qty.error;
    if (qty.value == null || qty.value <= 0) return `${line.label}: enter a quantity of 1 or more.`;
    if (qty.value < line.received) {
      return `${line.label}: ${line.received} already received, so order at least that many.`;
    }
    const cost = parseNumberField(line.unitCost, `${line.label} unit cost`);
    if ('error' in cost) return cost.error;
    if (hasSubCent(line.unitCost)) return `${line.label} unit cost: use at most 2 decimal places.`;
    if (line.vendorSku.trim().length > 60) return `${line.label} vendor SKU: keep it to 60 characters.`;
  }
  return null;
}

/** p_lines for save_purchase_order. Check the form with poDraftProblem first. */
export function poLinesPayload(lines: PoLineDraft[]) {
  return lines.map((line) => ({
    product_id: line.productId,
    qty: Number(line.qty.trim()),
    unit_cost: line.unitCost.trim() ? Number(line.unitCost.trim()) : null,
    vendor_sku: line.vendorSku.trim() || null,
  }));
}

/** The form's total at its typed costs. */
export function draftTotal(lines: PoLineDraft[]): string {
  return formatMoney(
    poTotal(
      lines.map((line) => ({
        qty_ordered: Number(line.qty) || 0,
        unit_cost: Number(line.unitCost) || 0,
      })),
    ),
  );
}

// MARK: - Database

export async function fetchPurchaseOrders(): Promise<PurchaseOrder[]> {
  const { data, error } = await supabase
    .from('purchase_orders')
    .select(PO_COLUMNS)
    .order('number', { ascending: false })
    .order('line_no', { referencedTable: 'po_lines' });
  if (error) throw error;
  return (data ?? []) as unknown as PurchaseOrder[];
}

export async function fetchPurchaseOrder(id: string): Promise<PurchaseOrder> {
  const { data, error } = await supabase
    .from('purchase_orders')
    .select(PO_COLUMNS)
    .eq('id', id)
    .order('line_no', { referencedTable: 'po_lines' })
    .single();
  if (error) throw error;
  return data as unknown as PurchaseOrder;
}

/** Creates (id null) or edits an order; returns its id. Throws the database error. */
export async function savePurchaseOrder(
  id: string | null,
  vendorId: string,
  lines: PoLineDraft[],
  note: string,
): Promise<string> {
  const { data, error } = await supabase.rpc('save_purchase_order', {
    p_po_id: id,
    p_vendor_id: vendorId,
    p_lines: poLinesPayload(lines),
    p_note: note.trim() || null,
  });
  if (error) throw error;
  return data as string;
}

export async function setPurchaseOrderStatus(id: string, action: PurchaseOrderAction): Promise<void> {
  const { error } = await supabase.rpc('set_purchase_order_status', { p_po_id: id, p_action: action });
  if (error) throw error;
}

/** A product as the order form needs it. */
export interface OrderableProduct {
  id: string;
  brand: string | null;
  name: string;
  cost: number | null;
  vendor_id: string | null;
  vendor_sku: string | null;
  is_serialized: boolean;
}

/** Active products matching every typed word (search_products, 0060). */
export async function searchOrderableProducts(term: string, limit = 10): Promise<OrderableProduct[]> {
  if (!term.trim()) return [];
  const { data, error } = await supabase
    .rpc('search_products', { p_term: term, p_limit: limit })
    .select('id, brand, name, cost, vendor_id, vendor_sku, is_serialized');
  if (error) throw error;
  return (data ?? []) as OrderableProduct[];
}

/**
 * A new form line for a product: its cost as the starting unit cost, and its
 * vendor SKU when it's usually ordered from this order's vendor.
 */
export function productToLineDraft(product: OrderableProduct, vendorId: string, qty = 1): PoLineDraft {
  return {
    productId: product.id,
    label: productLabel(product),
    isSerialized: product.is_serialized,
    qty: String(qty),
    unitCost: product.cost == null ? '' : Number(product.cost).toFixed(2),
    vendorSku: product.vendor_id === vendorId ? (product.vendor_sku ?? '') : '',
    received: 0,
  };
}
