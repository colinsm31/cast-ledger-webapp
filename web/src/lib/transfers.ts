// Sending stock from one store to another (0159, 0160). A transfer starts as
// a draft at the sending store, is sent (its items leave that store and are
// on the way), then checked in at the other store, all at once or a box at a
// time. An admin settles one that won't fully arrive: what came back goes
// into the sending store, the rest is written off as lost. Changed only
// through save_stock_transfer, send_stock_transfer, cancel_stock_transfer,
// receive_stock_transfer and finish_stock_transfer. Nothing shows while the
// shop has one store.

import { sendOnce } from './sendOnce';
import { supabase } from './supabase';
import { atLocation } from './deviceStore';
import { errorMessage } from './errors';
import { parseNumberField } from './numberInput';
import { productLabel } from './purchaseOrders';
import type { StaffRef } from './staff';
import type { ProductAvailable } from '../types/domain';

// MARK: - Types

export type TransferStatus = 'draft' | 'sent' | 'received' | 'cancelled';

/** The database's limits (stock_transfers.note, stock_transfer_lines.qty_sent). */
export const TRANSFER_QTY_MAX = 99_999;
export const TRANSFER_NOTE_MAX = 1000;
export const TRANSFERS_PATH = '/transfers';

interface NamedProduct {
  brand: string | null;
  name: string;
}

export interface TransferLine {
  id: string;
  product_id: string;
  qty_sent: number;
  qty_received: number;
  qty_returned: number;
  qty_lost: number;
  unit_cost: number | null;
  products: NamedProduct | null;
}

export type FrameOutcome = 'received' | 'returned' | 'lost';

export interface TransferFrame {
  product_unit_id: string;
  status_before: 'in_stock' | 'demo' | null;
  outcome: FrameOutcome | null;
  product_units: { barcode: string | null; product_id: string; products: NamedProduct | null } | null;
}

export interface StockTransfer {
  id: string;
  number: number;
  from_location_id: string;
  to_location_id: string;
  status: TransferStatus;
  note: string | null;
  created_at: string;
  sent_at: string | null;
  received_at: string | null;
  cancelled_at: string | null;
  created_by: StaffRef | null;
  sent_by: StaffRef | null;
  received_by: StaffRef | null;
  stock_transfer_lines: TransferLine[];
  stock_transfer_units: TransferFrame[];
}

/** What a store is still waiting for, per product (stock_on_the_way). */
export interface OnTheWay {
  location_id: string;
  from_location_id: string;
  product_id: string;
  qty: number;
}

// MARK: - Reading a transfer

/** "TR-1001". */
export function transferLabel(transfer: Pick<StockTransfer, 'number'>): string {
  return `TR-${transfer.number}`;
}

/** How many of a line are neither in, back nor lost yet. */
export function lineLeftToCome(line: Pick<TransferLine, 'qty_sent' | 'qty_received' | 'qty_returned' | 'qty_lost'>): number {
  return Number(line.qty_sent) - Number(line.qty_received) - Number(line.qty_returned) - Number(line.qty_lost);
}

/** A frame's name on a transfer: its barcode and product. */
export function frameLabel(frame: TransferFrame): string {
  const unit = frame.product_units;
  return `${unit?.barcode ?? 'Frame without a barcode'} · ${productLabel(unit?.products ?? null)}`;
}

export type TransferProgress = 'draft' | 'on the way' | 'partly received' | 'received' | 'settled' | 'cancelled';

/** Where a transfer stands, as words. A settled one had some returned or lost. */
export function transferProgress(transfer: Pick<StockTransfer, 'status' | 'stock_transfer_lines' | 'stock_transfer_units'>): TransferProgress {
  switch (transfer.status) {
    case 'draft':
      return 'draft';
    case 'cancelled':
      return 'cancelled';
    case 'received': {
      const short =
        transfer.stock_transfer_lines.some((line) => Number(line.qty_returned) + Number(line.qty_lost) > 0) ||
        transfer.stock_transfer_units.some((frame) => frame.outcome !== 'received');
      return short ? 'settled' : 'received';
    }
    default: {
      const started =
        transfer.stock_transfer_lines.some((line) => Number(line.qty_received) > 0) ||
        transfer.stock_transfer_units.some((frame) => frame.outcome !== null);
      return started ? 'partly received' : 'on the way';
    }
  }
}

