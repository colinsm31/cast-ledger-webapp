import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { errorMessage } from '../../lib/errors';
import { fetchSettings, parseSettingsForm, QB_ACCOUNT_FIELDS, QB_ACCOUNT_MAX, settingsToForm } from '../../lib/settings';
import type { SettingsForm } from '../../lib/settings';
import { useAuth } from '../../auth/AuthContext';
import { Spinner } from '../../components/Spinner';
import { LoadError } from '../../components/LoadError';
import { useBack } from '../../app/BackContext';
import { ReadyTemplateFields } from './ReadyTemplateFields';
import { DrawersSettings } from './DrawersSettings';
import { StoresSettings } from './StoresSettings';

const inputClass =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

export function SettingsPage() {
  useBack('/');
  const { refreshRole } = useAuth();
  // Null until loaded; the form is never shown over values that failed to load.
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setForm(settingsToForm(await fetchSettings()));
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // A link to one section (e.g. /settings#taxes from the setup checklist)
  // scrolls to it once the form is showing.
  const { hash } = useLocation();
  const loaded = form !== null;
  useEffect(() => {
    if (loaded && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [loaded, hash]);

  function update(changes: Partial<SettingsForm>) {
    setForm((current) => (current ? { ...current, ...changes } : current));
    setSaved(false);
  }

  async function save() {
    if (!form) return;
    setSaved(false);
    const parsed = parseSettingsForm(form);
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }
    setSaving(true);
    setError(null);
    const { data, error: err } = await supabase
      .from('settings')
      .update({ ...parsed.settings, updated_at: new Date().toISOString() })
      .eq('id', true)
      .select('id');
    setSaving(false);
    if (err) {
      setError(errorMessage(err));
    } else if (!data || data.length === 0) {
      // The database saved nothing: this account is no longer an admin (#33).
      setError('Settings weren\'t saved: only admins can change settings.');
      await refreshRole();
    } else {
      setSaved(true);
    }
  }

  if (loadError) {
    return (
      <div className="max-w-xl space-y-6">
        <h1 className="text-xl font-bold text-slate-900">Settings</h1>
        <LoadError message={loadError} onRetry={() => void load()} />
      </div>
    );
  }
  if (!form) return <Spinner label="Loading…" />;

  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-xl font-bold text-slate-900">Settings</h1>

      <section id="shop" className="scroll-mt-4 space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700">Shop</h2>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Shop name</span>
          <input value={form.shopName} onChange={(e) => update({ shopName: e.target.value })} className={inputClass} />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Address and phone (one line each)</span>
          <textarea value={form.shopAddress} onChange={(e) => update({ shopAddress: e.target.value })} rows={3} className={inputClass} />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Time zone</span>
          <select value={form.timeZone} onChange={(e) => update({ timeZone: e.target.value })} className={inputClass}>
            {timeZoneOptions(form.timeZone).map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </select>
        </label>
        <p className="text-xs text-slate-400">Business days (cash drawers and the end-of-day close) follow this time zone.</p>
      </section>

      <section id="taxes" className="scroll-mt-4 space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700">Taxes</h2>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Sales tax rate (%)</span>
          <input value={form.taxRate} onChange={(e) => update({ taxRate: e.target.value })} inputMode="decimal" className={inputClass} placeholder="0" />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={form.taxStringing} onChange={(e) => update({ taxStringing: e.target.checked })} />
          Charge tax on stringing services
        </label>
        <p className="text-xs text-slate-400">Products are always taxed at this rate; gift card loads are never taxed.</p>
      </section>

      <section id="stringing" className="scroll-mt-4 space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700">Stringing</h2>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Base labor charge</span>
          <input value={form.stringingLabor} onChange={(e) => update({ stringingLabor: e.target.value })} inputMode="decimal" className={inputClass} placeholder="0.00" />
        </label>
        <p className="text-xs text-slate-400">Added on top of the string price when pricing a string job.</p>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Promise string jobs after (hours)</span>
          <input value={form.turnaroundHours} onChange={(e) => update({ turnaroundHours: e.target.value })} inputMode="numeric" className={inputClass} placeholder="24" />
        </label>
        <p className="text-xs text-slate-400">A new string job is promised this long after drop-off, unless staff pick a time.</p>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700">Demos</h2>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Demo loans last (days)</span>
          <input value={form.demoLoanDays} onChange={(e) => update({ demoLoanDays: e.target.value })} inputMode="numeric" className={inputClass} placeholder="3" />
        </label>
        <p className="text-xs text-slate-400">A lent demo frame is due back this long after it goes out, unless staff pick a time.</p>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700">Inventory</h2>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Default reorder point for new products</span>
          <input value={form.defaultReorder} onChange={(e) => update({ defaultReorder: e.target.value })} inputMode="numeric" className={inputClass} placeholder="(none)" />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={form.blockOversell} onChange={(e) => update({ blockOversell: e.target.checked })} />
          Block selling a product below 0 on hand
        </label>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700">Register</h2>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Held tickets expire after (hours)</span>
          <input value={form.heldTicketHours} onChange={(e) => update({ heldTicketHours: e.target.value })} inputMode="numeric" className={inputClass} placeholder="72" />
        </label>
        <p className="text-xs text-slate-400">A ticket put on hold is thrown away after this long if nobody recalls it.</p>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700">Payments</h2>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={form.acceptChecks} onChange={(e) => update({ acceptChecks: e.target.checked })} />
          Accept checks
        </label>
        <p className="text-xs text-slate-400">
          Offers Check at payment, with its check number. Sales already paid by check can still be refunded by check
          when this is off.
        </p>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={form.cashNeedsDrawer} onChange={(e) => update({ cashNeedsDrawer: e.target.checked })} />
          Cash needs an open drawer
        </label>
        <p className="text-xs text-slate-400">
          Cash can only be taken or given back while the register&apos;s drawer is open, so every drawer&apos;s count
          can be checked against what it should hold. Card, check, gift card and store credit work either way.
        </p>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700">Discounts</h2>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Staff discount limit (%)</span>
          <input value={form.staffDiscountCap} onChange={(e) => update({ staffDiscountCap: e.target.value })} inputMode="decimal" className={inputClass} placeholder="20" />
        </label>
        <p className="text-xs text-slate-400">
          How far below catalog price staff can sell an item, counting price changes and discounts together. Going
          further needs an admin to approve it at the register. Admins have no limit.
        </p>
      </section>

      <section id="receipts" className="scroll-mt-4 space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700">Receipts</h2>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Return policy</span>
          <textarea value={form.returnPolicy} onChange={(e) => update({ returnPolicy: e.target.value })} rows={3} className={inputClass} />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Footer</span>
          <input value={form.receiptFooter} onChange={(e) => update({ receiptFooter: e.target.value })} className={inputClass} placeholder="Thanks for playing!" />
        </label>
        <p className="text-xs text-slate-400">Printed on every receipt with the shop&apos;s name and address. Leave a line empty to leave it off.</p>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700">Customer job links</h2>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Shop web address</span>
          <input
            value={form.statusLinkBaseUrl}
            onChange={(e) => update({ statusLinkBaseUrl: e.target.value })}
            inputMode="url"
            className={inputClass}
            placeholder="(links off)"
          />
        </label>
        {!form.statusLinkBaseUrl.trim() && (
          <button
            type="button"
            onClick={() => update({ statusLinkBaseUrl: window.location.origin })}
            className="text-xs font-medium text-blue-600 hover:underline"
          >
            Use this site ({window.location.origin})
          </button>
        )}
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Links work for (days after pickup)</span>
          <input value={form.statusLinkDays} onChange={(e) => update({ statusLinkDays: e.target.value })} inputMode="numeric" className={inputClass} placeholder="30" />
        </label>
        <p className="text-xs text-slate-400">
          The ready message's {'{status_link}'} opens a page where the customer sees their job, setup and balance, without
          signing in. Leave the address empty to turn links off.
        </p>
      </section>

      <ReadyTemplateFields
        subject={form.readyEmailSubject}
        emailBody={form.readyEmailBody}
        smsBody={form.readySmsBody}
        shopName={form.shopName}
        linksOn={form.statusLinkBaseUrl.trim() !== ''}
        onChange={update}
      />

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700">Reports</h2>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={form.weekStartsMonday} onChange={(e) => update({ weekStartsMonday: e.target.checked })} />
          Week starts on Monday (otherwise Sunday)
        </label>
        <p className="text-xs text-slate-400">Affects the “Week to date” period on the sales report.</p>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700">QuickBooks accounts</h2>
        <p className="text-xs text-slate-400">
          The account each line of the daily summary export posts to. Use the names in your QuickBooks chart of accounts.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {QB_ACCOUNT_FIELDS.map(({ key, label }) => (
            <label key={key} className="space-y-1">
              <span className="text-xs font-medium text-slate-500">{label}</span>
              <input
                value={form.qbAccounts[key]}
                maxLength={QB_ACCOUNT_MAX}
                onChange={(e) => update({ qbAccounts: { ...form.qbAccounts, [key]: e.target.value } })}
                className={inputClass}
              />
            </label>
          ))}
        </div>
      </section>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {saved && <p className="text-sm text-green-700">Settings saved.</p>}

      <button
        onClick={() => void save()}
        disabled={saving}
        className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
      >
        {saving ? 'Saving…' : 'Save settings'}
      </button>

      <div id="stores" className="scroll-mt-4">
        <StoresSettings />
      </div>

      <div id="drawers" className="scroll-mt-4">
        <DrawersSettings />
      </div>
    </div>
  );
}

/** The time zones this browser knows, with the current choice kept even if it doesn't know it. */
function timeZoneOptions(current: string): string[] {
  const zones = Intl.supportedValuesOf('timeZone');
  return zones.includes(current) ? zones : [current, ...zones];
}
