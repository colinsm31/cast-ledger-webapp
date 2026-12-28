import { describe, expect, it } from 'vitest';
import { groupByVendor, reorderCsv, suggestionsToLines, type ReorderRow } from './reorder';

const row = (patch: Partial<ReorderRow>): ReorderRow => ({
  product_id: 'p-1',
  product: 'Lux ALU',
  brand: 'Lux',
  vendor_id: 'v-1',
  vendor: 'String House',
  vendor_is_active: true,
  vendor_sku: 'LX-1',
  is_serialized: false,
  cost: 8,
  reorder_point: 6,
  on_hand: 2,
  available: 2,
  on_order: 0,
  on_the_way: 0,
  other_stores: 0,
  sold: 5,
  suggested_qty: 9,
  ...patch,
});

describe('groupByVendor', () => {
  it('marks a group whose vendor is inactive', () => {
    expect(groupByVendor([row({ vendor_is_active: false })])[0].vendorActive).toBe(false);
  });

  it('groups in the report order, naming the no-vendor group', () => {
    const groups = groupByVendor([
      row({ product_id: 'a' }),
      row({ product_id: 'b', vendor_id: 'v-2', vendor: 'Racquet Co' }),
      row({ product_id: 'c' }),
      row({ product_id: 'd', vendor_id: null, vendor: null }),
    ]);
    expect(groups.map((group) => [group.vendorName, group.rows.map((r) => r.product_id)])).toEqual([
      ['String House', ['a', 'c']],
      ['Racquet Co', ['b']],
      ['No vendor', ['d']],
    ]);
  });
});

describe('suggestionsToLines', () => {
  const rows = [row({ product_id: 'a' }), row({ product_id: 'b', cost: null }), row({ product_id: 'c' })];

  it('takes the ticked rows, at their cost and vendor SKU', () => {
    expect(suggestionsToLines(rows, { a: '4', b: '2.5' }, new Set(['a', 'b']), 'v-1')).toEqual({
      lines: [
        { productId: 'a', label: 'Lux ALU', isSerialized: false, qty: '4', unitCost: '8.00', vendorSku: 'LX-1', received: 0 },
        { productId: 'b', label: 'Lux ALU', isSerialized: false, qty: '2.5', unitCost: '', vendorSku: 'LX-1', received: 0 },
      ],
    });
  });

  it('leaves out unticked rows, and the SKU when ordering from another vendor', () => {
    const result = suggestionsToLines(rows, {}, new Set(['c']), 'v-9');
    expect(result).toEqual({ lines: [expect.objectContaining({ productId: 'c', qty: '9', vendorSku: '' })] });
  });

  it('names a ticked row whose quantity is wrong, instead of leaving it off', () => {
    expect(suggestionsToLines(rows, { a: '2o' }, new Set(['a']), 'v-1')).toHaveProperty('error');
    expect(suggestionsToLines(rows, { a: '0x10' }, new Set(['a']), 'v-1')).toHaveProperty('error');
    expect(suggestionsToLines(rows, { a: '0' }, new Set(['a']), 'v-1')).toEqual({
      error: 'Lux ALU: enter a quantity of 1 or more, or untick it.',
    });
    const racquet = [row({ product_id: 'r', product: 'Pro Staff', is_serialized: true })];
    expect(suggestionsToLines(racquet, { r: '1.5' }, new Set(['r']), 'v-1')).toHaveProperty('error');
    expect(suggestionsToLines(rows, {}, new Set(), 'v-1')).toEqual({ error: 'Tick at least one product to order.' });
  });
});

describe('reorderCsv', () => {
  it('names the window in the sold column and shows costs in dollars', () => {
    const text = reorderCsv([row({ vendor: null })], 8);
    expect(text.split('\r\n')[0]).toContain('Sold (8 weeks)');
    expect(text.split('\r\n')[1]).toBe('No vendor,Lux ALU,LX-1,6,2,2,0,5,9,8.00');
  });

  it('adds what is on the way and at the other stores when there are several', () => {
    const text = reorderCsv([row({ on_the_way: 2, other_stores: 7 })], 8, true);
    expect(text.split('\r\n')[0]).toContain('On order,On the way,Other stores,Sold (8 weeks)');
    expect(text.split('\r\n')[1]).toBe('String House,Lux ALU,LX-1,6,2,2,0,2,7,5,9,8.00');
  });
});
