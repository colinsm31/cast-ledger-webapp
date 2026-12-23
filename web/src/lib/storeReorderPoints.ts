// Reorder points per store (0161): a store can have its own point for a
// product. Without one it uses the product's point if the store is set to,
// otherwise it has none (location_stock works this out).

import { supabase } from './supabase';

/** The most a reorder point can be (location_reorder_points, 0161). */
export const STORE_REORDER_POINT_MAX = 99_999;

export interface StoreReorderPoint {
  locationId: string;
  /** What applies at the store: its own point, the product's, or null. */
  reorderPoint: number | null;
  /** True when the store has its own point for this product. */
  isOwn: boolean;
}

/** How a store's point reads on the product page. */
export function storeReorderPointText(point: StoreReorderPoint | undefined): string {
  if (!point || point.reorderPoint == null) return 'None';
  return point.isOwn ? `${point.reorderPoint}` : `${point.reorderPoint} (the product's)`;
}

/** Each store's reorder point for a product. */
export async function fetchStoreReorderPoints(productId: string): Promise<StoreReorderPoint[]> {
  const [applied, own] = await Promise.all([
    supabase.from('location_stock').select('location_id, reorder_point').eq('product_id', productId),
    supabase.from('location_reorder_points').select('location_id').eq('product_id', productId),
  ]);
  if (applied.error) throw applied.error;
  if (own.error) throw own.error;
  const ownStores = new Set(((own.data ?? []) as { location_id: string }[]).map((row) => row.location_id));
  return ((applied.data ?? []) as { location_id: string; reorder_point: number | null }[]).map((row) => ({
    locationId: row.location_id,
    reorderPoint: row.reorder_point == null ? null : Number(row.reorder_point),
    isOwn: ownStores.has(row.location_id),
  }));
}

/** Admins: sets a store's own point; null goes back to the product's. */
export async function setStoreReorderPoint(locationId: string, productId: string, reorderPoint: number | null): Promise<void> {
  const { error } = await supabase.rpc('set_location_reorder_point', {
    p_location_id: locationId,
    p_product_id: productId,
    p_reorder_point: reorderPoint,
  });
  if (error) throw error;
}
