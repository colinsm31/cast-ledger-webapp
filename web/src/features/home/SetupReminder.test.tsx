// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

let settings: { setup_finished_at: string | null } | null = null;
vi.mock('../../lib/settings', () => ({ useSettings: () => ({ settings }) }));

const { SetupReminder } = await import('./SetupReminder');

afterEach(cleanup);

function renderReminder() {
  return render(
    <MemoryRouter>
      <SetupReminder />
    </MemoryRouter>,
  );
}

describe('SetupReminder', () => {
  it('offers the checklist until setup is finished', () => {
    settings = { setup_finished_at: null };
    renderReminder();
    expect(screen.getByRole('link', { name: 'Finish setting up the shop' }).getAttribute('href')).toBe('/setup');
    cleanup();
    settings = { setup_finished_at: '2026-12-10T12:00:00Z' };
    renderReminder();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('shows nothing before settings load', () => {
    settings = null;
    renderReminder();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
