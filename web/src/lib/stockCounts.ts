// Stock counts (0131): count the whole store or some categories and brands
// with a scanner. Any staff member starts a count and scans into it; only one
// is open at a time. Products are counted by UPC (each scan adds 1) or by a
// typed number; racquets are counted frame by frame. Changed only through the
// server functions start_stock_count, count_stock_scan, set_stock_count_qty
// and set_stock_count_unit_seen.

import { supabase } from './supabase';
import { fetchAllPages } from './paging';
import type { StaffRef } from './staff';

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

/** A frame the count is looking for (stock_count_frames). */
export interface StockCountFrame {
  product_unit_id: string;
  product_id: string;
  barcode: string | null;
  status: string;
  seen: boolean;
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

/** How far along a count is: counted products (not racquets) and frames seen. */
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
  'id, number, status, category_ids, brands, note, started_at, posted_at, cancelled_at, ' +
  'started_by:profiles!stock_counts_started_by_fkey(email)';

/** The most recent counts, newest first. */
export async function fetchStockCounts(): Promise<StockCount[]> {
  const { data, error } = await supabase
    .from('stock_counts')
    .select(COUNT_COLUMNS)
    .order('started_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as unknown as StockCount[];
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
        .select('product_unit_id, product_id, barcode, status, seen')
        .eq('stock_count_id', id)
        .order('product_unit_id')
        .range(from, to),
    ),
  ]);
  if (countRes.error) throw countRes.error;
  if (!countRes.data) throw new Error('Stock count not found');
  return { count: countRes.data as unknown as StockCount, lines, frames };
}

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
  const { data, error } = await supabase.rpc('count_stock_scan', { p_count_id: countId, p_code: code });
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
