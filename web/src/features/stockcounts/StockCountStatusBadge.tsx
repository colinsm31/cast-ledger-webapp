import type { StockCountStatus } from '../../lib/stockCounts';

const TONE: Record<StockCountStatus, string> = {
  open: 'bg-blue-100 text-blue-800',
  posted: 'bg-green-100 text-green-800',
  cancelled: 'bg-red-100 text-red-700',
};

/** A stock count's status as a small colored tag. */
export function StockCountStatusBadge({ status }: { status: StockCountStatus }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${TONE[status]}`}>{status}</span>;
}
