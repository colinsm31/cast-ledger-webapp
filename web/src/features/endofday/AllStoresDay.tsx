import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../../app/StoreContext';
import { fetchStoresClosed } from '../../lib/dayCloses';
import { errorMessage } from '../../lib/errors';

// Today across every store (admins, with several stores): who has closed, and
// the day's figures together. Each store still closes its own day (0156).
// Other stores close while this is open, so it reads again on Refresh and
// whenever the tab comes back into view.
export function AllStoresDay({ today, shopTime }: { today: string; shopTime: (iso: string) => string }) {
  const { stores } = useStore();
  const [closedAt, setClosedAt] = useState<Map<string, string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadCount, setLoadCount] = useState(0);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setLoadCount((count) => count + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  useEffect(() => {
    let active = true;
    setError(null);
    fetchStoresClosed(today).then(
      (closed) => {
        if (active) setClosedAt(closed);
      },
      (err: unknown) => {
        if (active) setError(errorMessage(err));
      },
    );
    return () => {
      active = false;
    };
  }, [today, loadCount]);

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-700">All stores today</h2>
        <button
          onClick={() => setLoadCount((count) => count + 1)}
          className="rounded-lg border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:bg-slate-50"
        >
          Refresh
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {closedAt && (
        <ul className="divide-y divide-slate-100 text-sm">
          {stores.map((store) => {
            const closed = closedAt.get(store.id);
            return (
              <li key={store.id} className="flex justify-between py-1.5">
                <span className="text-slate-900">{store.name}</span>
                <span className={closed ? 'text-green-800' : 'text-slate-500'}>
                  {closed ? `closed ${shopTime(closed)}` : 'not closed yet'}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <Link to={`/end-of-day/${today}/report?stores=all`} className="text-sm text-blue-600 hover:underline">
        Report for all stores together
      </Link>
    </section>
  );
}
