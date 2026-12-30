// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

// One fake query builder for every read here: it records the table and
// filters, and gives `result` when awaited.
let result: { data: unknown; error: unknown } = { data: [], error: null };
const calls: string[] = [];
const query: Record<string, unknown> = {
  then: (resolve: (value: unknown) => void) => resolve(result),
};
for (const method of ['select', 'order', 'range', 'eq', 'is', 'gt', 'not', 'limit', 'maybeSingle', 'single', 'in']) {
  query[method] = (...args: unknown[]) => {
    if (method === 'eq') calls.push(args.join('='));
    return query;
  };
}
const rpc = vi.fn(async () => result);
vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      calls.push(table);
      return query;
    },
    rpc: (...args: unknown[]) => rpc(...(args as [])),
  },
}));

const locations = await import('./locations');
const { rememberLocation, forgetLocation } = await import('./deviceStore');

const main = { id: 'main', name: 'Main store', address: null, tax_rate: null, uses_shop_reorder_points: true, is_active: true, journal_code: 'CODE' };
const east = { id: 'east', name: 'Eastside', address: '2 East St', tax_rate: 7.5, uses_shop_reorder_points: true, is_active: true, journal_code: 'CODE' };

afterEach(() => {
  forgetLocation();
  calls.length = 0;
  rpc.mockClear();
  result = { data: [], error: null };
});

describe('the shop\'s stores', () => {
  it('loads them, with tax rates as numbers', async () => {
    result = { data: [{ ...east, tax_rate: '7.500' }, main], error: null };
    await expect(locations.fetchLocations()).resolves.toEqual([east, main]);
    result = { data: null, error: { message: 'offline' } };
    await expect(locations.fetchLocations()).rejects.toThrow("Couldn't load the stores: offline");
  });

  it('uses the only store quietly, and asks when there are several', () => {
    const { chooseDeviceLocation } = locations;
    expect(chooseDeviceLocation([main], null)).toBe(main);
    expect(chooseDeviceLocation([main, east], null)).toBeNull();
    expect(chooseDeviceLocation([main, east], 'east')).toBe(east);
    // A store that has closed is no longer this device's.
    const closed = { ...east, is_active: false, journal_code: 'CODE' };
    expect(chooseDeviceLocation([main, closed], 'east')).toBe(main);
    expect(chooseDeviceLocation([], 'east')).toBeNull();
  });

  it('falls back to the shop\'s tax rate and address, but keeps a store\'s own 0%', () => {
    expect(locations.locationTaxRate(null, 8.25)).toBe(8.25);
    expect(locations.locationTaxRate(main, 8.25)).toBe(8.25);
    expect(locations.locationTaxRate(east, 8.25)).toBe(7.5);
    expect(locations.locationTaxRate({ tax_rate: 0 }, 8.25)).toBe(0);
    expect(locations.locationAddress(main, '1 Shop Rd')).toBe('1 Shop Rd');
    expect(locations.locationAddress(undefined, '1 Shop Rd')).toBe('1 Shop Rd');
    expect(locations.locationAddress(east, '1 Shop Rd')).toBe('2 East St');
  });

  it('moves a job through the server', async () => {
    await locations.moveStringJob('j1', 'east');
    expect(rpc).toHaveBeenCalledWith('move_string_job', { p_job_id: 'j1', p_location_id: 'east' });
    result = { data: null, error: { message: 'Already strung' } };
    await expect(locations.moveStringJob('j1', 'east')).rejects.toThrow('Already strung');
  });
});

describe('stock at a store', () => {
  it('reads this store, or the job\'s own store', async () => {
    rememberLocation('main');
    await locations.fetchStockHere();
    await locations.fetchAvailable();
    await locations.fetchAvailable('east');
    await locations.fetchProductStockHere('p1');
    expect(calls).toEqual([
      'location_stock', 'location_id=main',
      'location_available', 'location_id=main',
      'location_available', 'location_id=east',
      'location_stock', 'product_id=p1', 'location_id=main',
      'location_available', 'product_id=p1', 'location_id=main',
    ]);
  });

  it('reads the shop-wide views until the store is known', async () => {
    await locations.fetchStockHere();
    await locations.fetchAvailable();
    await locations.fetchProductStockHere('p1');
    expect(calls).toEqual(['product_stock', 'product_available', 'product_stock', 'product_id=p1', 'product_available', 'product_id=p1']);
  });

  it('gives back a failed load as an error', async () => {
    const error = { message: 'offline' };
    result = { data: null, error };
    await expect(locations.fetchAvailable()).resolves.toEqual({ data: null, error });
    await expect(locations.fetchProductStockHere('p1')).resolves.toEqual({ stock: null, available: null, error });
  });
});

// Each list a register works from shows its own store's rows only; demos out
// are every store's, since one can come back to either.
describe('lists at a store', () => {
  it('asks for this store\'s rows', async () => {
    const { fetchDrawers, fetchOpenSessions } = await import('./drawers');
    const { fetchDayClose, fetchRecentCloses, fetchStoresClosed } = await import('./dayCloses');
    const { fetchDayReport } = await import('./dayReport');
    const { listHeldTickets } = await import('./heldTickets');
    const { fetchOpenLoans, fetchReturnedLoans } = await import('../features/demos/demoLoanQueries');
    rememberLocation('main');
    await fetchDrawers();
    await fetchOpenSessions();
    await fetchRecentCloses();
    await listHeldTickets();
    await fetchOpenLoans();
    await fetchReturnedLoans();
    expect(calls).toEqual([
      'drawers', 'location_id=main',
      'drawer_sessions', 'drawers.location_id=main',
      'day_closes', 'location_id=main',
      'held_tickets', 'location_id=main',
      'demo_loans',
      'demo_loans', 'location_id=main',
    ]);

    calls.length = 0;
    result = { data: null, error: null };
    await fetchDayClose('2026-12-16');
    expect(calls).toEqual(['day_closes', 'location_id=main', 'business_day=2026-12-16']);

    await fetchDayReport('2026-12-16');
    expect(rpc).toHaveBeenLastCalledWith('report_day', { p_day: '2026-12-16', p_location_id: 'main' });
    await fetchDayReport('2026-12-16', null);
    expect(rpc).toHaveBeenLastCalledWith('report_day', { p_day: '2026-12-16' });

    result = { data: [{ location_id: 'east', closed_at: 'T1' }], error: null };
    await expect(fetchStoresClosed('2026-12-16')).resolves.toEqual(new Map([['east', 'T1']]));
    result = { data: null, error: { message: 'offline' } };
    await expect(fetchStoresClosed('2026-12-16')).rejects.toThrow("Couldn't check which stores are closed: offline");
  });
});
