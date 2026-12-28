// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// Complete sale when the server's answer is lost, late or a refusal (0167).
type Reply = { data: unknown; error: unknown; status: number };
const LOST: Reply = { data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 };
const refused = (message: string, hint = ''): Reply => ({ data: null, error: { message, hint, code: 'P0001' }, status: 400 });
const sent: { p_sale_id: string }[] = [];
// Each record_sale takes the next reply; after that, it's saved.
let replies: Reply[] = [];
let lookups: Reply[] = [];
const quote = { subtotal: 5, tax: 0, tax_rate: 0, total: 5, problems: [], lines: [{ list_price: 5 }] };

function answering(next: () => Reply): unknown {
  const query: unknown = new Proxy(() => {}, {
    get: (_target, key) => (key === 'then' ? (resolve: (value: unknown) => void) => resolve(next()) : () => query),
  });
  return query;
}
const nothing: Reply = { data: [], error: null, status: 200 };
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => answering(() => (table === 'sales' ? (lookups.shift() ?? LOST) : nothing)),
    rpc: (name: string, args: { p_sale_id: string }) => {
      if (name === 'quote_sale') return answering(() => ({ data: quote, error: null, status: 200 }));
      if (name !== 'record_sale') return answering(() => nothing);
      return answering(() => {
        sent.push(args);
        return replies.shift() ?? { data: args.p_sale_id, error: null, status: 200 };
      });
    },
  },
}));
const store = { store: { id: 'main', name: 'Main store', tax_rate: 0 }, hasSeveral: false, otherStoreName: () => null };
vi.mock('../../app/StoreContext', () => ({ useStore: () => store }));
const user = { id: 'staff-1' };
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user, isAdmin: false }) }));
vi.mock('../../components/Dialog', () => ({ useDialog: () => ({ confirm: async () => true }) }));
const settings = { tax_rate: 0 };
vi.mock('../../lib/settings', () => ({ useSettings: () => ({ settings, error: null, reload: () => {} }) }));
vi.mock('../drawer/RegisterDrawerNotice', () => ({ RegisterDrawerNotice: () => null }));
vi.mock('../endofday/DayClosedNotice', () => ({ DayClosedNotice: () => null }));
vi.mock('./ProductFinder', () => ({ ProductFinder: () => null, QuickPicks: () => null }));

const { NewSalePage } = await import('./NewSalePage');
const { getHeldSale, setHeldSale } = await import('../../lib/heldSale');

const grip = { key: 'p2', productId: 'p2', label: 'Overgrip', price: '5', listPrice: 5, qty: 1 };
const ticket = { userId: user.id, lines: [grip], customer: null, stringJobId: null, deliverAfter: false, locationId: 'main', saleId: 'sale-1' };
const Saved = () => <p>Saved sale {useParams().id}</p>;
const open = () =>
  render(
    <MemoryRouter initialEntries={['/sales/new']}>
      <Routes>
        <Route path="/sales/new" element={<NewSalePage />} />
        <Route path="/sales/:id" element={<Saved />} />
      </Routes>
    </MemoryRouter>,
  );
