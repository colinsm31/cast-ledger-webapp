// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

let settings: { setup_finished_at: string | null; time_zone: string | null } | null = null;
vi.mock('../../lib/settings', () => ({ useSettings: () => ({ settings }) }));

const { AdminReminder } = await import('./AdminReminder');

afterEach(cleanup);

function links(): (string | null)[] {
  cleanup();
  render(
    <MemoryRouter>
      <AdminReminder />
    </MemoryRouter>,
  );
  return screen.queryAllByRole('link').map((link) => link.getAttribute('href'));
}

describe('AdminReminder', () => {
  it('offers the checklist until setup is finished, and nothing else with it', () => {
    settings = { setup_finished_at: null, time_zone: null };
    expect(links()).toEqual(['/setup']);
  });

  it('then asks for the time zone until it is set', () => {
    settings = { setup_finished_at: '2026-12-10T12:00:00Z', time_zone: null };
    expect(links()).toEqual(['/settings#shop']);
    settings = { setup_finished_at: '2026-12-10T12:00:00Z', time_zone: 'America/Chicago' };
    expect(links()).toEqual([]);
  });

  it('says nothing while settings load', () => {
    settings = null;
    expect(links()).toEqual([]);
  });
});
