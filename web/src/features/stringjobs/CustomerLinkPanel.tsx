import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { errorMessage } from '../../lib/errors';
import { jobStatusLink } from '../../lib/jobStatus';
import { useDialog } from '../../components/Dialog';

// The customer's job status link (0135) on the job page: copy it to send by
// hand, open it to see what the customer sees, or replace it so a link sent
// to the wrong person stops working.
export function CustomerLinkPanel({
  jobId,
  token,
  baseUrl,
  onTokenChanged,
}: {
  jobId: string;
  token: string;
  /** The shop's web address (settings.status_link_base_url); null = links off. */
  baseUrl: string | null;
  onTokenChanged: (token: string) => void;
}) {
  const { confirm } = useDialog();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const link = jobStatusLink(baseUrl, token);

  if (!link) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
        Customer job links are off. An admin can turn them on in Settings.
      </section>
    );
  }

  async function copy() {
    setError(null);
    try {
      await navigator.clipboard.writeText(link ?? '');
      setNotice('Link copied.');
    } catch {
      setNotice(null);
      setError("Couldn't copy the link: select it and copy it by hand.");
    }
  }

  async function replace() {
    const ok = await confirm({
      title: 'Replace the customer link?',
      message: 'The link already sent stops working. The customer needs the new one to see this job.',
      confirmLabel: 'Replace link',
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    const { data, error: err } = await supabase.rpc('new_job_status_link', { p_job_id: jobId });
    setBusy(false);
    if (err) {
      setError(errorMessage(err));
      return;
    }
    onTokenChanged(String(data));
    setNotice('New link made. The old one no longer works.');
  }

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-700">Customer link</h2>
      <input readOnly value={link} aria-label="Customer link" onFocus={(e) => e.target.select()}
        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700" />
      <div className="flex flex-wrap gap-3 text-sm">
        <button type="button" onClick={() => void copy()} className="font-medium text-blue-600 hover:underline">Copy link</button>
        <a href={link} target="_blank" rel="noreferrer" className="font-medium text-blue-600 hover:underline">Open</a>
        <button type="button" onClick={() => void replace()} disabled={busy} className="font-medium text-slate-600 hover:underline disabled:opacity-50">
          New link
        </button>
      </div>
      {notice && <p className="text-xs text-slate-500">{notice}</p>}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </section>
  );
}
