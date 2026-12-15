import { useCallback, useEffect, useState } from 'react';
import { LoadError } from '../../components/LoadError';
import { Spinner } from '../../components/Spinner';
import { errorMessage } from '../../lib/errors';
import { useLatestRequest } from '../../lib/latestRequest';
import { fetchImportRows, previewImport, summaryText, type ImportAction, type ImportRowResult, type ImportSummary } from '../../lib/imports';

const ACTION_LABELS: Record<ImportAction, string> = {
  new: 'New',
  update: 'Update',
  skip: 'Already here',
  error: 'Problem',
};
const ACTION_CLASSES: Record<ImportAction, string> = {
  new: 'bg-green-100 text-green-800',
  update: 'bg-blue-100 text-blue-800',
  skip: 'bg-slate-100 text-slate-600',
  error: 'bg-red-100 text-red-700',
};
const FILTERS: readonly (ImportAction | 'all')[] = ['all', 'error', 'new', 'update', 'skip'];
/** Rows shown at once; the rest are a click away. */
const PAGE_ROWS = 200;

interface ImportPreviewProps {
  batchId: string;
  busy: boolean;
  onPost: (errors: number) => void;
  onCancel: () => void;
  onBack: () => void;
}

function rowTitle(row: ImportRowResult): string {
  const data = row.data as Record<string, unknown>;
  const text = (key: string) => (typeof data[key] === 'string' ? (data[key] as string) : '');
  if (row.kind === 'customer') return [text('first_name'), text('last_name')].filter(Boolean).join(' ');
  return [text('brand'), text('name')].filter(Boolean).join(' ');
}

// What each row of a checked import would do, before it's brought in (6E).
export function ImportPreview({ batchId, busy, onPost, onCancel, onBack }: ImportPreviewProps) {
  const [rows, setRows] = useState<ImportRowResult[] | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ImportAction | 'all'>('all');
  const [shown, setShown] = useState(PAGE_ROWS);

  const startRequest = useLatestRequest();

  const load = useCallback(async () => {
    const isLatest = startRequest();
    setLoadError(null);
    setRows(null);
    setSummary(null);
    try {
      // Checked again on opening: the shop may have changed since.
      const freshSummary = await previewImport(batchId);
      const freshRows = await fetchImportRows(batchId);
      if (!isLatest()) return;
      setSummary(freshSummary);
      setRows(freshRows);
      setFilter(freshSummary.error > 0 ? 'error' : 'all');
    } catch (err) {
      if (isLatest()) setLoadError(errorMessage(err));
    }
  }, [batchId, startRequest]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError) return <LoadError message={loadError} onRetry={() => void load()} />;
  if (!rows || !summary) return <Spinner label="Checking…" />;

  const visible = rows.filter((row) => filter === 'all' || row.action === filter);
  const bringing = summary.new + summary.update;

  return (
    <section className="space-y-4">
      <div className="space-y-1 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">Checked</h2>
        <p className="text-sm text-slate-600">{summaryText(summary)}</p>
        {summary.error > 0 && (
          <p className="text-sm text-slate-500">
            Fix those rows in the file and check it again, or bring the rest in and leave them out.
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Show rows">
        {FILTERS.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={filter === option}
            onClick={() => {
              setFilter(option);
              setShown(PAGE_ROWS);
            }}
            className={`rounded-full px-3 py-1 text-sm ${
              filter === option ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {option === 'all' ? `All (${rows.length})` : `${ACTION_LABELS[option]} (${summary[option]})`}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="px-3 py-2 font-medium">Row</th>
              <th className="px-3 py-2 font-medium">Item</th>
              <th className="px-3 py-2 font-medium">What happens</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.slice(0, shown).map((row) => (
              <tr key={row.row_no} className="align-top">
                <td className="px-3 py-2 text-slate-500">{row.row_no}</td>
                <td className="px-3 py-2 text-slate-900">{rowTitle(row)}</td>
                <td className="px-3 py-2">
                  {row.action && (
                    <span className={`mr-2 rounded px-1.5 py-0.5 text-xs font-medium ${ACTION_CLASSES[row.action]}`}>
                      {ACTION_LABELS[row.action]}
                    </span>
                  )}
                  <span className="text-slate-600">{row.message}</span>
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={3} className="px-3 py-4 text-center text-slate-500">
                  No rows here.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {visible.length > shown && (
          <button
            type="button"
            onClick={() => setShown(shown + PAGE_ROWS)}
            className="w-full border-t border-slate-200 py-2 text-sm text-blue-600 hover:bg-slate-50"
          >
            Show more ({visible.length - shown} left)
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy || bringing === 0}
          onClick={() => onPost(summary.error)}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {summary.error > 0 ? `Bring in ${bringing}, leave ${summary.error} out` : `Bring in ${bringing}`}
        </button>
        <button
          type="button"
          onClick={onBack}
          className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Back
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="rounded-md px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
        >
          Cancel import
        </button>
      </div>
    </section>
  );
}
