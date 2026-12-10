import { Link } from 'react-router-dom';
import { useSettings } from '../../lib/settings';

// For admins: the setup checklist is offered on Home until an admin finishes it (0140).
export function SetupReminder() {
  const { settings } = useSettings();
  if (!settings || settings.setup_finished_at) return null;
  return (
    <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">
      Getting started?{' '}
      <Link to="/setup" className="font-semibold underline">
        Finish setting up the shop
      </Link>
      : shop details, tax, categories, staff, drawers and products.
    </p>
  );
}
