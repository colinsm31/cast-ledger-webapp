// Tickets this device has rung up, by sale id. The same ticket can be open in
// two tabs; once one tab sells it, the other must let go of it, or its next
// customer would be rung on a sale that's already saved.
const STORAGE_KEY = 'acestock.soldTickets';
/** Enough to cover any tab left open; older ones are dropped. */
const KEPT = 50;

function soldIds(raw: string | null): string[] {
  try {
    const ids: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function storedIds(): string[] {
  try {
    return soldIds(localStorage.getItem(STORAGE_KEY));
  } catch {
    return []; // storage blocked: tabs just can't tell each other
  }
}

export function markTicketSold(saleId: string) {
  try {
    const others = storedIds().filter((id) => id !== saleId);
    localStorage.setItem(STORAGE_KEY, JSON.stringify([saleId, ...others].slice(0, KEPT)));
  } catch {
    // As above.
  }
}

export function isTicketSold(saleId: string): boolean {
  return storedIds().includes(saleId);
}

/** Calls back when another tab sells a ticket. */
export function onTicketSoldElsewhere(callback: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) callback();
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
