// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

type Answer = { data: unknown; error: { message: string } | null };
let deleteAnswer: Answer = { data: [], error: null };
const deleted: string[] = [];
const category = { id: 'c1', name: 'Bags', sort_order: 1 };
const attributes = [{ id: 'a1', category_id: 'c1', name: 'size', value_type: 'text', unit: null, required: false, enum_values: null, sort_order: 1 }];

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const list = { order: () => list, then: (done: (answer: Answer) => unknown) => Promise.resolve({ data: attributes, error: null }).then(done) };
      return {
        select: () => ({ eq: () => ({ ...list, order: () => list, single: async () => ({ data: category, error: null }) }) }),
        delete: () => ({
          eq: () => ({
            select: async () => {
              deleted.push(table);
              return deleteAnswer;
            },
          }),
        }),
      };
    },
  },
}));
const refreshRole = vi.fn();
const confirm = vi.fn(async () => true);
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ refreshRole }) }));
vi.mock('../../app/BackContext', () => ({ useBack: () => undefined }));
vi.mock('../../components/Dialog', () => ({ useDialog: () => ({ confirm }) }));

const { CategoryDetailPage } = await import('./CategoryDetailPage');

afterEach(() => {
  cleanup();
  deleted.length = 0;
  category.name = 'Bags';
  vi.clearAllMocks();
});

async function renderPage() {
  render(
    <MemoryRouter initialEntries={['/categories/c1']}>
      <Routes>
        <Route path="/categories" element={<p>All categories</p>} />
        <Route path="/categories/:categoryId" element={<CategoryDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByText(category.name);
}
const deleteButtons = () => screen.getAllByRole('button', { name: 'Delete' });

describe('CategoryDetailPage deletes', () => {
  it('goes back to the list once the category is gone', async () => {
    deleteAnswer = { data: [{ id: 'c1' }], error: null };
    await renderPage();
    fireEvent.click(deleteButtons()[0]);
    expect(await screen.findByText('All categories')).toBeTruthy();
    expect(deleted).toEqual(['categories']);
  });

  it('keeps it when the admin changes their mind', async () => {
    confirm.mockResolvedValueOnce(false);
    await renderPage();
    fireEvent.click(deleteButtons()[0]);
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(deleted).toEqual([]);
  });

  it('explains a category that has products', async () => {
    deleteAnswer = { data: null, error: { message: 'violates foreign key constraint "products_category_id_fkey"' } };
    await renderPage();
    fireEvent.click(deleteButtons()[0]);
    expect(await screen.findByText(/This category has products/)).toBeTruthy();
  });

  it('never says a category or attribute went when nothing was deleted', async () => {
    deleteAnswer = { data: [], error: null };
    await renderPage();
    fireEvent.click(deleteButtons()[0]);
    expect(await screen.findByText(/The category wasn't deleted/)).toBeTruthy();
    fireEvent.click(deleteButtons()[1]);
    expect(await screen.findByText(/The attribute wasn't deleted/)).toBeTruthy();
    expect(refreshRole).toHaveBeenCalledTimes(2);
  });

  it('offers neither rename nor delete for Strings', async () => {
    category.name = 'Strings';
    await renderPage();
    expect(screen.queryByRole('button', { name: 'Rename' })).toBeNull();
    // Only its attribute's Delete is left.
    expect(deleteButtons()).toHaveLength(1);
  });
});
