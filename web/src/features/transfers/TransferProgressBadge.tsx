import type { TransferProgress } from '../../lib/transfers';

const TONE: Record<TransferProgress, string> = {
  draft: 'bg-slate-100 text-slate-700',
  'on the way': 'bg-violet-100 text-violet-800',
  'partly received': 'bg-amber-100 text-amber-800',
  received: 'bg-green-100 text-green-800',
  settled: 'bg-orange-100 text-orange-800',
  cancelled: 'bg-red-100 text-red-700',
};

/** Where a transfer stands, as a small colored tag. */
export function TransferProgressBadge({ progress }: { progress: TransferProgress }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${TONE[progress]}`}>{progress}</span>;
}
