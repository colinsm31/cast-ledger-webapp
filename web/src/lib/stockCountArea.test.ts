import { describe, expect, it } from 'vitest';
import { brandsInCategories } from './stockCountArea';

describe('brandsInCategories', () => {
  const products = [
    { category_id: 'strings', brand: 'Wilson ' },
    { category_id: 'strings', brand: 'babolat' },
    { category_id: 'grips', brand: null },
    { category_id: 'grips', brand: 'Wilson' },
  ];

  it('lists the brands of every product when no category is chosen, no brand last', () => {
    expect(brandsInCategories(products, [])).toEqual(['babolat', 'Wilson', '']);
  });

  it('lists only the brands in the chosen categories', () => {
    expect(brandsInCategories(products, ['strings'])).toEqual(['babolat', 'Wilson']);
  });
});
