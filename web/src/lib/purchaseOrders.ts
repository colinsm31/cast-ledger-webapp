// Purchase orders (0120): one order to one vendor, numbered PO-1001 and up.
// Admins create, edit, send, close and cancel them; staff receive against
// them (0121). Saved only through save_purchase_order and
// set_purchase_order_status.

import { sendOnce } from './sendOnce';
import { supabase } from './supabase';
import { formatMoney, hasSubCent } from './money';
import { fromCents, toCents } from './saleMath';
import { fetchAllPages } from './paging';
import { parseNumberField } from './numberInput';
import type { StaffRef } from './staff';
import { sendQueuedMessagesQuietly } from './sendNotifications';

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
  /** The store it's delivered to (0161). */
  location_id: string;
  vendors: { name: string } | null;
  po_lines: PoLine[];
}

const PO_COLUMNS =
  'id, number, vendor_id, status, note, created_at, sent_at, closed_at, location_id, vendors(name), ' +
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

/** A line's value at its unit cost, in whole cents (no cost counts as $0). */
export function poLineTotalCents(line: Pick<PoLine, 'qty_ordered' | 'unit_cost'>): number {
  return Math.round(Number(line.qty_ordered) * toCents(Number(line.unit_cost ?? 0)));
}

/** The order's value at its unit costs, added up in whole cents (lines with no cost count as $0). */
export function poTotal(lines: Pick<PoLine, 'qty_ordered' | 'unit_cost'>[]): number {
  return fromCents(lines.reduce((sum, line) => sum + poLineTotalCents(line), 0));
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
    poTotal(lines.map((line) => ({ qty_ordered: Number(line.qty) || 0, unit_cost: Number(line.unitCost) || 0 }))),
  );
}

// MARK: - Database

/** Every purchase order, newest first (page by page past PostgREST's 1000 rows). */
export async function fetchPurchaseOrders(): Promise<PurchaseOrder[]> {
  return fetchAllPages<PurchaseOrder>((from, to) =>
    supabase
      .from('purchase_orders')
      .select(PO_COLUMNS)
      .order('number', { ascending: false })
      .order('line_no', { referencedTable: 'po_lines' })
      .range(from, to),
  );
}

/** The vendor's newest draft order, if one is waiting to be sent. */
/** The newest draft for a vendor, delivered to the given store when one is named. */
export async function fetchOpenDraftForVendor(
  vendorId: string,
  deliverTo: string | null = null,
): Promise<Pick<PurchaseOrder, 'id' | 'number'> | null> {
  let query = supabase.from('purchase_orders').select('id, number').eq('vendor_id', vendorId).eq('status', 'draft');
  if (deliverTo) query = query.eq('location_id', deliverTo);
  const { data, error } = await query.order('number', { ascending: false }).limit(1);
  if (error) throw error;
  return (data?.[0] as Pick<PurchaseOrder, 'id' | 'number'> | undefined) ?? null;
}

/**
 * Lines added to an order's form: a product already on it gets the added
 * quantity on top; a new one goes on the end.
 */
