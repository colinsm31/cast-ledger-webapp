// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SetupStepStatus } from '../../lib/shopSetup';

let statuses: SetupStepStatus[] = [];
let settings = { setup_finished_at: null as string | null };
const setSetupStep = vi.fn(async (..._args: unknown[]) => true);
const saveSetupFinished = vi.fn(async (..._args: unknown[]) => true);
const refreshRole = vi.fn();

vi.mock('../../lib/shopSetup', async (importActual) => ({
  ...(await importActual<typeof import('../../lib/shopSetup')>()),
  fetchShopSetupStatus: async () => statuses,
  setSetupStep: (...args: unknown[]) => setSetupStep(...args),
  saveSetupFinished: (...args: unknown[]) => saveSetupFinished(...args),
}));
vi.mock('../../lib/settings', () => ({ fetchSettings: async () => settings }));
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ refreshRole }) }));
vi.mock('../../app/BackContext', () => ({ useBack: () => undefined }));

const { SetupPage } = await import('./SetupPage');

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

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
    settings = { setup_finished_at: null };
    renderPage();
    expect(await screen.findByText(/1 of 7 steps done/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Set the tax rate' }).getAttribute('href')).toBe('/settings#taxes');
    expect(screen.getByRole('link', { name: 'Import products' }).getAttribute('href')).toBe('/import');
    // A step the data shows done has nothing to tick.
    expect(screen.getByTestId('setup-step-shop').textContent).not.toContain('Mark done');

    fireEvent.click(screen.getByRole('button', { name: 'Just me' }));
    await waitFor(() => expect(setSetupStep).toHaveBeenCalledWith('staff', true));
  });

  it('undoes a tick', async () => {
    statuses = [status('shop', true), status('tax', false, true)];
    settings = { setup_finished_at: null };
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(setSetupStep).toHaveBeenCalledWith('tax', false));
  });

  it('finishes setup', async () => {
    statuses = [status('shop', true)];
    settings = { setup_finished_at: null };
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Finish setup for now' }));
    await waitFor(() => expect(saveSetupFinished).toHaveBeenCalledWith(expect.any(String)));
  });

  it('has nothing to undo once the shop’s data shows a ticked step done', async () => {
    statuses = [status('tax', true, true)];
    settings = { setup_finished_at: null };
    renderPage();
    expect((await screen.findByTestId('setup-step-tax')).textContent).toContain('Done');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(screen.getByTestId('setup-step-tax').textContent).not.toContain('No sales tax here');
  });

  it('says so when nothing was saved, and reads the role again', async () => {
    statuses = [status('tax', false)];
    settings = { setup_finished_at: null };
    setSetupStep.mockResolvedValueOnce(false);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'No sales tax here' }));
    expect(await screen.findByText(/only admins can change the setup/)).toBeTruthy();
    expect(refreshRole).toHaveBeenCalled();
  });

  it('offers to show a finished setup on Home again', async () => {
    statuses = [];
    settings = { setup_finished_at: '2026-12-10T12:00:00Z' };
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Show it on Home again' }));
    await waitFor(() => expect(saveSetupFinished).toHaveBeenCalledWith(null));
  });
});
