import { useConfirmLeave } from './BackContext';
import { useStore } from './StoreContext';
import { useDialog } from '../components/Dialog';

// The store this device is in, in a strip under the top bar, with a way to
// switch. Hidden while the shop has one store.
export function StoreSwitcher({ hasTicket }: { hasTicket: boolean }) {
  const { store, stores, hasSeveral, switchStore } = useStore();
  const { confirm } = useDialog();
  const confirmLeave = useConfirmLeave();
  if (!hasSeveral || !store) return null;

  async function choose(locationId: string) {
    const name = stores.find((option) => option.id === locationId)?.name ?? 'the other store';
    if (!(await confirmLeave())) return;
    const ok = await confirm({
      title: `Switch this device to ${name}?`,
      message:
        `Sales, stock and cash on this device will count at ${name}, and its cash drawer is chosen again.` +
        (hasTicket ? ` The ticket in progress comes along and is checked against ${name}'s stock and tax.` : ''),
      confirmLabel: `Switch to ${name}`,
    });
    if (ok) switchStore(locationId);
  }

  return (
    <div className="border-b border-slate-200 bg-white">
      <label className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-1.5 text-sm text-slate-600">
        This device&apos;s store
        <select
          value={store.id}
          onChange={(event) => void choose(event.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-sm font-medium text-slate-700"
        >
          {stores.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
