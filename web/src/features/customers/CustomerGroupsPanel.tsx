import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage } from '../../lib/errors';
import { fetchCustomerGroups, groupKindLabel, groupPricingText, type CustomerGroup } from '../../lib/customerGroups';
import { useAuth } from '../../auth/AuthContext';

// The customer's coach, team and club groups (0137) on their page: the team
// or club they play for, their coach, and the prices each gives them. Admins
// manage members from the group's own page.
export function CustomerGroupsPanel({ customerId }: { customerId: string }) {
  const { isAdmin } = useAuth();
  const [groups, setGroups] = useState<CustomerGroup[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setGroups(await fetchCustomerGroups(customerId));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [customerId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <p className="text-sm text-red-600">
        Couldn't load the customer's groups: {error}{' '}
        <button type="button" onClick={() => void load()} className="font-medium underline">
          Try again
        </button>
      </p>
    );
  }
  if (!groups) return null;
  if (groups.length === 0 && !isAdmin) return null;

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-700">Coach, team and club</h2>
        {isAdmin && (
          <Link to="/groups" className="text-sm font-medium text-blue-600 hover:underline">Manage groups</Link>
        )}
      </div>
      {groups.length === 0 ? (
        <p className="text-sm text-slate-500">Not in any group.</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {groups.map((group) => (
            <li key={group.id} className={group.is_active ? '' : 'text-slate-400'}>
              <span className="text-xs font-medium text-slate-500">{groupKindLabel(group.kind)}: </span>
              {isAdmin ? (
                <Link to={`/groups/${group.id}`} className="font-medium text-slate-800 hover:underline">{group.name}</Link>
              ) : (
                <span className="font-medium text-slate-800">{group.name}</span>
              )}
              {group.kind !== 'coach' && group.contact && (
                <span className="text-slate-500"> · contact {group.contact.first_name} {group.contact.last_name}</span>
              )}
              <span className="text-slate-500"> · {group.is_active ? groupPricingText(group) : 'inactive'}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
