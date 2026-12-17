// @vitest-environment jsdom
// The end of the day with one store and with several (0156).
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleReport } from './dayReportFixture';

const main = { id: 'main', name: 'Main store' };
const east = { id: 'east', name: 'Eastside' };
let stores = [main, east];
vi.mock('../../app/StoreContext', () => ({ useStore: () => ({ store: stores[0], stores, hasSeveral: stores.length > 1 }) }));
vi.mock('../../app/BackContext', () => ({ useBack: () => {} }));
let isAdmin = true;
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ isAdmin }) }));
vi.mock('../../components/Dialog', () => ({ useDialog: () => ({ confirm: vi.fn() }) }));
vi.mock('../../lib/settings', () => ({
  useSettings: () => ({ settings: { time_zone: 'America/Chicago', shop_name: 'Ace Racquets' } }),
}));
vi.mock('../../lib/drawers', async (original) => ({
  ...(await original<typeof import('../../lib/drawers')>()),
  fetchDrawers: vi.fn(async () => []),
  fetchOpenSessions: vi.fn(async () => []),
}));
const fetchDayReport = vi.fn();
vi.mock('../../lib/dayReport', async (original) => ({
  ...(await original<typeof import('../../lib/dayReport')>()),
  shopToday: () => '2026-11-27',
  fetchDayReport: (...args: unknown[]) => fetchDayReport(...args),
}));
const fetchStoresClosed = vi.fn(async () => new Map([['east', '2026-11-27T23:30:00Z']]));
const fetchPrintableDayReport = vi.fn(async () => ({ report: sampleReport, close: null }));
vi.mock('../../lib/dayCloses', async (original) => ({
  ...(await original<typeof import('../../lib/dayCloses')>()),
  fetchRecentCloses: vi.fn(async () => []),
  fetchUnclosedDays: vi.fn(async () => []),
  fetchStoresClosed: () => fetchStoresClosed(),
  fetchPrintableDayReport: () => fetchPrintableDayReport(),
}));
const { EndOfDayPage } = await import('./EndOfDayPage');
const { DayReportPage } = await import('./DayReportPage');

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/end-of-day" element={<EndOfDayPage />} />
        <Route path="/end-of-day/:day/report" element={<DayReportPage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  stores = [main, east];
  isAdmin = true;
  const [drawer] = sampleReport.drawers;
  fetchDayReport.mockResolvedValue({
    ...sampleReport,
    drawers: [{ ...drawer, store: 'Main store' }, { ...drawer, store: 'Eastside' }],
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('several stores', () => {
  it('names this store and shows an admin which stores have closed', async () => {
    open('/end-of-day');
    expect(await screen.findByText('Main store today, Friday, November 27, 2026')).toBeTruthy();
    expect(await screen.findByText('not closed yet')).toBeTruthy();
    expect(screen.getByText(/^closed Nov/)).toBeTruthy();
    expect(screen.getByText('Report for all stores together').getAttribute('href')).toBe(
      '/end-of-day/2026-11-27/report?stores=all',
    );
  });

  it('says when it can\'t tell which have closed', async () => {
    fetchStoresClosed.mockRejectedValueOnce(new Error("Couldn't check which stores are closed: offline"));
    open('/end-of-day');
    expect(await screen.findByText(/which stores are closed: offline/)).toBeTruthy();
  });

  it('keeps the combined view to admins', async () => {
    isAdmin = false;
    open('/end-of-day');
    await screen.findByText(/Main store today/);
    expect(screen.queryByText('All stores today')).toBeNull();
    cleanup();
    open('/end-of-day/2026-11-27/report?stores=all');
    expect(await screen.findByText('Main store')).toBeTruthy();
    expect(screen.queryByText('All stores together')).toBeNull();
    expect(fetchDayReport).not.toHaveBeenCalledWith('2026-11-27', null);
  });

  it('prints every store together, naming each drawer\'s store, or just this one', async () => {
    open('/end-of-day/2026-11-27/report?stores=all');
    expect(await screen.findByText('All stores together')).toBeTruthy();
    expect(screen.getByText('Daily report')).toBeTruthy();
    expect(screen.queryByText(/not closed yet/)).toBeNull();
    expect(screen.getByText(/^Eastside: /)).toBeTruthy();
    expect(fetchDayReport).toHaveBeenCalledWith('2026-11-27', null);
    cleanup();
    open('/end-of-day/2026-11-27/report');
    expect(await screen.findByText('Main store')).toBeTruthy();
    expect(fetchPrintableDayReport).toHaveBeenCalledOnce();
  });
});

it('mentions no store while there is only one', async () => {
  stores = [main];
  open('/end-of-day');
  expect(await screen.findByText('Today, Friday, November 27, 2026')).toBeTruthy();
  expect(screen.queryByText(/store/i)).toBeNull();
  cleanup();
  open('/end-of-day/2026-11-27/report?stores=all');
  expect(await screen.findByText('Day so far (X report)')).toBeTruthy();
  expect(screen.queryByText(/store/i)).toBeNull();
  expect(fetchDayReport).not.toHaveBeenCalled();
});
