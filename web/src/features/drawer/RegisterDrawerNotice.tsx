import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { shopToday } from '../../lib/dayReport';
import {
  earlierDaySessions,
  fetchDrawers,
  fetchOpenSessions,
  pruneRememberedDrawer,
  registerDrawerState,
  type RegisterDrawerState,
} from '../../lib/drawers';

// A reminder at the register when cash can't be taken because this register's
// drawer isn't open, or was opened on an earlier day and not closed (only while
// the shop requires an open drawer for cash).
export function RegisterDrawerNotice({
  cashNeedsDrawer,
  timeZone = null,
}: {
  cashNeedsDrawer: boolean;
  /** The shop's time zone; without it, a drawer from an earlier day can't be told apart. */
  timeZone?: string | null;
}) {
  const [state, setState] = useState<RegisterDrawerState>('unknown');

  useEffect(() => {
    if (!cashNeedsDrawer) return;
    let active = true;
    Promise.all([fetchDrawers(), fetchOpenSessions()]).then(
      ([drawers, sessions]) => {
        if (!active) return;
        const earlier = earlierDaySessions(sessions, timeZone ? shopToday(timeZone) : null);
        setState(
          registerDrawerState(
            drawers,
            sessions.map((s) => s.drawer_id),
            pruneRememberedDrawer(drawers),
            earlier.map((s) => s.drawer_id),
          ),
        );
      },
      () => {
        // The server still refuses cash without a drawer; the reminder is only a convenience.
      },
    );
    return () => {
      active = false;
    };
  }, [cashNeedsDrawer, timeZone]);

  if (!cashNeedsDrawer || state === 'open' || state === 'unknown') return null;
  return (
    <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
      {state === 'choose'
        ? 'Choose this register\'s drawer before taking or giving back cash. '
        : state === 'stale'
          ? 'This register\'s drawer was opened on an earlier day and is still open, so it takes no cash today. Count and close it, then open it for today. '
          : 'This register\'s cash drawer isn\'t open, so cash can\'t be taken or given back. '}
      <Link to="/drawer" className="font-semibold underline">
        Go to the cash drawer
      </Link>
    </p>
  );
}
