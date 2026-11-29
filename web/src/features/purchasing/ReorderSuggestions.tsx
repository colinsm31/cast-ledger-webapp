import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CsvButton } from '../../components/CsvButton';
import { useDialog } from '../../components/Dialog';
import { LoadError } from '../../components/LoadError';
import { Spinner } from '../../components/Spinner';
import { csvFileNameForToday, downloadCsv } from '../../lib/csv';
import { browserTimeZone } from '../../lib/emailReceipt';
import { errorMessage } from '../../lib/errors';
import { fetchOpenDraftForVendor, poLabel } from '../../lib/purchaseOrders';
import { useSettings } from '../../lib/settings';
import { fetchVendors, type Vendor } from '../../lib/vendors';
import {
  DEFAULT_REORDER_WEEKS,
  groupByVendor,
  initialQty,
  reorderCsv,
  REORDER_WEEK_CHOICES,
  suggestionsToLines,
  type ReorderGroup,
  type ReorderRow,
} from '../../lib/reorder';
import { useReport } from '../reports/useReport';

const inputClass =
  'w-full rounded-lg border border-slate-300 px-2 py-1 text-sm bg-white text-right focus:outline-none focus:ring-2 focus:ring-blue-500';

// Low-stock products by vendor (admins), with sales over the last few weeks
// and what's already on order. Tick lines, adjust quantities, and start a
// purchase order for a vendor with them filled in (or add them to its draft).
export function ReorderSuggestions() {
  const { settings, error: settingsError } = useSettings();
  const [weeks, setWeeks] = useState<number>(DEFAULT_REORDER_WEEKS);
  // Wait for the shop's time zone before loading, so the list loads once (a
  // second load would wipe typed quantities). If settings can't load, the
  // browser's time zone stands in.
  const timeZone = settings ? (settings.time_zone ?? browserTimeZone() ?? 'UTC') : settingsError ? (browserTimeZone() ?? 'UTC') : null;
  const { rows, error, retry } = useReport<ReorderRow>(
    'report_reorder_suggestions',
    timeZone ? { p_weeks: weeks, p_time_zone: timeZone } : null,
  );
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [vendorsError, setVendorsError] = useState<string | null>(null);

  const loadVendors = useCallback(async () => {
    setVendorsError(null);
    try {
      setVendors(await fetchVendors());
    } catch (err) {
      setVendorsError(`Couldn't load vendors: ${errorMessage(err)}`);
    }
  }, []);

  useEffect(() => {
    void loadVendors();
  }, [loadVendors]);

  const groups = useMemo(() => (rows ? groupByVendor(rows) : []), [rows]);

  if (error) return <LoadError message={error} onRetry={retry} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-slate-700">
          Sales over the last
          <select
            value={weeks}
            onChange={(e) => setWeeks(Number(e.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm"
          >
            {REORDER_WEEK_CHOICES.map((choice) => (
              <option key={choice} value={choice}>
                {choice} weeks
              </option>
            ))}
          </select>
        </label>
        <CsvButton
          disabled={!rows || rows.length === 0}
          onClick={() => rows && downloadCsv(csvFileNameForToday('reorder-suggestions'), reorderCsv(rows, weeks))}
        />
      </div>
      <p className="text-xs text-slate-500">
        Products at or below their reorder point (on hand, or available after string promised to open jobs). Sold
        includes string used on jobs. Suggested = reorder point + sold in the period − available − on order.
      </p>
      {vendorsError && <LoadError message={vendorsError} onRetry={() => void loadVendors()} />}
      {!rows ? (
        <Spinner label="Loading suggestions…" />
      ) : groups.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
          Nothing is at or below its reorder point.
        </p>
      ) : (
        groups.map((group) => (
          <VendorGroup key={`${group.vendorId ?? 'none'}-${weeks}`} group={group} weeks={weeks} vendors={vendors} />
        ))
      )}
    </div>
  );
}

// MARK: - One vendor's group

function VendorGroup({ group, weeks, vendors }: { group: ReorderGroup; weeks: number; vendors: Vendor[] }) {
  const navigate = useNavigate();
  const { choose } = useDialog();
  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries(group.rows.map((row) => [row.product_id, initialQty(row)])),
  );
  const [picked, setPicked] = useState<Set<string>>(
    () => new Set(group.rows.filter((row) => Number(row.suggested_qty) > 0).map((row) => row.product_id)),
  );
  // An inactive default vendor can't take a new order, so that group picks one too.
  const needsVendorChoice = group.vendorId === null || !group.vendorActive;
  const [orderVendorId, setOrderVendorId] = useState(needsVendorChoice ? '' : (group.vendorId ?? ''));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function toggle(productId: string) {
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }

  async function startOrder() {
    if (!orderVendorId) {
      setError('Choose the vendor to order these from.');
      return;
    }
    const result = suggestionsToLines(group.rows, qty, picked, orderVendorId);
    if ('error' in result) {
      setError(result.error);
      return;
    }
    setError(null);
    setBusy(true);
    // A draft already waiting for this vendor: add to it rather than start a second order.
    let draft: Awaited<ReturnType<typeof fetchOpenDraftForVendor>> = null;
    try {
      draft = await fetchOpenDraftForVendor(orderVendorId);
    } catch (err) {
      setBusy(false);
      setError(errorMessage(err));
      return;
    }
    setBusy(false);
    if (draft) {
      // Add, start a separate order, or neither: Escape or a click outside
      // cancels, so a dismissal never starts a second order (4C review 2).
      const choice = await choose({
        title: `${poLabel(draft)} is a draft for this vendor`,
        message: `Add ${result.lines.length === 1 ? 'this line' : `these ${result.lines.length} lines`} to ${poLabel(draft)}, or start a separate order?`,
        confirmLabel: `Add to ${poLabel(draft)}`,
        secondaryLabel: 'Start a new order',
        cancelLabel: 'Cancel',
      });
      if (choice === null) return;
      if (choice === 'confirm') {
        navigate(`/purchase-orders/${draft.id}`, { state: { addLines: result.lines } });
        return;
      }
    }
    navigate(`/purchase-orders/new?vendor=${encodeURIComponent(orderVendorId)}`, { state: { lines: result.lines } });
  }

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-800">
        {group.vendorName}
        {!group.vendorActive && <span className="ml-2 text-xs font-normal text-slate-500">(inactive vendor)</span>}
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="w-8 py-2" />
              <th className="py-2 pr-2 font-medium">Product</th>
              <th className="py-2 pr-2 text-right font-medium">Reorder at</th>
              <th className="py-2 pr-2 text-right font-medium">On hand</th>
              <th className="py-2 pr-2 text-right font-medium">Available</th>
              <th className="py-2 pr-2 text-right font-medium">On order</th>
              <th className="py-2 pr-2 text-right font-medium">Sold ({weeks} wk)</th>
              <th className="w-24 py-2 text-right font-medium">Order</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {group.rows.map((row) => (
              <tr key={row.product_id}>
                <td className="py-2">
                  <input
                    type="checkbox"
                    aria-label={`Order ${row.product}`}
                    checked={picked.has(row.product_id)}
                    onChange={() => toggle(row.product_id)}
                  />
                </td>
                <td className="py-2 pr-2 text-slate-900">
                  {row.product}
                  {row.vendor_sku && <span className="ml-2 font-mono text-xs text-slate-500">{row.vendor_sku}</span>}
                </td>
                <td className="py-2 pr-2 text-right">{row.reorder_point}</td>
                <td className="py-2 pr-2 text-right">{Number(row.on_hand)}</td>
                <td className="py-2 pr-2 text-right">{Number(row.available)}</td>
                <td className="py-2 pr-2 text-right">{Number(row.on_order)}</td>
                <td className="py-2 pr-2 text-right">{Number(row.sold)}</td>
                <td className="py-2 text-right">
                  <input
                    aria-label={`Quantity of ${row.product} to order`}
                    value={qty[row.product_id] ?? ''}
                    inputMode="decimal"
                    onChange={(e) => setQty((current) => ({ ...current, [row.product_id]: e.target.value }))}
                    className={inputClass}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {needsVendorChoice && (
          <select
            aria-label="Vendor to order from"
            value={orderVendorId}
            onChange={(e) => setOrderVendorId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
          >
            <option value="">Choose a vendor</option>
            {vendors
              .filter((vendor) => vendor.is_active)
              .map((vendor) => (
                <option key={vendor.id} value={vendor.id}>
                  {vendor.name}
                </option>
              ))}
          </select>
        )}
        <button
          onClick={() => void startOrder()}
          disabled={busy}
          className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          Start a purchase order{needsVendorChoice ? '' : ` for ${group.vendorName}`}
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </section>
  );
}
