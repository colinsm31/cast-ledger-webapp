import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { errorMessage } from '../../lib/errors';
import { fetchAllRowsResult } from '../../lib/paging';
import { parseProfileForm, preferredSetupText, profileToForm, type ProfileCustomer, type ProfileForm } from '../../lib/playerProfile';
import { stringSummary } from '../stringjobs/stringSummary';
import { toCatalogStrings, type CatalogString, type StringProductRaw } from '../stringjobs/stringJobForm';
import { PickOrAdd } from '../lookups/PickOrAdd';

const inputClass =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

function stringLabel(string: CatalogString): string {
  const specs = Object.values(string.attributes).filter(Boolean).join(' ');
  return [string.brand, string.name, specs].filter(Boolean).join(' ');
}

// The player profile on the customer page (0136): preferred setup, level and
// notes, shown in one line and edited in place. Groups (team, club, coach)
// are shown beside it by CustomerGroupsPanel.
export function PlayerProfilePanel({
  customerId,
  customer,
  onSaved,
}: {
  customerId: string;
  customer: ProfileCustomer;
  onSaved: () => void | Promise<void>;
}) {
  const [form, setForm] = useState<ProfileForm | null>(null);
  // Null until the strings load; loaded once, when editing starts (review #8).
  const [strings, setStrings] = useState<CatalogString[] | null>(null);
  const [stringsError, setStringsError] = useState<string | null>(null);
  const [stringsAttempt, setStringsAttempt] = useState(0);
  const editing = form != null;
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const setup = preferredSetupText(customer, stringSummary);

  const stringsLoaded = strings != null;
  useEffect(() => {
    if (!editing || stringsLoaded) return;
    let active = true;
    setStringsError(null);
    void fetchAllRowsResult<StringProductRaw>('products', 'id, brand, name, attributes, sell_price, is_active, categories(name)', ['brand', 'id']).then(
      ({ data, error: err }) => {
        if (!active) return;
        if (err) setStringsError(errorMessage(err));
        else
          setStrings(
            toCatalogStrings(((data ?? []) as (StringProductRaw & { is_active: boolean })[]).filter((p) => p.is_active)),
          );
      },
    );
    return () => {
      active = false;
    };
  }, [editing, stringsLoaded, stringsAttempt]);

  function change(changes: Partial<ProfileForm>) {
    setForm((current) => (current ? { ...current, ...changes } : current));
  }

  async function save() {
    if (!form) return;
    const parsed = parseProfileForm(form);
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }
    setSaving(true);
    setError(null);
    const { error: err } = await supabase.from('customers').update(parsed.update).eq('id', customerId);
    setSaving(false);
    if (err) {
      setError(errorMessage(err));
      return;
    }
    setForm(null);
    await onSaved();
  }

  // A string chosen before it was made inactive still shows as chosen.
  const options = (selected: string) => {
    if (!selected) return [];
    if (!strings) return [{ id: selected, label: 'Loading strings…' }];
    return strings.some((s) => s.id === selected) ? [] : [{ id: selected, label: '(current string, no longer active)' }];
  };

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-700">Player profile</h2>
        {!form && (
          <button type="button" onClick={() => setForm(profileToForm(customer))} className="text-sm font-medium text-blue-600 hover:underline">
            Edit
          </button>
        )}
      </div>

      {!form && (
        <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-slate-500">Preferred setup</dt>
            <dd className="text-slate-800">{setup ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Level</dt>
            <dd className="text-slate-800">{customer.play_level ?? '—'}</dd>
          </div>
          {customer.player_notes && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-slate-500">Notes</dt>
              <dd className="whitespace-pre-line text-slate-800">{customer.player_notes}</dd>
            </div>
          )}
        </dl>
      )}

      {form && (
        <div className="space-y-3">
          {(['main', 'cross'] as const).map((side) => {
            const productKey = side === 'main' ? 'mainProductId' : 'crossProductId';
            const tensionKey = side === 'main' ? 'mainTension' : 'crossTension';
            const label = side === 'main' ? 'Mains' : 'Crosses';
            return (
              <div key={side} className="grid grid-cols-[1fr_6rem] gap-2">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-500">{label} string</span>
                  <select value={form[productKey]} onChange={(e) => change({ [productKey]: e.target.value })} className={inputClass}>
                    <option value="">{side === 'cross' ? '(same as mains)' : '(none)'}</option>
                    {options(form[productKey]).map((o) => (
                      <option key={o.id} value={o.id}>{o.label}</option>
                    ))}
                    {(strings ?? []).map((s) => (
                      <option key={s.id} value={s.id}>{stringLabel(s)}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-500">Tension</span>
                  <input value={form[tensionKey]} onChange={(e) => change({ [tensionKey]: e.target.value })} inputMode="decimal" placeholder="lbs" aria-label={`${label} tension`} className={inputClass} />
                </label>
              </div>
            );
          })}
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-500">Level</span>
            <PickOrAdd kind="play_level" value={form.playLevel} onChange={(playLevel) => change({ playLevel })} placeholder="(none)" />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-500">Notes for the stringer</span>
            <textarea value={form.playerNotes} onChange={(e) => change({ playerNotes: e.target.value })} rows={2} className={inputClass} />
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={() => void save()} disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Saving…' : 'Save profile'}
            </button>
            <button type="button" onClick={() => { setForm(null); setError(null); }} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
          </div>
        </div>
      )}
      {form && stringsError && (
        <p className="text-sm text-red-600">
          Couldn't load the strings: {stringsError}{' '}
          <button type="button" onClick={() => setStringsAttempt((n) => n + 1)} className="font-medium underline">
            Try again
          </button>
        </p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </section>
  );
}
