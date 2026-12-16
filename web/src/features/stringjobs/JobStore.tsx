import { useState } from 'react';
import { useStore } from '../../app/StoreContext';
import { errorMessage } from '../../lib/errors';
import { moveStringJob } from '../../lib/locations';
import type { StringJob } from '../../types/domain';

// Which store is stringing a job, and moving it to another while it waits
// (0155). Its strings are set aside at whichever store has it. Hidden while the
// shop has one store.
export function JobStore({
  job,
  disabled,
  missingStrings,
  onMoved,
}: {
  job: Pick<StringJob, 'id' | 'location_id' | 'status'>;
  disabled: boolean;
  /** The job's strings that its store has none of. */
  missingStrings: string[];
  onMoved: () => Promise<void>;
}) {
  const { stores, hasSeveral } = useStore();
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!hasSeveral) return null;

  async function move(locationId: string) {
    setMoving(true);
    setError(null);
    try {
      await moveStringJob(job.id, locationId);
      await onMoved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setMoving(false);
    }
  }

  const here = stores.find((store) => store.id === job.location_id);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
      <span>
        Store: <span className="font-medium text-slate-900">{here?.name ?? 'A closed store'}</span>
      </span>
      {job.status === 'entered' &&
        stores
          .filter((store) => store.id !== job.location_id)
          .map((store) => (
            <button
              key={store.id}
              onClick={() => void move(store.id)}
              disabled={disabled || moving}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-sm hover:bg-slate-50 disabled:opacity-50"
            >
              Move to {store.name}
            </button>
          ))}
      {job.status === 'entered' && missingStrings.length > 0 && (
        <p className="w-full text-amber-700">
          {here?.name ?? 'This store'} has no {missingStrings.join(' or ')} available for this job.
        </p>
      )}
      {error && <p className="w-full text-red-600">{error}</p>}
    </div>
  );
}
