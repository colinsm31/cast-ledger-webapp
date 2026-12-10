// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SetupStepStatus } from '../../lib/shopSetup';

let statuses: SetupStepStatus[] = [];
let settings = { setup_checked_steps: [] as string[], setup_finished_at: null as string | null };
const saveShopSetup = vi.fn(async (_changes: unknown) => true);

vi.mock('../../lib/shopSetup', async (importActual) => ({
  ...(await importActual<typeof import('../../lib/shopSetup')>()),
  fetchShopSetupStatus: async () => statuses,
  saveShopSetup: (changes: unknown) => saveShopSetup(changes),
}));
vi.mock('../../lib/settings', () => ({ fetchSettings: async () => settings }));
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ refreshRole: vi.fn() }) }));
vi.mock('../../app/BackContext', () => ({ useBack: () => undefined }));

const { SetupPage } = await import('./SetupPage');

afterEach(cleanup);

function status(step: SetupStepStatus['step'], done: boolean, checked = false): SetupStepStatus {
  return { step, done, checked };
}

function renderPage() {
  return render(
    <MemoryRouter>
      <SetupPage />
    </MemoryRouter>,
  );
}

describe('SetupPage', () => {
  it('shows progress, links each step, and ticks a step off', async () => {
    statuses = [
      status('shop', true), status('tax', false), status('stringing', false), status('categories', false),
      status('staff', false), status('drawers', false), status('products', false),
    ];
    settings = { setup_checked_steps: [], setup_finished_at: null };
    renderPage();
    expect(await screen.findByText(/1 of 7 steps done/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Set the tax rate' }).getAttribute('href')).toBe('/settings#taxes');
    expect(screen.getByRole('link', { name: 'Import products' }).getAttribute('href')).toBe('/import');
    // A step the data shows done has nothing to tick.
    expect(screen.getByTestId('setup-step-shop').textContent).not.toContain('Mark done');

    fireEvent.click(screen.getByRole('button', { name: 'Just me' }));
    await waitFor(() => expect(saveShopSetup).toHaveBeenCalledWith({ setup_checked_steps: ['staff'] }));
  });

  it('undoes a tick and finishes setup', async () => {
    statuses = [status('shop', true), status('tax', false, true)];
    settings = { setup_checked_steps: ['tax'], setup_finished_at: null };
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(saveShopSetup).toHaveBeenCalledWith({ setup_checked_steps: [] }));
    fireEvent.click(screen.getByRole('button', { name: 'Finish setup for now' }));
    await waitFor(() =>
      expect(saveShopSetup).toHaveBeenCalledWith({ setup_finished_at: expect.any(String) as unknown }),
    );
  });

  it('offers to show a finished setup on Home again', async () => {
    statuses = [];
    settings = { setup_checked_steps: [], setup_finished_at: '2026-12-10T12:00:00Z' };
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Show it on Home again' }));
    await waitFor(() => expect(saveShopSetup).toHaveBeenCalledWith({ setup_finished_at: null }));
  });
});
