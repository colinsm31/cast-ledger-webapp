// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { StockTransfer } from '../../lib/transfers';

const receiveTransfer = vi.fn(async () => true);
const finishTransfer = vi.fn(async () => {});
vi.mock('../../lib/transfers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/transfers')>()),
  receiveTransfer: (...args: unknown[]) => receiveTransfer(...(args as [])),
  finishTransfer: (...args: unknown[]) => finishTransfer(...(args as [])),
}));
const codes: Record<string, unknown> = {
  '0123': { kind: 'product', code: '0123', product: { id: 'p1' } },
  'RQ-1': { kind: 'unit', code: 'RQ-1', unitId: 'u1' },
};
// Lookups wait for this when it's set.
let lookupGate: Promise<void> | null = null;
vi.mock('../scan/resolveBarcode', () => ({
  resolveBarcode: async (code: string) => {
    await lookupGate;
    return codes[code] ?? { kind: 'none', code };
  },
}));
const useUnsavedChanges = vi.fn();
vi.mock('../../app/BackContext', () => ({ useUnsavedChanges: (unsaved: boolean) => useUnsavedChanges(unsaved) }));
const { SettleTransferForm } = await import('./SettleTransferForm');

const transfer: StockTransfer = {
  id: 't1',
  number: 1001,
  from_location_id: 'main',
  to_location_id: 'east',
  status: 'sent',
  note: null,
  created_at: '2026-12-22T10:00:00Z',
  sent_at: '2026-12-22T11:00:00Z',
  received_at: null,
  cancelled_at: null,
  created_by: null,
  sent_by: null,
  received_by: null,
  stock_transfer_lines: [
    {
      id: 'l1',
      product_id: 'p1',
      qty_sent: 4,
      qty_received: 1,
      qty_returned: 0,
      qty_lost: 0,
      unit_cost: 8,
      products: { brand: 'Luxilon', name: 'ALU Power' },
    },
  ],
  stock_transfer_units: [
    {
      product_unit_id: 'u1',
      status_before: 'demo',
      outcome: null,
      product_units: { barcode: 'RQ-1', product_id: 'p2', products: { brand: 'Wilson', name: 'Blade' } },
    },
  ],
};

const onDone = vi.fn();
const show = (mode: 'receive' | 'finish') =>
  render(<SettleTransferForm mode={mode} transfer={transfer} otherStoreName="Main store" onDone={onDone} />);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  lookupGate = null;
});

const arrived = () => screen.getByLabelText('Arrived: Luxilon ALU Power') as HTMLInputElement;
const scan = (code: string) => {
  const box = screen.getByLabelText('Scan what arrived');
  fireEvent.change(box, { target: { value: code } });
  fireEvent.submit(box.closest('form')!);
};

it('starts a check-in from nothing, and takes everything in one click', async () => {
  show('receive');
  expect(arrived().value).toBe('');
  expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
  fireEvent.click(screen.getByText('Check in'));
  expect(await screen.findByText('Enter what arrived.')).toBeTruthy();
  fireEvent.click(screen.getByText('Everything arrived'));
  fireEvent.click(screen.getByText('Check in'));
  await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
  expect(receiveTransfer).toHaveBeenCalledWith('t1', [{ product_id: 'p1', qty: 3 }], ['u1']);
});

it('counts what is scanned, losing none scanned quickly', async () => {
  show('receive');
  scan('0123');
  scan('0123');
  scan('RQ-1');
  fireEvent.click(screen.getByText('Check in'));
  await waitFor(() => expect(receiveTransfer).toHaveBeenCalledWith('t1', [{ product_id: 'p1', qty: 2 }], ['u1']));
});

it('refuses a scan that is not on the transfer', async () => {
  show('receive');
  scan('NOPE');
  expect(await screen.findByText("NOPE isn't on TR-1001.")).toBeTruthy();
});

it('checks in part of it, and refuses more than is on the way', async () => {
  show('receive');
  fireEvent.change(arrived(), { target: { value: '4' } });
  fireEvent.click(screen.getByText('Check in'));
  expect(await screen.findByText('Only 3 of Luxilon ALU Power are still on the way.')).toBeTruthy();
  fireEvent.change(arrived(), { target: { value: '1.5' } });
  fireEvent.click(screen.getByText('Check in'));
  await waitFor(() => expect(receiveTransfer).toHaveBeenCalledWith('t1', [{ product_id: 'p1', qty: 1.5 }], []));
});

it('settles only after a second click, writing off the rest', async () => {
  show('finish');
  expect(screen.getByText(/Everything else still on the way is written off there as lost/)).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByText('Settle the transfer'));
  expect(finishTransfer).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Yes, settle it'));
  await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
  expect(finishTransfer).toHaveBeenCalledWith('t1', [], ['u1']);
});

it('says why the server refused', async () => {
  receiveTransfer.mockRejectedValueOnce(new Error('TR-1001 is going to Eastside: receive it there'));
  show('receive');
  fireEvent.click(screen.getByText('Everything arrived'));
  fireEvent.click(screen.getByText('Check in'));
  expect(await screen.findByText('TR-1001 is going to Eastside: receive it there')).toBeTruthy();
  expect(onDone).not.toHaveBeenCalled();
});

it('checks in once when clicked twice while the last scan is looked up', async () => {
  let answer = () => {};
  lookupGate = new Promise((resolve) => (answer = resolve));
  show('receive');
  scan('0123');
  fireEvent.click(screen.getByText('Check in'));
  fireEvent.click(screen.getByText('Check in'));
  answer();
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(receiveTransfer).toHaveBeenCalledOnce();
});

it('stops when a scan made just before the click is refused', async () => {
  show('receive');
  scan('NOPE');
  scan('0123');
  fireEvent.click(screen.getByText('Check in'));
  expect(await screen.findByText("NOPE isn't on TR-1001.")).toBeTruthy();
  await waitFor(() => expect((screen.getByText('Check in') as HTMLButtonElement).disabled).toBe(false));
  expect(screen.getByText("NOPE isn't on TR-1001.")).toBeTruthy();
  expect(receiveTransfer).not.toHaveBeenCalled();
  // Seen: clicking again checks in the rest.
  fireEvent.click(screen.getByText('Check in'));
  await waitFor(() => expect(receiveTransfer).toHaveBeenCalledWith('t1', [{ product_id: 'p1', qty: 1 }], []));
});

it('asks before leaving with items entered', async () => {
  show('receive');
  expect(useUnsavedChanges).toHaveBeenLastCalledWith(false);
  fireEvent.change(arrived(), { target: { value: '1' } });
  expect(useUnsavedChanges).toHaveBeenLastCalledWith(true);
  fireEvent.change(arrived(), { target: { value: '' } });
  expect(useUnsavedChanges).toHaveBeenLastCalledWith(false);
});
