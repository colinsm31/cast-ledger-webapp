import { describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const from = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args), from: (table: string) => from(table) } }));

import { fetchStoreReorderPoints, setStoreReorderPoint, storeReorderPointText } from './storeReorderPoints';

function rows(data: unknown[]) {
  return { select: () => ({ eq: () => Promise.resolve({ data, error: null }) }) };
}

describe('storeReorderPointText', () => {
  it('names where the point comes from', () => {
    expect(storeReorderPointText({ locationId: 's', reorderPoint: 4, isOwn: true })).toBe('4');
    expect(storeReorderPointText({ locationId: 's', reorderPoint: 12, isOwn: false })).toBe("12 (the product's)");
    expect(storeReorderPointText({ locationId: 's', reorderPoint: null, isOwn: false })).toBe('None');
    expect(storeReorderPointText(undefined)).toBe('None');
  });
});

describe('fetchStoreReorderPoints', () => {
  it('marks the stores with their own point', async () => {
    from.mockImplementation((table: string) =>
      table === 'location_stock'
        ? rows([
            { location_id: 'main', reorder_point: '12' },
            { location_id: 'east', reorder_point: 3 },
          ])
        : rows([{ location_id: 'east' }]),
    );
    expect(await fetchStoreReorderPoints('p-1')).toEqual([
      { locationId: 'main', reorderPoint: 12, isOwn: false },
      { locationId: 'east', reorderPoint: 3, isOwn: true },
    ]);
  });
});

describe('setStoreReorderPoint', () => {
  it('sends the store, product and point', async () => {
    rpc.mockResolvedValue({ error: null });
    await setStoreReorderPoint('east', 'p-1', null);
    expect(rpc).toHaveBeenCalledWith('set_location_reorder_point', {
      p_location_id: 'east',
      p_product_id: 'p-1',
      p_reorder_point: null,
    });
  });

  it('throws the database error', async () => {
    rpc.mockResolvedValue({ error: new Error('Only an admin can do that') });
    await expect(setStoreReorderPoint('east', 'p-1', 3)).rejects.toThrow('Only an admin');
  });
});
