// Stock counts (0131): count the whole store or some categories and brands
// with a scanner. Any staff member starts a count and scans into it; only one
// is open at a time. Products are counted by UPC (each scan adds 1) or by a
// typed number; racquets are counted frame by frame. Changed only through the
// server functions start_stock_count, count_stock_scan, set_stock_count_qty
// and set_stock_count_unit_seen.

import { sendOnce } from './sendOnce';
import { supabase } from './supabase';
import { fetchAllPages } from './paging';
import type { StaffRef } from './staff';

// Reviewed and posted by an admin (0132): post_stock_count, cancel_stock_count;
// stock_count_review gives each line's counted and expected number. The count
// is blind (0133): while it's open, only admins see what it expects, and staff
// see only the frames they've seen (and frames without a barcode).

// MARK: - Types

export type StockCountStatus = 'open' | 'posted' | 'cancelled';

/** The database's largest count of one product (stock_count_lines.counted_qty). */
export const STOCK_COUNT_QTY_MAX = 99_999;
export const STOCK_COUNT_NOTE_MAX = 1000;
/** How "no brand" is stored in a count's brands (and shown). */
export const NO_BRAND = '';
export const NO_BRAND_LABEL = '(No brand)';
export const STOCK_COUNTS_PATH = '/stock-counts';

export interface StockCount {
  id: string;
  number: number;
  status: StockCountStatus;
  category_ids: string[];
  brands: string[];
  note: string | null;
  started_at: string;
  posted_at: string | null;
  cancelled_at: string | null;
  started_by: StaffRef | null;
  /** The store being counted (0162). */
  location_id: string;
}

export interface CountedProduct {
  brand: string | null;
  name: string;
  is_serialized: boolean;
  category_id: string;
  categories: { name: string } | null;
}

export interface StockCountLine {
  id: string;
  product_id: string;
  in_area: boolean;
  counted_qty: number | null;
  counted_at: string | null;
  products: CountedProduct | null;
}

/**
 * What posting does with a frame (0132, 0133). With several stores (0162): a
 * frame seen here but recorded at another store is other_store (it moves
 * here); one seen here while on its way in a transfer is in_transit (left
 * alone until the transfer is received).
 */
export type FrameOutcome =
  | 'found'
  | 'back_in_stock'
  | 'check'
  | 'missing'
  | 'new'
  | 'held'
  | 'uncounted'
  | 'other_store'
  | 'in_transit';

/** A frame the count is looking for (stock_count_frames). */
export interface StockCountFrame {
  product_unit_id: string;
  product_id: string;
  barcode: string | null;
  status: string;
  seen: boolean;
  outcome: FrameOutcome;
  /** The store it's recorded at. */
  location_id: string;
}

/**
 * One line of stock_count_review. For an uncounted line, counted and the
 * difference are null and expected is what it shows now (0133).
 */
export interface CountReviewRow {
  line_id: string;
  product_id: string;
  is_serialized: boolean;
  in_area: boolean;
  counted_qty: number | null;
  counted_at: string | null;
  expected_qty: number | null;
  variance: number | null;
  unit_cost: number | null;
  variance_value: number | null;
  reason: string | null;
  /** It was sold or received between its first and last scan, so its expected number may be off (0133). */
  moved_during_count: boolean;
}

/** What post_stock_count changed. */
export interface PostCountResult {
  adjusted: number;
  units_up: number;
  units_down: number;
  frames_retired: number;
  frames_back: number;
  /** Frames found here that were recorded at another store (0162). */
  frames_moved?: number;
}

/** A frame whose status a posted count changed. */
export interface CountFrameChange {
  id: string;
  from_status: string | null;
  to_status: string;
  reason: string | null;
  product_units: { barcode: string | null; product_id: string } | null;
}

/** The latest posted count of a product, for its page. */
export interface LastCount {
  id: string;
  number: number;
  posted_at: string;
  counted_qty: number | null;
  expected_qty: number | null;
}

export interface StockCountDetail {
  count: StockCount;
  lines: StockCountLine[];
  frames: StockCountFrame[];
}

/** What count_stock_scan counted. */
export type CountScanResult =
  | { kind: 'product'; product_id: string; label: string; counted_qty: number; in_area: boolean }
  | {
      kind: 'unit';
      unit_id: string;
      product_id: string;
      label: string;
      barcode: string;
      unit_status: string;
      already_seen: boolean;
      in_area: boolean;
    };

// MARK: - Labels

/** "SC-1001". */
export function countLabel(count: Pick<StockCount, 'number'>): string {
  return `SC-${count.number}`;
}

export function brandLabel(brand: string | null): string {
  return brand && brand.trim() ? brand.trim() : NO_BRAND_LABEL;
}

