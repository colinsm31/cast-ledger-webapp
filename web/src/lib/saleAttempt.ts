// Sending a ticket's sale so it can't be saved twice (0167). Each ticket has
// one sale id, chosen by the register when the ticket starts. The server
// returns the saved sale when the same ticket is sent again, so after a lost
// reply the register sends exactly the same request until it gets an answer.
import { LOCATION_HEADER, deviceLocationId } from './deviceStore';
import { DRAWER_HEADER, rememberedDrawerId } from './drawers';
import type { saleQuoteArgs } from './saleQuote';
import { supabase } from './supabase';
import { withTimeLimit } from './timeLimit';

/** A payment in the shape record_sale takes. */
export interface SalePaymentPayload {
  method: string;
  amount: number;
  gift_card_id: string | null;
  check_number: string | null;
}

export type RecordSaleArgs = ReturnType<typeof saleQuoteArgs> & {
  p_payments: SalePaymentPayload[];
  p_note: string | null;
  p_sale_id: string;
};

/** A sale as it was sent, kept with the ticket until the server answers. */
export interface SaleAttempt {
  args: RecordSaleArgs;
  /** The store and drawer it was rung at: a repeat counts there too. */
  locationId: string | null;
  drawerId: string | null;
  /** When Complete sale was pressed, in ms. */
  startedAt: number;
}

export type SaleAnswer =
  | { kind: 'saved'; saleId: string }
  /** The server said no: nothing was saved. */
  | { kind: 'refused'; error: unknown }
  /** Signed out, or no access: says nothing about an earlier send. */
  | { kind: 'no_access'; error: unknown }
  /** No answer, so it may or may not be saved. */
  | { kind: 'unknown' };

/** How long to wait for an answer before treating it as lost. */
const SEND_LIMIT_MS = 20_000;
const LOOK_LIMIT_MS = 15_000;

/**
 * How long after Complete sale the register may still send the sale by itself.
 * Later (a laptop asleep overnight, a page reopened) it only looks whether the
 * sale was saved, so no sale is rung up with nobody at the register.
 */
export const RESEND_WINDOW_MS = 10 * 60_000;

const RETRY_DELAYS_MS = [3_000, 5_000, 10_000];
const LAST_RETRY_DELAY_MS = 15_000;

/** The wait before trying again, after this many tries. */
export function retryDelayMs(tries: number): number {
  return RETRY_DELAYS_MS[tries] ?? LAST_RETRY_DELAY_MS;
}

export function newSaleAttempt(args: RecordSaleArgs): SaleAttempt {
  return { args, locationId: deviceLocationId(), drawerId: rememberedDrawerId(), startedAt: Date.now() };
}

interface FailedReply {
  error: { code?: string; message?: string } | null;
  status?: number;
}

// Codes that come from the connection to the database rather than the sale.
const CONNECTION_CODE = /^(PGRST0|08|57P)/;
const DATABASE_CODE = /^([0-9A-Z]{5}|PGRST\d+)$/;

/**
 * What a failed reply says about the sale. Only an error from the database
 * itself means nothing was saved; anything else (no connection, a time limit,
 * a gateway's error page) may have come after the sale was saved.
 */
export function failedSaleAnswer({ error, status = 0 }: FailedReply): SaleAnswer {
  const code = error?.code ?? '';
  if (status === 0) return { kind: 'unknown' };
  if (status === 401 || status === 403 || code === '42501' || code.startsWith('PGRST3')) return { kind: 'no_access', error };
  if (DATABASE_CODE.test(code) && !CONNECTION_CODE.test(code)) return { kind: 'refused', error };
  return { kind: 'unknown' };
}

/** Sends the sale. Safe to call again with the same attempt. */
export async function sendSale(attempt: SaleAttempt): Promise<SaleAnswer> {
  let request = supabase.rpc('record_sale', attempt.args);
  if (attempt.locationId) request = request.setHeader(LOCATION_HEADER, attempt.locationId);
  if (attempt.drawerId) request = request.setHeader(DRAWER_HEADER, attempt.drawerId);
  const { data, error, status } = await withTimeLimit(request, SEND_LIMIT_MS);
  if (error) return failedSaleAnswer({ error, status });
  // A Wi-Fi sign-in page can answer 200 too: only the sale's own id counts.
  return data === attempt.args.p_sale_id ? { kind: 'saved', saleId: attempt.args.p_sale_id } : { kind: 'unknown' };
}

/** Whether the sale was saved, without sending it; null when there's no answer. */
export async function wasSaleSaved(saleId: string): Promise<boolean | null> {
  const { data, error } = await withTimeLimit(supabase.from('sales').select('id').eq('id', saleId), LOOK_LIMIT_MS);
  if (error || !Array.isArray(data)) return null;
  return data.length > 0;
}

/** record_sale refused: this ticket's sale is already saved with other items or payments. */
export function isSaleAlreadySavedError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { hint?: unknown }).hint === 'sale_already_saved');
}
