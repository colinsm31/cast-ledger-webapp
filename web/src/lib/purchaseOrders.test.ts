import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabase: {} }));

const po = await import('./purchaseOrders');

const line = (qtyOrdered: number, qtyReceived: number, unitCost: number | null = 10) => ({
  id: `l-${qtyOrdered}-${qtyReceived}`,
  line_no: 1,
  product_id: 'p-1',
  vendor_sku: null,
  qty_ordered: qtyOrdered,
  unit_cost: unitCost,
  qty_received: qtyReceived,
  products: { brand: 'Wilson', name: 'Pro Staff', is_serialized: true },
});

const draft = (patch: Partial<import('./purchaseOrders').PoLineDraft> = {}) => ({
  productId: 'p-1',
  label: 'Wilson Pro Staff',
  isSerialized: false,
  qty: '6',
  unitCost: '12.50',
  vendorSku: '',
  received: 0,
  ...patch,
});

describe('poProgress', () => {
  it('works out received and partly received from the lines', () => {
    expect(po.poProgress({ status: 'draft', po_lines: [] })).toBe('draft');
    expect(po.poProgress({ status: 'sent', po_lines: [line(3, 0)] })).toBe('sent');
    expect(po.poProgress({ status: 'sent', po_lines: [line(3, 1)] })).toBe('partly received');
    expect(po.poProgress({ status: 'closed', po_lines: [line(3, 3)] })).toBe('received');
    expect(po.poProgress({ status: 'closed', po_lines: [line(3, 1)] })).toBe('closed short');
    expect(po.poProgress({ status: 'cancelled', po_lines: [line(3, 0)] })).toBe('cancelled');
  });
});

describe('lineOpenQty', () => {
  it('is what is still to come, and nothing once closed', () => {
    expect(po.lineOpenQty(line(5, 2), 'sent')).toBe(3);
    expect(po.lineOpenQty(line(5, 2), 'closed')).toBe(0);
  });
});

describe('poTotal', () => {
  it('adds quantity times cost in cents, treating a missing cost as $0', () => {
    expect(po.poTotal([line(3, 0, 0.1), line(1, 0, 0.2), line(2, 0, null)])).toBe(0.5);
  });
});

describe('poDraftProblem', () => {
  it('needs a vendor and a line', () => {
    expect(po.poDraftProblem('', [draft()], '')).toBe('Choose a vendor.');
    expect(po.poDraftProblem('v-1', [], '')).toBe('Add at least one product.');
    expect(po.poDraftProblem('v-1', [draft()], '')).toBeNull();
  });

  it('checks quantities: halves for counted stock, whole units for racquets', () => {
    expect(po.poDraftProblem('v-1', [draft({ qty: '2.5' })], '')).toBeNull();
    expect(po.poDraftProblem('v-1', [draft({ qty: '2.5', isSerialized: true })], '')).toMatch(/whole number/);
    expect(po.poDraftProblem('v-1', [draft({ qty: '0' })], '')).toMatch(/1 or more/);
    expect(po.poDraftProblem('v-1', [draft({ qty: 'six' })], '')).toMatch(/enter a number/);
  });

  it('won’t go below what has been received', () => {
    expect(po.poDraftProblem('v-1', [draft({ qty: '2', received: 3 })], '')).toBe(
      'Wilson Pro Staff: 3 already received, so order at least that many.',
    );
  });

  it('checks costs are in cents', () => {
    expect(po.poDraftProblem('v-1', [draft({ unitCost: '1.005' })], '')).toMatch(/2 decimal places/);
    expect(po.poDraftProblem('v-1', [draft({ unitCost: '' })], '')).toBeNull();
  });
});

describe('poLinesPayload', () => {
  it('sends numbers, and blank cost or SKU as empty', () => {
    expect(po.poLinesPayload([draft({ unitCost: ' ', vendorSku: ' AB-1 ' })])).toEqual([
      { product_id: 'p-1', qty: 6, unit_cost: null, vendor_sku: 'AB-1' },
    ]);
  });
});

