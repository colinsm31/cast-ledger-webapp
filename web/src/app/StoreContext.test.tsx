// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Location } from '../lib/locations';

const main: Location = { id: 'main', name: 'Main store', address: null, tax_rate: null, uses_shop_reorder_points: true, is_active: true, journal_code: 'CODE' };
const east: Location = { ...main, id: 'east', name: 'Eastside' };
let loaded: Location[] = [];
const fetchLocations = vi.fn(async () => loaded);
vi.mock('../lib/locations', async (original) => ({
  ...(await original<typeof import('../lib/locations')>()),
  fetchLocations: () => fetchLocations(),
}));
const confirm = vi.fn(async (_options: { message: string }) => true);
vi.mock('../components/Dialog', () => ({ useDialog: () => ({ confirm }) }));

const { StoreProvider, useStore } = await import('./StoreContext');
const { StoreSwitcher } = await import('./StoreSwitcher');
const { BackProvider, useUnsavedChanges } = await import('./BackContext');

/** A screen with edits not yet saved. */
function Dirty() {
  useUnsavedChanges(true);
  return null;
}
const { deviceLocationId, forgetLocation, rememberLocation } = await import('../lib/deviceStore');
const { rememberDrawer, rememberedDrawerId } = await import('../lib/drawers');

// A screen that says where it is and how many times it has been clicked, so a
// remount shows as the count starting again.
function Screen({ hasTicket = false }: { hasTicket?: boolean }) {
  const { store, otherStoreName } = useStore();
  const [clicks, setClicks] = useState(0);
  return (
    <>
      <p>{`Elsewhere: ${otherStoreName('east') ?? 'no'}, ${otherStoreName('main') ?? 'no'}`}</p>
      <StoreSwitcher hasTicket={hasTicket} />
      <button onClick={() => setClicks((n) => n + 1)}>{`At ${store?.name}, ${clicks} clicks`}</button>
    </>
  );
}
const open = (hasTicket = false) => render(<StoreProvider><Screen hasTicket={hasTicket} /></StoreProvider>);

beforeEach(() => {
  localStorage.clear();
  forgetLocation();
  loaded = [main];
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('one store', () => {
  it('is remembered quietly, with no picker', async () => {
    open();
    await screen.findByText('At Main store, 0 clicks');
    expect(deviceLocationId()).toBe('main');
    expect(screen.queryByLabelText("This device's store")).toBeNull();
    expect(screen.queryByText('Which store is this device in?')).toBeNull();
    expect(screen.getByText('Elsewhere: no, no')).toBeTruthy();
  });

  it('stays one store while another has closed', async () => {
    rememberLocation('east');
    loaded = [main, { ...east, is_active: false, journal_code: 'CODE' }];
    open();
    await screen.findByText('At Main store, 0 clicks');
    expect(deviceLocationId()).toBe('main');
    expect(screen.queryByLabelText("This device's store")).toBeNull();
  });
});

describe('several stores', () => {
  beforeEach(() => {
    loaded = [east, main];
  });

  it('asks a new device once, before any screen loads', async () => {
    open();
    await screen.findByText('Which store is this device in?');
    expect(screen.queryByText(/clicks/)).toBeNull();
    fireEvent.click(screen.getByText('Eastside'));
    await screen.findByText('At Eastside, 0 clicks');
    expect(deviceLocationId()).toBe('east');
  });

  it('names only another store\'s records', async () => {
    rememberLocation('main');
    open();
    expect(await screen.findByText('Elsewhere: Eastside, no')).toBeTruthy();
  });

  it('keeps a device that already had a store where it was', async () => {
    rememberLocation('main');
    open();
    await screen.findByText('At Main store, 0 clicks');
    expect((screen.getByLabelText("This device's store") as HTMLSelectElement).value).toBe('main');
  });

  it('switches after asking: the drawer is chosen again and screens start over', async () => {
    rememberLocation('main');
    rememberDrawer('d-main');
    open(true);
    fireEvent.click(await screen.findByText('At Main store, 0 clicks'));
    confirm.mockResolvedValueOnce(false);
    fireEvent.change(screen.getByLabelText("This device's store"), { target: { value: 'east' } });
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    expect(confirm.mock.calls[0][0].message).toContain('ticket in progress comes along');
    expect(deviceLocationId()).toBe('main');
    expect(rememberedDrawerId()).toBe('d-main');

    fireEvent.change(screen.getByLabelText("This device's store"), { target: { value: 'east' } });
    await screen.findByText('At Eastside, 0 clicks');
    expect(rememberedDrawerId()).toBeNull();
  });

  it('says nothing about a ticket when there is none', async () => {
    rememberLocation('main');
    open();
    fireEvent.change(await screen.findByLabelText("This device's store"), { target: { value: 'east' } });
    await screen.findByText('At Eastside, 0 clicks');
    expect(confirm.mock.calls[0][0].message).not.toContain('ticket');
  });

  it('follows a switch made in another tab, even to a store opened since', async () => {
    loaded = [main];
    open();
    fireEvent.click(await screen.findByText('At Main store, 0 clicks'));
    loaded = [east, main];
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'acestock.locationId', newValue: 'east' }));
    });
    await screen.findByText('At Eastside, 0 clicks');
    expect(deviceLocationId()).toBe('east');
  });

  it('asks first when this tab has unsaved changes, and can stay where it is', async () => {
    loaded = [east, main];
    rememberLocation('main');
    rememberDrawer('main-drawer');
    confirm.mockResolvedValueOnce(false);
    render(
      <BackProvider>
        <StoreProvider>
          <Dirty />
          <Screen />
        </StoreProvider>
      </BackProvider>,
    );
    fireEvent.click(await screen.findByText('At Main store, 0 clicks'));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'acestock.locationId', newValue: 'east' }));
    });
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(confirm.mock.calls[0][0].message).toBe("This screen has changes that haven't been saved. Switching this tab too loses them.");
    expect(screen.getByText('At Main store, 1 clicks')).toBeTruthy();
    expect(deviceLocationId()).toBe('main');
    // The switching tab cleared Eastside's drawer, not this store's.
    expect(rememberedDrawerId()).toBe('main-drawer');
  });
});

it('can try again when the stores fail to load', async () => {
  fetchLocations.mockRejectedValueOnce(new Error("Couldn't load the stores: offline"));
  open();
  await screen.findByText(/offline/);
  fireEvent.click(screen.getByRole('button'));
  await screen.findByText('At Main store, 0 clicks');
});
