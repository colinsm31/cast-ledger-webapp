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
  is_active: boolean;
}

export async function fetchLocations(): Promise<Location[]> {
  const { data, error } = await supabase.from('locations').select('id, name, address, tax_rate, is_active').order('name');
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

/** The address to print for a store: its own, or the shop's (as location_address). */
export function locationAddress(
  location: Pick<Location, 'address'> | null | undefined,
  shopAddress: string | null,
): string | null {
  return location?.address ?? shopAddress;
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

/** Move a job that hasn't been strung yet to another store (0155). */
export async function moveStringJob(jobId: string, locationId: string): Promise<void> {
  const { error } = await supabase.rpc('move_string_job', { p_job_id: jobId, p_location_id: locationId });
  if (error) throw new Error(errorMessage(error));
}
