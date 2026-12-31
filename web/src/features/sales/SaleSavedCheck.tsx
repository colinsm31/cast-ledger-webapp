import { useEffect, useRef, useState } from 'react';
import { mayStillArrive, RESEND_WINDOW_MS, retryDelayMs, sendSale, wasSaleSaved, type SaleAttempt } from '../../lib/saleAttempt';
import { errorMessage } from '../../lib/errors';

/**
 * Shown when Complete sale got no answer: keeps asking until the server says
 * whether the sale was saved. The same ticket can't be saved twice (0167), so
 * it's sent again while the cashier is still at it; a ticket come back to
 * later (`lookOnly`) is only looked up.
 */
export function SaleSavedCheck({
  attempt,
  lookOnly,
  onSaved,
  onRefused,
  onNotSaved,
}: {
  attempt: SaleAttempt;
  lookOnly: boolean;
  onSaved: (saleId: string) => void;
  /** The server refused it, so nothing was saved. */
  onRefused: (error: unknown) => void;
  /** Looked up, and it isn't there (nor still on its way). */
  onNotSaved: () => void;
}) {
  const [trying, setTrying] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const tryNow = useRef<() => void>(() => {});
  const callbacks = useRef({ onSaved, onRefused, onNotSaved });
  callbacks.current = { onSaved, onRefused, onNotSaved };

  useEffect(() => {
    let active = true;
    let busy = false;
    // Answered: the page takes over, and nothing here may ask or report again.
    let settled = false;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function ask() {
      const saleId = attempt.args.p_sale_id;
      if (lookOnly || Date.now() - attempt.startedAt > RESEND_WINDOW_MS) {
        const saved = await wasSaleSaved(saleId);
        if (!active || saved === null || (!saved && mayStillArrive(attempt))) return;
        settled = true;
        if (saved) callbacks.current.onSaved(saleId);
        else callbacks.current.onNotSaved();
        return;
      }
      const answer = await sendSale(attempt, true);
      if (!active) return;
      settled = answer.kind === 'saved' || answer.kind === 'refused';
      setProblem('error' in answer && answer.error && !settled ? errorMessage(answer.error) : null);
      if (answer.kind === 'saved') callbacks.current.onSaved(answer.saleId);
      else if (answer.kind === 'refused') callbacks.current.onRefused(answer.error);
    }

    async function attemptNow() {
      if (busy || settled) return;
      busy = true;
      clearTimeout(timer);
      setTrying(true);
      try {
        await ask();
      } finally {
        busy = false;
        if (active && !settled) {
          setTrying(false);
          timer = setTimeout(() => void attemptNow(), retryDelayMs(tries++));
        }
      }
    }

    tryNow.current = () => void attemptNow();
    // Reopened: look straight away. Otherwise the first send only just failed.
    if (lookOnly) void attemptNow();
    else timer = setTimeout(() => void attemptNow(), retryDelayMs(tries++));
    window.addEventListener('online', tryNow.current);
    const onOnline = tryNow.current;
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener('online', onOnline);
    };
  }, [attempt, lookOnly]);

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-xl font-bold text-slate-900">Checking whether this sale saved</h1>
      <div role="status" className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">The connection dropped before the server answered. Don&apos;t take payment again.</p>
        <p>The register keeps checking, and this ticket can&apos;t be saved twice. Keep this page open if you can.</p>
        <p>{trying ? 'Checking now…' : 'No answer yet. Checking again in a few seconds.'}</p>
        {problem && <p className="font-medium">{problem}</p>}
      </div>
      <button
        onClick={() => tryNow.current()}
        disabled={trying}
        className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
      >
        Check now
      </button>
    </div>
  );
}