/** How many items a transfer carries: counted items plus frames. */
export function transferItemCount(transfer: Pick<StockTransfer, 'stock_transfer_lines' | 'stock_transfer_units'>): number {
  return (
    transfer.stock_transfer_lines.reduce((total, line) => total + Number(line.qty_sent), 0) +
    transfer.stock_transfer_units.length
  );
}

// MARK: - Preparing a transfer

export interface TransferLineDraft {
  productId: string;
  label: string;
  qtyText: string;
}

export interface TransferFrameDraft {
  unitId: string;
  label: string;
}

export interface TransferDraft {
  toLocationId: string;
  lines: TransferLineDraft[];
  frames: TransferFrameDraft[];
  note: string;
}

export function emptyTransferDraft(): TransferDraft {
  return { toLocationId: '', lines: [], frames: [], note: '' };
}

export function transferToDraft(transfer: StockTransfer): TransferDraft {
  return {
    toLocationId: transfer.to_location_id,
    lines: transfer.stock_transfer_lines.map((line) => ({
      productId: line.product_id,
      label: productLabel(line.products),
      qtyText: String(Number(line.qty_sent)),
    })),
    frames: transfer.stock_transfer_units.map((frame) => ({ unitId: frame.product_unit_id, label: frameLabel(frame) })),
    note: transfer.note ?? '',
  };
}

/** What's wrong with a draft, or null. Sending also needs something on it. */
export function transferDraftProblem(draft: TransferDraft, { sending }: { sending: boolean }): string | null {
  if (!draft.toLocationId) return 'Choose which store to send it to.';
  if (draft.note.trim().length > TRANSFER_NOTE_MAX) return `Keep the note to ${TRANSFER_NOTE_MAX} characters.`;
  for (const line of draft.lines) {
    const parsed = parseNumberField(line.qtyText, line.label, 'halves', { max: TRANSFER_QTY_MAX });
    if ('error' in parsed) return parsed.error;
    if (!parsed.value) return `${line.label}: enter how many to send.`;
  }
  if (sending && draft.lines.length === 0 && draft.frames.length === 0) return 'Add something to send first.';
  return null;
}

/** Adds a product, or 1 more of one already on the list. */
export function addTransferLine(lines: TransferLineDraft[], productId: string, label: string): TransferLineDraft[] {
  const existing = lines.find((line) => line.productId === productId);
  if (!existing) return [...lines, { productId, label, qtyText: '1' }];
  return lines.map((line) =>
    line === existing ? { ...line, qtyText: String((Number(line.qtyText) || 0) + 1) } : line,
  );
}

/** Adds a frame, unless it's already on the list. */
export function addTransferFrame(frames: TransferFrameDraft[], frame: TransferFrameDraft): TransferFrameDraft[] {
  return frames.some((added) => added.unitId === frame.unitId) ? frames : [...frames, frame];
}

/**
 * What sending this many would do to the sending store's stock, or null when
 * it has enough. Sending more than is on hand follows the shop's "block
 * overselling" setting (the server refuses it when that's on).
 */
export function transferStockWarning(
  qtyText: string,
  stock: Pick<ProductAvailable, 'on_hand' | 'available'> | undefined,
  blockOversell: boolean,
): string | null {
  const qty = Number(qtyText.trim());
  if (!stock || !Number.isFinite(qty) || qty <= 0) return null;
  const onHand = Number(stock.on_hand);
  const available = Number(stock.available);
  if (qty > onHand) {
    return blockOversell
      ? `Only ${onHand} on hand here, so ${qty} can't be sent.`
      : `Only ${onHand} on hand here: sending ${qty} leaves ${onHand - qty}.`;
  }
  if (qty > available) return `Takes ${qty - Math.max(available, 0)} set aside for string jobs here.`;
  return null;
}

