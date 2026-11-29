import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabase: {} }));

const { emptyVendorDraft, vendorDraftProblem, vendorPayload, vendorSaveError, vendorToDraft } = await import('./vendors');

describe('vendorDraftProblem', () => {
  it('needs a name', () => {
    expect(vendorDraftProblem({ ...emptyVendorDraft, name: '   ' })).toBe('Vendor name: enter a name.');
  });

  it('checks the email only when one is typed', () => {
    expect(vendorDraftProblem({ ...emptyVendorDraft, name: 'Supply Co' })).toBeNull();
    expect(vendorDraftProblem({ ...emptyVendorDraft, name: 'Supply Co', email: 'orders' })).toMatch(/^Email:/);
    expect(vendorDraftProblem({ ...emptyVendorDraft, name: 'Supply Co', email: 'orders@supply.test' })).toBeNull();
  });

  it('names the box that is too long', () => {
    expect(vendorDraftProblem({ ...emptyVendorDraft, name: 'Supply Co', terms: 'x'.repeat(101) })).toBe(
      'Terms: keep it to 100 characters.',
    );
  });
});

describe('vendorPayload', () => {
  it('trims, and saves blank boxes as empty', () => {
    expect(
      vendorPayload({ ...emptyVendorDraft, name: '  Supply Co ', terms: ' Net 30 ', phone: '   ', isActive: false }),
    ).toEqual({
      name: 'Supply Co',
      contact_name: null,
      email: null,
      phone: null,
      address: null,
      account_number: null,
      terms: 'Net 30',
      notes: null,
      is_active: false,
    });
  });

  it('round-trips a saved vendor through the form', () => {
    const vendor = {
      id: 'v-1',
      name: 'Supply Co',
      contact_name: 'Dana',
      email: null,
      phone: '555',
      address: null,
      account_number: 'A-1',
      terms: 'Net 30',
      notes: null,
      is_active: true,
      created_at: '2026-11-28T00:00:00Z',
    };
    const { id: _id, created_at: _created, ...saved } = vendor;
    expect(vendorPayload(vendorToDraft(vendor))).toEqual(saved);
  });
});

describe('vendorSaveError', () => {
  it('explains a duplicate name and a refused write', () => {
    expect(vendorSaveError({ code: '23505', message: 'duplicate key' })).toBe('A vendor with that name already exists.');
    expect(vendorSaveError({ code: '42501' })).toBe('Only admins can add or change vendors.');
    expect(vendorSaveError({ message: 'boom' })).toBe('boom');
  });
});
