import { useNavigate } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { atLocation } from '../../lib/deviceStore';
import { errorMessage } from '../../lib/errors';
import type { ProductUnit } from '../../types/domain';
import { UnitRow } from './UnitRow';
import { assignUnitLabels, labelsPath } from './unitLabel';
import { ReceiveUnitsSheet } from './ReceiveUnitsSheet';
import { fetchOpenLoansForUnits, type LoanWithCustomer } from '../demos/demoLoanQueries';
import { LoadError } from '../../components/LoadError';
import { useLatestRequest } from '../../lib/latestRequest';

// MARK: - UnitsSection
//
// The individual physical units under a serialized product (rackets). Lists each
// unit with its personal barcode and status, and opens the receive sheet to add
// more. Only the frames recorded at this store (0153). Replaces the quantity-based stock controls for serialized products.
export function UnitsSection({
  productId,
  productLabel,
  autoReceive = false,
}: {
  productId: string;
  productLabel: string;
  autoReceive?: boolean;
}) {
  const [units, setUnits] = useState<ProductUnit[] | null>(null);
  const startRequest = useLatestRequest();
  // Who has each frame that's out on demo (0071).
  const [loans, setLoans] = useState<Map<string, LoanWithCustomer>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [receiving, setReceiving] = useState(autoReceive);

  const load = useCallback(async () => {
    const isLatest = startRequest();
    const { data, error: err } = await atLocation(supabase.from('product_units').select('*'))
      .eq('product_id', productId)
      .order('created_at', { ascending: true })
      // Frames received together share a time; keep them in a steady order.
      .order('id', { ascending: true });
    if (!isLatest()) return;
    if (err) {
      setError(errorMessage(err));
      return;
    }
    const loaded = (data ?? []) as ProductUnit[];
    // Frames and their loans are shown together, so a frame never appears
    // both available and out on loan.
    let openLoans: Map<string, LoanWithCustomer>;
    try {
      openLoans = await fetchOpenLoansForUnits(loaded.filter((u) => u.status === 'assigned').map((u) => u.id));
    } catch (loanErr) {
      if (isLatest()) setError(`Couldn't load who has the demos: ${errorMessage(loanErr)}`);
      return;
    }
    if (!isLatest()) return;
    setUnits(loaded);
    setLoans(openLoans);
    setError(null);
  }, [productId, startRequest]);

  useEffect(() => {
    void load();
  }, [load]);

  const inStock = units?.filter((u) => u.status === 'in_stock').length ?? 0;
  // Frames still in the shop with nothing to scan: label them in one go (0068).
  const unlabelled = units?.filter((u) => !u.barcode && u.status !== 'sold') ?? [];
  const navigate = useNavigate();
  const [labelling, setLabelling] = useState(false);

  async function labelUnlabelled() {
    const ids = unlabelled.map((u) => u.id);
    setLabelling(true);
    setError(null);
    try {
      await assignUnitLabels(ids);
      navigate(labelsPath(ids));
    } catch (err) {
      setError(errorMessage(err));
      await load();
    } finally {
      setLabelling(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-700">Units</h2>
        <div className="flex items-center gap-3">
          <span className="text-sm">
            <span className="font-semibold">{inStock}</span>{' '}
            <span className="text-slate-400">in stock</span>
          </span>
          <button
            onClick={() => setReceiving(true)}
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Receive rackets
          </button>
        </div>
      </div>

      {unlabelled.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span>
            {unlabelled.length} frame{unlabelled.length === 1 ? ' has' : 's have'} no barcode, so{' '}
            {unlabelled.length === 1 ? 'it can’t' : 'they can’t'} be scanned.
          </span>
          <button
            onClick={() => void labelUnlabelled()}
            disabled={labelling}
            className="rounded-lg border border-amber-600 px-3 py-1 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
          >
            {labelling ? 'Labelling…' : `Print ${unlabelled.length === 1 ? 'a label' : `${unlabelled.length} labels`}`}
          </button>
        </div>
      )}

      {error && <LoadError message={error} onRetry={() => void load()} />}

      {units && units.length === 0 && (
        <p className="text-sm text-slate-500">
          No units yet. Use “Receive rackets” to scan each racket in.
        </p>
      )}

      {units && units.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {units.map((u) => (
            <UnitRow key={u.id} unit={u} loan={loans.get(u.id)} onChanged={load} />
          ))}
        </ul>
      )}

      {receiving && (
        <ReceiveUnitsSheet
          productId={productId}
          productLabel={productLabel}
          onDone={load}
          onClose={() => setReceiving(false)}
        />
      )}
    </section>
  );
}
