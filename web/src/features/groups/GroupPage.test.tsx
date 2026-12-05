// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

const inserts: unknown[] = [];
let insertError: { message: string } | null = null;
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => ({
      insert: async (row: unknown) => {
        inserts.push(row);
        return { error: insertError };
      },
    }),
  },
}));
vi.mock('../../app/BackContext', () => ({ useBack: () => undefined }));
vi.mock('../../components/Dialog', () => ({ useDialog: () => ({ confirm: async () => true }) }));
vi.mock('../../components/CustomerSearchPicker', () => ({ CustomerSearchPicker: () => null }));

const { GroupPage } = await import('./GroupPage');

afterEach(() => {
  cleanup();
  inserts.length = 0;
  insertError = null;
});

function renderNew() {
  render(
    <MemoryRouter initialEntries={['/groups/new']}>
      <Routes>
        <Route path="/groups/:groupId" element={<GroupPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('GroupPage (new)', () => {
  it('creates a group with its pricing', async () => {
    renderNew();
    fireEvent.change(screen.getByPlaceholderText('Kim Tennis Academy'), { target: { value: 'Lions U12' } });
    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '10' } });
    fireEvent.change(screen.getByPlaceholderText('(usual price)'), { target: { value: '15' } });
    fireEvent.click(screen.getByText('Create group'));
    await waitFor(() => expect(inserts).toHaveLength(1));
    expect(inserts[0]).toMatchObject({
      name: 'Lions U12', kind: 'team', product_discount_percent: 10, stringing_labor_price: 15, is_active: true,
    });
  });

  it('says what\'s wrong instead of saving', () => {
    renderNew();
    fireEvent.click(screen.getByText('Create group'));
    expect(screen.getByText('Name: enter the coach, team or club name.')).toBeTruthy();
    expect(inserts).toHaveLength(0);
  });

  it('names a duplicate', async () => {
    insertError = { message: 'duplicate key value violates unique constraint "customer_groups_name_key"' };
    renderNew();
    fireEvent.change(screen.getByPlaceholderText('Kim Tennis Academy'), { target: { value: 'Lions' } });
    fireEvent.click(screen.getByText('Create group'));
    await waitFor(() => expect(screen.getByText('There is already a group with this name.')).toBeTruthy());
  });
});