export function countedProductLabel(product: Pick<CountedProduct, 'brand' | 'name'> | null): string {
  if (!product) return 'Unknown product';
  return [product.brand, product.name].filter(Boolean).join(' ');
}

/** What part of the store a count covers: "Whole store", or its categories and brands. */
export function countAreaLabel(
  count: Pick<StockCount, 'category_ids' | 'brands'>,
  categoryNames: Record<string, string>,
): string {
  if (count.category_ids.length === 0 && count.brands.length === 0) return 'Whole store';
  const categories =
    count.category_ids.length === 0
      ? 'All categories'
      : count.category_ids.map((id) => categoryNames[id] ?? 'Removed category').join(', ');
  const brands = count.brands.length === 0 ? 'all brands' : count.brands.map(brandLabel).join(', ');
  return `${categories} · ${brands}`;
}

/** What a scan did, for the list of recent scans. */
export function scanResultMessage(result: CountScanResult): string {
  const outside = result.in_area ? '' : " (not in this count's area; counted as an extra)";
  if (result.kind === 'product') return `${result.label}: ${Number(result.counted_qty)} counted${outside}`;
  if (result.already_seen) return `${result.barcode} (${result.label}) was already counted`;
  if (result.unit_status === 'in_transit') {
    return `${result.barcode} (${result.label}) is on its way in a transfer: receive the transfer first; it isn't counted until then`;
  }
  if (result.unit_status !== 'in_stock') {
    return `${result.barcode} (${result.label}) counted, but it's marked ${result.unit_status.replace('_', ' ')}; check it on the review${outside}`;
  }
  return `${result.barcode} (${result.label}) counted${outside}`;
}

// MARK: - Grouping and progress

export interface CountBrandGroup {
  brand: string;
  lines: StockCountLine[];
}

export interface CountCategoryGroup {
  category: string;
  brands: CountBrandGroup[];
}

/** Lines by category, then brand, then product name, all alphabetical. */
export function groupCountLines(lines: StockCountLine[]): CountCategoryGroup[] {
  const byCategory = new Map<string, Map<string, StockCountLine[]>>();
  for (const line of lines) {
    const category = line.products?.categories?.name ?? 'Unknown category';
    const brand = brandLabel(line.products?.brand ?? null);
    const brands = byCategory.get(category) ?? new Map<string, StockCountLine[]>();
    byCategory.set(category, brands);
    brands.set(brand, [...(brands.get(brand) ?? []), line]);
  }
  const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' });
  return [...byCategory.entries()]
    .sort(([a], [b]) => byName(a, b))
    .map(([category, brands]) => ({
      category,
      brands: [...brands.entries()]
        .sort(([a], [b]) => byName(a, b))
        .map(([brand, grouped]) => ({
          brand,
          lines: [...grouped].sort((a, b) => byName(a.products?.name ?? '', b.products?.name ?? '')),
        })),
    }));
}

export interface CountProgress {
  productsCounted: number;
  products: number;
  framesSeen: number;
  frames: number;
}

/**
 * How far along a count is: counted products (not racquets) and frames seen.
 * frames is every frame listed, which for staff on an open count is only the
 * ones they've seen (and frames without a barcode).
 */
export function countProgress(lines: StockCountLine[], frames: StockCountFrame[]): CountProgress {
  const products = lines.filter((line) => !line.products?.is_serialized);
  return {
    productsCounted: products.filter((line) => line.counted_qty != null).length,
    products: products.length,
    framesSeen: frames.filter((frame) => frame.seen).length,
    frames: frames.length,
  };
}

/** The frames of one racquet, barcoded ones first, then in barcode order. */
export function framesForProduct(frames: StockCountFrame[], productId: string): StockCountFrame[] {
  return frames
    .filter((frame) => frame.product_id === productId)
    .sort((a, b) => {
      if (a.barcode === null || b.barcode === null) return a.barcode === null ? (b.barcode === null ? 0 : 1) : -1;
      return a.barcode.localeCompare(b.barcode);
    });
}

/** Whether a line matches what's typed in the filter box (brand, name or category). */
export function lineMatchesSearch(line: StockCountLine, search: string): boolean {
  const term = search.trim().toLowerCase();
  if (!term) return true;
  const product = line.products;
  return [product?.brand, product?.name, product?.categories?.name].some((text) => text?.toLowerCase().includes(term));
}

// MARK: - Loading

const COUNT_COLUMNS =
  'id, number, status, category_ids, brands, note, started_at, posted_at, cancelled_at, location_id, ' +
  'started_by:profiles!stock_counts_started_by_fkey(email)';

