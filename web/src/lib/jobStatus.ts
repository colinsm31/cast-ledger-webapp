// The customer's job status link (0135): /status/<token> on the shop's web
// address. The page needs no sign-in; it asks the job-status Edge Function,
// which looks the token up with the service role.
import { supabaseUrl } from './supabase';
import { formatMoney } from './money';
import { formatDateTimeShort } from './dates';

export type JobStatusValue = 'entered' | 'complete' | 'delivered' | 'cancelled';

export interface JobStatusSide {
  string: string | null;
  tension: number | null;
  customer_supplied: boolean;
}

/** What job_status_for_link answers. */
export interface JobStatus {
  shop_name: string;
  /** Only when the shop has several stores (0155). */
  store_name?: string;
  shop_address: string | null;
  time_zone: string | null;
  job_number: string;
  first_name: string;
  racquet: string;
  status: JobStatusValue;
  is_rush: boolean;
  promised_at: string | null;
  entered_at: string | null;
  completed_at: string | null;
  delivered_at: string | null;
  mains: JobStatusSide;
  crosses: JobStatusSide;
  price: number | null;
  paid: boolean;
  refunded: boolean;
  balance_due: number;
  plus_tax: boolean;
}

export type JobStatusResult = { job: JobStatus } | { error: string; notFound: boolean };

export const STATUS_NOT_FOUND_MESSAGE = 'This link has expired or is no longer in use. Please contact the shop.';
export const STATUS_UNAVAILABLE_MESSAGE = "We couldn't load your job just now. Please try again in a minute.";

/** The address of the job-status function for one token. */
export function jobStatusRequestUrl(token: string, base = supabaseUrl): string {
  return `${base.replace(/\/+$/, '')}/functions/v1/job-status?t=${encodeURIComponent(token)}`;
}

/**
 * Asks the job-status function for a job. A plain GET with no headers, so the
 * browser sends no preflight and no session.
 */
export async function fetchJobStatus(token: string, fetchImpl: typeof fetch = fetch): Promise<JobStatusResult> {
  let response: Response;
  try {
    response = await fetchImpl(jobStatusRequestUrl(token), { method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch {
    return { error: STATUS_UNAVAILABLE_MESSAGE, notFound: false };
  }
  const body = (await response.json().catch(() => null)) as { job?: JobStatus; error?: string } | null;
  if (response.ok && body?.job) return { job: body.job };
  if (response.status === 404) return { error: body?.error ?? STATUS_NOT_FOUND_MESSAGE, notFound: true };
  return { error: body?.error ?? STATUS_UNAVAILABLE_MESSAGE, notFound: false };
}

/** The headline: where the job stands, in the customer's words. */
export function jobStatusHeadline(job: Pick<JobStatus, 'status' | 'refunded'>): string {
  switch (job.status) {
    case 'entered':
      return 'In the stringing queue';
    case 'complete':
      return 'Ready to pick up';
    case 'delivered':
      return 'Picked up';
    case 'cancelled':
      return job.refunded ? 'Cancelled and refunded' : 'Cancelled';
  }
}

/** One side of the setup, e.g. "Luxilon ALU Power at 52 lbs" or "Your own string at 50 lbs". */
export function jobStatusSideText(side: JobStatusSide): string {
  const string = side.customer_supplied ? 'Your own string' : side.string ?? 'String not set';
  return side.tension != null ? `${string} at ${Number(side.tension)} lbs` : string;
}

/** What's owed: "Paid", "$35.00 due at pickup (plus tax)", or null when nothing is owed. */
export function jobStatusBalanceText(job: Pick<JobStatus, 'status' | 'paid' | 'balance_due' | 'plus_tax'>): string | null {
  if (job.status === 'cancelled') return null;
  if (job.paid) return 'Paid';
  if (job.balance_due <= 0) return null;
  return `${formatMoney(Number(job.balance_due))} due at pickup${job.plus_tax ? ' (plus tax)' : ''}`;
}

/** When it was or will be ready, in the shop's time zone. */
export function jobStatusTimeText(job: Pick<JobStatus, 'status' | 'promised_at' | 'completed_at' | 'delivered_at' | 'time_zone'>): string | null {
  const zone = job.time_zone ?? undefined;
  if (job.status === 'entered' && job.promised_at) return `Promised for ${formatDateTimeShort(job.promised_at, zone)}`;
  if (job.status === 'complete' && job.completed_at) return `Ready since ${formatDateTimeShort(job.completed_at, zone)}`;
  if (job.status === 'delivered' && job.delivered_at) return `Picked up ${formatDateTimeShort(job.delivered_at, zone)}`;
  return null;
}

/** The customer's link for a job, or null while the shop's web address isn't set. */
export function jobStatusLink(baseUrl: string | null | undefined, token: string): string | null {
  const base = baseUrl?.trim().replace(/\/+$/, '').replace(/\/status$/i, '');
  return base ? `${base}/status/${token}` : null;
}

/** The shop's web address check, matching the database's (0135). */
export const STATUS_LINK_BASE_PATTERN = /^https?:\/\/[^\s/?#]+(\/[^\s?#]*)?$/i;
