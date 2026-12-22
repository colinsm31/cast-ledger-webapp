import { describe, expect, it } from 'vitest';
import {
  addTransferLine,
  lineLeftToCome,
  settleLinesPayload,
  settleQtyProblem,
  transferDraftProblem,
  transferItemCount,
  transferLabel,
  transferProgress,
  waitingHere,
  type StockTransfer,
  type TransferFrame,
  type TransferLine,
} from './transfers';

function line(extra: Partial<TransferLine> = {}): TransferLine {
  return {
    id: 'l1',
    product_id: 'p1',
    qty_sent: 4,
    qty_received: 0,
    qty_returned: 0,
    qty_lost: 0,
    unit_cost: 8,
    products: { brand: 'Luxilon', name: 'ALU Power' },
    ...extra,
  };
}

function frame(outcome: TransferFrame['outcome']): TransferFrame {
  return { product_unit_id: 'u1', status_before: 'in_stock', outcome, product_units: null };
}

function transfer(extra: Partial<StockTransfer> = {}): StockTransfer {
  return {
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
    stock_transfer_lines: [line()],
    stock_transfer_units: [frame(null)],
    ...extra,
  };
}

describe('reading a transfer', () => {
  it('numbers transfers TR-…', () => {
    expect(transferLabel({ number: 1001 })).toBe('TR-1001');
  });

  it('counts what is still on the way', () => {
    expect(lineLeftToCome(line({ qty_received: 1.5, qty_returned: 1, qty_lost: 0.5 }))).toBe(1);
  });

  it('counts items and frames', () => {
    expect(transferItemCount(transfer())).toBe(5);
  });

  it('says where it stands', () => {
    expect(transferProgress(transfer({ status: 'draft' }))).toBe('draft');
    expect(transferProgress(transfer({ status: 'cancelled' }))).toBe('cancelled');
    expect(transferProgress(transfer())).toBe('on the way');
    expect(transferProgress(transfer({ stock_transfer_units: [frame('received')] }))).toBe('partly received');
    expect(transferProgress(transfer({ stock_transfer_lines: [line({ qty_received: 1 })] }))).toBe('partly received');
    expect(
      transferProgress(
        transfer({ status: 'received', stock_transfer_lines: [line({ qty_received: 4 })], stock_transfer_units: [frame('received')] }),
      ),
    ).toBe('received');
    expect(
      transferProgress(
        transfer({ status: 'received', stock_transfer_lines: [line({ qty_received: 3, qty_lost: 1 })], stock_transfer_units: [] }),
      ),
    ).toBe('settled');
    expect(transferProgress(transfer({ status: 'received', stock_transfer_lines: [], stock_transfer_units: [frame('returned')] }))).toBe(
      'settled',
    );
  });

  it('lists what this store is waiting for, oldest first', () => {
    const later = transfer({ id: 't2', sent_at: '2026-12-22T12:00:00Z' });
    const earlier = transfer({ id: 't3', sent_at: '2026-12-21T12:00:00Z' });
    const elsewhere = transfer({ id: 't4', to_location_id: 'main' });
    const done = transfer({ id: 't5', status: 'received' });
    expect(waitingHere([later, elsewhere, earlier, done], 'east').map((t) => t.id)).toEqual(['t3', 't2']);
  });
});

describe('preparing a transfer', () => {
  const draft = { toLocationId: 'east', lines: [{ productId: 'p1', label: 'ALU Power', qtyText: '2.5' }], frames: [], note: '' };

  it('needs a store, sensible quantities and a short note', () => {
    expect(transferDraftProblem(draft, { sending: true })).toBeNull();
    expect(transferDraftProblem({ ...draft, toLocationId: '' }, { sending: false })).toBe('Choose which store to send it to.');
    expect(transferDraftProblem({ ...draft, lines: [{ ...draft.lines[0], qtyText: '0' }] }, { sending: false })).toBe(
      'ALU Power: enter how many to send.',
    );
    expect(transferDraftProblem({ ...draft, lines: [{ ...draft.lines[0], qtyText: '1.25' }] }, { sending: false })).toContain(
      'half units',
    );
    expect(transferDraftProblem({ ...draft, note: 'x'.repeat(1001) }, { sending: false })).toBe('Keep the note to 1000 characters.');
  });

  it('can save an empty draft but not send one', () => {
    const empty = { ...draft, lines: [] };
    expect(transferDraftProblem(empty, { sending: false })).toBeNull();
    expect(transferDraftProblem(empty, { sending: true })).toBe('Add something to send first.');
  });

  it('adds a product once, counting up', () => {
    const once = addTransferLine([], 'p1', 'ALU Power');
    expect(addTransferLine(once, 'p1', 'ALU Power')).toEqual([{ productId: 'p1', label: 'ALU Power', qtyText: '2' }]);
  });
});

describe('checking in', () => {
  it('refuses more than is on the way', () => {
    const sent = line({ qty_received: 1 });
    expect(settleQtyProblem('3', sent)).toBeNull();
    expect(settleQtyProblem('4', sent)).toBe('Only 3 of Luxilon ALU Power are still on the way.');
  });

  it('sends only the lines with a quantity', () => {
    const lines = [line(), line({ id: 'l2', product_id: 'p2' })];
    expect(settleLinesPayload(lines, { l1: '2', l2: ' ' })).toEqual([{ product_id: 'p1', qty: 2 }]);
  });
});
