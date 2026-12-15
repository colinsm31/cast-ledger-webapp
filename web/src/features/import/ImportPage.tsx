import { useCallback, useEffect, useMemo, useState } from 'react';
import { useBack } from '../../app/BackContext';
import { useDialog } from '../../components/Dialog';
import { LoadError } from '../../components/LoadError';
import { Spinner } from '../../components/Spinner';
import { decodeCsv, parseCsv, type ParsedCsv } from '../../lib/csvParse';
import { formatDateTime } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import {
  buildImportRows,
  fitMapping,
  guessMapping,
  headersKey,
  mappingProblems,
  newAttributes,
  usedNewCategories,
  type ImportKind,
  type ImportMapping,
} from '../../lib/importMapping';
import { ADVANTAGE_SOURCE, GENERIC_SOURCE, IMPORT_SOURCES, findPreset, mappingFromPreset } from '../../lib/importProfiles';
import {
  cancelImport,
  fetchImportBatches,
  fetchImportCategories,
  fetchSavedMapping,
  importBatchLabel,
  postImport,
  saveMapping,
  stageImport,
  summaryText,
  type ImportBatch,
  type ImportCategory,
} from '../../lib/imports';
import { ColumnChooser } from './ColumnChooser';
import { ImportPreview } from './ImportPreview';

interface ImportFile {
  name: string;
  parsed: ParsedCsv;
  /** Where the first choices came from, to say so. */
  startedFrom: string;
}

const buttonClass = 'rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50';
const secondaryButtonClass =
  'rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';

