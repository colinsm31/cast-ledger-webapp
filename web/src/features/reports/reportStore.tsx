import { createContext, useContext } from 'react';
import { useStore } from '../../app/StoreContext';
import type { Location } from '../../lib/locations';

// Which store the reports are for (0164): one store, or every store together
// (null). The page holds the choice; per-store reports read it here. Closed
// stores are offered too: their records stay.

/** The value of the "All stores together" choice. */
export const ALL_STORES = 'all';

// eslint-disable-next-line react-refresh/only-export-components
export const ReportStoreContext = createContext<string | null>(null);

/**
 * The store argument for a per-store report function: the chosen store, or
 * nothing for every store together (and while the shop has one store).
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useReportStoreArgs(): { p_location_id?: string } {
  const locationId = useContext(ReportStoreContext);
  return locationId ? { p_location_id: locationId } : {};
}

/** Whether the shop has, or had, more than one store, so a report says which it's for. */
// eslint-disable-next-line react-refresh/only-export-components
export function useReportsNameStores(): boolean {
  return useStore().allStores.length > 1;
}

/** Whether the reports cover every store together while there are several. */
// eslint-disable-next-line react-refresh/only-export-components
export function useAllStoresReport(): boolean {
  const severalStores = useReportsNameStores();
  const locationId = useContext(ReportStoreContext);
  return severalStores && locationId === null;
}

/** The one store the reports are for, or null for every store (or the only one). */
// eslint-disable-next-line react-refresh/only-export-components
export function useReportStore(): Location | null {
  const { allStores } = useStore();
  const locationId = useContext(ReportStoreContext);
  return allStores.length > 1 ? allStores.find((store) => store.id === locationId) ?? null : null;
}

/** Names a report's file with the store it's for, so two stores' files can't be mixed up. */
// eslint-disable-next-line react-refresh/only-export-components
export function useReportFileName(): (name: string) => string {
  const store = useReportStore();
  const allStoresTogether = useAllStoresReport();
  const suffix = store?.name ?? (allStoresTogether ? 'all stores' : '');
  return (name) => (suffix ? `${name} ${suffix}` : name);
}

interface ReportStorePickerProps {
  value: string | null;
  onChange: (locationId: string | null) => void;
}

/** "For" one store or all stores together; hidden while the shop has only ever had one. */
export function ReportStorePicker({ value, onChange }: ReportStorePickerProps) {
  const { allStores } = useStore();
  if (!useReportsNameStores()) return null;
  return (
    <label className="flex items-center gap-2 text-sm text-slate-600">
      For
      <select
        aria-label="Store"
        value={value ?? ALL_STORES}
        onChange={(e) => onChange(e.target.value === ALL_STORES ? null : e.target.value)}
        className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
      >
        {allStores.map((store) => (
          <option key={store.id} value={store.id}>
            {store.is_active ? store.name : `${store.name} (closed)`}
          </option>
        ))}
        <option value={ALL_STORES}>All stores together</option>
      </select>
    </label>
  );
}
