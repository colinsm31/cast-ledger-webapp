// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// A sale at one of several stores: resuming a ticket from another store, and
// scanning a frame recorded elsewhere.
const fetchUnitLocations = vi.fn(async (_ids: string[]): Promise<Record<string, string>> => ({ u1: 'main' }));
vi.mock('../../lib/locations', async (original) => ({
  ...(await original<typeof import('../../lib/locations')>()),
  fetchUnitLocations: (ids: string[]) => fetchUnitLocations(ids),
}));
// Any other read finds nothing.
vi.mock('../../lib/supabase', () => {
  const query: unknown = new Proxy(() => {}, {
    get: (_target, key) => (key === 'then' ? (resolve: (value: unknown) => void) => resolve({ data: [], error: null }) : () => query),
  });
  return { supabase: { from: () => query, rpc: () => query } };
});
const names: Record<string, string> = { main: 'Main store', east: 'Eastside' };
vi.mock('../../app/StoreContext', () => {
  const state = {
    store: { id: 'east', name: 'Eastside', tax_rate: 7 },
    hasSeveral: true,
    otherStoreName: (id: string | undefined) => (id && id !== 'east' ? names[id] : null),
  };
  return { useStore: () => state };
});
const user = { id: 'staff-1' };
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user, isAdmin: false }) }));
vi.mock('../../components/Dialog', () => ({ useDialog: () => ({ confirm: async () => true }) }));
const settings = { tax_rate: 8.25, block_oversell: false };
vi.mock('../../lib/settings', () => ({ useSettings: () => ({ settings, error: null, reload: () => {} }) }));
vi.mock('../drawer/RegisterDrawerNotice', () => ({ RegisterDrawerNotice: () => null }));
vi.mock('../endofday/DayClosedNotice', () => ({ DayClosedNotice: () => null }));
vi.mock('./ProductFinder', () => ({ ProductFinder: () => null, QuickPicks: () => null }));
vi.mock('../scan/resolveBarcode', () => ({
  resolveBarcode: async (code: string) => ({
    kind: 'unit', code, unitId: 'u1', productId: 'p1', status: 'in_stock',
    product: { id: 'p1', brand: 'Wilson', name: 'Blade', attributes: null, sell_price: 250, is_serialized: true },
  }),
}));

const { NewSalePage } = await import('./NewSalePage');
const { getHeldSale, setHeldSale } = await import('../../lib/heldSale');

const frame = { key: 'unit:u1', productId: 'p1', productUnitId: 'u1', serialized: true, label: 'Wilson Blade · RQ-1', price: '250', listPrice: 250, qty: 1 };
const grip = { key: 'product:p2', productId: 'p2', label: 'Overgrip', price: '5', listPrice: 5, qty: 1 };
const hold = (locationId: string) =>
  setHeldSale(user.id, { userId: user.id, lines: [frame, grip], customer: null, stringJobId: null, deliverAfter: false, locationId } as never);
const open = () => render(<MemoryRouter><NewSalePage /></MemoryRouter>);

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('takes a frame recorded elsewhere off a ticket resumed at another store', async () => {
  hold('main');
  open();
  expect(await screen.findByText(/started at Main store; it now counts at Eastside.*Taken off.*Wilson Blade · RQ-1/)).toBeTruthy();
  expect(screen.queryByText('Wilson Blade · RQ-1')).toBeNull();
  expect(screen.getByText('Overgrip')).toBeTruthy();
  expect(screen.getByText(/7%/)).toBeTruthy();
  await waitFor(() => expect(getHeldSale(user.id)?.locationId).toBe('east'));
});

it('keeps checking when it couldn’t: the ticket stays marked with its old store', async () => {
  fetchUnitLocations.mockRejectedValueOnce(new Error('offline'));
  hold('main');
  open();
  expect(await screen.findByText(/Couldn't check that its racquets are here: offline/)).toBeTruthy();
  expect(screen.getByText('Wilson Blade · RQ-1')).toBeTruthy();
  expect(getHeldSale(user.id)?.locationId).toBe('main');
  fireEvent.click(screen.getByText('Check again'));
  expect(await screen.findByText(/Taken off/)).toBeTruthy();
  expect(screen.queryByText('Check again')).toBeNull();
  await waitFor(() => expect(getHeldSale(user.id)?.locationId).toBe('east'));
});

it('says nothing about a ticket from this store', async () => {
  hold('east');
  open();
  expect(await screen.findByText('Wilson Blade · RQ-1')).toBeTruthy();
  expect(fetchUnitLocations).not.toHaveBeenCalled();
  expect(screen.queryByText(/started at/)).toBeNull();
});

it('refuses a scanned frame recorded at another store', async () => {
  open();
  const box = screen.getByPlaceholderText('Scan a UPC…');
  fireEvent.change(box, { target: { value: 'RQ-1' } });
  fireEvent.click(screen.getByText('Add item'));
  expect(await screen.findByText('This frame is recorded at Main store: transfer it here first.')).toBeTruthy();
  fetchUnitLocations.mockResolvedValueOnce({ u1: 'east' });
  fireEvent.change(box, { target: { value: 'RQ-1' } });
  fireEvent.click(screen.getByText('Add item'));
  expect(await screen.findByText(/Wilson Blade · RQ-1/)).toBeTruthy();
});
