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
  addTransferFrame,
  checkInScan,
  transferStockWarning,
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

describe('sending more than the store has', () => {
  const stock = { on_hand: 5, available: 3 };

  it('warns below zero, or says it will be refused when overselling is blocked', () => {
    expect(transferStockWarning('6', stock, false)).toBe('Only 5 on hand here: sending 6 leaves -1.');
    expect(transferStockWarning('6', stock, true)).toBe("Only 5 on hand here, so 6 can't be sent.");
  });

  it('warns when it takes strings set aside for jobs', () => {
    expect(transferStockWarning('4', stock, false)).toBe('Takes 1 set aside for string jobs here.');
    expect(transferStockWarning('5', { on_hand: 5, available: -1 }, true)).toBe('Takes 5 set aside for string jobs here.');
  });

  it('says nothing when there is enough, or nothing to go on', () => {
    expect(transferStockWarning('3', stock, true)).toBeNull();
    expect(transferStockWarning('', stock, true)).toBeNull();
    expect(transferStockWarning('9', undefined, true)).toBeNull();
  });

  it('adds a frame once', () => {
    const frame = { unitId: 'u1', label: 'RQ-1' };
    expect(addTransferFrame(addTransferFrame([], frame), frame)).toEqual([frame]);
  });
});

describe('scanning while checking in', () => {
  const onTheWay = transfer({ stock_transfer_lines: [line({ qty_sent: 2, qty_received: 0 })], stock_transfer_units: [frame(null)] });
  const lineId = onTheWay.stock_transfer_lines[0].id;
  const productId = onTheWay.stock_transfer_lines[0].product_id;
  const unitId = onTheWay.stock_transfer_units[0].product_unit_id;

  it('adds one of a product, up to what is on the way', () => {
    expect(checkInScan(onTheWay, { code: '1', productId }, { [lineId]: '1' }, new Set())).toMatchObject({ kind: 'line', qty: 2 });
    expect(checkInScan(onTheWay, { code: '1', productId }, { [lineId]: '2' }, new Set())).toMatchObject({ kind: 'refused' });
  });

  it('ticks a frame once, and refuses what is not on it', () => {
    expect(checkInScan(onTheWay, { code: 'RQ', unitId }, {}, new Set())).toEqual({ kind: 'frame', unitId });
    expect(checkInScan(onTheWay, { code: 'RQ', unitId }, {}, new Set([unitId]))).toEqual({
      kind: 'refused',
      message: 'RQ is already checked in.',
    });
    expect(checkInScan(onTheWay, { code: 'XX', unitId: 'other' }, {}, new Set())).toMatchObject({ kind: 'refused' });
    expect(checkInScan(onTheWay, { code: 'XX' }, {}, new Set())).toMatchObject({ kind: 'refused' });
  });
});
