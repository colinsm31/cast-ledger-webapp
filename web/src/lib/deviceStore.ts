// Which store this device is in (0152). Like its cash drawer, a register
// remembers its store, and every database request names it, so stock, sales
// and drawers land at the right one. Staff can pick any store: this says where
// the device is, it isn't a permission.

const STORAGE_KEY = 'acestock.locationId';

/** The request header that tells the server which store this device is in. */
export const LOCATION_HEADER = 'x-acestock-location';

// What this tab shows and sends. Kept apart from localStorage so a switch in
// another tab can't change this tab's requests before its screen follows; it
// also covers browsers that block storage. Undefined until first read.
let currentId: string | null | undefined;

function storedId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** The store this device is in, or null until it's known. */
export function deviceLocationId(): string | null {
  if (currentId === undefined) currentId = storedId();
  return currentId;
}

export function rememberLocation(locationId: string) {
  currentId = locationId;
  try {
    if (storedId() !== locationId) localStorage.setItem(STORAGE_KEY, locationId);
  } catch {
    // Blocked storage just means choosing the store again next time.
  }
}

export function forgetLocation() {
  currentId = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing remembered to forget.
  }
}

/** Calls back with the store another tab on this device switched to. */
export function onLocationSwitchedElsewhere(callback: (locationId: string) => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY && event.newValue && event.newValue !== currentId) callback(event.newValue);
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

/**
 * `fetch` that names this device's store on database requests. Only on
 * /rest/v1/: Edge Functions and sign-in list the headers they accept, and a
 * browser would refuse to send them an extra one.
 */
export function withDeviceLocation(fetchImpl: typeof fetch): typeof fetch {
  return (input, init) => {
    const locationId = deviceLocationId();
    const url = input instanceof Request ? input.url : String(input);
    if (!locationId || !url.includes('/rest/v1/')) return fetchImpl(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    // A sale sent again names the store it was rung at (lib/saleAttempt).
    if (!headers.has(LOCATION_HEADER)) headers.set(LOCATION_HEADER, locationId);
    return fetchImpl(input, { ...init, headers });
  };
}

/**
 * A query narrowed to one store's rows: this device's unless another is named.
 * Until the store is known it's left as it is, meaning every store.
 */
export function atLocation<T>(query: T, locationId: string | null | undefined = deviceLocationId()): T {
  if (!locationId) return query;
  return (query as { eq: (column: string, value: string) => T }).eq('location_id', locationId);
}