/** Every count, newest first. */
export async function fetchStockCounts(): Promise<StockCount[]> {
  return fetchAllPages<StockCount>((from, to) =>
    supabase
      .from('stock_counts')
      .select(COUNT_COLUMNS)
      .order('started_at', { ascending: false })
      .order('id')
      .range(from, to),
  );
}

/** A count with all its lines and the frames it's looking for. */
export async function fetchStockCount(id: string): Promise<StockCountDetail> {
  const [countRes, lines, frames] = await Promise.all([
    supabase.from('stock_counts').select(COUNT_COLUMNS).eq('id', id).maybeSingle(),
    fetchAllPages<StockCountLine>((from, to) =>
      supabase
        .from('stock_count_lines')
        .select('id, product_id, in_area, counted_qty, counted_at, products(brand, name, is_serialized, category_id, categories(name))')
        .eq('stock_count_id', id)
        .order('id')
        .range(from, to),
    ),
    fetchAllPages<StockCountFrame>((from, to) =>
      supabase
        .from('stock_count_frames')
        .select('product_unit_id, product_id, barcode, status, seen, outcome, location_id')
        .eq('stock_count_id', id)
        .order('product_unit_id')
        .range(from, to),
    ),
  ]);
  if (countRes.error) throw countRes.error;
  if (!countRes.data) throw new Error('Stock count not found');
  return { count: countRes.data as unknown as StockCount, lines, frames };
}

/** Each line's counted and expected number, worked out now (or as posted). */
export async function fetchCountReview(countId: string): Promise<CountReviewRow[]> {
  return fetchAllPages<CountReviewRow>((from, to) =>
    supabase.rpc('stock_count_review', { p_count_id: countId }).order('line_id').range(from, to),
  );
}

/** What a posted count did to a frame. One already in stock at another store was moved here (0162). */
export function frameChangeText(change: Pick<CountFrameChange, 'from_status' | 'to_status'>): string {
  if (change.to_status === 'retired') return 'retired';
  return change.from_status === change.to_status ? 'moved here' : 'back in stock';
}

/** The frames a posted count retired, put back in stock or moved here. */
export async function fetchCountFrameChanges(countId: string): Promise<CountFrameChange[]> {
  return fetchAllPages<CountFrameChange>((from, to) =>
    supabase
      .from('unit_status_changes')
      .select('id, from_status, to_status, reason, product_units(barcode, product_id)')
      .eq('stock_count_id', countId)
      .order('changed_at')
      .order('id')
      .range(from, to),
  );
}

/** The most recent posted count that included a product, or null. */
export async function fetchLastCount(productId: string): Promise<LastCount | null> {
  const { data, error } = await supabase
    .from('stock_counts')
    .select('id, number, posted_at, stock_count_lines!inner(product_id, counted_qty, expected_qty)')
    .eq('status', 'posted')
    .eq('stock_count_lines.product_id', productId)
    .not('stock_count_lines.counted_qty', 'is', null)
    .order('posted_at', { ascending: false })
    .limit(1);
  if (error) throw error;
  const row = (data ?? [])[0] as
    | { id: string; number: number; posted_at: string; stock_count_lines: { counted_qty: number | null; expected_qty: number | null }[] }
    | undefined;
  if (!row) return null;
  const line = row.stock_count_lines[0];
  return {
    id: row.id,
    number: row.number,
    posted_at: row.posted_at,
    counted_qty: line?.counted_qty ?? null,
    expected_qty: line?.expected_qty ?? null,
  };
}

// MARK: - Review

export interface ReviewTotals {
  /** Lines whose count differs from what was expected. */
  differences: number;
  unitsOver: number;
  unitsShort: number;
  /** The differences' value at cost (no cost counts as $0). */
  value: number;
}

/** A difference as shown: "+2", "-0.5", "0". */
export function formatDifference(value: number | null): string {
  if (value == null) return '—';
  const n = Number(value);
  return n > 0 ? `+${n}` : String(n);
}

/** The counted lines that differ, added up (whole cents for the value). */
export function reviewTotals(rows: CountReviewRow[]): ReviewTotals {
  let differences = 0;
  let unitsOver = 0;
  let unitsShort = 0;
  let cents = 0;
  for (const row of rows) {
    const variance = Number(row.variance ?? 0);
    if (row.variance == null || variance === 0) continue;
    differences += 1;
    if (variance > 0) unitsOver += variance;
    else unitsShort += variance;
    cents += Math.round(Number(row.variance_value ?? 0) * 100);
  }
  return { differences, unitsOver, unitsShort, value: cents / 100 };
}

