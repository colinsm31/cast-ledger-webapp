import { useState } from 'react';
import { useCustomerMatches } from '../lib/customerSearch';
import type { Customer } from '../types/domain';
import { customerNameLastFirst } from '../types/domain';

// Type a name, email or phone and pick a customer from the matches. Used
// where a screen needs one customer chosen (a group's contact, a member).
export function CustomerSearchPicker({
  label,
  actionLabel,
  onPick,
  excludeIds = [],
}: {
  label: string;
  actionLabel: string;
  onPick: (customer: Customer) => void | Promise<void>;
  excludeIds?: string[];
}) {
  const [query, setQuery] = useState('');
  const [picking, setPicking] = useState(false);
  const { matches, searching } = useCustomerMatches(query);
  const shown = matches.filter((match) => !excludeIds.includes(match.id));

  return (
    <div className="space-y-1">
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Name, email or phone"
        aria-label={label}
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
      />
      {query.trim() && !searching && shown.length === 0 && <p className="text-xs text-slate-500">No matches.</p>}
      {shown.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {shown.map((customer) => (
            <li key={customer.id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm">
              <span className="text-slate-800">{customerNameLastFirst(customer)}</span>
              <button
                type="button"
                disabled={picking}
                onClick={async () => {
                  if (picking) return;
                  setPicking(true);
                  try {
                    await onPick(customer);
                    setQuery('');
                  } finally {
                    setPicking(false);
                  }
                }}
                className="text-sm font-medium text-blue-600 hover:underline disabled:opacity-50"
              >
                {actionLabel}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
