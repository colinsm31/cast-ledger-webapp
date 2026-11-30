import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDate } from '../../lib/dates';
import { countLabel, fetchLastCount, type LastCount } from '../../lib/stockCounts';

// "Last counted SC-1001 on Nov 28: 4 (expected 5)" on a product's page, from
// the latest posted stock count that counted it (0132). Says nothing when it
// hasn't been counted, or when the lookup fails (it's only a hint).
export function LastCounted({ productId }: { productId: string }) {
  const [last, setLast] = useState<LastCount | null>(null);

  useEffect(() => {
    let active = true;
    setLast(null);
    fetchLastCount(productId)
      .then((found) => {
        if (active) setLast(found);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [productId]);

  if (!last) return null;
  return (
    <p className="text-xs text-slate-500">
      Last counted in{' '}
      <Link to={`/stock-counts/${last.id}`} className="font-medium text-blue-600 hover:underline">
        {countLabel(last)}
      </Link>{' '}
      on {formatDate(last.posted_at)}
      {last.counted_qty != null && `: ${Number(last.counted_qty)}`}
      {last.expected_qty != null && ` (expected ${Number(last.expected_qty)})`}
    </p>
  );
}