// MARK: - Checking in

/** A code scanned while checking in: what it adds, or why it adds nothing. */
export type CheckInScan =
  | { kind: 'line'; line: TransferLine; qty: number }
  | { kind: 'frame'; unitId: string }
  | { kind: 'refused'; message: string };

/** What a scanned product or frame does to a check-in, given what's been entered so far. */
export function checkInScan(
  transfer: StockTransfer,
  scanned: { code: string; productId?: string; unitId?: string },
  typed: Record<string, string>,
  ticked: ReadonlySet<string>,
): CheckInScan {
  const refused = (message: string): CheckInScan => ({ kind: 'refused', message });
  if (scanned.unitId) {
    const frame = transfer.stock_transfer_units.find((unit) => unit.product_unit_id === scanned.unitId);
    if (!frame) return refused(`${scanned.code} isn't on ${transferLabel(transfer)}.`);
    if (frame.outcome || ticked.has(scanned.unitId)) return refused(`${scanned.code} is already checked in.`);
    return { kind: 'frame', unitId: scanned.unitId };
  }
  const line = transfer.stock_transfer_lines.find((candidate) => candidate.product_id === scanned.productId);
  if (!line) return refused(`${scanned.code} isn't on ${transferLabel(transfer)}.`);
  const qty = (Number((typed[line.id] ?? '').trim()) || 0) + 1;
  if (qty > lineLeftToCome(line)) {
    return refused(`Only ${lineLeftToCome(line)} of ${productLabel(line.products)} are still on the way.`);
  }
  return { kind: 'line', line, qty };
}

/** What a typed "arrived" or "came back" quantity is wrong with, or null. */
export function settleQtyProblem(text: string, line: TransferLine): string | null {
  const label = productLabel(line.products);
  const parsed = parseNumberField(text, label, 'halves', { max: TRANSFER_QTY_MAX });
  if ('error' in parsed) return parsed.error;
  if (parsed.value != null && parsed.value > lineLeftToCome(line)) {
    return `Only ${lineLeftToCome(line)} of ${label} are still on the way.`;
  }
  return null;
}

/** The lines with a quantity typed, as the server functions take them. */
export function settleLinesPayload(lines: TransferLine[], typed: Record<string, string>) {
  return lines
    .map((line) => ({ product_id: line.product_id, qty: Number((typed[line.id] ?? '').trim() || 0) }))
    .filter((line) => line.qty > 0);
}

// MARK: - Server

const TRANSFER_SELECT =
  'id, number, from_location_id, to_location_id, status, note, created_at, sent_at, received_at, cancelled_at, ' +
  'created_by:profiles!stock_transfers_created_by_fkey(email), sent_by:profiles!stock_transfers_sent_by_fkey(email), ' +
  'received_by:profiles!stock_transfers_received_by_fkey(email), ' +
  'stock_transfer_lines(id, product_id, qty_sent, qty_received, qty_returned, qty_lost, unit_cost, products(brand, name)), ' +
  'stock_transfer_units(product_unit_id, status_before, outcome, product_units(barcode, product_id, products(brand, name)))';

/** The latest transfers to or from any store, newest first. */
export async function fetchTransfers(limit = 200): Promise<StockTransfer[]> {
  const { data, error } = await supabase
    .from('stock_transfers')
    .select(TRANSFER_SELECT)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Couldn't load the transfers: ${errorMessage(error)}`);
  return (data ?? []) as unknown as StockTransfer[];
}

