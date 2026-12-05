import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { errorMessage } from '../../lib/errors';
import { GROUP_SELECT, groupKindLabel, groupPricingText, toGroup, type CustomerGroup } from '../../lib/customerGroups';
import { Spinner } from '../../components/Spinner';
import { LoadError } from '../../components/LoadError';
import { useBack } from '../../app/BackContext';

// Coach, team and club groups (0137), for admins: each one's pricing and how
// many members it has.
export function GroupsPage() {
  useBack('/');
  const [groups, setGroups] = useState<(CustomerGroup & { members: number })[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const { data, error: err } = await supabase
      .from('customer_groups')
      .select(`${GROUP_SELECT}, customer_group_members ( count )`)
      .order('name');
    if (err) {
      setError(errorMessage(err));
      return;
    }
    setGroups(
      ((data ?? []) as unknown as (CustomerGroup & { customer_group_members: { count: number }[] })[]).map((row) => ({
        ...toGroup(row),
        members: row.customer_group_members[0]?.count ?? 0,
      })),
    );
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <LoadError message={error} onRetry={() => void load()} />;
  if (!groups) return <Spinner label="Loading…" />;

  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900">Groups</h1>
        <Link to="/groups/new" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          New group
        </Link>
      </div>
      <p className="text-sm text-slate-500">
        Coaches, teams and clubs. Members get the group's prices automatically when they're picked at the register.
      </p>
      {groups.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">No groups yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {groups.map((group) => (
            <li key={group.id}>
              <Link to={`/groups/${group.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">
                    {group.name}
                    {!group.is_active && <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-600">Inactive</span>}
                  </p>
                  <p className="text-xs text-slate-500">
                    {groupKindLabel(group.kind)} · {groupPricingText(group)}
                  </p>
                </div>
                <span className="text-sm text-slate-500">{group.members} {group.members === 1 ? 'member' : 'members'}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
