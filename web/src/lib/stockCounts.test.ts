import { describe, expect, it } from 'vitest';
import {
  countAreaLabel,
  countLabel,
  countProgress,
  framesForProduct,
  groupCountLines,
  lineMatchesSearch,
  scanResultMessage,
  type StockCountFrame,
  type StockCountLine,
} from './stockCounts';

function line(id: string, brand: string | null, name: string, category: string, extra: Partial<StockCountLine> = {}): StockCountLine {
  return {
    id,
    product_id: `p-${id}`,
    in_area: true,
    counted_qty: null,
    counted_at: null,
    products: { brand, name, is_serialized: false, category_id: `c-${category}`, categories: { name: category } },
    ...extra,
  };
}

function frame(id: string, productId: string, barcode: string | null, seen: boolean): StockCountFrame {
  return { product_unit_id: id, product_id: productId, barcode, status: 'in_stock', seen };
}

describe('countLabel and countAreaLabel', () => {
  it('numbers counts SC-…', () => {
    expect(countLabel({ number: 1001 })).toBe('SC-1001');
  });

  it('names the area', () => {
    const names = { c1: 'Strings', c2: 'Grips' };
    expect(countAreaLabel({ category_ids: [], brands: [] }, names)).toBe('Whole store');
    expect(countAreaLabel({ category_ids: ['c1', 'c2'], brands: [] }, names)).toBe('Strings, Grips · all brands');
    expect(countAreaLabel({ category_ids: [], brands: ['Wilson', ''] }, names)).toBe('All categories · Wilson, (No brand)');
    expect(countAreaLabel({ category_ids: ['gone'], brands: ['Head'] }, names)).toBe('Removed category · Head');
  });
});

describe('scanResultMessage', () => {
  it('says what a product scan counted, and when it was outside the area', () => {
    expect(scanResultMessage({ kind: 'product', product_id: 'p', label: 'Wilson Grip', counted_qty: 3, in_area: true })).toBe(
      'Wilson Grip: 3 counted',
    );
    expect(scanResultMessage({ kind: 'product', product_id: 'p', label: 'Head Grip', counted_qty: 1, in_area: false })).toBe(
      "Head Grip: 1 counted (not in this count's area; counted as an extra)",
    );
  });

  it('flags a frame already counted, or one not marked in stock', () => {
    const base = { kind: 'unit' as const, unit_id: 'u', product_id: 'p', label: 'Pro Staff', barcode: 'RC-1', in_area: true };
    expect(scanResultMessage({ ...base, unit_status: 'in_stock', already_seen: false })).toBe('RC-1 (Pro Staff) counted');
    expect(scanResultMessage({ ...base, unit_status: 'in_stock', already_seen: true })).toBe('RC-1 (Pro Staff) was already counted');
    expect(scanResultMessage({ ...base, unit_status: 'sold', already_seen: false })).toBe(
      "RC-1 (Pro Staff) counted, but it's marked sold; check it on the review",
    );
  });
});

describe('groupCountLines', () => {
  it('groups by category, then brand, then name, alphabetically, with no brand named', () => {
    const groups = groupCountLines([
      line('1', 'Wilson', 'Zeta', 'Strings'),
      line('2', null, 'Plain', 'Grips'),
      line('3', 'Wilson', 'Alpha', 'Strings'),
      line('4', 'Babolat', 'RPM', 'Strings'),
    ]);
    expect(groups.map((group) => group.category)).toEqual(['Grips', 'Strings']);
    expect(groups[0].brands[0].brand).toBe('(No brand)');
    expect(groups[1].brands.map((brand) => brand.brand)).toEqual(['Babolat', 'Wilson']);
    expect(groups[1].brands[1].lines.map((item) => item.products?.name)).toEqual(['Alpha', 'Zeta']);
  });
});

describe('countProgress and framesForProduct', () => {
  it('counts products by quantity and racquets by frame', () => {
    const racquet = line('r', 'Wilson', 'Blade', 'Racquets');
    racquet.products!.is_serialized = true;
    const lines = [line('1', 'A', 'One', 'X', { counted_qty: 0, counted_at: 'now' }), line('2', 'A', 'Two', 'X'), racquet];
    const frames = [frame('u1', 'p-r', 'RC-2', true), frame('u2', 'p-r', null, false), frame('u3', 'p-r', 'RC-1', false)];
    expect(countProgress(lines, frames)).toEqual({ productsCounted: 1, products: 2, framesSeen: 1, frames: 3 });
    expect(framesForProduct(frames, 'p-r').map((item) => item.barcode)).toEqual(['RC-1', 'RC-2', null]);
  });
});

describe('lineMatchesSearch', () => {
  it('matches brand, name or category, ignoring case', () => {
    const item = line('1', 'Wilson', 'Pro Overgrip', 'Grips');
    expect(lineMatchesSearch(item, '')).toBe(true);
    expect(lineMatchesSearch(item, 'wil')).toBe(true);
    expect(lineMatchesSearch(item, 'OVERGRIP')).toBe(true);
    expect(lineMatchesSearch(item, 'grips')).toBe(true);
    expect(lineMatchesSearch(item, 'head')).toBe(false);
  });
});
