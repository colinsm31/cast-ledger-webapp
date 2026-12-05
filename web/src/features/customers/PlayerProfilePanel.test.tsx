// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const updates: unknown[] = [];
let updateError: { message: string } | null = null;
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => ({
      update: (values: unknown) => {
        updates.push(values);
        return { eq: async () => ({ error: updateError }) };
      },
    }),
  },
}));
const fetchStrings = vi.fn();
vi.mock('../../lib/paging', () => ({
  fetchAllRowsResult: async () => (fetchStrings(), {
    data: [
      { id: 's1', brand: 'Luxilon', name: 'ALU Power', attributes: { gauge: '16L' }, sell_price: 20, is_active: true, categories: { name: 'Strings' } },
      { id: 's2', brand: 'Old', name: 'Gone', attributes: {}, sell_price: 20, is_active: false, categories: { name: 'Strings' } },
      { id: 'r1', brand: 'Head', name: 'Speed', attributes: {}, sell_price: 200, is_active: true, categories: { name: 'Racquets' } },
    ],
    error: null,
  }),
}));
vi.mock('../lookups/PickOrAdd', () => ({
  PickOrAdd: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Level" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

const { PlayerProfilePanel } = await import('./PlayerProfilePanel');

afterEach(() => {
  cleanup();
  updates.length = 0;
  updateError = null;
});

const customer = {
  preferred_main_product_id: 's1',
  preferred_main_tension: 52,
  preferred_cross_product_id: null,
  preferred_cross_tension: null,
  play_level: '3.5',
  player_notes: 'Likes it tight',
  preferred_main: { brand: 'Luxilon', name: 'ALU Power', attributes: { gauge: '16L' } },
  preferred_cross: null,
};

describe('PlayerProfilePanel', () => {
  it('shows the profile', () => {
    render(<PlayerProfilePanel customerId="c1" customer={customer} onSaved={vi.fn()} />);
    expect(screen.getByText(/Luxilon ALU Power/)).toBeTruthy();
    expect(screen.getByText('3.5')).toBeTruthy();
    expect(screen.getByText('Likes it tight')).toBeTruthy();
  });

  it('edits and saves it, offering only active strings', async () => {
    const onSaved = vi.fn();
    render(<PlayerProfilePanel customerId="c1" customer={customer} onSaved={onSaved} />);
    fireEvent.click(screen.getByText('Edit'));
    await waitFor(() => expect(screen.getAllByText('Luxilon ALU Power 16L').length).toBe(2));
    expect(screen.queryByText(/Old Gone/)).toBeNull();
    expect(screen.queryByText(/Head Speed/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Crosses tension'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('Level'), { target: { value: '4.0' } });
    fireEvent.click(screen.getByText('Save profile'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(updates).toEqual([
      {
        preferred_main_product_id: 's1',
        preferred_main_tension: 52,
        preferred_cross_product_id: null,
        preferred_cross_tension: 50,
        play_level: '4.0',
        player_notes: 'Likes it tight',
      },
    ]);
  });

  it('loads the strings once while editing, not on every keystroke', async () => {
    fetchStrings.mockClear();
    render(<PlayerProfilePanel customerId="c1" customer={customer} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByText('Edit'));
    await waitFor(() => expect(screen.getAllByText('Luxilon ALU Power 16L').length).toBe(2));
    for (const tension of ['5', '50', '50.5']) {
      fireEvent.change(screen.getByLabelText('Crosses tension'), { target: { value: tension } });
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchStrings).toHaveBeenCalledTimes(1);
  });

  it('says what\'s wrong instead of saving', async () => {
    render(<PlayerProfilePanel customerId="c1" customer={customer} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.change(screen.getByLabelText('Mains tension'), { target: { value: '120' } });
    fireEvent.click(screen.getByText('Save profile'));
    expect(screen.getByText('Mains tension: enter 10 to 90 lbs, to a tenth (or leave it empty).')).toBeTruthy();
    expect(updates).toEqual([]);
  });

  it('shows the database\'s refusal', async () => {
    updateError = { message: 'nope' };
    render(<PlayerProfilePanel customerId="c1" customer={customer} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.click(screen.getByText('Save profile'));
    await waitFor(() => expect(screen.getByText('nope')).toBeTruthy());
  });
});
