// The shop's stores (0152). "Store" on screen, `location` in the code and the
// database. Most shops have one, and then no screen mentions it.

import { supabase } from './supabase';
import { errorMessage } from './errors';
import { fetchAllPages, fetchAllRows } from './paging';
import { atLocation, deviceLocationId } from './deviceStore';
import type { ProductAvailable, ProductStock } from '../types/domain';

export interface Location {
  id: string;
  name: string;
  /** Null: the shop's address. */
  address: string | null;
  /** Sales tax percent here; null: the shop's rate. */
  tax_rate: number | null;
  /** Whether a product's own reorder point applies here when the store has none of its own for it. */
  uses_shop_reorder_points: boolean;
  is_active: boolean;
  /** Its part of a QuickBooks journal number: from its first name, and never changes (0168). */
  journal_code: string;
}

export async function fetchLocations(): Promise<Location[]> {
  const { data, error } = await supabase
    .from('locations')
    .select('id, name, address, tax_rate, uses_shop_reorder_points, is_active, journal_code')
    .order('name');
  if (error) throw new Error(`Couldn't load the stores: ${errorMessage(error)}`);
  return ((data ?? []) as Location[]).map((row) => ({
    ...row,
    tax_rate: row.tax_rate == null ? null : Number(row.tax_rate),
  }));
}

export function activeLocations(locations: Location[]): Location[] {
  return locations.filter((location) => location.is_active);
}

/**
 * The store this device is in: the remembered one if it's still in use, else
 * the only one in use; null when there are several to choose from.
 */
export function chooseDeviceLocation(locations: Location[], remembered: string | null): Location | null {
  const active = activeLocations(locations);
  return active.find((location) => location.id === remembered) ?? (active.length === 1 ? active[0] : null);
}

/** The sales tax rate at a store: its own, or the shop's (as location_tax_rate). */
export function locationTaxRate(location: Pick<Location, 'tax_rate'> | null, shopRate: number): number {
  return location?.tax_rate ?? shopRate;
}

/** The address to print for a store: its own, or the shop's when it has none or it's blank (as location_address). */
export function locationAddress(
  location: Pick<Location, 'address'> | null | undefined,
  shopAddress: string | null,
): string | null {
  return location?.address?.trim() ? location.address : shopAddress;
}

// MARK: - Adding, changing and closing stores (admins, 0165)

export const STORE_NAME_MAX = 50;
export const STORE_ADDRESS_MAX = 500;

/** A store's details as typed on the Stores settings. */
export interface StoreForm {
  name: string;
  address: string;
  /** Blank: the shop's rate. */
  taxRate: string;
  usesShopReorderPoints: boolean;
}

export function storeToForm(location: Location | null): StoreForm {
  return {
    name: location?.name ?? '',
    address: location?.address ?? '',
    taxRate: location?.tax_rate == null ? '' : String(location.tax_rate),
    usesShopReorderPoints: location?.uses_shop_reorder_points ?? true,
  };
}

/** What an admin can set on a store. */
export type StoreRow = Pick<Location, 'name' | 'address' | 'tax_rate' | 'uses_shop_reorder_points'>;

/** The row to save, or the first problem with what was typed. */
export function parseStoreForm(form: StoreForm): { row: StoreRow } | { error: string } {
  const name = form.name.trim();
  if (!name) return { error: 'Store name: enter a name, like "Eastside".' };
  if (name.length > STORE_NAME_MAX) return { error: `Store name: at most ${STORE_NAME_MAX} characters.` };
  const address = form.address.trim();
  if (address.length > STORE_ADDRESS_MAX) return { error: `Address: at most ${STORE_ADDRESS_MAX} characters.` };
  const taxText = form.taxRate.trim();
  const taxRate = taxText === '' ? null : Number(taxText);
  if (taxRate != null && (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100)) {
    return { error: 'Sales tax: a percent from 0 to 100, or blank for the shop\u2019s rate.' };
  }
  // Compared with a tolerance: 8.05 * 1000 isn't exactly 8050 in floating point.
  if (taxRate != null && Math.abs(taxRate * 1000 - Math.round(taxRate * 1000)) > 1e-6) {
    return { error: 'Sales tax: at most 3 decimal places.' };
  }
  return {
    row: { name, address: address || null, tax_rate: taxRate, uses_shop_reorder_points: form.usesShopReorderPoints },
  };
}

/** Add a store (id null) or change one. */
export async function saveStore(id: string | null, row: StoreRow): Promise<void> {
  const { error } = id
    ? await supabase.from('locations').update(row).eq('id', id)
    : await supabase.from('locations').insert(row);
  if (error) throw new Error(storeSaveError(error));
}

/** Open or close a store; the server says what's still there if it can't close. */
export async function setStoreActive(id: string, active: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_location_active', { p_location_id: id, p_active: active });
  if (error) throw new Error(errorMessage(error));
}

function storeSaveError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  if (code === '23505') return 'Another store already has that name.';
  return errorMessage(error);
}

// MARK: - Stock at a store

const STOCK_VIEWS = {
  stock: { everyStore: 'product_stock', oneStore: 'location_stock' },
  available: { everyStore: 'product_available', oneStore: 'location_available' },
} as const;

/** Every product's on hand and low flag at this device's store. */
export function fetchStockHere(): Promise<ProductStock[]> {
  return fetchStockRows<ProductStock>('stock', deviceLocationId());
}

/** Every product's available count at a store: this device's unless another is named. */
export async function fetchAvailable(
  locationId: string | null = deviceLocationId(),
): Promise<{ data: ProductAvailable[] | null; error: unknown }> {
  try {
    return { data: await fetchStockRows<ProductAvailable>('available', locationId), error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/** One product's stock and availability at this device's store. */
export async function fetchProductStockHere(productId: string) {
  const row = (kind: keyof typeof STOCK_VIEWS) => {
    const view = deviceLocationId() ? STOCK_VIEWS[kind].oneStore : STOCK_VIEWS[kind].everyStore;
    return atLocation(supabase.from(view).select('*').eq('product_id', productId)).maybeSingle();
  };
  const [stock, available] = await Promise.all([row('stock'), row('available')]);
  return {
    stock: (stock.data as ProductStock | null) ?? null,
    available: (available.data as ProductAvailable | null) ?? null,
    error: stock.error ?? available.error,
  };
}

// MARK: - Private Helpers

function fetchStockRows<T>(kind: keyof typeof STOCK_VIEWS, locationId: string | null): Promise<T[]> {
  if (!locationId) return fetchAllRows<T>(STOCK_VIEWS[kind].everyStore, '*', 'product_id');
  return fetchAllPages<T>((from, to) =>
    atLocation(supabase.from(STOCK_VIEWS[kind].oneStore).select('*'), locationId).order('product_id').range(from, to),
  );
}

/** The store each frame is recorded at, by frame id. */
export async function fetchUnitLocations(unitIds: string[]): Promise<Record<string, string>> {
  if (unitIds.length === 0) return {};
  const { data, error } = await supabase.from('product_units').select('id, location_id').in('id', unitIds);
  if (error) throw new Error(errorMessage(error));
  return Object.fromEntries(((data ?? []) as { id: string; location_id: string }[]).map((row) => [row.id, row.location_id]));
}

/** Move a job that hasn't been strung yet to another store (0155). */
export async function moveStringJob(jobId: string, locationId: string): Promise<void> {
  const { error } = await supabase.rpc('move_string_job', { p_job_id: jobId, p_location_id: locationId });
  if (error) throw new Error(errorMessage(error));
}
