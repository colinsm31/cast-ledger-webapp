import { useEffect, useState } from 'react';
import { useStore } from '../../app/StoreContext';
import { supabase } from '../../lib/supabase';
import { fetchOnTheWay, type OnTheWay } from '../../lib/transfers';

interface StoreStock {
  location_id: string;
  on_hand: number;
}

// With several stores: how many of this product each other store has, and
// how many are on the way here, so staff can ask for a transfer. Nothing with
// one store.
export function OtherStores({ productId }: { productId: string }) {
  const { store, stores, hasSeveral } = useStore();
  const [stock, setStock] = useState<StoreStock[] | null>(null);
  const [onTheWay, setOnTheWay] = useState<OnTheWay[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasSeveral) return;
    let active = true;
    Promise.all([
      supabase.from('location_stock').select('location_id, on_hand').eq('product_id', productId),
      fetchOnTheWay(productId),
    ])
      .then(([rows, coming]) => {
        if (!active) return;
        if (rows.error) throw rows.error;
        setStock(((rows.data ?? []) as StoreStock[]).map((row) => ({ ...row, on_hand: Number(row.on_hand) })));
        setOnTheWay(coming);
      })
      .catch(() => {
        if (active) setError("Couldn't load the other stores' stock.");
      });
    return () => {
      active = false;
    };
  }, [hasSeveral, productId]);

  if (!hasSeveral || !store) return null;
  const others = stores.filter((other) => other.id !== store.id);
  const comingHere = onTheWay.filter((row) => row.location_id === store.id).reduce((total, row) => total + row.qty, 0);

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-700">Other stores</h2>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {stock && (
        <ul className="space-y-0.5 text-sm">
          {others.map((other) => (
            <li key={other.id} className="flex justify-between">
              <span className="text-slate-700">{other.name}</span>
              <span>
                <span className="font-semibold">{stock.find((row) => row.location_id === other.id)?.on_hand ?? 0}</span>{' '}
                <span className="text-slate-400">on hand</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {comingHere > 0 && (
        <p className="text-sm text-violet-800">
          <span className="font-semibold">{comingHere}</span> on the way to {store.name}
        </p>
      )}
    </section>
  );
}
