import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { InactiveBadge } from '../../components/ActiveStatus';
import { LoadError } from '../../components/LoadError';
import { Spinner } from '../../components/Spinner';
import { errorMessage } from '../../lib/errors';
import { fetchVendors, type Vendor } from '../../lib/vendors';

// The shop's vendors (admins): name, contact and terms, each opening its page.
export function VendorsList() {
  const [vendors, setVendors] = useState<Vendor[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setVendors(await fetchVendors());
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError) return <LoadError message={loadError} onRetry={() => void load()} />;
  if (!vendors) return <Spinner label="Loading vendors…" />;

  const shown = showInactive ? vendors : vendors.filter((vendor) => vendor.is_active);
  const inactiveCount = vendors.length - vendors.filter((vendor) => vendor.is_active).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/vendors/new"
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          + New vendor
        </Link>
        {inactiveCount > 0 && (
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
            Show inactive ({inactiveCount})
          </label>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
          No vendors yet. Add the companies you order from, then pick each product&apos;s vendor on the product.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {shown.map((vendor) => (
            <li key={vendor.id}>
              <Link to={`/vendors/${vendor.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50">
                <span className="font-medium text-slate-900">
                  {vendor.name}
                  {!vendor.is_active && <InactiveBadge />}
                </span>
                <span className="text-right text-sm text-slate-500">
                  {[vendor.contact_name, vendor.email ?? vendor.phone, vendor.terms].filter(Boolean).join(' · ')}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
