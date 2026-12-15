import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabase: {} }));

const history = await import('./priceHistory');

const change = {
  id: 'h-1',
  product_id: 'p-1',
  field: 'cost' as const,
  old_value: 8,
  new_value: null,
  source: 'receiving' as const,
  changed_at: '2026-11-28T15:00:00Z',
  changer: { email: 'pat@shop.test' },
  products: { brand: 'Lux', name: 'ALU' },
};

describe('price history', () => {
  it('labels a change for the screen', () => {
    expect(history.priceFieldLabel('sell_price')).toBe('Price');
    expect(history.priceSourceLabel('receiving')).toBe('Received on a PO');
    expect(history.priceSourceLabel('created')).toBe('First set');
    expect(history.priceSourceLabel('import')).toBe('Import');
    expect(history.priceAmountLabel(null)).toBe('none');
    expect(history.priceAmountLabel(7.4)).toBe('$7.40');
    expect(history.priceChangeProductLabel(change)).toBe('Lux ALU');
  });
});
