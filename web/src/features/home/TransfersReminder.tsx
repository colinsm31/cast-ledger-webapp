import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../../app/StoreContext';
import { countWaitingAt, TRANSFERS_PATH } from '../../lib/transfers';

// With several stores: how many transfers are on their way to this one, to
// check in when they arrive. Nothing when none are.
export function TransfersReminder() {
  const { store } = useStore();
  const storeId = store?.id;
  const [waiting, setWaiting] = useState(0);

  useEffect(() => {
    if (!storeId) return;
    let active = true;
    countWaitingAt(storeId)
      .then((count) => {
        if (active) setWaiting(count);
      })
      .catch(() => {
        // A reminder only: the Transfers page shows the error.
      });
    return () => {
      active = false;
    };
  }, [storeId]);

  if (waiting === 0) return null;
  return (
    <p className="rounded-lg bg-violet-50 p-3 text-sm text-violet-900">
      {waiting === 1 ? 'A transfer is' : `${waiting} transfers are`} on the way to {store?.name}.{' '}
      <Link to={TRANSFERS_PATH} className="font-semibold underline">
        Check {waiting === 1 ? 'it' : 'them'} in
      </Link>{' '}
      when {waiting === 1 ? 'it arrives' : 'they arrive'}.
    </p>
  );
}
