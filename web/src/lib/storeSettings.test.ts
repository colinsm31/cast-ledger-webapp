// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

// The writes the Stores settings make (0165), against a fake client.
let result: { data: unknown; error: unknown } = { data: null, error: null };
const writes: { table: string; kind: string; row?: unknown; filter?: string }[] = [];
const query = {
  insert: (row: unknown) => {
    writes[writes.length - 1].kind = 'insert';
    writes[writes.length - 1].row = row;
    return Promise.resolve(result);
  },
  update: (row: unknown) => {
    writes[writes.length - 1].kind = 'update';
    writes[writes.length - 1].row = row;
    return { eq: (column: string, value: string) => {
      writes[writes.length - 1].filter = `${column}=${value}`;
      return Promise.resolve(result);
    } };
  },
  select: () => ({ in: () => Promise.resolve(result) }),
};
const rpc = vi.fn(async () => result);
vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      writes.push({ table, kind: '' });
      return query;
    },
    rpc: (...args: unknown[]) => rpc(...(args as [])),
  },
}));

const locations = await import('./locations');

afterEach(() => {
  writes.length = 0;
  rpc.mockClear();
  result = { data: null, error: null };
});

describe('store details as typed', () => {
  const form = { name: ' Eastside ', address: ' 2 East St ', taxRate: '7.5', usesShopReorderPoints: false };

  it('trims what was typed; blanks fall back to the shop', () => {
    expect(locations.parseStoreForm(form)).toEqual({
      row: { name: 'Eastside', address: '2 East St', tax_rate: 7.5, uses_shop_reorder_points: false },
    });
    expect(locations.parseStoreForm({ ...form, address: '  ', taxRate: '' })).toEqual({
      row: { name: 'Eastside', address: null, tax_rate: null, uses_shop_reorder_points: false },
    });
  });

  it('says what is wrong', () => {
    expect(locations.parseStoreForm({ ...form, name: ' ' })).toEqual({ error: 'Store name: enter a name, like "Eastside".' });
    expect(locations.parseStoreForm({ ...form, name: 'x'.repeat(51) })).toEqual({ error: 'Store name: at most 50 characters.' });
    expect(locations.parseStoreForm({ ...form, taxRate: '101' })).toHaveProperty('error');
    expect(locations.parseStoreForm({ ...form, taxRate: 'lots' })).toHaveProperty('error');
    expect(locations.parseStoreForm({ ...form, taxRate: '7.1234' })).toEqual({ error: 'Sales tax: at most 3 decimal places.' });
  });

  it.each(['8.05', '8.13', '8.19', '1.005', '7.500', '0', '100'])('takes a rate of %s%%', (taxRate) => {
    expect(locations.parseStoreForm({ ...form, taxRate })).toMatchObject({ row: { tax_rate: Number(taxRate) } });
  });

  it('starts from a store, or empty for a new one', () => {
    expect(locations.storeToForm(null)).toEqual({ name: '', address: '', taxRate: '', usesShopReorderPoints: true });
    expect(
      locations.storeToForm({ id: 'e', name: 'Eastside', address: null, tax_rate: 7, uses_shop_reorder_points: false, is_active: true, journal_code: 'CODE' }),
    ).toEqual({ name: 'Eastside', address: '', taxRate: '7', usesShopReorderPoints: false });
  });

  it('prints the shop address for a store whose own is blank', () => {
    expect(locations.locationAddress({ address: '   ' }, '1 Shop Rd')).toBe('1 Shop Rd');
  });
});

describe('saving stores', () => {
  const row = { name: 'Eastside', address: null, tax_rate: null, uses_shop_reorder_points: true };

  it('adds a new store and changes an existing one', async () => {
    await locations.saveStore(null, row);
    await locations.saveStore('east', row);
    expect(writes).toEqual([
      { table: 'locations', kind: 'insert', row },
      { table: 'locations', kind: 'update', row, filter: 'id=east' },
    ]);
  });

  it('explains a name that is taken', async () => {
    result = { data: null, error: { code: '23505', message: 'duplicate key' } };
    await expect(locations.saveStore(null, row)).rejects.toThrow('Another store already has that name.');
  });

  it('opens and closes a store on the server, passing on why it can’t close', async () => {
    await locations.setStoreActive('east', false);
    expect(rpc).toHaveBeenCalledWith('set_location_active', { p_location_id: 'east', p_active: false });
    result = { data: null, error: { message: 'Eastside can’t close yet: 1 frame. Move, finish or cancel them first' } };
    await expect(locations.setStoreActive('east', false)).rejects.toThrow('Eastside can’t close yet: 1 frame');
  });

  it('looks up where frames are recorded', async () => {
    expect(await locations.fetchUnitLocations([])).toEqual({});
    result = { data: [{ id: 'u1', location_id: 'east' }], error: null };
    expect(await locations.fetchUnitLocations(['u1'])).toEqual({ u1: 'east' });
  });
});
