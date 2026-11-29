import { useCallback, useEffect, useState } from 'react';
import { localDateTimeString } from '../../lib/csv';
import { errorMessage } from '../../lib/errors';
import { useLatestRequest } from '../../lib/latestRequest';
import {
  fetchPriceChanges,
  priceChangeProductLabel,
  priceFieldLabel,
  priceSourceLabel,
  type PriceChange,
} from '../../lib/priceHistory';
import type { DateRange } from '../../lib/reportPeriod';
import { staffLabel } from '../../lib/staff';
import type { ReportColumn } from './reportColumns';
import { ReportTable } from './ReportTable';
import type { ReportState } from './useReport';

// Every change to a product's selling price or cost in the period (0130):
// edits on the product or in the products list, and costs set by receiving.

const COLUMNS: ReportColumn<PriceChange>[] = [
  { label: 'When', kind: 'text', value: (row) => localDateTimeString(row.changed_at) },
  { label: 'Product', kind: 'text', value: (row) => priceChangeProductLabel(row) },
  { label: 'What', kind: 'text', value: (row) => priceFieldLabel(row.field) },
  { label: 'Old', kind: 'money', value: (row) => row.old_value },
  { label: 'New', kind: 'money', value: (row) => row.new_value },
  { label: 'How', kind: 'text', value: (row) => priceSourceLabel(row.source) },
  { label: 'Who', kind: 'text', value: (row) => staffLabel(row.changer) },
];

export function CatalogPriceHistoryReport({ range }: { range: DateRange | null }) {
  const [rows, setRows] = useState<PriceChange[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadCount, setLoadCount] = useState(0);
  const startRequest = useLatestRequest();
  const fromIso = range?.from.toISOString() ?? null;
  const toIso = range?.to.toISOString() ?? null;

  useEffect(() => {
    setRows(null);
    setError(null);
    if (!fromIso || !toIso) return;
    const isLatest = startRequest();
    fetchPriceChanges({ from: new Date(fromIso), to: new Date(toIso) }).then(
      (loaded) => {
        if (isLatest()) setRows(loaded);
      },
      (err: unknown) => {
        if (isLatest()) setError(`Couldn't load the report: ${errorMessage(err)}`);
      },
    );
  }, [fromIso, toIso, loadCount, startRequest]);

  const retry = useCallback(() => setLoadCount((count) => count + 1), []);
  const report: ReportState<PriceChange> = { rows, error, retry };

  return (
    <ReportTable
      report={report}
      columns={COLUMNS}
      csvName="price-and-cost-changes"
      range={range}
      emptyMessage="No prices or costs were changed in this period."
      note="Each change to a product's selling price or cost: on the product, in the products list, or a cost set by receiving a delivery. Prices changed for one sale at the register are under Discounts & price changes."
    />
  );
}
