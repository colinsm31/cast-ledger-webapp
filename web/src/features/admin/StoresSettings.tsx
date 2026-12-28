import { useCallback, useEffect, useState } from 'react';
import { useStore } from '../../app/StoreContext';
import { useDialog } from '../../components/Dialog';
import { LoadError } from '../../components/LoadError';
import { errorMessage } from '../../lib/errors';
import {
  fetchLocations,
  parseStoreForm,
  saveStore,
  setStoreActive,
  STORE_ADDRESS_MAX,
  STORE_NAME_MAX,
  storeToForm,
  type Location,
  type StoreForm,
} from '../../lib/locations';

const inputClass =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

/** Which store's details are open: one of them, a new one, or none. */
type Editing = { id: string | null } | null;

// The shop's stores (admins, 0165): add one, change its details, or close it
// once nothing is left there. Each saves on its own, apart from the settings form.
export function StoresSettings() {
  const { reloadStores } = useStore();
  const { confirm } = useDialog();
  const [locations, setLocations] = useState<Location[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [form, setForm] = useState<StoreForm>(storeToForm(null));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setLocations(await fetchLocations());
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function open(location: Location | null) {
    setEditing({ id: location?.id ?? null });
    setForm(storeToForm(location));
    setError(null);
  }

  /** Runs a write, then reads the stores again here and for the whole app. */
  async function run(write: () => Promise<void>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await write();
      await Promise.all([load(), reloadStores()]);
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!editing) return;
    const parsed = parseStoreForm(form);
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }
    if (await run(() => saveStore(editing.id, parsed.row))) setEditing(null);
  }

  async function setActive(location: Location, active: boolean) {
    const ok = await confirm(
      active
        ? {
            title: `Open ${location.name} again?`,
            message: 'Registers can choose it again, and its stock, sales and drawers count there.',
            confirmLabel: `Open ${location.name}`,
          }
        : {
            title: `Close ${location.name}?`,
            message:
              'It closes only once nothing is left there: stock, frames, demos out, open drawers, an open count, ' +
              'transfers, string jobs, open orders, held tickets and days not closed in End of Day. ' +
              'Its records stay, and you can still choose it in Reports.',
            confirmLabel: `Close ${location.name}`,
            tone: 'danger',
          },
    );
    if (ok) await run(() => setStoreActive(location.id, active));
  }

  const activeCount = locations?.filter((location) => location.is_active).length ?? 0;

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-700">Stores</h2>
      <p className="text-xs text-slate-400">
        With more than one store in use, each register says which store it&apos;s in, and stock, sales, drawers and
        reports are kept by store. A blank address or tax rate uses the shop&apos;s.
      </p>
      {loadError && <LoadError message={loadError} onRetry={() => void load()} />}
      <ul className="divide-y divide-slate-100">
        {locations?.map((location) => (
          <li key={location.id} className="space-y-2 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-slate-800">
                <span className="font-medium">{location.name}</span>
                {!location.is_active && <span className="ml-2 text-xs text-slate-500">(closed)</span>}
                <span className="ml-2 text-xs text-slate-500">
                  {location.tax_rate == null ? 'shop tax rate' : `${location.tax_rate}% tax`}
                </span>
              </span>
              <span className="flex gap-2">
                <button
                  onClick={() => open(location)}
                  disabled={busy}
                  className="rounded-lg border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50 disabled:opacity-50"
                >
                  Edit
                </button>
                {(location.is_active ? activeCount > 1 : true) && (
                  <button
                    onClick={() => void setActive(location, !location.is_active)}
                    disabled={busy}
                    className="rounded-lg border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50 disabled:opacity-50"
                  >
                    {location.is_active ? 'Close' : 'Open again'}
                  </button>
                )}
              </span>
            </div>
            {editing?.id === location.id && (
              <StoreFields form={form} onChange={setForm} busy={busy} onSave={() => void save()} onCancel={() => setEditing(null)} />
            )}
          </li>
        ))}
      </ul>
      {editing?.id === null ? (
        <StoreFields form={form} onChange={setForm} busy={busy} onSave={() => void save()} onCancel={() => setEditing(null)} />
      ) : (
        <button
          onClick={() => open(null)}
          disabled={busy}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-50"
        >
          + Add a store
        </button>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </section>
  );
}

interface StoreFieldsProps {
  form: StoreForm;
  onChange: (form: StoreForm) => void;
  busy: boolean;
  onSave: () => void;
  onCancel: () => void;
}

function StoreFields({ form, onChange, busy, onSave, onCancel }: StoreFieldsProps) {
  const update = (changes: Partial<StoreForm>) => onChange({ ...form, ...changes });
  return (
    <div className="space-y-2 rounded-lg bg-slate-50 p-3">
      <label className="block space-y-1">
        <span className="text-xs font-medium text-slate-500">Store name</span>
        <input
          value={form.name}
          maxLength={STORE_NAME_MAX}
          onChange={(e) => update({ name: e.target.value })}
          className={inputClass}
        />
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-slate-500">Address and phone (one line each; blank: the shop&apos;s)</span>
        <textarea
          value={form.address}
          maxLength={STORE_ADDRESS_MAX}
          rows={3}
          onChange={(e) => update({ address: e.target.value })}
          className={inputClass}
        />
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-slate-500">Sales tax rate (%; blank: the shop&apos;s)</span>
        <input
          value={form.taxRate}
          inputMode="decimal"
          onChange={(e) => update({ taxRate: e.target.value })}
          className={inputClass}
        />
      </label>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={form.usesShopReorderPoints}
          onChange={(e) => update({ usesShopReorderPoints: e.target.checked })}
        />
        Use products&apos; own reorder points here when the store has none of its own
      </label>
      <div className="flex gap-2">
        <button
          onClick={onSave}
          disabled={busy}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? 'Saving…' : 'Save store'}
        </button>
        <button
          onClick={onCancel}
          disabled={busy}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm hover:bg-slate-50 disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
