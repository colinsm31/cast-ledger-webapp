// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

let groups: unknown[] = [];
let admin = false;
vi.mock('../../lib/customerGroups', async (original) => ({
  ...(await original<typeof import('../../lib/customerGroups')>()),
  fetchCustomerGroups: async () => groups,
}));
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ isAdmin: admin }) }));

const { CustomerGroupsPanel } = await import('./CustomerGroupsPanel');

afterEach(() => {
  cleanup();
  groups = [];
  admin = false;
});

const base = { contact_customer_id: null, notes: null, created_at: '', contact: null, stringing_labor_price: null };

describe('CustomerGroupsPanel', () => {
  it('shows the customer\'s team and coach with their prices', async () => {
    groups = [
      { ...base, id: 'g1', name: 'Kim Academy', kind: 'coach', product_discount_percent: 10, is_active: true },
      { ...base, id: 'g2', name: 'Lions', kind: 'team', product_discount_percent: 0, is_active: false, contact: { first_name: 'Pat', last_name: 'Lee' } },
    ];
    render(<MemoryRouter><CustomerGroupsPanel customerId="c1" /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('Kim Academy')).toBeTruthy());
    expect(screen.getByText(/10% off products/)).toBeTruthy();
    expect(screen.getByText(/contact Pat Lee/)).toBeTruthy();
    expect(screen.getByText(/inactive/)).toBeTruthy();
    expect(screen.queryByText('Manage groups')).toBeNull();
  });

  it('shows nothing to staff for a customer in no group, and a link for admins', async () => {
    const { container } = render(<MemoryRouter><CustomerGroupsPanel customerId="c1" /></MemoryRouter>);
    await waitFor(() => expect(container.innerHTML).toBe(''));
    cleanup();
    admin = true;
    render(<MemoryRouter><CustomerGroupsPanel customerId="c1" /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('Not in any group.')).toBeTruthy());
    expect(screen.getByText('Manage groups')).toBeTruthy();
  });
});
