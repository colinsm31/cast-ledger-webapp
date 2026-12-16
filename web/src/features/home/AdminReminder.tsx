import { Link } from 'react-router-dom';
import { useSettings } from '../../lib/settings';

// For admins, one reminder on Home at a time: the setup checklist until an
// admin finishes it (0140), then the shop's time zone if it's still missing.
// Cash drawers and the end-of-day close start once that's set (until then
// cash is taken in no drawer, 0114). The checklist covers the time zone too.
export function AdminReminder() {
  const { settings } = useSettings();
  if (!settings) return null;
  if (!settings.setup_finished_at) {
    return (
      <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">
        Getting started?{' '}
        <Link to="/setup" className="font-semibold underline">
          Finish setting up the shop
        </Link>
        : shop details and time zone, tax, categories, staff, drawers and products.
      </p>
    );
  }
  if (settings.time_zone) return null;
  return (
    <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
      Set the shop&apos;s time zone in{' '}
      <Link to="/settings#shop" className="font-semibold underline">
        Settings
      </Link>{' '}
      to start using cash drawers and the end-of-day close.
    </p>
  );
}
