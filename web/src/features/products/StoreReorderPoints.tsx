import { useCallback, useEffect, useState } from 'react';
import { useStore } from '../../app/StoreContext';
import { useAuth } from '../../auth/AuthContext';
import { errorMessage } from '../../lib/errors';
import { parseNumberField } from '../../lib/numberInput';
import {
  fetchStoreReorderPoints,
  setStoreReorderPoint,
  STORE_REORDER_POINT_MAX,
  storeReorderPointText,
  type StoreReorderPoint,
} from '../../lib/storeReorderPoints';

const inputClass =
  'w-20 rounded-lg border border-slate-300 px-2 py-1 text-sm bg-white text-right focus:outline-none focus:ring-2 focus:ring-blue-500';

// With several stores: the reorder point at each store (0161). Admins give a
// store its own point, or clear it to go back to the product's. Nothing with
// one store.
export function StoreReorderPoints({ productId }: { productId: string }) {
  const { stores, hasSeveral } = useStore();
  const { isAdmin } = useAuth();
  const [points, setPoints] = useState<StoreReorderPoint[] | null>(null);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [busyStore, setBusyStore] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setPoints(await fetchStoreReorderPoints(productId));
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [productId]);

  useEffect(() => {
    if (hasSeveral) void load();
  }, [hasSeveral, load]);

  async function save(locationId: string, text: string | null) {
    let value: number | null = null;
    if (text !== null) {
      const parsed = parseNumberField(text, 'Reorder point', 'whole', { max: STORE_REORDER_POINT_MAX });
      if ('error' in parsed) {
        setError(parsed.error);
        return;
      }
      if (parsed.value === null) {
        setError('Enter a reorder point, or use the product’s.');
        return;
      }
      value = parsed.value;
    }
    setBusyStore(locationId);
    setError(null);
    try {
      await setStoreReorderPoint(locationId, productId, value);
      setTyped((current) => ({ ...current, [locationId]: '' }));
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusyStore(null);
  }

  if (!hasSeveral) return null;

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-700">Reorder points by store</h2>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {points && (
        <ul className="divide-y divide-slate-100 text-sm">
          {stores.map((store) => {
            const point = points.find((row) => row.locationId === store.id);
            return (
              <li key={store.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span className="text-slate-700">{store.name}</span>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-900">{storeReorderPointText(point)}</span>
                  {isAdmin && (
                    <>
                      <input
                        aria-label={`${store.name}'s own reorder point`}
                        value={typed[store.id] ?? ''}
                        inputMode="numeric"
                        placeholder="Own"
                        onChange={(e) => setTyped((current) => ({ ...current, [store.id]: e.target.value }))}
                        className={inputClass}
                      />
                      <button
                        onClick={() => void save(store.id, typed[store.id] ?? '')}
                        disabled={busyStore !== null}
                        className="text-sm font-medium text-blue-600 hover:underline disabled:opacity-50"
                      >
                        Set
                      </button>
                      {point?.isOwn && (
                        <button
                          onClick={() => void save(store.id, null)}
                          disabled={busyStore !== null}
                          className="text-sm font-medium text-slate-600 hover:underline disabled:opacity-50"
                        >
                          Use the product’s
                        </button>
                      )}
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
