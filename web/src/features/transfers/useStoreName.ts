import { useCallback, useEffect, useState } from 'react';
import { fetchLocations, type Location } from '../../lib/locations';

/**
 * Any store's name, closed ones included (a transfer outlives the store it
 * came from). Until the list loads, a store reads as "another store".
 */
export function useStoreName(): (locationId: string) => string {
  const [locations, setLocations] = useState<Location[]>([]);

  useEffect(() => {
    let active = true;
    fetchLocations()
      .then((loaded) => {
        if (active) setLocations(loaded);
      })
      .catch(() => {
        // Names only: "another store" stands in.
      });
    return () => {
      active = false;
    };
  }, []);

  return useCallback(
    (locationId: string) => locations.find((location) => location.id === locationId)?.name ?? 'another store',
    [locations],
  );
}