describe('productToLineDraft', () => {
  const product = {
    id: 'p-1',
    brand: 'Wilson',
    name: 'Pro Staff',
    cost: 150,
    vendor_id: 'v-1',
    vendor_sku: 'WR-1',
    is_serialized: true,
  };

  it('starts at the product cost, with its vendor SKU when it is this vendor', () => {
    expect(po.productToLineDraft(product, 'v-1')).toMatchObject({ unitCost: '150.00', vendorSku: 'WR-1', qty: '1' });
    expect(po.productToLineDraft(product, 'v-2')).toMatchObject({ vendorSku: '' });
  });
});

describe('receiving', () => {
  const stringLine = { ...line(12, 5, 7.5), id: 's', products: { brand: 'Lux', name: 'ALU', is_serialized: false } };
  const racquetLine = { ...line(3, 1, 140), id: 'r' };
  const order = { id: 'po', status: 'sent' as const, po_lines: [stringLine, racquetLine] };
  const drafts = (s: Partial<import('./purchaseOrders').ReceiveLineDraft>, r: Partial<import('./purchaseOrders').ReceiveLineDraft>) => ({
    s: { ...po.emptyReceiveLine(stringLine), ...s },
    r: { ...po.emptyReceiveLine(racquetLine), ...r },
  });

  it('counts a changed cost or a note as something entered, not just quantities', () => {
    const lines = [stringLine, racquetLine];
    expect(po.receiveEntered(lines, drafts({}, {}), '')).toBe(false);
    expect(po.receiveEntered(lines, drafts({}, {}), '  ')).toBe(false);
    expect(po.receiveEntered(lines, drafts({ unitCost: '7.50' }, {}), '')).toBe(false);
    expect(po.receiveEntered(lines, drafts({ unitCost: '8.00' }, {}), '')).toBe(true);
    expect(po.receiveEntered(lines, drafts({}, {}), 'Box damaged')).toBe(true);
    expect(po.receiveEntered(lines, drafts({}, { barcodes: [null] }), '')).toBe(true);
    expect(po.receiveEntered(lines, drafts({ qty: '2' }, {}), '')).toBe(true);
  });

  it('needs something to have arrived', () => {
    expect(po.receiveProblem(order, drafts({}, {}))).toBe('Enter what arrived.');
  });

  it('takes no more than is open on a line', () => {
    expect(po.receiveProblem(order, drafts({ qty: '8' }, {}))).toBe('Lux ALU: only 7 still open on the order.');
    expect(po.receiveProblem(order, drafts({}, { barcodes: ['A', 'B', null] }))).toBe(
      'Wilson Pro Staff: only 2 still open on the order.',
    );
    expect(po.receiveProblem(order, drafts({ qty: '7' }, { barcodes: ['A', null] }))).toBeNull();
  });

  it('sends only lines with something in, and a cost only when it changed', () => {
    expect(po.receivePayload(order, drafts({ qty: '2' }, { barcodes: ['A', null] }))).toEqual([
      { po_line_id: 's', qty: 2 },
      { po_line_id: 'r', barcodes: ['A', null] },
    ]);
    expect(po.receivePayload(order, drafts({ qty: '2', unitCost: '7.25' }, {}))).toEqual([
      { po_line_id: 's', qty: 2, unit_cost: 7.25 },
    ]);
  });
});

describe('mergeLineDrafts', () => {
  it('adds quantities for products already on the order and appends new ones', () => {
    const merged = po.mergeLineDrafts(
      [draft({ productId: 'a', qty: '2' })],
      [draft({ productId: 'a', qty: '3' }), draft({ productId: 'b', qty: '1' })],
    );
    expect(merged.map((line) => [line.productId, line.qty])).toEqual([
      ['a', '5'],
      ['b', '1'],
    ]);
  });
});

describe('totals in whole cents', () => {
  it('adds line totals without floating-point drift', () => {
    expect(po.poTotal([line(3, 0, 0.1), line(7, 0, 0.7)])).toBe(5.2);
    expect(po.poLineTotalCents(line(2.5, 0, 19.99))).toBe(4998);
  });
});
