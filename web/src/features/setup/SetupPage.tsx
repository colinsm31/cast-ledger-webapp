import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage } from '../../lib/errors';
import { fetchSettings } from '../../lib/settings';
import {
  SETUP_STEPS,
  fetchShopSetupStatus,
  isStepComplete,
  saveSetupFinished,
  setSetupStep,
  setupProgress,
} from '../../lib/shopSetup';
import type { SetupStepKey, SetupStepStatus } from '../../lib/shopSetup';
import { useLatestRequest } from '../../lib/latestRequest';
import { useAuth } from '../../auth/AuthContext';
import { useBack } from '../../app/BackContext';
import { Spinner } from '../../components/Spinner';
import { LoadError } from '../../components/LoadError';

interface SetupState {
  statuses: SetupStepStatus[];
  finishedAt: string | null;
}

// The guided setup checklist (6E): each step links to where it's done, and
// shows done once the shop's data says so. A step that doesn't apply (no
// sales tax, one person running the shop) can be ticked off by hand.
export function SetupPage() {
  useBack('/');
  const { refreshRole } = useAuth();
  const [state, setState] = useState<SetupState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const startRequest = useLatestRequest();
  const load = useCallback(async () => {
    const isLatest = startRequest();
    setLoadError(null);
    try {
      const [statuses, settings] = await Promise.all([fetchShopSetupStatus(), fetchSettings()]);
      if (isLatest()) setState({ statuses, finishedAt: settings.setup_finished_at });
    } catch (err) {
      if (isLatest()) setLoadError(errorMessage(err));
    }
  }, [startRequest]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(change: () => Promise<boolean>) {
    setSaving(true);
    setError(null);
    try {
      if (!(await change())) {
        setError('Nothing was saved: only admins can change the setup.');
        await refreshRole();
      }
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (loadError) {
    return (
      <div className="max-w-2xl space-y-6">
        <h1 className="text-xl font-bold text-slate-900">Set up the shop</h1>
        <LoadError message={loadError} onRetry={() => void load()} />
      </div>
    );
  }
  if (!state) return <Spinner label="Loading…" />;

  const { complete, total } = setupProgress(state.statuses);
  const statusOf = (key: SetupStepKey) => state.statuses.find((s) => s.step === key);

  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-bold text-slate-900">Set up the shop</h1>
        <p className="text-sm text-slate-500">
          {complete} of {total} steps done. Each step opens the screen where it&apos;s done; come back here to see
          what&apos;s left.
        </p>
      </div>

      <ol className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
        {SETUP_STEPS.map((info, index) => {
          const status = statusOf(info.key);
          const stepComplete = isStepComplete(status);
          return (
            <li key={info.key} className="flex items-start gap-3 p-4" data-testid={`setup-step-${info.key}`}>
              <span
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  stepComplete ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'
                }`}
                aria-hidden
              >
                {stepComplete ? '✓' : index + 1}
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-900">{info.title}</span>
                  <StepBadge status={status} />
                </div>
                <p className="text-sm text-slate-500">{info.description}</p>
                <div className="flex flex-wrap gap-3 pt-1 text-sm">
                  <Link to={info.path} className="font-medium text-blue-600 hover:underline">
                    {info.linkLabel}
                  </Link>
                  {/* Once the shop's data shows a step done, a tick makes no difference. */}
                  {status?.done ? null : status?.checked ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void save(() => setSetupStep(info.key, false))}
                      className="text-slate-500 hover:underline disabled:opacity-50"
                    >
                      Undo
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void save(() => setSetupStep(info.key, true))}
                      className="text-slate-600 hover:underline disabled:opacity-50"
                    >
                      {info.tickLabel}
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {state.finishedAt ? (
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
          <span>Setup finished on {new Date(state.finishedAt).toLocaleDateString()}.</span>
          <button
            type="button"
            disabled={saving}
            onClick={() => void save(() => saveSetupFinished(null))}
            className="font-medium text-blue-600 hover:underline disabled:opacity-50"
          >
            Show it on Home again
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void save(() => saveSetupFinished(new Date().toISOString()))}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {complete === total ? 'Finish setup' : 'Finish setup for now'}
          </button>
          <p className="text-xs text-slate-400">Takes the reminder off Home. This page stays under Settings.</p>
        </div>
      )}
    </div>
  );
}

function StepBadge({ status }: { status: SetupStepStatus | undefined }) {
  if (status?.done) return <span className="rounded bg-green-50 px-1.5 py-0.5 text-xs text-green-700">Done</span>;
  if (status?.checked) return <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">Ticked off</span>;
  return <span className="rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-700">To do</span>;
}
