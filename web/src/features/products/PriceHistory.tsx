import { useCallback, useEffect, useState } from 'react';
import { LoadError } from '../../components/LoadError';
import { formatDateTimeShort } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import { useLatestRequest } from '../../lib/latestRequest';
import {
  fetchProductPriceHistory,
  priceAmountLabel,
  priceFieldLabel,
  priceSourceLabel,
  type PriceChange,
} from '../../lib/priceHistory';
import { useSettings } from '../../lib/settings';
import { staffLabel } from '../../lib/staff';

// The product's latest price and cost changes: what changed, from and to,
// who, when (in the shop's time zone), and how (0130), back to its first
// price and cost (0134).
export function PriceHistory({ productId }: { productId: string }) {
  const [changes, setChanges] = useState<PriceChange[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { settings } = useSettings();
  const timeZone = settings?.time_zone ?? undefined;
  const startRequest = useLatestRequest();

  const load = useCallback(async () => {
    const isLatest = startRequest();
    setError(null);
    try {
      const loaded = await fetchProductPriceHistory(productId);
      if (isLatest()) setChanges(loaded);
    } catch (err) {
      if (isLatest()) setError(`Couldn't load the price history: ${errorMessage(err)}`);
    }
  }, [productId, startRequest]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-700">Price and cost history</h2>
      {error && <LoadError message={error} onRetry={() => void load()} />}
      {changes && changes.length === 0 && <p className="text-sm text-slate-500">No changes recorded yet.</p>}
      {changes && changes.length > 0 && (
        <ul className="divide-y divide-slate-100 text-sm">
          {changes.map((change) => (
            <li key={change.id} className="flex flex-wrap justify-between gap-x-3 py-1.5">
              <span className="text-slate-900">
                {priceFieldLabel(change.field)}{' '}
                {change.source === 'created'
                  ? priceAmountLabel(change.new_value)
                  : `${priceAmountLabel(change.old_value)} → ${priceAmountLabel(change.new_value)}`}
              </span>
              <span className="text-slate-500">
                {priceSourceLabel(change.source)}
                {staffLabel(change.changer) && ` by ${staffLabel(change.changer)}`} ·{' '}
                {formatDateTimeShort(change.changed_at, timeZone)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
