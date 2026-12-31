// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

// A fake query builder: every filter returns itself; awaiting it (or
// single()/maybeSingle()) gives `result`.
let result: { data: unknown; error: unknown; count?: number } = { data: null, error: null };
const from = vi.fn();
const query = {
  select: vi.fn(() => query),
  order: vi.fn(() => query),
  limit: vi.fn(() => query),
  eq: vi.fn(() => query),
  single: vi.fn(async () => result),
  maybeSingle: vi.fn(async () => result),
  then: (resolve: (value: unknown) => void) => resolve(result),
};
const rpc = vi.fn(async () => result);
vi.mock('./sendOnce', () => ({ sendOnce: (...args: unknown[]) => (rpc as (...args: unknown[]) => unknown)(args[0], args[1]) }));
vi.mock('./supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => {
      from(...args);
      return query;
    },
    rpc: (...args: unknown[]) => rpc(...(args as [])),
  },
}));
vi.mock('./deviceStore', () => ({ atLocation: <T>(q: T) => q }));

const transfers = await import('./transfers');

afterEach(() => {
  vi.clearAllMocks();
  result = { data: null, error: null };
});

describe('reading transfers', () => {
  it('loads the latest, newest first, and one by id', async () => {
    result = { data: [{ id: 't1' }], error: null };
    expect(await transfers.fetchTransfers()).toEqual([{ id: 't1' }]);
    expect(from).toHaveBeenCalledWith('stock_transfers');
    expect(query.order).toHaveBeenCalledWith('created_at', { ascending: false });
    result = { data: { id: 't1' }, error: null };
    expect(await transfers.fetchTransfer('t1')).toEqual({ id: 't1' });
    expect(query.eq).toHaveBeenCalledWith('id', 't1');
  });

  it('names a failed load', async () => {
    result = { data: null, error: { message: 'boom' } };
    await expect(transfers.fetchTransfers()).rejects.toThrow("Couldn't load the transfers: boom");
    await expect(transfers.fetchTransfer('t1')).rejects.toThrow("Couldn't load the transfer: boom");
  });

  it('loads every transfer a store is waiting for, oldest first', async () => {
    result = { data: [{ id: 't1' }], error: null };
    expect(await transfers.fetchTransfersWaitingAt('east')).toEqual([{ id: 't1' }]);
    expect(query.eq).toHaveBeenCalledWith('status', 'sent');
    expect(query.eq).toHaveBeenCalledWith('to_location_id', 'east');
    expect(query.order).toHaveBeenCalledWith('sent_at');
    expect(query.limit).not.toHaveBeenCalled();
    result = { data: null, error: { message: 'boom' } };
    await expect(transfers.fetchTransfersWaitingAt('east')).rejects.toThrow("Couldn't load the transfers: boom");
  });

  it('counts what is on the way to a store', async () => {
    result = { data: null, error: null, count: 3 };
    expect(await transfers.countWaitingAt('east')).toBe(3);
    expect(query.eq).toHaveBeenCalledWith('to_location_id', 'east');
  });

  it('reads what is on the way for a product as numbers', async () => {
    result = { data: [{ location_id: 'east', from_location_id: 'main', product_id: 'p1', qty: '2.5' }], error: null };
    expect((await transfers.fetchOnTheWay('p1'))[0].qty).toBe(2.5);
  });

  it('finds a frame here by barcode', async () => {
    result = { data: { id: 'u1', barcode: 'RQ-1', status: 'in_stock', products: { brand: 'Wilson', name: 'Blade' } }, error: null };
    expect(await transfers.findFrameHere(' RQ-1 ')).toEqual({ id: 'u1', label: 'RQ-1 · Wilson Blade', status: 'in_stock' });
    expect(query.eq).toHaveBeenCalledWith('barcode', 'RQ-1');
    result = { data: null, error: null };
    expect(await transfers.findFrameHere('nope')).toBeNull();
  });
});

describe('changing transfers', () => {
  it('saves a draft with trimmed quantities and note', async () => {
    result = { data: 't9', error: null };
    const id = await transfers.saveTransfer(null, {
      toLocationId: 'east',
      lines: [{ productId: 'p1', label: 'String', qtyText: ' 2.5 ' }],
      frames: [{ unitId: 'u1', label: 'RQ-1' }],
      note: '  ',
    });
    expect(id).toBe('t9');
    expect(rpc).toHaveBeenCalledWith('save_stock_transfer', {
      p_transfer_id: null,
      p_to_location_id: 'east',
      p_lines: [{ product_id: 'p1', qty: 2.5 }],
      p_unit_ids: ['u1'],
      p_note: null,
    });
  });

  it('sends, cancels, receives and settles', async () => {
    await transfers.sendTransfer('t1');
    expect(rpc).toHaveBeenCalledWith('send_stock_transfer', { p_transfer_id: 't1' });
    await transfers.cancelTransfer('t1');
    expect(rpc).toHaveBeenCalledWith('cancel_stock_transfer', { p_transfer_id: 't1' });
    result = { data: true, error: null };
    expect(await transfers.receiveTransfer('t1', [{ product_id: 'p1', qty: 1 }], ['u1'])).toBe(true);
    expect(rpc).toHaveBeenCalledWith('receive_stock_transfer', {
      p_transfer_id: 't1',
      p_lines: [{ product_id: 'p1', qty: 1 }],
      p_unit_ids: ['u1'],
    });
    await transfers.finishTransfer('t1', [], ['u1']);
    expect(rpc).toHaveBeenCalledWith('finish_stock_transfer', {
      p_transfer_id: 't1',
      p_returned_lines: [],
      p_returned_unit_ids: ['u1'],
    });
  });

  it('passes on what the server refused', async () => {
    result = { data: null, error: { message: 'TR-1001 has already been sent' } };
    await expect(transfers.sendTransfer('t1')).rejects.toThrow('TR-1001 has already been sent');
    await expect(transfers.cancelTransfer('t1')).rejects.toThrow('TR-1001 has already been sent');
    await expect(transfers.receiveTransfer('t1', [], [])).rejects.toThrow('already been sent');
    await expect(transfers.finishTransfer('t1', [], [])).rejects.toThrow('already been sent');
    await expect(transfers.countWaitingAt('east')).rejects.toThrow('already been sent');
    await expect(transfers.fetchOnTheWay('p1')).rejects.toThrow('already been sent');
    await expect(transfers.findFrameHere('x')).rejects.toThrow('already been sent');
    await expect(transfers.saveTransfer('t1', transfers.emptyTransferDraft())).rejects.toThrow('already been sent');
  });
});
