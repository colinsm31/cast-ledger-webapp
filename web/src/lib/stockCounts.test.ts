import { describe, expect, it } from 'vitest';
import {
  countAreaLabel,
  countLabel,
  countProgress,
  framesForProduct,
  groupCountLines,
  formatDifference,
  lineMatchesSearch,
  postResultMessage,
  reviewTotals,
  scanResultMessage,
  seenFrameOutcome,
  isClosedCountError,
  zeroedTotals,
  type CountReviewRow,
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
  return {
    product_unit_id: id,
    product_id: productId,
    barcode,
    status: 'in_stock',
    seen,
    outcome: seen ? 'found' : 'missing',
    location_id: 'main',
  };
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
    expect(scanResultMessage({ ...base, unit_status: 'in_transit', already_seen: false })).toBe(
      "RC-1 (Pro Staff) is on its way in a transfer: receive the transfer first; it isn't counted until then",
    );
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

function reviewRow(variance: number | null, value: number | null): CountReviewRow {
  return {
    line_id: String(Math.random()),
    product_id: 'p',
    is_serialized: false,
    in_area: true,
    counted_qty: variance == null ? null : 5 + variance,
    counted_at: variance == null ? null : 'now',
    expected_qty: variance == null ? null : 5,
    variance,
    unit_cost: 4,
    variance_value: value,
    reason: null,
    moved_during_count: false,
  };
}

describe('review helpers', () => {
  it('adds up the differences in whole cents, leaving out matches and uncounted lines', () => {
    expect(reviewTotals([reviewRow(-1, -4.1), reviewRow(2, 0.2), reviewRow(0, 0), reviewRow(null, null), reviewRow(-0.5, -0.1)])).toEqual({
      differences: 3,
      unitsOver: 2,
      unitsShort: -1.5,
      value: -4,
    });
  });

  it('shows a difference with its sign', () => {
    expect(formatDifference(2)).toBe('+2');
    expect(formatDifference(-0.5)).toBe('-0.5');
    expect(formatDifference(0)).toBe('0');
    expect(formatDifference(null)).toBe('—');
  });

  it('says what posting did', () => {
    expect(postResultMessage('SC-1001', { adjusted: 1, units_up: 0, units_down: -1, frames_retired: 0, frames_back: 0 })).toBe(
      'SC-1001 posted: 1 product adjusted.',
    );
    expect(postResultMessage('SC-1002', { adjusted: 3, units_up: 1, units_down: -2, frames_retired: 2, frames_back: 1 })).toBe(
      'SC-1002 posted: 3 products adjusted, 2 missing frames retired, 1 frame back in stock.',
    );
    expect(
      postResultMessage('SC-1003', { adjusted: 1, units_up: 1, units_down: 0, frames_retired: 0, frames_back: 0, frames_moved: 1 }),
    ).toBe('SC-1003 posted: 1 product adjusted, 1 frame moved here from another store.');
  });

  it('works out what a frame becomes once seen (a retired one is checked until the server says otherwise)', () => {
    expect(seenFrameOutcome({ status: 'in_stock', location_id: 'main' }, 'main')).toBe('found');
    expect(seenFrameOutcome({ status: 'retired', location_id: 'main' }, 'main')).toBe('check');
    expect(seenFrameOutcome({ status: 'sold', location_id: 'main' }, 'main')).toBe('check');
  });

  it('marks a seen frame from another store, or on its way, for what posting does with it', () => {
    expect(seenFrameOutcome({ status: 'in_stock', location_id: 'east' }, 'main')).toBe('other_store');
    expect(seenFrameOutcome({ status: 'in_transit', location_id: 'main' }, 'main')).toBe('in_transit');
  });

  it('adds up what counting uncounted products as 0 takes off', () => {
    const shows = (productId: string, expected: number, cost: number | null, counted: number | null = null): CountReviewRow => ({
      ...reviewRow(null, null),
      product_id: productId,
      expected_qty: expected,
      unit_cost: cost,
      counted_qty: counted,
    });
    const rows = [shows('a', 4, 3), shows('b', 2.5, null), shows('c', 6, 3), shows('d', 1, 2, 1)];
    expect(zeroedTotals(rows, new Set(['a', 'b', 'd']))).toEqual({ products: 2, units: -6.5, value: -12 });
    expect(zeroedTotals(rows, new Set())).toEqual({ products: 0, units: 0, value: 0 });
  });

  it('knows when a count was closed meanwhile', () => {
    expect(isClosedCountError({ code: '55000', message: 'SC-1001 is posted' })).toBe(true);
    expect(isClosedCountError({ code: '22023' })).toBe(false);
    expect(isClosedCountError(new Error('x'))).toBe(false);
  });
});

it('says what a posted count did to a frame', async () => {
  const { frameChangeText } = await import('./stockCounts');
  expect(frameChangeText({ from_status: 'in_stock', to_status: 'retired' })).toBe('retired');
  expect(frameChangeText({ from_status: 'retired', to_status: 'in_stock' })).toBe('back in stock');
  expect(frameChangeText({ from_status: 'in_stock', to_status: 'in_stock' })).toBe('moved here');
});
