import { createContext, useContext } from 'react';
import { useStore } from '../../app/StoreContext';

// Which store the reports are for (0164): one store, or every store together
// (null). The page holds the choice; per-store reports read it here.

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

/** Whether the reports cover every store together while there are several. */
// eslint-disable-next-line react-refresh/only-export-components
export function useAllStoresReport(): boolean {
  const { hasSeveral } = useStore();
  const locationId = useContext(ReportStoreContext);
  return hasSeveral && locationId === null;
}

interface ReportStorePickerProps {
  value: string | null;
  onChange: (locationId: string | null) => void;
}

/** "For" one store or all stores together; hidden while the shop has one store. */
export function ReportStorePicker({ value, onChange }: ReportStorePickerProps) {
  const { stores, hasSeveral } = useStore();
  if (!hasSeveral) return null;
  return (
    <label className="flex items-center gap-2 text-sm text-slate-600">
      For
      <select
        aria-label="Store"
        value={value ?? ALL_STORES}
        onChange={(e) => onChange(e.target.value === ALL_STORES ? null : e.target.value)}
        className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
      >
        {stores.map((store) => (
          <option key={store.id} value={store.id}>
            {store.name}
          </option>
        ))}
        <option value={ALL_STORES}>All stores together</option>
      </select>
    </label>
  );
}
