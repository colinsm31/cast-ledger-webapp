// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Location } from '../../lib/locations';

const main: Location = { id: 'main', name: 'Main store', address: null, tax_rate: null, uses_shop_reorder_points: true, is_active: true, journal_code: 'CODE' };
const east: Location = { id: 'east', name: 'Eastside', address: '2 East St', tax_rate: 7, uses_shop_reorder_points: true, is_active: true, journal_code: 'CODE' };
let stores: Location[] = [main];
const saveStore = vi.fn(async (_id: string | null, _row: unknown) => {});
const setStoreActive = vi.fn(async (_id: string, _active: boolean) => {});
const reloadStores = vi.fn(async () => {});
const confirm = vi.fn(async () => true);
vi.mock('../../lib/locations', async (original) => ({
  ...(await original<typeof import('../../lib/locations')>()),
  fetchLocations: async () => stores,
  saveStore: (id: string | null, row: unknown) => saveStore(id, row),
  setStoreActive: (id: string, active: boolean) => setStoreActive(id, active),
}));
vi.mock('../../app/StoreContext', () => ({ useStore: () => ({ reloadStores }) }));
vi.mock('../../components/Dialog', () => ({ useDialog: () => ({ confirm }) }));

const { StoresSettings } = await import('./StoresSettings');

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  stores = [main];
});

describe('StoresSettings', () => {
  it('adds a store, then reads the stores again for the whole app', async () => {
    render(<StoresSettings />);
    await screen.findByText('Main store');
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '+ Add a store' }));
    fireEvent.change(screen.getByLabelText('Store name'), { target: { value: ' Eastside ' } });
    fireEvent.change(screen.getByLabelText(/Sales tax rate/), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save store' }));
    await waitFor(() => expect(reloadStores).toHaveBeenCalled());
    expect(saveStore).toHaveBeenCalledWith(null, { name: 'Eastside', address: null, tax_rate: 7, uses_shop_reorder_points: true });
  });

  it('says what is wrong before saving', async () => {
    render(<StoresSettings />);
    fireEvent.click(await screen.findByRole('button', { name: '+ Add a store' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save store' }));
    expect(await screen.findByText('Store name: enter a name, like "Eastside".')).toBeTruthy();
    expect(saveStore).not.toHaveBeenCalled();
  });

  it('closes a store after asking, and shows why it can’t', async () => {
    stores = [east, main];
    setStoreActive.mockRejectedValueOnce(new Error('Eastside can’t close yet: 1 frame. Move, finish or cancel them first'));
    render(<StoresSettings />);
    await screen.findByText('Eastside');
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    expect(await screen.findByText('Eastside can’t close yet: 1 frame. Move, finish or cancel them first')).toBeTruthy();
    expect(confirm).toHaveBeenCalled();
    expect(setStoreActive).toHaveBeenCalledWith('east', false);
  });
});
