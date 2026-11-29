import { afterEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

const { completeDayReport, fetchDayReport, formatBusinessDay, shopToday } = await import('./dayReport');

afterEach(() => vi.clearAllMocks());

describe('completeDayReport', () => {
  const base = { day: '2026-11-20', time_zone: 'America/Chicago', payments: [], categories: [], drawers: [] };

  it('fills in the totals and net a close saved before 0116 lacks, in whole cents', () => {
    const report = completeDayReport({
      ...base,
      sales: { count: 3, items: 60.1, gift_cards: 25, tax: 4.96 },
      refunds: { count: 1, items: 20.2, tax: 1.67 },
    });
    expect(report.sales.total).toBe(90.06);
    expect(report.refunds).toEqual({ count: 1, items: 20.2, gift_cards: 0, tax: 1.67, total: 21.87 });
    expect(report.net).toEqual({ items: 39.9, tax: 3.29, total: 68.19 });
    expect(report.exchanges).toEqual({ count: 0, credit: 0 });
  });

  it('keeps the totals a newer close saved', () => {
    const saved = {
      ...base,
      sales: { count: 1, items: 10, gift_cards: 0, tax: 0.83, total: 10.83 },
      refunds: { count: 0, items: 0, gift_cards: 0, tax: 0, total: 0 },
      net: { items: 10, tax: 0.83, total: 10.83 },
      exchanges: { count: 1, credit: 5 },
    };
    expect(completeDayReport(saved)).toEqual(saved);
  });
});

describe('dayReport', () => {
  it('loads a day\'s report and says when it can\'t', async () => {
    rpc.mockResolvedValueOnce({ data: { day: '2026-11-27' }, error: null });
    await expect(fetchDayReport('2026-11-27')).resolves.toEqual({ day: '2026-11-27' });
    expect(rpc).toHaveBeenCalledWith('report_day', { p_day: '2026-11-27' });
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'offline' } });
    await expect(fetchDayReport('2026-11-27')).rejects.toThrow("Couldn't load the daily report: offline");
  });

  it('finds today in the shop\'s time zone, not the computer\'s', () => {
    const lateEvening = new Date('2026-11-28T03:00:00Z');
    expect(shopToday('America/Chicago', lateEvening)).toBe('2026-11-27');
    expect(shopToday('UTC', lateEvening)).toBe('2026-11-28');
  });

  it('writes a business day out in full', () => {
    expect(formatBusinessDay('2026-11-27')).toBe('Friday, November 27, 2026');
  });
});
