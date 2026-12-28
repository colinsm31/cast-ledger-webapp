// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../../lib/purchaseOrders', async (original) => ({
  ...(await original<typeof import('../../lib/purchaseOrders')>()),
  fetchPurchaseOrder: async () => ({ id: 'po1', number: 1001, vendor_id: 'v1', location_id: 'east', status: 'draft', note: null, sent_at: null, po_lines: [] }),
}));
vi.mock('../../lib/vendors', () => ({ fetchVendor: async () => ({ id: 'v1', name: 'Wilson' }) }));
vi.mock('../../lib/settings', () => ({ useSettings: () => ({ settings: { shop_name: 'Ace', shop_address: '1 Main St' } }) }));
const main = { id: 'main', name: 'Main store', address: null };
let east = { id: 'east', name: 'Eastside', address: '2 East St' as string | null };
let hasSeveral = true;
vi.mock('../../app/StoreContext', () => ({ useStore: () => ({ allStores: hasSeveral ? [main, east] : [east], hasSeveral }) }));
const { PurchaseOrderPrintPage } = await import('./PurchaseOrderPrintPage');

const open = () =>
  render(
    <MemoryRouter initialEntries={['/purchase-orders/po1/print']}>
      <Routes>
        <Route path="/purchase-orders/:poId/print" element={<PurchaseOrderPrintPage />} />
      </Routes>
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  hasSeveral = true;
  east = { ...east, address: '2 East St' };
});

it('prints the address of the store it’s delivered to, and names it', async () => {
  open();
  expect(await screen.findByText('2 East St')).toBeTruthy();
  expect(screen.queryByText('1 Main St')).toBeNull();
  expect(screen.getByText('Ship to').closest('tr')?.textContent).toBe('Ship toEastside');
});

it('uses the shop’s address when the store has none, and names no store when there’s one', async () => {
  hasSeveral = false;
  east = { ...east, address: null };
  open();
  expect(await screen.findByText('1 Main St')).toBeTruthy();
  expect(screen.queryByText('Ship to')).toBeNull();
});
