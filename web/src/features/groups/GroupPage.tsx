import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { errorMessage } from '../../lib/errors';
import {
  EMPTY_GROUP_FORM,
  GROUP_KINDS,
  GROUP_SELECT,
  groupSaveError,
  groupToForm,
  parseGroupForm,
  toGroup,
  type CustomerGroup,
  type GroupForm,
} from '../../lib/customerGroups';
import type { Customer } from '../../types/domain';
import { customerName, customerNameLastFirst } from '../../types/domain';
import { Spinner } from '../../components/Spinner';
import { LoadError } from '../../components/LoadError';
import { CustomerSearchPicker } from '../../components/CustomerSearchPicker';
import { useDialog } from '../../components/Dialog';
import { useBack } from '../../app/BackContext';

const inputClass =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

type Member = Pick<Customer, 'id' | 'first_name' | 'last_name' | 'is_active'>;

// One coach, team or club group (0137), for admins: its name, coach or
// contact, pricing and members. /groups/new makes one.
export function GroupPage() {
  useBack('/groups');
  const { groupId } = useParams();
  const isNew = groupId === 'new';
  const navigate = useNavigate();
  const { confirm } = useDialog();
  const [form, setForm] = useState<GroupForm | null>(isNew ? EMPTY_GROUP_FORM : null);
  const [members, setMembers] = useState<Member[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Whether anything was typed while a save was on its way.
  const editedSinceSave = useRef(false);

  // Members load on their own, so adding or removing one never resets
  // unsaved edits to the group (review #7).
  const loadMembers = useCallback(async (): Promise<string | null> => {
    if (isNew || !groupId) return null;
    const { data, error: err } = await supabase
      .from('customer_group_members')
      .select('customers ( id, first_name, last_name, is_active )')
      .eq('group_id', groupId);
    if (err) return errorMessage(err);
    setMembers(
      ((data ?? []) as unknown as { customers: Member | null }[])
        .map((row) => row.customers)
        .filter((member): member is Member => member !== null)
        .sort((a, b) => customerNameLastFirst(a).localeCompare(customerNameLastFirst(b))),
    );
    return null;
  }, [groupId, isNew]);

  const load = useCallback(async () => {
    if (isNew || !groupId) return;
    setLoadError(null);
    const [groupRes, membersError] = await Promise.all([
      supabase.from('customer_groups').select(GROUP_SELECT).eq('id', groupId).single(),
      loadMembers(),
    ]);
    if (groupRes.error || membersError) {
      setLoadError(groupRes.error ? errorMessage(groupRes.error) : membersError);
      return;
    }
    setForm(groupToForm(toGroup(groupRes.data as unknown as CustomerGroup)));
  }, [groupId, isNew, loadMembers]);

  useEffect(() => {
    void load();
  }, [load]);

  function change(changes: Partial<GroupForm>) {
    setForm((current) => (current ? { ...current, ...changes } : current));
    setNotice(null);
    editedSinceSave.current = true;
  }

  async function save() {
    if (!form) return;
    const parsed = parseGroupForm(form);
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }
    setSaving(true);
    setError(null);
    editedSinceSave.current = false;
    if (isNew) {
      const id = crypto.randomUUID();
      const { error: err } = await supabase.from('customer_groups').insert({ id, ...parsed.group });
      setSaving(false);
      if (err) setError(groupSaveError(err));
      else navigate(`/groups/${id}`, { replace: true });
      return;
    }
    const { data, error: err } = await supabase.from('customer_groups').update(parsed.group).eq('id', groupId).select('id');
    setSaving(false);
    if (err) setError(groupSaveError(err));
    else if (!data || data.length === 0) setError('The group wasn\'t saved: only admins can change groups.');
    else if (editedSinceSave.current) {
      setNotice('Saved, but not what you changed since: save again to keep it.');
    } else {
      setForm((current) => (current ? { ...current, name: parsed.group.name, notes: parsed.group.notes ?? '' } : current));
      setNotice('Saved.');
    }
  }

  async function addMember(customer: Customer) {
    setError(null);
    const { error: err } = await supabase.from('customer_group_members').insert({ group_id: groupId, customer_id: customer.id });
    if (err) setError(groupSaveError(err));
    else setError(await loadMembers());
  }

  async function removeMember(member: Member) {
    const ok = await confirm({
      title: 'Remove from the group?',
      message: `${customerName(member)} stops getting this group's prices. Past sales keep the prices they were rung at.`,
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (!ok) return;
    setError(null);
    const { data, error: err } = await supabase
      .from('customer_group_members')
      .delete()
      .eq('group_id', groupId)
      .eq('customer_id', member.id)
      .select('customer_id');
    if (err) setError(groupSaveError(err));
    else if (!data || data.length === 0) setError(`${customerName(member)} wasn't removed: only admins can change groups.`);
    else setError(await loadMembers());
  }

  if (loadError) return <LoadError message={loadError} onRetry={() => void load()} />;
  if (!form) return <Spinner label="Loading…" />;

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <Link to="/groups" className="text-sm text-blue-600 hover:underline">‹ Groups</Link>
        <h1 className="text-xl font-bold text-slate-900">{isNew ? 'New group' : form.name}</h1>
      </div>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Name</span>
          <input value={form.name} onChange={(e) => change({ name: e.target.value })} className={inputClass} placeholder="Kim Tennis Academy" />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Kind</span>
          <select value={form.kind} onChange={(e) => change({ kind: e.target.value as GroupForm['kind'] })} className={inputClass}>
            {GROUP_KINDS.map((kind) => (
              <option key={kind.value} value={kind.value}>{kind.label}</option>
            ))}
          </select>
        </label>
        <div className="space-y-1">
          <span className="text-xs font-medium text-slate-500">{form.kind === 'coach' ? 'Coach' : 'Contact'} (optional)</span>
          {form.contactCustomerId ? (
            <p className="flex items-center justify-between text-sm text-slate-800">
              {form.contactName}
              <button type="button" onClick={() => change({ contactCustomerId: null, contactName: '' })} className="text-sm text-slate-500 hover:underline">
                Change
              </button>
            </p>
          ) : (
            <CustomerSearchPicker
              label="Find the coach or contact"
              actionLabel="Choose"
              onPick={(customer) => change({ contactCustomerId: customer.id, contactName: customerName(customer) })}
            />
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-500">Percent off products</span>
            <input value={form.discountPercent} onChange={(e) => change({ discountPercent: e.target.value })} inputMode="decimal" className={inputClass} placeholder="0" />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-500">Stringing labour price</span>
            <input value={form.laborPrice} onChange={(e) => change({ laborPrice: e.target.value })} inputMode="decimal" className={inputClass} placeholder="(usual price)" />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={form.isActive} onChange={(e) => change({ isActive: e.target.checked })} />
          Active (members get the group's prices)
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Notes</span>
          <textarea value={form.notes} onChange={(e) => change({ notes: e.target.value })} rows={2} className={inputClass} />
        </label>
        <button type="button" onClick={() => void save()} disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          {saving ? 'Saving…' : isNew ? 'Create group' : 'Save group'}
        </button>
        {notice && <p className="text-sm text-slate-600">{notice}</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </section>

      {!isNew && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-700">Members ({members.length})</h2>
          {members.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {members.map((member) => (
                <li key={member.id} className="flex items-center justify-between py-1.5 text-sm">
                  <Link to={`/customers/${member.id}`} className="text-slate-800 hover:underline">
                    {customerNameLastFirst(member)}
                    {!member.is_active && <span className="ml-2 text-xs text-slate-400">(inactive)</span>}
                  </Link>
                  <button type="button" onClick={() => void removeMember(member)} className="text-sm text-red-600 hover:underline">
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          <CustomerSearchPicker label="Add a member" actionLabel="Add" excludeIds={members.map((m) => m.id)} onPick={addMember} />
        </section>
      )}
    </div>
  );
}
