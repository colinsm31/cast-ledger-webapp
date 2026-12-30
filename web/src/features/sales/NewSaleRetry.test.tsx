// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// Complete sale when the server's answer is lost, late or a refusal (0167).
type Reply = { data: unknown; error: unknown; status: number };
const LOST: Reply = { data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 };
const refused = (message: string, hint = ''): Reply => ({ data: null, error: { message, hint, code: 'P0001' }, status: 400 });
const sent: { p_sale_id: string }[] = [];
// Each record_sale takes the next reply; after that, it's saved.
let replies: Reply[] = [];
let lookups: Reply[] = [];
// Marking a job delivered: its reply, and how long it takes.
let delivery: { reply: Reply; ms: number } = { reply: { data: null, error: null, status: 200 }, ms: 0 };
let deliveries = 0;
let jobStatus = 'complete';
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
    from: (table: string) =>
      answering(() => {
        if (table === 'sales') return lookups.shift() ?? LOST;
        if (table === 'string_jobs') return { data: { status: jobStatus }, error: null, status: 200 };
        if (table === 'products') return { data: { id: 'p9', brand: null, name: 'New balls', attributes: null, sell_price: 4, is_serialized: false }, error: null, status: 200 };
        return nothing;
      }),
    rpc: (name: string, args: { p_sale_id: string }) => {
      if (name === 'quote_sale') return answering(() => ({ data: quote, error: null, status: 200 }));
      if (name === 'advance_string_job') {
        deliveries += 1;
        return new Promise((resolve) => setTimeout(() => resolve(delivery.reply), delivery.ms));
      }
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
const Saved = () => {
  const { state } = useLocation();
  return <p>Saved sale {useParams().id}{state?.deliveryWarning ? ` warning: ${state.deliveryWarning.message}` : ''}</p>;
};
const open = (path = '/sales/new') =>
  render(
    <MemoryRouter initialEntries={[path]}>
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
  delivery = { reply: { data: null, error: null, status: 200 }, ms: 0 };
  deliveries = 0;
  jobStatus = 'complete';
});
const resumed = (secondsAgo: number) =>
  ({
    ...ticket,
    attempt: { args: { p_sale_id: 'sale-1' }, locationId: 'main', drawerId: null, startedAt: Date.now() - secondsAgo * 1000 },
  }) as never;
const FOUND: Reply = { data: [{ id: 'sale-1' }], error: null, status: 200 };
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
  setHeldSale(user.id, resumed(60));
  open();
  await settle();
  expect(screen.getByText(CHECKING)).toBeTruthy();
  await settle(3000);
  expect(screen.getByText('Saved sale sale-1')).toBeTruthy();
  expect(sent).toHaveLength(0);
});

it('only looks the sale up on a ticket come back to: not saved', async () => {
  lookups = [nothing];
  setHeldSale(user.id, resumed(60));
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

it("doesn't say it wasn't saved while the first request may still be arriving", async () => {
  lookups = [nothing, nothing, FOUND];
  setHeldSale(user.id, resumed(1));
  open();
  await settle();
  await settle(3000);
  expect(screen.getByText(CHECKING)).toBeTruthy();
  await settle(5000);
  expect(screen.getByText('Saved sale sale-1')).toBeTruthy();
});

it('keeps checking when a repeat fails before the server could look: that is no refusal', async () => {
  replies = [LOST, { data: null, error: { message: 'canceling statement due to statement timeout', code: '57014' }, status: 500 }];
  setHeldSale(user.id, ticket);
  open();
  await settle();
  await payCash();
  await press('Check now');
  expect(screen.getByText(CHECKING)).toBeTruthy();
  expect(screen.getByText(/statement timeout/)).toBeTruthy();
  await settle(5000);
  expect(screen.getByText('Saved sale sale-1')).toBeTruthy();
});

it('marks the racquet delivered once, however long that takes', async () => {
  replies = [LOST];
  delivery.ms = 12_000;
  setHeldSale(user.id, { ...ticket, stringJobId: 'job-1', deliverAfter: true });
  open();
  await settle();
  await payCash();
  await settle(3000);
  await settle(13_000);
  expect(sent).toHaveLength(2);
  expect(deliveries).toBe(1);
  expect(screen.getByText('Saved sale sale-1')).toBeTruthy();
});

it('warns about the delivery only when the racquet is not delivered', async () => {
  delivery.reply = LOST;
  jobStatus = 'delivered';
  setHeldSale(user.id, { ...ticket, stringJobId: 'job-1', deliverAfter: true });
  open();
  await settle();
  await payCash();
  expect(screen.getByText('Saved sale sale-1')).toBeTruthy();
  cleanup();
  jobStatus = 'complete';
  setHeldSale(user.id, { ...ticket, saleId: 'sale-2', stringJobId: 'job-1', deliverAfter: true });
  open();
  await settle();
  await payCash();
  expect(screen.getByText(/Saved sale sale-2 warning: Can't reach the server/)).toBeTruthy();
});

it('puts the item you came to sell on a new ticket when the earlier sale did save', async () => {
  lookups = [FOUND];
  setHeldSale(user.id, resumed(60));
  open('/sales/new?addProduct=p9');
  await settle();
  await settle();
  expect(screen.getByText(/Your last sale did save, so this is a new ticket/)).toBeTruthy();
  expect(screen.getByText('Open that sale').getAttribute('href')).toBe('/sales/sale-1');
  expect(screen.getByText('New balls')).toBeTruthy();
  expect(screen.queryByText('Overgrip')).toBeNull();
  expect(getHeldSale(user.id)?.saleId).not.toBe('sale-1');
});

it('lets go of a ticket another tab rang up', async () => {
  setHeldSale(user.id, ticket);
  open();
  await settle();
  localStorage.setItem('acestock.soldTickets', JSON.stringify(['sale-1']));
  // A tab the browser had put to sleep hears nothing, so it's checked at payment too.
  await press(/Payment Type/);
  expect(screen.getByText(/rung up in another tab/)).toBeTruthy();
  expect(screen.queryByText('Overgrip')).toBeNull();
  expect(sent).toHaveLength(0);
});

it('lets go of it as soon as the other tab says so, and when it was saved here afterwards', async () => {
  setHeldSale(user.id, ticket);
  open();
  await settle();
  localStorage.setItem('acestock.soldTickets', JSON.stringify(['sale-1']));
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'acestock.soldTickets' })));
  expect(screen.queryByText('Overgrip')).toBeNull();
  cleanup();
  setHeldSale(user.id, ticket);
  open();
  await settle();
  expect(screen.getByText(/rung up in another tab/)).toBeTruthy();
  expect(screen.queryByText('Overgrip')).toBeNull();
});

it("leaves another tab's unanswered sale alone while this one is empty or on its own ticket", async () => {
  open();
  await settle();
  setHeldSale(user.id, resumed(1));
  localStorage.setItem('acestock.soldTickets', JSON.stringify(['other']));
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'acestock.soldTickets' })));
  cleanup();
  // The empty page has saved nothing over it, on any redraw or on leaving.
  expect(getHeldSale(user.id)?.attempt?.args.p_sale_id).toBe('sale-1');
  lookups = [FOUND];
  open();
  await settle();
  expect(screen.getByText('Saved sale sale-1')).toBeTruthy();
});
