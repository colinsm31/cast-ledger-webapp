// The daily summary for QuickBooks (report_daily_summary, 0101) as a journal
// entry import file: one entry per day, numbered AS-YYYYMMDD (with the store's
// code when it's for one of several stores), each line with its account, debit
// or credit, and a memo.

import { csvMoney, toCsv } from '../../lib/csv';
import { roundCents } from '../../lib/money';
import { startOfLocalDay, type DateRange } from '../../lib/reportPeriod';

export interface JournalLine {
  day: string; // YYYY-MM-DD
  line_no: number;
  account: string;
  debit: number | null;
  credit: number | null;
  memo: string;
}

export const JOURNAL_HEADERS = ['Journal No', 'Journal Date', 'Account', 'Debits', 'Credits', 'Description'];

/** The journal entry number for a day, e.g. AS-20261125. */
export function journalNumber(day: string, storeCode?: string | null): string {
  return `AS-${day.replace(/-/g, '')}${storeCode ? `-${storeCode}` : ''}`;
}

/** QuickBooks takes at most 21 characters in a journal number: 9 are left after "AS-20261125-". */
const STORE_CODE_MAX = 9;
const plainCode = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * A store's part of the journal number, from its name: "EASTSIDE". Part of its
 * id is added when another store's would read the same, or its name has no
 * plain letters.
 */
export function storeJournalCode(store: { id: string; name: string }, allStores: { id: string; name: string }[]): string {
  const code = (candidate: { name: string }) => plainCode(candidate.name).slice(0, STORE_CODE_MAX);
  const own = code(store);
  const shared = allStores.some((other) => other.id !== store.id && code(other) === own);
  if (own && !shared) return own;
  const idPart = plainCode(store.id).slice(0, 4);
  return own.slice(0, STORE_CODE_MAX - idPart.length) + idPart;
}

export function journalCsv(lines: JournalLine[], storeCode?: string | null): string {
  return toCsv(
    JOURNAL_HEADERS,
    lines.map((line) => [journalNumber(line.day, storeCode), line.day, line.account, csvMoney(line.debit), csvMoney(line.credit), line.memo]),
  );
}

/** Each day's debit and credit totals, which should match. */
export function dayTotals(lines: JournalLine[]): { day: string; debits: number; credits: number }[] {
  const days = new Map<string, { day: string; debits: number; credits: number }>();
  for (const line of lines) {
    const totals = days.get(line.day) ?? { day: line.day, debits: 0, credits: 0 };
    totals.debits = roundCents(totals.debits + Number(line.debit ?? 0));
    totals.credits = roundCents(totals.credits + Number(line.credit ?? 0));
    days.set(line.day, totals);
  }
  return [...days.values()];
}

/**
 * The days that can be exported: a journal entry is for a whole day, so the
 * period stops at the start of today. Null when nothing's left (today only).
 */
export function wholeDays(range: DateRange | null, now: Date = new Date()): DateRange | null {
  if (!range) return null;
  const today = startOfLocalDay(now);
  const to = range.to > today ? today : range.to;
  return to > range.from ? { from: range.from, to } : null;
}
