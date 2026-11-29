import type { PoProgress } from '../../lib/purchaseOrders';

const TONE: Record<PoProgress, string> = {
  draft: 'bg-slate-100 text-slate-700',
  sent: 'bg-blue-100 text-blue-800',
  'partly received': 'bg-amber-100 text-amber-800',
  received: 'bg-green-100 text-green-800',
  'closed short': 'bg-slate-200 text-slate-700',
  cancelled: 'bg-red-100 text-red-700',
};

/** How far along a purchase order is, as a small colored tag. */
export function PoProgressBadge({ progress }: { progress: PoProgress }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${TONE[progress]}`}>{progress}</span>
  );
}
