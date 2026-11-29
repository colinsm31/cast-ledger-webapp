import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useBack, useConfirmLeave, useGuardedLink, useUnsavedChanges } from '../../app/BackContext';
import { LoadError } from '../../components/LoadError';
import { Spinner } from '../../components/Spinner';
import { errorMessage } from '../../lib/errors';
import { supabase } from '../../lib/supabase';
import { fetchAllPages } from '../../lib/paging';
import {
  emptyVendorDraft,
  fetchVendor,
  vendorDraftProblem,
  vendorPayload,
  vendorSaveError,
  vendorToDraft,
  VendorLimits,
  type VendorDraft,
} from '../../lib/vendors';

const inputClass =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500';

const VENDORS_TAB = '/purchasing?tab=vendors';

interface VendorProduct {
  id: string;
  brand: string | null;
  name: string;
  vendor_sku: string | null;
  is_active: boolean;
}

// One vendor (admins): add a new one, or edit one and see the products it's
// the default vendor for.
export function VendorPage() {
  const { vendorId } = useParams<{ vendorId: string }>();
  const isNew = !vendorId;
  const navigate = useNavigate();
  useBack(VENDORS_TAB);

  const [draft, setDraft] = useState<VendorDraft>(emptyVendorDraft);
  const [products, setProducts] = useState<VendorProduct[]>([]);
  const [loading, setLoading] = useState(!isNew);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  useUnsavedChanges(dirty);
  const confirmLeave = useConfirmLeave();
  const guardedLink = useGuardedLink();

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoadError(null);
    try {
      // Every product from this vendor, page by page past PostgREST's 1000 rows.
      const [vendor, vendorProducts] = await Promise.all([
        fetchVendor(vendorId),
        fetchAllPages<VendorProduct>((from, to) =>
          supabase
            .from('products')
            .select('id, brand, name, vendor_sku, is_active')
            .eq('vendor_id', vendorId)
            .order('brand')
            .order('name')
            .order('id')
            .range(from, to),
        ),
      ]);
      setDraft(vendorToDraft(vendor));
      setProducts(vendorProducts);
      setDirty(false);
    } catch (err) {
      setLoadError(errorMessage(err));
    }
    setLoading(false);
  }, [vendorId]);

  useEffect(() => {
    void load();
  }, [load]);

  function update<K extends keyof VendorDraft>(key: K, value: VendorDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setSaved(false);
    setDirty(true);
  }

  async function handleSave() {
    const problem = vendorDraftProblem(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    const payload = vendorPayload(draft);
    if (vendorId) {
      const { data, error: err } = await supabase.from('vendors').update(payload).eq('id', vendorId).select('id');
      setSaving(false);
      if (err) setError(vendorSaveError(err));
      // Row-level security turns a refused update into "no rows" rather than an error.
      else if (!data || data.length === 0) setError(vendorSaveError({ code: '42501' }));
      else {
        setSaved(true);
        setDirty(false);
      }
      return;
    }
    const { data, error: err } = await supabase.from('vendors').insert(payload).select('id').single();
    setSaving(false);
    if (err) {
      setError(vendorSaveError(err));
      return;
    }
    setDirty(false);
    navigate(`/vendors/${data.id}`, { replace: true });
  }

  if (loading) return <Spinner label="Loading…" />;
  if (loadError) return <LoadError message={loadError} onRetry={() => void load()} />;

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-xl font-bold text-slate-900">{isNew ? 'New vendor' : draft.name || 'Vendor'}</h1>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <TextField label="Vendor name *" value={draft.name} max={VendorLimits.name} onChange={(v) => update('name', v)} />
        <div className="flex flex-col gap-3 sm:flex-row">
          <TextField label="Contact" value={draft.contactName} max={VendorLimits.contactName} onChange={(v) => update('contactName', v)} />
          <TextField label="Phone" value={draft.phone} max={VendorLimits.phone} onChange={(v) => update('phone', v)} />
        </div>
        <TextField label="Email (purchase orders are sent here)" value={draft.email} max={254} onChange={(v) => update('email', v)} />
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Address</span>
          <textarea
            value={draft.address}
            maxLength={VendorLimits.address}
            rows={2}
            onChange={(e) => update('address', e.target.value)}
            className={inputClass}
          />
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <TextField
            label="Our account number"
            value={draft.accountNumber}
            max={VendorLimits.accountNumber}
            onChange={(v) => update('accountNumber', v)}
          />
          <TextField
            label="Terms"
            placeholder="e.g. Net 30"
            value={draft.terms}
            max={VendorLimits.terms}
            onChange={(v) => update('terms', v)}
          />
        </div>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Notes</span>
          <textarea
            value={draft.notes}
            maxLength={VendorLimits.notes}
            rows={3}
            onChange={(e) => update('notes', e.target.value)}
            className={inputClass}
          />
        </label>
        {!isNew && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={draft.isActive} onChange={(e) => update('isActive', e.target.checked)} />
            Active (an inactive vendor stays on old orders but isn&apos;t offered for new ones)
          </label>
        )}
      </section>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {saved && <p className="text-sm text-green-700">Saved.</p>}

      <div className="flex gap-2">
        <button
          onClick={() => void handleSave()}
          disabled={saving}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {saving ? 'Saving…' : isNew ? 'Add vendor' : 'Save changes'}
        </button>
        <button
          onClick={async () => {
            if (await confirmLeave()) navigate(VENDORS_TAB);
          }}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
        >
          {isNew ? 'Cancel' : 'Done'}
        </button>
      </div>

      {!isNew && (
        <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-700">Products ordered from this vendor</h2>
          {products.length === 0 ? (
            <p className="text-sm text-slate-500">None yet. Pick this vendor on a product&apos;s edit page.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {products.map((product) => (
                <li key={product.id} className="flex justify-between gap-3 py-2 text-sm">
                  <Link
                    to={`/products/${product.id}`}
                    onClick={guardedLink(`/products/${product.id}`)}
                    className="text-blue-700 hover:underline"
                  >
                    {[product.brand, product.name].filter(Boolean).join(' ')}
                    {!product.is_active && <span className="text-slate-400"> (inactive)</span>}
                  </Link>
                  <span className="font-mono text-slate-500">{product.vendor_sku ?? ''}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

// MARK: - Private Helpers

function TextField({
  label,
  value,
  max,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  max: number;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block flex-1 space-y-1">
      <span className="text-xs font-medium text-slate-500">{label}</span>
      <input
        value={value}
        maxLength={max}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={inputClass}
      />
    </label>
  );
}
