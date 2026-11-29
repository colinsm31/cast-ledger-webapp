// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

const main = { id: 'd-1', name: 'Main drawer', is_active: true };
const back = { id: 'd-2', name: 'Back counter', is_active: true };
let drawers = [main];
let openDrawerIds: string[] = [];
let openedOn = '2099-01-01';
const fetchDrawers = vi.fn(async () => drawers);
vi.mock('../../lib/drawers', async (original) => ({
  ...(await original<typeof import('../../lib/drawers')>()),
  fetchDrawers: () => fetchDrawers(),
  fetchOpenSessions: vi.fn(async () => openDrawerIds.map((drawer_id) => ({ drawer_id, business_day: openedOn }))),
}));

const { RegisterDrawerNotice } = await import('./RegisterDrawerNotice');

function renderNotice(cashNeedsDrawer = true, timeZone: string | null = 'America/Chicago') {
  return render(
    <MemoryRouter>
      <RegisterDrawerNotice settings={{ cash_needs_drawer: cashNeedsDrawer, time_zone: timeZone }} />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  drawers = [main];
  openDrawerIds = [];
  openedOn = '2099-01-01';
});

describe('RegisterDrawerNotice', () => {
  it('says the drawer is closed, with a link to open it', async () => {
    renderNotice();
    expect(await screen.findByText(/cash drawer isn't open/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to the cash drawer' }).getAttribute('href')).toBe('/drawer');
  });

  it('asks for the register\'s drawer when several are open', async () => {
    drawers = [main, back];
    openDrawerIds = ['d-1', 'd-2'];
    renderNotice();
    expect(await screen.findByText(/Choose this register's drawer/)).toBeTruthy();
  });

  it('says nothing while the drawer is open', async () => {
    openDrawerIds = ['d-1'];
    renderNotice();
    await vi.waitFor(() => expect(fetchDrawers).toHaveBeenCalled());
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('says a drawer open from an earlier day takes no cash until it\'s closed and opened again', async () => {
    openDrawerIds = ['d-1'];
    openedOn = '2020-01-01';
    renderNotice();
    expect(await screen.findByText(/opened on an earlier day and is still open/)).toBeTruthy();
  });

  it('checks nothing when the shop doesn\'t need a drawer for cash', () => {
    renderNotice(false);
    expect(fetchDrawers).not.toHaveBeenCalled();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
