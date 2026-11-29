import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { shopToday } from '../../lib/dayReport';
import { cashNeedsOpenDrawer, type Settings } from '../../lib/settings';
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
export function RegisterDrawerNotice({ settings }: { settings: Pick<Settings, 'cash_needs_drawer' | 'time_zone'> | null }) {
  const cashNeedsDrawer = cashNeedsOpenDrawer(settings);
  // Without the shop's time zone, a drawer from an earlier day can't be told apart.
  const timeZone = settings?.time_zone ?? null;
  const [state, setState] = useState<RegisterDrawerState>('unknown');
  // Looks again every minute, so a page left open past midnight warns about a
  // drawer still open from the day before (4C review 2).
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setMinute((count) => count + 1), 60_000);
    return () => clearInterval(timer);
  }, []);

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
  }, [cashNeedsDrawer, timeZone, minute]);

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
