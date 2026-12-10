import { describe, expect, it, vi } from 'vitest';

let result: { data: unknown; error: unknown } = { data: [], error: null };
const update = vi.fn();
const query = {
  update: (changes: unknown) => {
    update(changes);
    return query;
  },
  eq: () => query,
  select: async () => result,
};
const rpc = vi.fn(async () => result);
vi.mock('./supabase', () => ({ supabase: { from: () => query, rpc } }));

const { SETUP_STEPS, fetchShopSetupStatus, isStepComplete, saveShopSetup, setupProgress, toggleCheckedStep } =
  await import('./shopSetup');

describe('setup steps', () => {
  it('lists every step the database reports, once', () => {
    expect(SETUP_STEPS.map((s) => s.key)).toEqual([
      'shop', 'tax', 'stringing', 'categories', 'staff', 'drawers', 'products',
    ]);
  });

  it('counts a step complete when done or ticked off', () => {
    expect(isStepComplete(undefined)).toBe(false);
    expect(isStepComplete({ step: 'tax', done: false, checked: false })).toBe(false);
    expect(isStepComplete({ step: 'tax', done: true, checked: false })).toBe(true);
    expect(isStepComplete({ step: 'tax', done: false, checked: true })).toBe(true);
    expect(
      setupProgress([
        { step: 'shop', done: true, checked: false },
        { step: 'tax', done: false, checked: true },
        { step: 'staff', done: false, checked: false },
      ]),
    ).toEqual({ complete: 2, total: 7 });
  });

  it('ticks and unticks a step without repeats', () => {
    expect(toggleCheckedStep(['tax'], 'staff', true)).toEqual(['tax', 'staff']);
    expect(toggleCheckedStep(['tax', 'staff'], 'staff', true)).toEqual(['tax', 'staff']);
    expect(toggleCheckedStep(['tax', 'staff'], 'tax', false)).toEqual(['staff']);
  });
});

describe('loading and saving', () => {
  it('reads the status from the database', async () => {
    result = { data: [{ step: 'shop', done: true, checked: false }], error: null };
    await expect(fetchShopSetupStatus()).resolves.toEqual([{ step: 'shop', done: true, checked: false }]);
    expect(rpc).toHaveBeenCalledWith('shop_setup_status');
    result = { data: null, error: new Error('Only admins can see the shop setup checklist') };
    await expect(fetchShopSetupStatus()).rejects.toThrow('Only admins');
  });

  it('reports whether a save changed the row', async () => {
    result = { data: [{ id: true }], error: null };
    await expect(saveShopSetup({ setup_checked_steps: ['tax'] })).resolves.toBe(true);
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ setup_checked_steps: ['tax'] }));
    result = { data: [], error: null };
    await expect(saveShopSetup({ setup_finished_at: null })).resolves.toBe(false);
    result = { data: null, error: new Error('boom') };
    await expect(saveShopSetup({ setup_finished_at: null })).rejects.toThrow('boom');
  });
});