const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const press = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await settle();
};
async function payCash() {
  await press(/Payment Type/);
  await press('Cash');
  await press(/^Add \$5/);
  await press('Complete sale');
}
const CHECKING = 'Checking whether this sale saved';

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sent.length = 0;
  replies = [];
  lookups = [];
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('sends the same sale again after a lost reply, and opens it once', async () => {
  replies = [LOST, LOST];
  setHeldSale(user.id, ticket);
  open();
  await settle();
  await payCash();
  expect(screen.getByText(CHECKING)).toBeTruthy();
  expect(screen.getByText(/Don't take payment again/)).toBeTruthy();
  expect(getHeldSale(user.id)?.attempt?.args.p_sale_id).toBe('sale-1');
  await settle(3000);
  expect(sent).toHaveLength(2);
  await settle(5000);
  expect(sent).toHaveLength(3);
  expect(sent[1]).toEqual(sent[0]);
  expect(sent[2]).toEqual(sent[0]);
  expect(sent[0].p_sale_id).toBe('sale-1');
  expect(screen.getByText('Saved sale sale-1')).toBeTruthy();
  expect(getHeldSale(user.id)).toBeNull();
});

it('goes back to the payment, kept as entered, when the repeat is refused', async () => {
  replies = [LOST, refused('Not enough stock')];
  setHeldSale(user.id, ticket);
  open();
  await settle();
  await payCash();
  await press('Check now');
  expect(screen.queryByText(CHECKING)).toBeNull();
  expect(screen.getByText('Not enough stock')).toBeTruthy();
  expect(screen.getByText('Remove')).toBeTruthy();
  expect(getHeldSale(user.id)?.attempt).toBeNull();
  // The corrected ticket keeps its id.
  await press('Complete sale');
  expect(sent.map((args) => args.p_sale_id)).toEqual(['sale-1', 'sale-1', 'sale-1']);
  expect(screen.getByText('Saved sale sale-1')).toBeTruthy();
});

it('keeps checking while signed out: that says nothing about the first try', async () => {
  replies = [LOST, { data: null, error: { message: 'JWT expired', code: 'PGRST303' }, status: 401 }];
  setHeldSale(user.id, ticket);
  open();
  await settle();
  await payCash();
  await press('Check now');
  expect(screen.getByText(CHECKING)).toBeTruthy();
  expect(screen.getByText('JWT expired')).toBeTruthy();
});

it('only looks the sale up on a ticket come back to: saved', async () => {
  lookups = [LOST, { data: [{ id: 'sale-1' }], error: null, status: 200 }];
  setHeldSale(user.id, { ...ticket, attempt: { args: { p_sale_id: 'sale-1' }, locationId: 'main', drawerId: null, startedAt: Date.now() } } as never);
  open();
  await settle();
  expect(screen.getByText(CHECKING)).toBeTruthy();
  await settle(3000);
  expect(screen.getByText('Saved sale sale-1')).toBeTruthy();
  expect(sent).toHaveLength(0);
});

it('only looks the sale up on a ticket come back to: not saved', async () => {
  lookups = [nothing];
  setHeldSale(user.id, { ...ticket, attempt: { args: { p_sale_id: 'sale-1' }, locationId: 'main', drawerId: null, startedAt: Date.now() } } as never);
  open();
  await settle();
  expect(screen.getByText(/The last try didn't save this sale/)).toBeTruthy();
  expect(screen.getByText('Overgrip')).toBeTruthy();
  await payCash();
  expect(sent[0].p_sale_id).toBe('sale-1');
  expect(screen.getByText('Saved sale sale-1')).toBeTruthy();
});

it('stops sending after ten minutes and looks instead', async () => {
  replies = Array.from({ length: 100 }, () => LOST);
  setHeldSale(user.id, ticket);
  open();
  await settle();
  await payCash();
  await settle(11 * 60_000);
  const sends = sent.length;
  await settle(5 * 60_000);
  expect(sent).toHaveLength(sends);
  lookups = [nothing];
  await settle(15_000);
  expect(screen.getByText(/The last try didn't save this sale/)).toBeTruthy();
});

it('links to the saved sale when the ticket was already rung with other contents', async () => {
  replies = [refused('This ticket has already been rung up', 'sale_already_saved')];
  setHeldSale(user.id, ticket);
  open();
  await settle();
  await payCash();
  expect(screen.getByText('Open the saved sale').getAttribute('href')).toBe('/sales/sale-1');
});

it('gives a ticket from before sale ids one, and keeps it', async () => {
  const { saleId: _none, ...older } = ticket;
  setHeldSale(user.id, older);
  open();
  await settle();
  const id = getHeldSale(user.id)?.saleId;
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  cleanup();
  open();
  await settle();
  expect(getHeldSale(user.id)?.saleId).toBe(id);
});
