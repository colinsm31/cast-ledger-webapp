import { describe, expect, it, vi } from 'vitest';

let result: { data: unknown; error: unknown } = { data: [], error: null };
const query = { select: () => query, eq: async () => result };
vi.mock('./supabase', () => ({ supabase: { from: () => query } }));

const {
  EMPTY_GROUP_FORM,
  fetchCustomerGroups,
  groupKindLabel,
  groupPricingText,
  groupSaveError,
  groupToForm,
  parseGroupForm,
  toGroup,
} = await import('./customerGroups');

const group = {
  id: 'g1',
  name: 'Kim Academy',
  kind: 'coach' as const,
  contact_customer_id: 'c1',
  product_discount_percent: 10,
  stringing_labor_price: 15,
  is_active: true,
  notes: null,
  created_at: '2026-11-30T00:00:00Z',
  contact: { first_name: 'Coach', last_name: 'Kim' },
};

describe('group wording', () => {
  it('names kinds and pricing', () => {
    expect(groupKindLabel('club')).toBe('Club');
    expect(groupPricingText(group)).toBe('10% off products · $15.00 stringing labour');
    expect(groupPricingText({ product_discount_percent: 12.5, stringing_labor_price: null })).toBe('12.5% off products');
    expect(groupPricingText({ product_discount_percent: 0, stringing_labor_price: 0 })).toBe('$0.00 stringing labour');
    expect(groupPricingText({ product_discount_percent: 0, stringing_labor_price: null })).toBe('No group pricing');
  });
  it('turns refusals into plain words', () => {
    expect(groupSaveError({ message: 'duplicate key value violates unique constraint "customer_groups_name_key"' })).toBe(
      'There is already a group with this name.',
    );
    expect(groupSaveError({ message: 'duplicate key value violates unique constraint "customer_group_members_pkey"' })).toBe(
      'They are already in this group.',
    );
    expect(groupSaveError({ message: 'new row violates row-level security policy' })).toBe('Only admins can change groups.');
    expect(groupSaveError({ message: 'other' })).toBe('other');
    expect(groupSaveError(null)).toBe('Something went wrong.');
  });
});

describe('the group form', () => {
  it('round-trips a group', () => {
    expect(parseGroupForm(groupToForm(group))).toEqual({
      group: {
        name: 'Kim Academy', kind: 'coach', contact_customer_id: 'c1', product_discount_percent: 10,
        stringing_labor_price: 15, is_active: true, notes: null,
      },
    });
    expect(groupToForm(group)).toMatchObject({ contactName: 'Coach Kim', laborPrice: '15.00' });
  });
  it('tidies the name and needs one', () => {
    expect(parseGroupForm({ ...EMPTY_GROUP_FORM, name: '  Lions   U12 ' })).toMatchObject({ group: { name: 'Lions U12' } });
    expect(parseGroupForm(EMPTY_GROUP_FORM)).toEqual({ error: 'Name: enter the coach, team or club name.' });
    expect(parseGroupForm({ ...EMPTY_GROUP_FORM, name: 'x'.repeat(81) })).toEqual({ error: 'Name: use at most 80 characters.' });
  });
  it('needs a percent of 0 to 100, to the hundredth', () => {
    for (const discountPercent of ['101', '10.005', '-5', '10%']) {
      expect(parseGroupForm({ ...EMPTY_GROUP_FORM, name: 'A', discountPercent })).toEqual({
        error: 'Percent off products: enter 0 to 100, to the hundredth (0 for none).',
      });
    }
    expect(parseGroupForm({ ...EMPTY_GROUP_FORM, name: 'A', discountPercent: ' ' })).toMatchObject({ group: { product_discount_percent: 0 } });
  });
  it('takes a labour price in cents, or none', () => {
    expect(parseGroupForm({ ...EMPTY_GROUP_FORM, name: 'A', laborPrice: '$12.50' })).toMatchObject({ group: { stringing_labor_price: 12.5 } });
    expect(parseGroupForm({ ...EMPTY_GROUP_FORM, name: 'A', laborPrice: '' })).toMatchObject({ group: { stringing_labor_price: null } });
    for (const laborPrice of ['12.345', 'abc']) {
      expect(parseGroupForm({ ...EMPTY_GROUP_FORM, name: 'A', laborPrice })).toEqual({
        error: 'Stringing labour price: enter an amount like 15.00, or leave it empty for the usual price.',
      });
    }
  });
  it('limits notes', () => {
    expect(parseGroupForm({ ...EMPTY_GROUP_FORM, name: 'A', notes: 'x'.repeat(501) })).toEqual({ error: 'Notes: use at most 500 characters.' });
  });
});

describe('fetchCustomerGroups', () => {
  it('lists a customer\'s groups, active first, numbers as numbers', async () => {
    result = {
      data: [
        { customer_groups: { ...group, id: 'g2', name: 'Zebras', product_discount_percent: '5', stringing_labor_price: null } },
        { customer_groups: { ...group, id: 'g3', name: 'Alpha', is_active: false } },
        { customer_groups: null },
        { customer_groups: { ...group, stringing_labor_price: '15.00' } },
      ],
      error: null,
    };
    const groups = await fetchCustomerGroups('c2');
    expect(groups.map((g) => g.name)).toEqual(['Kim Academy', 'Zebras', 'Alpha']);
    expect(groups[1].product_discount_percent).toBe(5);
    expect(groups[0].stringing_labor_price).toBe(15);
  });
  it('throws a failed read', async () => {
    result = { data: null, error: new Error('down') };
    await expect(fetchCustomerGroups('c2')).rejects.toThrow('down');
  });
  it('toGroup keeps a missing labour price missing', () => {
    expect(toGroup({ ...group, stringing_labor_price: null }).stringing_labor_price).toBeNull();
  });
});