export async function fetchTransfer(id: string): Promise<StockTransfer> {
  const { data, error } = await supabase.from('stock_transfers').select(TRANSFER_SELECT).eq('id', id).single();
  if (error) throw new Error(`Couldn't load the transfer: ${errorMessage(error)}`);
  return data as unknown as StockTransfer;
}

/** Every transfer a store still has to check in, oldest first, however long ago it was made. */
export async function fetchTransfersWaitingAt(locationId: string): Promise<StockTransfer[]> {
  const { data, error } = await supabase
    .from('stock_transfers')
    .select(TRANSFER_SELECT)
    .eq('status', 'sent')
    .eq('to_location_id', locationId)
    .order('sent_at');
  if (error) throw new Error(`Couldn't load the transfers: ${errorMessage(error)}`);
  return (data ?? []) as unknown as StockTransfer[];
}

/** How many transfers are on their way to a store. */
export async function countWaitingAt(locationId: string): Promise<number> {
  const { count, error } = await supabase
    .from('stock_transfers')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'sent')
    .eq('to_location_id', locationId);
  if (error) throw new Error(errorMessage(error));
  return count ?? 0;
}

/** What is on its way, to any store, for one product. */
export async function fetchOnTheWay(productId: string): Promise<OnTheWay[]> {
  const { data, error } = await supabase.from('stock_on_the_way').select('*').eq('product_id', productId);
  if (error) throw new Error(errorMessage(error));
  return ((data ?? []) as OnTheWay[]).map((row) => ({ ...row, qty: Number(row.qty) }));
}

/** A frame at this device's store, found by its barcode, or null. */
export async function findFrameHere(barcode: string): Promise<{ id: string; label: string; status: string } | null> {
  const { data, error } = await atLocation(
    supabase.from('product_units').select('id, barcode, status, products(brand, name)').eq('barcode', barcode.trim()),
  ).maybeSingle();
  if (error) throw new Error(errorMessage(error));
  if (!data) return null;
  const unit = data as unknown as { id: string; barcode: string; status: string; products: NamedProduct | null };
  return { id: unit.id, label: `${unit.barcode} · ${productLabel(unit.products)}`, status: unit.status };
}

/** Saves a draft from this device's store; returns its id. */
export async function saveTransfer(id: string | null, draft: TransferDraft): Promise<string> {
  const { data, error } = await sendOnce('save_stock_transfer', {
    p_transfer_id: id,
    p_to_location_id: draft.toLocationId,
    p_lines: draft.lines.map((line) => ({ product_id: line.productId, qty: Number(line.qtyText.trim()) })),
    p_unit_ids: draft.frames.map((frame) => frame.unitId),
    p_note: draft.note.trim() || null,
  });
  if (error) throw new Error(errorMessage(error));
  return data as string;
}

export async function sendTransfer(id: string): Promise<void> {
  const { error } = await supabase.rpc('send_stock_transfer', { p_transfer_id: id });
  if (error) throw new Error(errorMessage(error));
}

export async function cancelTransfer(id: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_stock_transfer', { p_transfer_id: id });
  if (error) throw new Error(errorMessage(error));
}

/** Checks in what arrived; true when nothing is left on the way. */
export async function receiveTransfer(
  id: string,
  lines: { product_id: string; qty: number }[],
  unitIds: string[],
): Promise<boolean> {
  const { data, error } = await sendOnce('receive_stock_transfer', {
    p_transfer_id: id,
    p_lines: lines,
    p_unit_ids: unitIds,
  });
  if (error) throw new Error(errorMessage(error));
  return Boolean(data);
}

/** Admins: what's named came back to the sender; everything else on the way is lost. */
export async function finishTransfer(
  id: string,
  returnedLines: { product_id: string; qty: number }[],
  returnedUnitIds: string[],
): Promise<void> {
  const { error } = await supabase.rpc('finish_stock_transfer', {
    p_transfer_id: id,
    p_returned_lines: returnedLines,
    p_returned_unit_ids: returnedUnitIds,
  });
  if (error) throw new Error(errorMessage(error));
}
