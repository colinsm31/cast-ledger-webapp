// A product's selling price and cost history (0130): each change, the old and
// new amounts, who made it, when, and whether it was an edit or a delivery
// received against a purchase order. Written by the database; read-only here.

import { supabase } from './supabase';
import { csvMoney, localDateTimeString, toCsv } from './csv';
import { fetchAllPages } from './paging';
import { staffLabel, type StaffRef } from './staff';

export type PriceField = 'sell_price' | 'cost';
export type PriceChangeSource = 'edit' | 'receiving';

export interface PriceChange {
  id: string;
  product_id: string;
  field: PriceField;
  old_value: number | null;
  new_value: number | null;
  source: PriceChangeSource;
  changed_at: string;
  changer: StaffRef | null;
  products?: { brand: string | null; name: string } | null;
}

const COLUMNS =
  'id, product_id, field, old_value, new_value, source, changed_at, ' +
  'changer:profiles!product_price_changes_changed_by_fkey(email)';

const FIELD_LABELS: Record<PriceField, string> = { sell_price: 'Price', cost: 'Cost' };
const SOURCE_LABELS: Record<PriceChangeSource, string> = { edit: 'Edited', receiving: 'Received on a PO' };

export function priceFieldLabel(field: PriceField): string {
  return FIELD_LABELS[field];
}

export function priceSourceLabel(source: PriceChangeSource): string {
  return SOURCE_LABELS[source];
}

/** "$20.00", or "none" when there was no amount. */
export function priceAmountLabel(value: number | null): string {
  return value == null ? 'none' : `$${Number(value).toFixed(2)}`;
}

/** A product's latest changes, newest first. */
export async function fetchProductPriceHistory(productId: string, limit = 20): Promise<PriceChange[]> {
  const { data, error } = await supabase
    .from('product_price_changes')
    .select(COLUMNS)
    .eq('product_id', productId)
    .order('changed_at', { ascending: false })
    .order('id')
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as unknown as PriceChange[];
}

/** Every change in [from, to), newest first, with the product's name. */
export async function fetchPriceChanges(range: { from: Date; to: Date }): Promise<PriceChange[]> {
  return fetchAllPages<PriceChange>((from, to) =>
    supabase
      .from('product_price_changes')
      .select(`${COLUMNS}, products(brand, name)`)
      .gte('changed_at', range.from.toISOString())
      .lt('changed_at', range.to.toISOString())
      .order('changed_at', { ascending: false })
      .order('id')
      .range(from, to),
  );
}

export function priceChangeProductLabel(change: PriceChange): string {
  return [change.products?.brand, change.products?.name].filter(Boolean).join(' ') || 'Unknown product';
}

export function priceChangesCsv(rows: PriceChange[]): string {
  return toCsv(
    ['When', 'Product', 'What', 'Old', 'New', 'How', 'Who'],
    rows.map((row) => [
      localDateTimeString(row.changed_at),
      priceChangeProductLabel(row),
      priceFieldLabel(row.field),
      csvMoney(row.old_value),
      csvMoney(row.new_value),
      priceSourceLabel(row.source),
      staffLabel(row.changer),
    ]),
  );
}
