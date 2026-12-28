// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../../app/StoreContext', () => ({ useStore: () => ({ store: { id: 'east', name: 'Eastside' } }) }));
const countWaitingAt = vi.fn(async () => 0);
vi.mock('../../lib/transfers', () => ({
  TRANSFERS_PATH: '/transfers',
  countWaitingAt: (...args: unknown[]) => countWaitingAt(...(args as [])),
}));
const { TransfersReminder } = await import('./TransfersReminder');

const show = () =>
  render(
    <MemoryRouter>
      <TransfersReminder />
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('says nothing when nothing is on the way', async () => {
  const { container } = show();
  await vi.waitFor(() => expect(countWaitingAt).toHaveBeenCalledWith('east'));
  expect(container.innerHTML).toBe('');
});

it('counts what is on the way here', async () => {
  countWaitingAt.mockResolvedValueOnce(2);
  show();
  expect(await screen.findByText(/2 transfers are on the way to Eastside/)).toBeTruthy();
  expect(screen.getByText('Check them in').getAttribute('href')).toBe('/transfers');
});
