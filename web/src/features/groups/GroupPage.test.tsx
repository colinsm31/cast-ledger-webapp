// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

const inserts: unknown[] = [];
const members = Promise.resolve({ data: [], error: null });
const savedGroup = {
  id: 'g1', name: 'Lions', kind: 'team', product_discount_percent: 10, stringing_labor_price: null, notes: 'Old',
  is_active: true, contact_customer_id: null, contact: null,
};
let updateAnswer: Promise<{ data: unknown; error: null }> = Promise.resolve({ data: [{ id: 'g1' }], error: null });
let insertError: { message: string } | null = null;
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: (columns: string) => ({
        // The group itself, or its members.
        eq: () => (columns.includes('customers (') && !columns.includes('name') ? members : { single: async () => ({ data: savedGroup, error: null }), then: members.then.bind(members) }),
      }),
      update: () => ({ eq: () => ({ select: () => updateAnswer }) }),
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

function renderNew(path = '/groups/new') {
  render(
    <MemoryRouter initialEntries={[path]}>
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

describe('GroupPage (saving)', () => {
  it('keeps what was typed while the save was on its way, and says it isn’t saved', async () => {
    let answer: (value: { data: unknown; error: null }) => void = () => undefined;
    updateAnswer = new Promise((resolve) => (answer = resolve));
    renderNew('/groups/g1');
    const name = (await screen.findByPlaceholderText('Kim Tennis Academy')) as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'Lions U12 ' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }));
    fireEvent.change(name, { target: { value: 'Lions U14' } });
    answer({ data: [{ id: 'g1' }], error: null });
    expect(await screen.findByText(/not what you changed since/)).toBeTruthy();
    expect(name.value).toBe('Lions U14');

    // Nothing typed meanwhile: the saved (trimmed) name is shown.
    updateAnswer = Promise.resolve({ data: [{ id: 'g1' }], error: null });
    fireEvent.change(name, { target: { value: 'Tigers ' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }));
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(name.value).toBe('Tigers');
  });
});
