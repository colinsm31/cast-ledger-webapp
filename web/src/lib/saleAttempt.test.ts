// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A database request that answers with `reply` and remembers its headers.
let reply: unknown;
const headers: Record<string, string> = {};
const calls: unknown[][] = [];
function request() {
  const builder = {
    select: () => builder,
    eq: () => builder,
    setHeader: (name: string, value: string) => {
      headers[name] = value;
      return builder;
    },
    abortSignal: (signal: AbortSignal) => {
      calls.push(['signal', signal instanceof AbortSignal]);
      return builder;
    },
    then: (resolve: (value: unknown) => void) => resolve(reply),
  };
  return builder;
}
vi.mock('./supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => {
      calls.push(args);
      return request();
    },
    from: () => request(),
  },
}));

const { failedAnswer } = await import('./serverAnswer');
const { isSaleAlreadySavedError, newSaleAttempt, retryDelayMs, sendSale, wasSaleSaved } = await import('./saleAttempt');
const { rememberLocation } = await import('./deviceStore');
const { rememberDrawer } = await import('./drawers');

const args = {
  p_lines: [{ product_id: 'p1', qty: 1, unit_price: 20 }],
  p_customer_id: null,
  p_ticket: null,
  p_approval_id: null,
  p_payments: [{ method: 'cash', amount: 21.65, gift_card_id: null, check_number: null }],
  p_note: null,
  p_sale_id: 'sale-1',
};

beforeEach(() => {
  localStorage.clear();
  calls.length = 0;
  for (const name of Object.keys(headers)) delete headers[name];
});
afterEach(() => vi.useRealTimers());

describe('failedAnswer', () => {
  const kind = (code: string | undefined, status: number, isRepeat = false) => failedAnswer({ error: { code, message: 'x' }, status }, isRepeat).kind;

  it('is refused only when the database itself said no', () => {
    expect(kind('P0001', 400)).toBe('refused');
    expect(kind('22023', 400)).toBe('refused');
    expect(kind('P0002', 400)).toBe('refused');
    expect(kind('PGRST202', 404)).toBe('refused');
  });

  it('on a repeat, is refused only when the sale itself was', () => {
    expect(kind('P0001', 400, true)).toBe('refused');
    expect(kind('22023', 400, true)).toBe('refused');
    expect(kind('55000', 400, true)).toBe('refused');
    expect(kind('PGRST202', 404, true)).toBe('unknown');
    expect(kind('XX000', 500, true)).toBe('unknown');
  });

  it("is unknown when the database ran out of time or was busy, even the first time: the browser may have sent it twice", () => {
    for (const code of ['57014', '40001', '40P01', '53300', '55P03']) expect(kind(code, 500)).toBe('unknown');
  });

  it("is unknown when the server didn't answer, or something in between did", () => {
    expect(kind('', 0)).toBe('unknown');
    expect(kind('EPIPE', 0)).toBe('unknown');
    expect(kind(undefined, 503)).toBe('unknown');
    expect(kind(undefined, 502)).toBe('unknown');
    expect(kind(undefined, 404)).toBe('unknown');
    expect(kind('PGRST000', 503)).toBe('unknown');
    expect(kind('57P01', 503)).toBe('unknown');
    expect(kind('08006', 503)).toBe('unknown');
  });

  it('says nothing about an earlier send when signed out', () => {
    expect(kind('PGRST303', 401)).toBe('no_access');
    expect(kind('42501', 403)).toBe('no_access');
  });
});

describe('sendSale', () => {
  it("sends the ticket's request, at the store and drawer it was rung at, with a time limit", async () => {
    rememberLocation('main');
    rememberDrawer('drawer-1');
    const attempt = newSaleAttempt(args);
    // The device moved to another store before the repeat.
    rememberLocation('east');
    reply = { data: 'sale-1', error: null, status: 200 };
    expect(await sendSale(attempt)).toEqual({ kind: 'saved', saleId: 'sale-1' });
    expect(calls).toEqual([['record_sale', args], ['signal', true]]);
    expect(headers).toEqual({ 'x-acestock-location': 'main', 'x-acestock-drawer': 'drawer-1' });
  });

  it("doesn't take a Wi-Fi sign-in page for a saved sale", async () => {
    reply = { data: '<html>Sign in</html>', error: null, status: 200 };
    expect(await sendSale(newSaleAttempt(args))).toEqual({ kind: 'unknown' });
  });

  it('passes on why it was refused', async () => {
    const error = { code: 'P0001', message: 'Not enough stock' };
    reply = { data: null, error, status: 400 };
    expect(await sendSale(newSaleAttempt(args))).toEqual({ kind: 'refused', error });
  });
});

describe('wasSaleSaved', () => {
  it('is yes, no, or null without an answer', async () => {
    reply = { data: [{ id: 'sale-1' }], error: null };
    expect(await wasSaleSaved('sale-1')).toBe(true);
    reply = { data: [], error: null };
    expect(await wasSaleSaved('sale-1')).toBe(false);
    reply = { data: null, error: { message: 'Failed to fetch' } };
    expect(await wasSaleSaved('sale-1')).toBeNull();
    reply = { data: '<html>', error: null };
    expect(await wasSaleSaved('sale-1')).toBeNull();
  });
});

it('waits longer between tries, up to 15 seconds', () => {
  expect([0, 1, 2, 3, 50].map(retryDelayMs)).toEqual([3000, 5000, 10000, 15000, 15000]);
});

it('knows the refusal of a ticket already saved with other contents', () => {
  expect(isSaleAlreadySavedError({ hint: 'sale_already_saved' })).toBe(true);
  expect(isSaleAlreadySavedError({ hint: 'price_moved' })).toBe(false);
  expect(isSaleAlreadySavedError(null)).toBe(false);
});
