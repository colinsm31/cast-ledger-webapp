// The daily (X / Z) report (report_day, 0111): one business day in the shop's
// time zone, for printing at the close.

import { supabase } from './supabase';
import { deviceLocationId } from './deviceStore';
import { errorMessage } from './errors';
import { fromCents, toCents } from './saleMath';

export interface DayReportPayment {
  method: string;
  label: string;
  taken: number;
  given_back: number;
  net: number;
}

export interface DayReportCategory {
  name: string;
  sold: number;
  returned: number;
  net: number;
}

export interface DayReportDrawer {
  drawer: string;
  /** The drawer's store, on a report of several stores together (0156). */
  store?: string;
  opened_at: string;
  closed_at: string | null;
  float: number;
  cash_sales: number;
  cash_refunds: number;
  paid_in: number;
  paid_out: number;
  expected: number;
  counted: number | null;
  over_short: number | null;
}

export interface DayReport {
  day: string;
  time_zone: string;
  /** Totals are items + gift cards + tax, rounded on the server (0116). */
  sales: { count: number; items: number; gift_cards: number; tax: number; total: number };
  refunds: { count: number; items: number; gift_cards: number; tax: number; total: number };
  net: { items: number; tax: number; total: number };
  exchanges: { count: number; credit: number };
  payments: DayReportPayment[];
  categories: DayReportCategory[];
  drawers: DayReportDrawer[];
}

/** The day so far at one store: this device's unless another is named; null for every store together. */
export async function fetchDayReport(
  day: string,
  locationId: string | null = deviceLocationId(),
): Promise<DayReport> {
  const { data, error } = await supabase.rpc(
    'report_day',
    locationId ? { p_day: day, p_location_id: locationId } : { p_day: day },
  );
  if (error) throw new Error(`Couldn't load the daily report: ${errorMessage(error)}`);
  return data as DayReport;
}

/** Today's date ("2026-11-27") in the shop's time zone. */
export function shopToday(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** "Friday, November 27, 2026" for a "2026-11-27" business day. */
export function formatBusinessDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date)).toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

type SavedDayReport = Omit<DayReport, 'sales' | 'refunds' | 'net' | 'exchanges'> & {
  sales: Partial<DayReport['sales']>;
  refunds: Partial<DayReport['refunds']>;
  net?: Partial<DayReport['net']>;
  exchanges?: DayReport['exchanges'];
};

/**
 * A saved (Z) report with every total, worked out the way report_day does
 * (0116): totals = items + gift cards + tax; net = sales less refunds. Closes
 * saved before 0116 have no totals or net (4C review), and missing parts count
 * as $0.
 */
export function completeDayReport(saved: SavedDayReport): DayReport {
  const cents = (value: number | undefined) => toCents(Number(value ?? 0));
  const side = (part: Partial<DayReport['sales']>) => {
    const items = cents(part.items);
    const giftCards = cents(part.gift_cards);
    const tax = cents(part.tax);
    const total = part.total == null ? items + giftCards + tax : cents(part.total);
    return { count: Number(part.count ?? 0), items, gift_cards: giftCards, tax, total };
  };
  const sales = side(saved.sales);
  const refunds = side(saved.refunds);
  const asDollars = (part: ReturnType<typeof side>) => ({
    count: part.count,
    items: fromCents(part.items),
    gift_cards: fromCents(part.gift_cards),
    tax: fromCents(part.tax),
    total: fromCents(part.total),
  });
  return {
    ...saved,
    sales: asDollars(sales),
    refunds: asDollars(refunds),
    net: {
      items: saved.net?.items ?? fromCents(sales.items - refunds.items),
      tax: saved.net?.tax ?? fromCents(sales.tax - refunds.tax),
      total: saved.net?.total ?? fromCents(sales.total - refunds.total),
    },
    exchanges: saved.exchanges ?? { count: 0, credit: 0 },
    payments: saved.payments ?? [],
    categories: saved.categories ?? [],
    drawers: saved.drawers ?? [],
  };
}
