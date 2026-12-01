import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabaseUrl: 'https://db.example.co' }));
const {
  fetchJobStatus,
  jobStatusBalanceText,
  jobStatusHeadline,
  jobStatusLink,
  jobStatusRequestUrl,
  jobStatusSideText,
  jobStatusTimeText,
  STATUS_NOT_FOUND_MESSAGE,
  STATUS_UNAVAILABLE_MESSAGE,
} = await import('./jobStatus');

const respond = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('jobStatusRequestUrl', () => {
  it('asks the job-status function for the token', () => {
    expect(jobStatusRequestUrl('Ab_-12')).toBe('https://db.example.co/functions/v1/job-status?t=Ab_-12');
    expect(jobStatusRequestUrl('a b', 'http://x/')).toBe('http://x/functions/v1/job-status?t=a%20b');
  });
});

describe('fetchJobStatus', () => {
  it('answers the job', async () => {
    const fetchImpl = respond(200, { job: { job_number: 'J7' } });
    expect(await fetchJobStatus('tok', fetchImpl)).toEqual({ job: { job_number: 'J7' } });
    expect(fetchImpl).toHaveBeenCalledWith('https://db.example.co/functions/v1/job-status?t=tok', {
      method: 'GET',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  });
  it('says a link wasn\'t found', async () => {
    expect(await fetchJobStatus('tok', respond(404, { error: 'Gone' }))).toEqual({ error: 'Gone', notFound: true });
    expect(await fetchJobStatus('tok', respond(404, null))).toEqual({ error: STATUS_NOT_FOUND_MESSAGE, notFound: true });
  });
  it('says the job couldn\'t load', async () => {
    expect(await fetchJobStatus('tok', respond(500, {}))).toEqual({ error: STATUS_UNAVAILABLE_MESSAGE, notFound: false });
    const offline = vi.fn(async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    expect(await fetchJobStatus('tok', offline)).toEqual({ error: STATUS_UNAVAILABLE_MESSAGE, notFound: false });
  });
});

describe('wording', () => {
  it('headlines each status', () => {
    expect(jobStatusHeadline({ status: 'entered', refunded: false })).toBe('In the stringing queue');
    expect(jobStatusHeadline({ status: 'complete', refunded: false })).toBe('Ready to pick up');
    expect(jobStatusHeadline({ status: 'delivered', refunded: false })).toBe('Picked up');
    expect(jobStatusHeadline({ status: 'cancelled', refunded: false })).toBe('Cancelled');
    expect(jobStatusHeadline({ status: 'cancelled', refunded: true })).toBe('Cancelled and refunded');
  });
  it('describes each side of the setup', () => {
    expect(jobStatusSideText({ string: 'Luxilon ALU', tension: 52, customer_supplied: false })).toBe('Luxilon ALU at 52 lbs');
    expect(jobStatusSideText({ string: null, tension: 50.5, customer_supplied: true })).toBe('Your own string at 50.5 lbs');
    expect(jobStatusSideText({ string: null, tension: null, customer_supplied: false })).toBe('String not set');
  });
  it('says what\'s owed', () => {
    const job = { status: 'complete' as const, paid: false, balance_due: 35, plus_tax: false };
    expect(jobStatusBalanceText(job)).toBe('$35.00 due at pickup');
    expect(jobStatusBalanceText({ ...job, plus_tax: true })).toBe('$35.00 due at pickup (plus tax)');
    expect(jobStatusBalanceText({ ...job, paid: true, balance_due: 0 })).toBe('Paid');
    expect(jobStatusBalanceText({ ...job, balance_due: 0 })).toBeNull();
    expect(jobStatusBalanceText({ ...job, status: 'cancelled' })).toBeNull();
  });
  it('says when, in the shop\'s time zone', () => {
    const base = { promised_at: '2026-12-01T18:00:00Z', completed_at: '2026-12-01T17:00:00Z', delivered_at: null, time_zone: 'America/Chicago' };
    expect(jobStatusTimeText({ ...base, status: 'entered' })).toMatch(/^Promised for Dec 1, 2026, 12:00\sPM$/);
    expect(jobStatusTimeText({ ...base, status: 'complete' })).toMatch(/^Ready since Dec 1, 2026, 11:00\sAM$/);
    expect(jobStatusTimeText({ ...base, status: 'delivered' })).toBeNull();
    expect(jobStatusTimeText({ ...base, status: 'cancelled' })).toBeNull();
  });
});

describe('jobStatusLink', () => {
  it('builds the customer\'s link, or none while links are off', () => {
    expect(jobStatusLink('https://shop.example.com/', 'tok')).toBe('https://shop.example.com/status/tok');
    expect(jobStatusLink('https://shop.example.com/STATUS/', 'tok')).toBe('https://shop.example.com/status/tok');
    expect(jobStatusLink('  ', 'tok')).toBeNull();
    expect(jobStatusLink(null, 'tok')).toBeNull();
  });
});
