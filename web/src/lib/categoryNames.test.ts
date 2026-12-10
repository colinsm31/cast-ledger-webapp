import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabase: {} }));
const { categoryDeleteError } = await import('./categoryNames');

describe('categoryDeleteError', () => {
  it('explains a category that still has products', () => {
    expect(
      categoryDeleteError('update or delete on table "categories" violates foreign key constraint "products_category_id_fkey"'),
    ).toMatch(/has products/);
    expect(categoryDeleteError('23503')).toMatch(/has products/);
  });
  it('passes other errors through', () => {
    expect(categoryDeleteError('network down')).toBe('network down');
  });
});
