// What a failed reply says about whether the request was saved.

export type FailedAnswer =
  /** The server said no: nothing was saved. */
  | { kind: 'refused'; error: unknown }
  /** Signed out, or no access: says nothing about an earlier send. */
  | { kind: 'no_access'; error: unknown }
  /** No answer, or one that doesn't say: it may or may not be saved. */
  | { kind: 'unknown'; error?: unknown };

export interface FailedReply {
  error: { code?: string; message?: string } | null;
  status?: number;
}

/** How long to wait for an answer before treating it as lost. */
export const SEND_LIMIT_MS = 20_000;

// The database was busy, restarting or out of time: it may not have got as far
// as looking for an earlier send of this request.
const NOT_ABOUT_THE_REQUEST = /^(PGRST0|08|40|53|55P03|57)/;
// What the server's functions refuse a request with, after that look.
const REFUSAL = /^(P0|22|23|55000)/;
const DATABASE_CODE = /^([0-9A-Z]{5}|PGRST\d+)$/;

/**
 * Only a refusal from the database itself means nothing was saved; anything
 * else (no connection, a time limit, a gateway's error page) may have come
 * after the request was saved. On a repeat only a refusal of the request itself
 * counts: others say nothing about the earlier send.
 */
export function failedAnswer({ error, status = 0 }: FailedReply, isRepeat = false): FailedAnswer {
  const code = error?.code ?? '';
  if (status === 0) return { kind: 'unknown' };
  if (status === 401 || status === 403 || code === '42501' || code.startsWith('PGRST3')) return { kind: 'no_access', error };
  if (REFUSAL.test(code)) return { kind: 'refused', error };
  if (!DATABASE_CODE.test(code)) return { kind: 'unknown' };
  return isRepeat || NOT_ABOUT_THE_REQUEST.test(code) ? { kind: 'unknown', error } : { kind: 'refused', error };
}
