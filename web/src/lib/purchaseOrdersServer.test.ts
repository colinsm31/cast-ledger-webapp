import { afterEach, describe, expect, it, vi } from 'vitest';

// A fake query builder: every filter returns itself; awaiting it gives `result`.
let result: { data: unknown; error: unknown } = { data: null, error: null };
const query = {
  select: vi.fn(() => query),
  order: vi.fn(() => query),
  limit: vi.fn(() => query),
  eq: vi.fn(() => query),
  then: (resolve: (value: unknown) => void) => resolve(result),
};
const rpc = vi.fn(async () => result);
vi.mock('./sendOnce', () => ({ sendOnce: (...args: unknown[]) => (rpc as (...args: unknown[]) => unknown)(args[0], args[1]) }));
vi.mock('./supabase', () => ({
  supabase: {
    from: () => query,
    rpc: (...args: unknown[]) => rpc(...(args as [])),
  },
}));

const { fetchOpenDraftForVendor, savePurchaseOrder } = await import('./purchaseOrders');
type PoLineDraft = import('./purchaseOrders').PoLineDraft;

afterEach(() => {
  vi.clearAllMocks();
  result = { data: null, error: null };
});

describe('savePurchaseOrder', () => {
  const line: PoLineDraft = { productId: 'p-1', label: 'Lux', isSerialized: false, qty: '2', unitCost: '', vendorSku: '', received: 0 };

  it('sends the store it is delivered to (0161)', async () => {
    result = { data: 'po-1', error: null };
    expect(await savePurchaseOrder(null, 'v-1', [line], ' ', 'east')).toBe('po-1');
    expect(rpc).toHaveBeenCalledWith('save_purchase_order', {
      p_po_id: null,
      p_vendor_id: 'v-1',
      p_lines: [{ product_id: 'p-1', qty: 2, unit_cost: null, vendor_sku: null }],
      p_note: null,
      p_location_id: 'east',
    });
  });

  it('leaves the store to the database when none is given', async () => {
    result = { data: 'po-1', error: null };
    await savePurchaseOrder('po-1', 'v-1', [line], 'n');
    expect(rpc).toHaveBeenCalledWith('save_purchase_order', expect.objectContaining({ p_location_id: null }));
  });
});

describe('fetchOpenDraftForVendor', () => {
  it('looks only at drafts for the store when one is named', async () => {
    result = { data: [{ id: 'po-2', number: 1002 }], error: null };
    expect(await fetchOpenDraftForVendor('v-1', 'east')).toEqual({ id: 'po-2', number: 1002 });
    expect(query.eq).toHaveBeenCalledWith('location_id', 'east');
  });

  it('looks at every draft for the whole shop', async () => {
    result = { data: [], error: null };
    expect(await fetchOpenDraftForVendor('v-1')).toBeNull();
    expect(query.eq).not.toHaveBeenCalledWith('location_id', expect.anything());
  });
});
