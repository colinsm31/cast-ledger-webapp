import { describe, expect, it } from 'vitest';
import {
  applyServerListPrices,
  isPriceChanged,
  priceChangeNote,
  priceReasonOf,
} from './priceOverride';

const overgrip = { label: 'Overgrip', price: '20', listPrice: 20 };

describe('isPriceChanged', () => {
  it('is false at the list price, however it is typed', () => {
    expect(isPriceChanged(overgrip)).toBe(false);
    expect(isPriceChanged({ ...overgrip, price: '20.00' })).toBe(false);
  });

  it('is true for a lower or a higher price', () => {
    expect(isPriceChanged({ ...overgrip, price: '15' })).toBe(true);
    expect(isPriceChanged({ ...overgrip, price: '22.50' })).toBe(true);
  });

  it('treats a blank price as $0', () => {
    expect(isPriceChanged({ ...overgrip, price: '' })).toBe(true);
  });

  it('is false with no list price (gift card, unpriced item) or one not known yet', () => {
    expect(isPriceChanged({ label: 'Gift card', price: '50', listPrice: null })).toBe(false);
    expect(isPriceChanged({ label: 'Held', price: '15' })).toBe(false);
  });
});

describe('priceReasonOf', () => {
  it('trims, and treats blank as none', () => {
    expect(priceReasonOf({ priceReason: ' Damaged ' })).toBe('Damaged');
    expect(priceReasonOf({ priceReason: '  ' })).toBeUndefined();
    expect(priceReasonOf({})).toBeUndefined();
  });
});

describe('applyServerListPrices', () => {
  it('changes nothing when the server agrees', () => {
    const lines = [overgrip, { label: 'Gift card', price: '50', listPrice: null }];
    expect(applyServerListPrices(lines, [20, null])).toEqual({ lines, notices: [], changed: false });
  });

  it('moves an unchanged line to the new catalog price, with a notice', () => {
    expect(applyServerListPrices([overgrip], [22])).toEqual({
      lines: [{ ...overgrip, price: '22.00', listPrice: 22 }],
      notices: ['Overgrip is now $22.00 (it was $20.00).'],
      changed: true,
    });
  });

  it('keeps a changed price and takes the new list price', () => {
    const line = { ...overgrip, price: '15', priceReason: 'Damaged' };
    expect(applyServerListPrices([line], [22])).toEqual({
      lines: [{ ...line, listPrice: 22 }],
      notices: [],
      changed: true,
    });
  });

  it('keeps a group price the cashier took off when a held ticket comes back', () => {
    const held = JSON.parse(JSON.stringify([{ ...overgrip, noGroupPrice: true, discount: '0.1' }])) as (typeof overgrip & { noGroupPrice: boolean })[];
    expect(applyServerListPrices(held, [22]).lines[0]).toMatchObject({ noGroupPrice: true, discount: '0.1', listPrice: 22 });
  });

  it('fills in the list price of a ticket held before they were kept', () => {
    expect(applyServerListPrices([{ label: 'Held', price: '15' }], [20])).toEqual({
      lines: [{ label: 'Held', price: '15', listPrice: 20 }],
      notices: [],
      changed: true,
    });
  });

  it('drops the list price when the catalog no longer has one', () => {
    expect(applyServerListPrices([overgrip], [null]).lines).toEqual([{ ...overgrip, listPrice: null }]);
  });
});

describe('priceChangeNote', () => {
  it('shows the change and the reason', () => {
    expect(priceChangeNote('25.00', '20.00', 'Price match')).toBe('List $25.00 → $20.00 · Price match');
    expect(priceChangeNote(25, 30, null)).toBe('List $25.00 → $30.00');
  });

  it('says nothing at the list price or with none', () => {
    expect(priceChangeNote(20, '20.00', null)).toBeNull();
    expect(priceChangeNote(null, 20, null)).toBeNull();
  });
});
