import { useEffect, useState } from 'react';
import { Spinner } from '../../components/Spinner';
import {
  fetchJobStatus,
  jobStatusBalanceText,
  jobStatusHeadline,
  jobStatusSideText,
  jobStatusTimeText,
  type JobStatus,
  type JobStatusResult,
} from '../../lib/jobStatus';

const HEADLINE_CLASSES: Record<JobStatus['status'], string> = {
  entered: 'bg-blue-50 text-blue-800',
  complete: 'bg-green-50 text-green-800',
  delivered: 'bg-slate-100 text-slate-700',
  cancelled: 'bg-slate-100 text-slate-700',
};

// The customer's job status page (0135), opened from the link in the ready
// message. Outside the sign-in gate: it reads only what the job-status Edge
// Function answers for this link.
export function JobStatusPage({ token }: { token: string }) {
  const [result, setResult] = useState<JobStatusResult | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setResult(null);
    void fetchJobStatus(token).then((answer) => {
      if (active) setResult(answer);
    });
    return () => {
      active = false;
    };
  }, [token, attempt]);

  useEffect(() => {
    if (result && 'job' in result) document.title = `Job ${result.job.job_number} · ${result.job.shop_name}`;
  }, [result]);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-md space-y-4">
        {!result && <Spinner label="Loading your job…" />}
        {result && 'error' in result && (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-center">
            <h1 className="text-lg font-semibold text-slate-900">{result.notFound ? 'Link not found' : 'Something went wrong'}</h1>
            <p className="mt-2 text-sm text-slate-600">{result.error}</p>
            {!result.notFound && (
              <button
                type="button"
                onClick={() => setAttempt((n) => n + 1)}
                className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Try again
              </button>
            )}
          </div>
        )}
        {result && 'job' in result && <JobStatusCard job={result.job} />}
      </div>
    </main>
  );
}

export function JobStatusCard({ job }: { job: JobStatus }) {
  const balance = jobStatusBalanceText(job);
  const time = jobStatusTimeText(job);
  return (
    <>
      <header className="text-center">
        <p className="text-sm font-semibold text-slate-900">{job.shop_name}</p>
        {job.store_name && <p className="text-sm text-slate-700">{job.store_name}</p>}
        {job.shop_address && <p className="whitespace-pre-line text-xs text-slate-500">{job.shop_address}</p>}
      </header>
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <p className="text-sm text-slate-500">Hi {job.first_name}, here's your restring.</p>
          <h1 className="mt-1 text-lg font-bold text-slate-900">{job.racquet}</h1>
          <p className="text-xs text-slate-400">Job {job.job_number}</p>
        </div>
        <div className={`rounded-lg px-3 py-2 ${HEADLINE_CLASSES[job.status]}`}>
          <p className="font-semibold">
            {jobStatusHeadline(job)}
            {job.is_rush && job.status === 'entered' ? ' · Rush' : ''}
          </p>
          {time && <p className="text-sm">{time}</p>}
        </div>
        <dl className="space-y-2 text-sm">
          <div>
            <dt className="text-xs font-medium text-slate-500">Mains</dt>
            <dd className="text-slate-900">{jobStatusSideText(job.mains)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Crosses</dt>
            <dd className="text-slate-900">{jobStatusSideText(job.crosses)}</dd>
          </div>
          {balance && (
            <div>
              <dt className="text-xs font-medium text-slate-500">Balance</dt>
              <dd className="font-semibold text-slate-900">{balance}</dd>
            </div>
          )}
        </dl>
      </section>
      <p className="text-center text-xs text-slate-400">Questions? Contact {job.shop_name}.</p>
    </>
  );
}
