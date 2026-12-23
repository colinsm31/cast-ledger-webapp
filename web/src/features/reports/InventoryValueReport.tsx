import { useMemo, useState } from 'react';
import type { ReportColumn } from './reportColumns';
import { ReportTable } from './ReportTable';
import { useReport } from './useReport';
import { useReportStoreArgs } from './reportStore';
import { useStore } from '../../app/StoreContext';
import { inventoryByGroup, type InventoryGroupRow, type InventoryGrouping, type InventoryValueRow } from './inventoryValue';

// What the stock is worth now, at cost and at retail (report_inventory_value, 0097).

const PRODUCT_COLUMNS: ReportColumn<InventoryValueRow>[] = [
  { label: 'Product', kind: 'text', value: (row) => row.product },
  { label: 'Category', kind: 'text', value: (row) => row.category },
  { label: 'On hand', kind: 'count', value: (row) => Number(row.on_hand), total: 'sum' },
  { label: 'Cost each', kind: 'money', value: (row) => row.cost },
  { label: 'Value at cost', kind: 'money', value: (row) => row.value_at_cost, total: 'sum' },
  { label: 'Retail value', kind: 'money', value: (row) => row.retail_value, total: 'sum' },
  { label: 'Demo frames', kind: 'count', value: (row) => row.demo_frames, total: 'sum' },
  { label: 'Demo value at cost', kind: 'money', value: (row) => row.demo_value_at_cost, total: 'sum' },
];

// Stock in a transfer: only shown while the shop has several stores.
const PRODUCT_ON_THE_WAY_COLUMNS: ReportColumn<InventoryValueRow>[] = [
  { label: 'On the way', kind: 'count', value: (row) => Number(row.on_the_way), total: 'sum' },
  { label: 'On the way at cost', kind: 'money', value: (row) => row.on_the_way_value_at_cost, total: 'sum' },
];
const GROUP_ON_THE_WAY_COLUMNS: ReportColumn<InventoryGroupRow>[] = [
  { label: 'On the way', kind: 'count', value: (row) => row.on_the_way, total: 'sum' },
  { label: 'On the way at cost', kind: 'money', value: (row) => row.on_the_way_value_at_cost, total: 'sum' },
];

function groupColumns(grouping: 'category' | 'brand'): ReportColumn<InventoryGroupRow>[] {
  return [
    { label: grouping === 'category' ? 'Category' : 'Brand', kind: 'text', value: (row) => row.name },
    { label: 'Products', kind: 'count', value: (row) => row.products, total: 'sum' },
    { label: 'On hand', kind: 'count', value: (row) => row.on_hand, total: 'sum' },
    { label: 'Value at cost', kind: 'money', value: (row) => row.value_at_cost, total: 'sum' },
    { label: 'Retail value', kind: 'money', value: (row) => row.retail_value, total: 'sum' },
    { label: 'Products without a cost', kind: 'count', value: (row) => row.without_cost, total: 'sum' },
    { label: 'Demo frames', kind: 'count', value: (row) => row.demo_frames, total: 'sum' },
    { label: 'Demo value at cost', kind: 'money', value: (row) => row.demo_value_at_cost, total: 'sum' },
  ];
}

const NOTE =
  'As of now. Value at cost uses each product’s current cost; products with no cost recorded have no value shown. Stock below zero (sold before it was received) is worth $0. Demo frames, in the rack or lent out, are counted apart from stock for sale.';
const NOTE_SEVERAL = `${NOTE} Stock on the way in a transfer counts at the store it’s going to, apart from On hand.`;

export function InventoryValueReport() {
  const [grouping, setGrouping] = useState<InventoryGrouping>('category');
  const { hasSeveral } = useStore();
  const report = useReport<InventoryValueRow>('report_inventory_value', useReportStoreArgs());
  const grouped = useMemo(
    () => (report.rows && grouping !== 'product' ? inventoryByGroup(report.rows, grouping) : null),
    [report.rows, grouping],
  );
  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm text-slate-600">
        By
        <select
          value={grouping}
          onChange={(e) => setGrouping(e.target.value as InventoryGrouping)}
          className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
        >
          <option value="category">Category</option>
          <option value="brand">Brand</option>
          <option value="product">Product</option>
        </select>
      </label>
      {grouping === 'product' ? (
        <ReportTable report={report} columns={hasSeveral ? [...PRODUCT_COLUMNS, ...PRODUCT_ON_THE_WAY_COLUMNS] : PRODUCT_COLUMNS} csvName="inventory-value-by-product" emptyMessage="Nothing in stock." note={hasSeveral ? NOTE_SEVERAL : NOTE} />
      ) : (
        <ReportTable
          report={{ ...report, rows: grouped }}
          columns={hasSeveral ? [...groupColumns(grouping), ...GROUP_ON_THE_WAY_COLUMNS] : groupColumns(grouping)}
          csvName={`inventory-value-by-${grouping}`}
          emptyMessage="Nothing in stock."
          note={hasSeveral ? NOTE_SEVERAL : NOTE}
        />
      )}
    </div>
  );
}