export interface ZeroedTotals {
  /** Uncounted products ticked to count as 0. */
  products: number;
  /** The units taken off (negative). */
  units: number;
  /** Their value at cost (negative; no cost counts as $0). */
  value: number;
}

/** What counting the ticked uncounted products as 0 takes off: everything each shows now. */
export function zeroedTotals(rows: CountReviewRow[], zeroProductIds: ReadonlySet<string>): ZeroedTotals {
  let products = 0;
  let units = 0;
  let cents = 0;
  for (const row of rows) {
    if (!zeroProductIds.has(row.product_id) || row.counted_qty != null) continue;
    products += 1;
    const shows = Number(row.expected_qty ?? 0);
    units -= shows;
    cents -= Math.round(shows * Number(row.unit_cost ?? 0) * 100);
  }
  return { products, units, value: cents / 100 };
}

/** Whether an error says the count was posted or cancelled meanwhile (0133). */
export function isClosedCountError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === '55000';
}

/** What posting did, in a sentence. */
export function postResultMessage(label: string, result: PostCountResult): string {
  const parts = [`${result.adjusted} product${result.adjusted === 1 ? '' : 's'} adjusted`];
  if (result.frames_retired > 0) parts.push(`${result.frames_retired} missing frame${result.frames_retired === 1 ? '' : 's'} retired`);
  if (result.frames_back > 0) parts.push(`${result.frames_back} frame${result.frames_back === 1 ? '' : 's'} back in stock`);
  const moved = result.frames_moved ?? 0;
  if (moved > 0) parts.push(`${moved} frame${moved === 1 ? '' : 's'} moved here from another store`);
  return `${label} posted: ${parts.join(', ')}.`;
}

/**
 * What a frame's outcome becomes once it's seen, from its status and store. A
 * retired frame goes back in stock only when a stock count retired it, which
 * the server works out; until the screen reloads it shows as one to check.
 */
export function seenFrameOutcome(frame: Pick<StockCountFrame, 'status' | 'location_id'>, countStoreId: string): FrameOutcome {
  if (frame.status === 'in_transit') return 'in_transit';
  if (frame.status !== 'in_stock') return 'check';
  return frame.location_id === countStoreId ? 'found' : 'other_store';
}

export const FRAME_OUTCOME_LABEL: Record<FrameOutcome, string> = {
  found: 'Found',
  back_in_stock: 'Was retired; goes back in stock',
  check: 'Seen, but not marked in stock; check it',
  missing: 'Not found; will be retired',
  new: 'In stock since the count began (received, refunded or returned); left as it is',
  held: 'On a held ticket; left as it is',
  uncounted: 'Racquet not counted; left as it is',
  other_store: 'Recorded at another store; counted here and moved here when posted',
  in_transit: 'On its way in a transfer; not counted until the transfer is received',
};

// MARK: - Changes

export async function startStockCount(categoryIds: string[], brands: string[], note: string): Promise<string> {
  const { data, error } = await supabase.rpc('start_stock_count', {
    p_category_ids: categoryIds,
    p_brands: brands,
    p_note: note.trim() || null,
  });
  if (error) throw error;
  return data as string;
}

export async function scanIntoCount(countId: string, code: string): Promise<CountScanResult> {
  const { data, error } = await sendOnce('count_stock_scan', { p_count_id: countId, p_code: code }, { eachContentsApart: true });
  if (error) throw error;
  return data as CountScanResult;
}

export async function setCountedQty(countId: string, productId: string, qty: number | null): Promise<void> {
  const { error } = await supabase.rpc('set_stock_count_qty', {
    p_count_id: countId,
    p_product_id: productId,
    p_qty: qty,
  });
  if (error) throw error;
}

export async function setFrameSeen(countId: string, unitId: string, seen: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_stock_count_unit_seen', {
    p_count_id: countId,
    p_unit_id: unitId,
    p_seen: seen,
  });
  if (error) throw error;
}

/**
 * Post the count: uncounted products in zeroProductIds count as 0; reasons are
 * optional, by product id (blank ones aren't sent).
 */
export async function postStockCount(
  countId: string,
  zeroProductIds: string[],
  reasons: Record<string, string>,
): Promise<PostCountResult> {
  const typed: Record<string, string> = {};
  for (const [productId, reason] of Object.entries(reasons)) if (reason.trim()) typed[productId] = reason.trim();
  const { data, error } = await supabase.rpc('post_stock_count', {
    p_count_id: countId,
    p_zero_product_ids: zeroProductIds,
    p_reasons: typed,
  });
  if (error) throw error;
  return data as PostCountResult;
}

export async function cancelStockCount(countId: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_stock_count', { p_count_id: countId });
  if (error) throw error;
}