export function mergeLineDrafts(current: PoLineDraft[], added: PoLineDraft[]): PoLineDraft[] {
  const merged = current.map((line) => ({ ...line }));
  for (const line of added) {
    const existing = merged.find((candidate) => candidate.productId === line.productId);
    if (existing) existing.qty = String((Number(existing.qty) || 0) + (Number(line.qty) || 0));
    else merged.push({ ...line });
  }
  return merged;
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

/**
 * Creates (id null) or edits an order; returns its id. Throws the database
 * error. deliverTo is the store it's delivered to; null keeps where it was
 * going (a new order goes to this register's store).
 */
export async function savePurchaseOrder(
  id: string | null,
  vendorId: string,
  lines: PoLineDraft[],
  note: string,
  deliverTo: string | null = null,
): Promise<string> {
  const { data, error } = await sendOnce('save_purchase_order', {
    p_po_id: id,
    p_vendor_id: vendorId,
    p_lines: poLinesPayload(lines),
    p_note: note.trim() || null,
    p_location_id: deliverTo,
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

// MARK: - Receiving (0121)

/** What's typed for one line on the receive screen. */
export interface ReceiveLineDraft {
  qty: string;
  /** Racquets: one entry per frame, null for one with no barcode yet. */
  barcodes: (string | null)[];
  /** Starts at the order's cost; any staff member can change it (0127). */
  unitCost: string;
}

export function emptyReceiveLine(line: Pick<PoLine, 'unit_cost'>): ReceiveLineDraft {
  return { qty: '', barcodes: [], unitCost: line.unit_cost == null ? '' : Number(line.unit_cost).toFixed(2) };
}

/**
 * Whether anything's been entered on the receive screen: a quantity, a frame,
 * a cost changed from the order's, or a note (4C review: costs and the note
 * were left out, so leaving lost them without asking).
 */
export function receiveEntered(
  lines: Pick<PoLine, 'id' | 'unit_cost'>[],
  drafts: Record<string, ReceiveLineDraft>,
  note: string,
): boolean {
  if (note.trim() !== '') return true;
  return lines.some((line) => {
    const draft = drafts[line.id];
    if (!draft) return false;
    return draft.qty.trim() !== '' || draft.barcodes.length > 0 || draft.unitCost.trim() !== emptyReceiveLine(line).unitCost;
  });
}

/** How many a receive line is taking in. */
export function receiveLineQty(line: PoLine, draft: ReceiveLineDraft): number {
  if (line.products?.is_serialized) return draft.barcodes.length;
  return Number(draft.qty.trim()) || 0;
}

/** The first thing wrong with the receive screen, or null when it can be sent. */
export function receiveProblem(
  order: Pick<PurchaseOrder, 'status' | 'po_lines'>,
  drafts: Record<string, ReceiveLineDraft>,
): string | null {
  let any = false;
  for (const line of order.po_lines) {
    const draft = drafts[line.id];
    if (!draft) continue;
    const label = productLabel(line.products);
    const open = lineOpenQty(line, order.status);
    if (!line.products?.is_serialized) {
      const qty = parseNumberField(draft.qty, `${label} quantity`, 'halves', { max: PO_LINE_QTY_MAX });
      if ('error' in qty) return qty.error;
    }
    const qty = receiveLineQty(line, draft);
    if (qty > open) return `${label}: only ${open} still open on the order.`;
    const cost = parseNumberField(draft.unitCost, `${label} unit cost`);
    if ('error' in cost) return cost.error;
    if (hasSubCent(draft.unitCost)) return `${label} unit cost: use at most 2 decimal places.`;
    if (qty > 0) any = true;
  }
  return any ? null : 'Enter what arrived.';
}

/**
 * p_lines for receive_purchase_order: only lines with something in. The cost
 * is sent only when it was changed from the order's.
 */
export function receivePayload(order: Pick<PurchaseOrder, 'po_lines'>, drafts: Record<string, ReceiveLineDraft>) {
  return order.po_lines.flatMap((line) => {
    const draft = drafts[line.id];
    if (!draft || receiveLineQty(line, draft) === 0) return [];
    const typedCost = draft.unitCost.trim() ? Number(draft.unitCost.trim()) : null;
    const costChanged = typedCost !== (line.unit_cost == null ? null : Number(line.unit_cost));
    return [
      {
        po_line_id: line.id,
        ...(line.products?.is_serialized ? { barcodes: draft.barcodes } : { qty: Number(draft.qty.trim()) }),
        ...(costChanged ? { unit_cost: typedCost } : {}),
      },
    ];
  });
}

export async function receivePurchaseOrder(
  order: Pick<PurchaseOrder, 'id' | 'po_lines'>,
  drafts: Record<string, ReceiveLineDraft>,
  note: string,
): Promise<string> {
  const { data, error } = await sendOnce('receive_purchase_order', {
    p_po_id: order.id,
    p_lines: receivePayload(order, drafts),
    p_note: note.trim() || null,
  });
  if (error) throw error;
  return data as string;
}

export interface PoReceipt {
  id: string;
  received_at: string;
  note: string | null;
  received_by_staff: StaffRef | null;
  po_receipt_lines: { po_line_id: string; qty: number; unit_cost: number | null }[];
}

/** An order's deliveries, oldest first. */
export async function fetchPoReceipts(orderId: string): Promise<PoReceipt[]> {
  const { data, error } = await supabase
    .from('po_receipts')
    .select('id, received_at, note, received_by_staff:profiles!po_receipts_received_by_fkey(email), po_receipt_lines(po_line_id, qty, unit_cost)')
    .eq('purchase_order_id', orderId)
    .order('received_at');
  if (error) throw error;
  return (data ?? []) as unknown as PoReceipt[];
}

// MARK: - Sending (0123)

/**
 * Queue the order as an email to the vendor (marking a draft sent), then hand
 * that one email to the sender. Resolves to a line for staff; throws if it
 * couldn't be queued.
 */
export async function emailPurchaseOrder(orderId: string, to: string): Promise<string> {
  const { data, error } = await supabase.rpc('queue_purchase_order_email', { p_po_id: orderId, p_to: to.trim() });
  if (error) throw error;
  return (await sendQueuedMessagesQuietly({ notificationId: data as string }, 'Purchase order email')) ?? 'Purchase order email queued.';
}
