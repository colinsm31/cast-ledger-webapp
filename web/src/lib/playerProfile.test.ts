import { describe, expect, it } from 'vitest';
import { parseProfileForm, preferredSetup, preferredSetupText, profileToForm, type ProfileCustomer } from './playerProfile';

const empty: ProfileCustomer = {
  preferred_main_product_id: null,
  preferred_main_tension: null,
  preferred_cross_product_id: null,
  preferred_cross_tension: null,
  play_level: null,
  player_notes: null,
};
const alu = { brand: 'Luxilon', name: 'ALU Power', attributes: { gauge: '16L' } };
const vs = { brand: 'Babolat', name: 'VS Touch', attributes: { gauge: '16' } };

describe('preferredSetup', () => {
  it('is nothing for an empty profile', () => {
    expect(preferredSetup(empty)).toBeNull();
  });
  it('gives a hybrid as each side', () => {
    expect(
      preferredSetup({ ...empty, preferred_main: vs, preferred_main_tension: 55, preferred_cross: alu, preferred_cross_tension: 52 }),
    ).toEqual({
      main_brand: 'Babolat', main_string: 'VS Touch', main_specs: { gauge: '16' }, main_tension: 55, main_customer_supplied: false,
      cross_brand: 'Luxilon', cross_string: 'ALU Power', cross_specs: { gauge: '16L' }, cross_tension: 52, cross_customer_supplied: false,
    });
  });
  it('strings empty crosses like the mains', () => {
    const setup = preferredSetup({ ...empty, preferred_main: alu, preferred_main_tension: 52 });
    expect(setup).toMatchObject({ cross_string: 'ALU Power', cross_tension: 52 });
  });
  it('keeps a tension on its own', () => {
    expect(preferredSetup({ ...empty, preferred_main_tension: 50 })).toMatchObject({ main_string: null, main_tension: 50, cross_tension: 50 });
  });
  it('summarizes for the customer page', () => {
    expect(preferredSetupText(empty, () => 'x')).toBeNull();
    expect(preferredSetupText({ ...empty, preferred_main: alu }, (s) => s.main_string ?? '')).toBe('ALU Power');
  });
});

describe('the profile form', () => {
  it('round-trips a profile', () => {
    const profile = { ...empty, preferred_main_product_id: 'p1', preferred_main_tension: 52.5, play_level: '3.5', player_notes: 'Tight' };
    expect(parseProfileForm(profileToForm(profile))).toEqual({
      update: { ...empty, preferred_main_product_id: 'p1', preferred_main_tension: 52.5, play_level: '3.5', player_notes: 'Tight' },
    });
  });
  it('saves blanks as none', () => {
    expect(parseProfileForm({ mainProductId: '', mainTension: ' ', crossProductId: '', crossTension: '', playLevel: ' ', playerNotes: '' })).toEqual({
      update: empty,
    });
  });
  it('needs tensions of 10 to 90 lbs, to a tenth', () => {
    const form = profileToForm(empty);
    for (const mainTension of ['9', '91', '52.25', 'abc', '-50']) {
      expect(parseProfileForm({ ...form, mainTension })).toEqual({
        error: 'Mains tension: enter 10 to 90 lbs, to a tenth (or leave it empty).',
      });
    }
    expect(parseProfileForm({ ...form, crossTension: '100' })).toEqual({
      error: 'Crosses tension: enter 10 to 90 lbs, to a tenth (or leave it empty).',
    });
  });
  it('limits the level and notes', () => {
    const form = profileToForm(empty);
    expect(parseProfileForm({ ...form, playLevel: 'x'.repeat(41) })).toEqual({ error: 'Level: use at most 40 characters.' });
    expect(parseProfileForm({ ...form, playerNotes: 'x'.repeat(501) })).toEqual({ error: 'Notes: use at most 500 characters.' });
  });
});
