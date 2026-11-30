import { NO_BRAND } from './stockCounts';

/** The two product columns that decide which brands a count can pick from. */
export interface ProductBrandRow {
  category_id: string;
  brand: string | null;
}

/**
 * The brands of products in the chosen categories (all categories when none
 * is chosen), alphabetical, with "no brand" (stored as '') last. Matches how
 * start_stock_count compares brands (trimmed).
 */
export function brandsInCategories(products: ProductBrandRow[], categoryIds: string[]): string[] {
  const brands = new Set<string>();
  for (const product of products) {
    if (categoryIds.length > 0 && !categoryIds.includes(product.category_id)) continue;
    brands.add(product.brand?.trim() ?? NO_BRAND);
  }
  return [...brands].sort((a, b) => {
    if (a === NO_BRAND || b === NO_BRAND) return a === NO_BRAND ? 1 : -1;
    return a.localeCompare(b, undefined, { sensitivity: 'base' });
  });
}
