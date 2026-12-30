// Refunds, stock, credit and the like, sent so they can't be saved twice (0169).
// Each request has its own id, and the server answers a repeat with what it
// saved the first time. Sales have their own version (lib/saleAttempt).
import { LOCATION_HEADER, deviceLocationId } from './deviceStore';
import { failedAnswer, SEND_LIMIT_MS } from './serverAnswer';
import { supabase } from './supabase';
import { withTimeLimit } from './timeLimit';

/** The actions run_once takes. Others already refuse a repeat, or it changes nothing. */
export type OnceAction =
  | 'record_refund'
  | 'record_exchange'
  | 'change_paid_string_job'
  | 'receive_stock'
  | 'adjust_stock'
  | 'receive_units'
  | 'receive_purchase_order'
  | 'receive_stock_transfer'
  | 'count_stock_scan'
  | 'save_purchase_order'
  | 'save_stock_transfer'
  | 'hold_ticket'
  | 'add_store_credit'
  | 'adjust_gift_card'
  | 'record_drawer_movement';

export interface SendOnceOptions {
  /** Extra headers, like the register's drawer. */
  headers?: Record<string, string>;
  /**
   * Set for scans, where one with other contents is simply the next one. For a
   * form it's the same entry changed, so it's sent as a repeat and the server
   * refuses it if the first one was saved.
   */
  eachContentsApart?: boolean;
}

export const NO_ANSWER_MESSAGE =
  "The server didn't answer, so this may or may not have been saved. Try again from this page: it won't be saved twice.";

/** The waits before sending again by itself, while the button stays busy. */
const RETRY_DELAYS_MS = [1_000, 3_000];

// Requests on this page that got no answer, so that pressing the button again
// repeats them. Forgotten on leaving the page: the same entry made later, after
// checking, is a new one.
let unanswered = new Map<string, string>();

export function forgetUnanswered() {
  unanswered = new Map();
}

/** Runs a database action once, however often it has to be sent. Answers like supabase.rpc. */
export async function sendOnce(
  action: OnceAction,
  args: Record<string, unknown>,
  { headers = {}, eachContentsApart = false }: SendOnceOptions = {},
): Promise<{ data: unknown; error: { message: string; code?: string; hint?: string } | null }> {
  const pageRequests = unanswered;
  const key = eachContentsApart ? `${action} ${JSON.stringify(args)}` : action;
  const earlierId = pageRequests.get(key);
  const id = earlierId ?? crypto.randomUUID();
  // A repeat goes to the same store, even if the device has switched since.
  const locationId = deviceLocationId();
  const allHeaders = locationId ? { [LOCATION_HEADER]: locationId, ...headers } : headers;

  for (let tries = 0; ; tries += 1) {
    let request = supabase.rpc('run_once', { p_request_id: id, p_action: action, p_args: args });
    for (const [name, value] of Object.entries(allHeaders)) request = request.setHeader(name, value);
    const { data, error, status } = await withTimeLimit(request, SEND_LIMIT_MS);
    // A Wi-Fi sign-in page can answer 200 too: only an answer to this request counts.
    if (!error && (data as { id?: unknown } | null)?.id === id) {
      pageRequests.delete(key);
      return { data: (data as { result: unknown }).result, error: null };
    }
    const isRepeat = tries > 0 || earlierId !== undefined;
    const answer = error ? failedAnswer({ error, status }, isRepeat) : { kind: 'unknown' as const };
    if (answer.kind === 'refused' || (answer.kind === 'no_access' && !isRepeat)) {
      pageRequests.delete(key);
      return { data: null, error };
    }
    pageRequests.set(key, id);
    if (answer.kind === 'no_access') return { data: null, error };
    if (tries >= RETRY_DELAYS_MS.length) return { data: null, error: { message: NO_ANSWER_MESSAGE } };
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[tries]));
  }
}