// Bringing a shop's products or customers in from another system's CSV
// export (6E): pick the file, choose what each column becomes, check every
// row, then bring them all in at once. Admins only.
export function ImportPage() {
  useBack('/setup');
  const { confirm } = useDialog();
  const [categories, setCategories] = useState<ImportCategory[] | null>(null);
  const [batches, setBatches] = useState<ImportBatch[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [source, setSource] = useState<string>(ADVANTAGE_SOURCE);
  const [kind, setKind] = useState<ImportKind>('product');
  const [file, setFile] = useState<ImportFile | null>(null);
  const [mapping, setMapping] = useState<ImportMapping | null>(null);
  const [staged, setStaged] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [loadedCategories, loadedBatches] = await Promise.all([fetchImportCategories(), fetchImportBatches()]);
      setCategories(loadedCategories);
      setBatches(loadedBatches);
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => (file && mapping ? buildImportRows(file.parsed, mapping) : []), [file, mapping]);
  const problems = mapping ? mappingProblems(mapping) : [];

  async function chooseFile(picked: File | undefined) {
    if (!picked || !categories) return;
    setError(null);
    setNotice(null);
    try {
      const { text, fromWindows } = decodeCsv(await picked.arrayBuffer());
      const parsed = parseCsv(text);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        setError(`${picked.name} has no rows to bring in.`);
        return;
      }
      const saved = await fetchSavedMapping(source, headersKey(parsed.headers));
      const preset = source === ADVANTAGE_SOURCE ? findPreset(parsed.headers) : undefined;
      let next: ImportMapping;
      let startedFrom: string;
      if (saved && saved.kind === kind) {
        next = fitMapping(saved, parsed.headers);
        startedFrom = 'the choices saved last time for files like this';
      } else if (preset && kind === 'product') {
        next = mappingFromPreset(preset, parsed.headers, categories);
        startedFrom = `the ${preset.label} layout`;
      } else {
        next = guessMapping(kind, parsed.headers);
        startedFrom = 'columns named like AceStock’s fields';
      }
      setFile({ name: picked.name, parsed, startedFrom });
      setMapping(next);
      if (fromWindows) {
        setNotice(`${picked.name} isn’t saved as UTF-8, so it was read as a Windows file. Check that accented letters look right.`);
      }
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function startOver() {
    setFile(null);
    setMapping(null);
    setStaged(null);
    setError(null);
  }

  async function check() {
    if (!file || !mapping || problems.length > 0) return;
    setBusy(true);
    setError(null);
    try {
      await saveMapping(source, headersKey(file.parsed.headers), mapping);
      const { batchId } = await stageImport({
        source,
        fileName: file.name,
        kind: mapping.kind,
        newCategories: usedNewCategories(mapping),
        newAttributes: newAttributes(mapping),
        rows,
      });
      setStaged(batchId);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function post(batchId: string, errors: number) {
    const ok = await confirm({
      title: 'Bring these in?',
      message:
        errors > 0
          ? `${errors} row${errors === 1 ? '' : 's'} with problems will be left out. Everything else comes in now.`
          : 'Everything checked comes in now. Stock already in the shop is never added to again.',
      confirmLabel: 'Bring them in',
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      const summary = await postImport(batchId, errors > 0);
      setNotice(`Brought in: ${summaryText(summary)}.`);
      startOver();
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function cancel(batchId: string) {
    const ok = await confirm({
      title: 'Cancel this import?',
      message: 'Nothing from it comes in. You can check the file again any time.',
      confirmLabel: 'Cancel import',
      cancelLabel: 'Keep it',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await cancelImport(batchId);
      if (batchId === staged) setStaged(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <div className="max-w-4xl space-y-6">
        <h1 className="text-xl font-bold text-slate-900">Import</h1>
        <LoadError message={loadError} onRetry={() => void load()} />
      </div>
    );
  }
  if (!categories) return <Spinner label="Loading…" />;

  return (
    <div className="max-w-4xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-bold text-slate-900">Import</h1>
        <p className="text-sm text-slate-500">
          Bring products or customers in from another system&apos;s CSV export. Every row is checked first; nothing
          comes in until you say so, and bringing the same file in again adds nothing twice.
        </p>
      </div>

      {notice && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</p>}
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {staged ? (
        <ImportPreview
          key={staged}
          batchId={staged}
          busy={busy}
          onPost={(errors) => void post(staged, errors)}
          onCancel={() => void cancel(staged)}
          onBack={() => setStaged(null)}
        />
      ) : !file || !mapping ? (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span className="text-slate-600">From</span>
              <select
                aria-label="Import from"
                value={source}
                onChange={(e) => {
                  setSource(e.target.value);
                  if (e.target.value === ADVANTAGE_SOURCE) setKind('product');
                }}
                className="w-full rounded-md border border-slate-300 px-2 py-1.5"
              >
                {IMPORT_SOURCES.map((name) => (
                  <option key={name} value={name}>
                    {name === GENERIC_SOURCE ? 'Another system (any CSV)' : name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="text-slate-600">What&apos;s in the file</span>
              <select
                aria-label="What's in the file"
                value={kind}
                onChange={(e) => setKind(e.target.value === 'customer' ? 'customer' : 'product')}
                className="w-full rounded-md border border-slate-300 px-2 py-1.5"
              >
                <option value="product">Products</option>
                <option value="customer">Customers</option>
              </select>
            </label>
          </div>
          <label className="block space-y-1 text-sm">
            <span className="text-slate-600">CSV file</span>
            <input
              type="file"
              accept=".csv,text/csv"
              aria-label="CSV file"
              onChange={(e) => void chooseFile(e.target.files?.[0])}
              className="block w-full text-sm"
            />
          </label>
          {source === ADVANTAGE_SOURCE && (
            <p className="text-xs text-slate-500">
              AdvantageServer&apos;s racquet, demo racquet, string, shoe, clothing and other-product lists are recognised
              from their columns.
            </p>
          )}
        </section>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p className="text-slate-600">
              <span className="font-medium text-slate-900">{file.name}</span>: {rows.length} row
              {rows.length === 1 ? '' : 's'}. Choices start from {file.startedFrom}.
            </p>
            <button type="button" onClick={startOver} className="text-blue-600 hover:underline">
              Choose another file
            </button>
          </div>
          <ColumnChooser parsed={file.parsed} mapping={mapping} categories={categories} onChange={setMapping} />
          {problems.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-sm text-amber-800">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}
          <div className="flex gap-3">
            <button type="button" disabled={busy || problems.length > 0} onClick={() => void check()} className={buttonClass}>
              {busy ? 'Checking…' : `Check ${rows.length} row${rows.length === 1 ? '' : 's'}`}
            </button>
            <button type="button" onClick={startOver} className={secondaryButtonClass}>
              Start over
            </button>
          </div>
        </div>
      )}

      {batches.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold text-slate-900">Past imports</h2>
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white text-sm">
            {batches.map((batch) => (
              <li key={batch.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div>
                  <span className="font-medium text-slate-900">{importBatchLabel(batch)}</span>{' '}
                  <span className="text-slate-500">
                    {batch.file_name ?? batch.source} · {formatDateTime(batch.posted_at ?? batch.created_at)}
                  </span>
                  {batch.summary && <div className="text-slate-500">{summaryText(batch.summary)}</div>}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-slate-500">
                    {batch.status === 'posted' ? 'Brought in' : batch.status === 'cancelled' ? 'Cancelled' : 'Checked, not brought in'}
                  </span>
                  {batch.status === 'staged' && batch.id !== staged && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setStaged(batch.id)}
                        className="text-blue-600 hover:underline disabled:opacity-50"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void cancel(batch.id)}
                        className="text-red-600 hover:underline disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
