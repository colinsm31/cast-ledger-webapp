import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useHasUnsavedChanges } from './BackContext';
import { useDialog } from '../components/Dialog';
import { LoadError } from '../components/LoadError';
import { Spinner } from '../components/Spinner';
import { deviceLocationId, forgetLocation, onLocationSwitchedElsewhere, rememberLocation } from '../lib/deviceStore';
import { forgetDrawer } from '../lib/drawers';
import { errorMessage } from '../lib/errors';
import { activeLocations, chooseDeviceLocation, fetchLocations, type Location } from '../lib/locations';

interface StoreState {
  /** The store this device is in. */
  store: Location | null;
  /** The stores in use. */
  stores: Location[];
  /** Every store, closed ones too, for looking back at what was recorded. */
  allStores: Location[];
  /** More than one store is in use, so screens name them. */
  hasSeveral: boolean;
  /** A record's store, named only when it isn't this device's (and there are several). */
  otherStoreName: (locationId: string | null | undefined) => string | null;
  /** Put this device in another store. Its drawer is there, so it's chosen again. */
  switchStore: (locationId: string) => void;
  /** Read the stores again, after one is added, changed, closed or opened. */
  reloadStores: () => Promise<void>;
}

const StoreContext = createContext<StoreState>({
  store: null,
  stores: [],
  allStores: [],
  hasSeveral: false,
  otherStoreName: () => null,
  switchStore: () => {},
  reloadStores: async () => {},
});

// Knows which store this device is in before any screen loads. With one store
// it's remembered quietly; with several, a new device is asked once.
// Switching remounts every screen, so each reads the new store's figures.
export function StoreProvider({ children }: { children: ReactNode }) {
  const [locations, setLocations] = useState<Location[] | null>(null);
  const [storeId, setStoreId] = useState<string | null>(deviceLocationId);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const loaded = await fetchLocations();
      const chosen = chooseDeviceLocation(loaded, deviceLocationId());
      if (chosen) rememberLocation(chosen.id);
      else forgetLocation();
      setStoreId(chosen?.id ?? null);
      setLocations(loaded);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const switchStore = useCallback((locationId: string) => {
    const moved = locationId !== deviceLocationId();
    rememberLocation(locationId);
    // Drawers are remembered by store: the new store's is chosen again, and a
    // tab staying at the old store keeps its own.
    if (moved) forgetDrawer();
    setStoreId(locationId);
  }, []);

  // Another tab switched this device. The tab that switched has already
  // cleared the new store's drawer. A screen with unsaved edits asks first: staying keeps
  // this tab (and its requests) at its store for now.
  const unsaved = useHasUnsavedChanges();
  const { confirm } = useDialog();
  const latest = useRef({ unsaved, locations, storeId });
  latest.current = { unsaved, locations, storeId };
  useEffect(
    () =>
      onLocationSwitchedElsewhere((locationId) => {
        void (async () => {
          const { unsaved: hasEdits, locations: known, storeId: currentId } = latest.current;
          if (hasEdits) {
            const nameOf = (id: string | null) => known?.find((location) => location.id === id)?.name;
            const newName = nameOf(locationId) ?? 'another store';
            const currentName = nameOf(currentId) ?? 'this store';
            const ok = await confirm({
              title: `This device was switched to ${newName} in another tab`,
              message: `This screen has changes that haven't been saved. Switching this tab too loses them.`,
              confirmLabel: `Switch to ${newName}`,
              cancelLabel: `Stay at ${currentName} for now`,
              tone: 'danger',
            });
            if (!ok) return;
          }
          rememberLocation(locationId);
          setStoreId(locationId);
          // It may be a store that opened since this tab loaded.
          void load();
        })();
      }),
    [load, confirm],
  );

  const value = useMemo<StoreState>(() => {
    const stores = activeLocations(locations ?? []);
    const hasSeveral = stores.length > 1;
    return {
      store: stores.find((location) => location.id === storeId) ?? null,
      stores,
      allStores: locations ?? [],
      hasSeveral,
      otherStoreName: (locationId) =>
        hasSeveral && locationId && locationId !== storeId
          ? (locations ?? []).find((location) => location.id === locationId)?.name ?? null
          : null,
      switchStore,
      reloadStores: load,
    };
  }, [locations, storeId, switchStore, load]);

  if (error && !locations) return <LoadError message={error} onRetry={() => void load()} />;
  if (!locations) return <Spinner label="Loading…" />;
  if (!value.store) return <ChooseStore stores={value.stores} onChoose={switchStore} />;
  return (
    <StoreContext.Provider value={value}>
      <Fragment key={value.store.id}>{children}</Fragment>
    </StoreContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useStore(): StoreState {
  return useContext(StoreContext);
}

function ChooseStore({ stores, onChoose }: { stores: Location[]; onChoose: (locationId: string) => void }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <section className="w-full max-w-md space-y-3 rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="text-lg font-semibold text-slate-900">Which store is this device in?</h1>
        <p className="text-sm text-slate-500">It's remembered here. You can switch later at the top of any screen.</p>
        <div className="flex flex-wrap gap-2">
          {stores.map((store) => (
            <button
              key={store.id}
              onClick={() => onChoose(store.id)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              {store.name}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
