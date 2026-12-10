// The player profile on a customer (0136): preferred strings and tensions,
// level and notes. Team, club and coach come from group memberships (0137).
import type { Customer, JsonValue } from '../types/domain';
import type { StringSetup } from '../features/stringjobs/stringSummary';

/** A preferred string as read with the customer. */
export interface PreferredString {
  brand: string | null;
  name: string;
  attributes: Record<string, JsonValue> | null;
}

export type ProfileCustomer = Pick<
  Customer,
  'preferred_main_product_id' | 'preferred_main_tension' | 'preferred_cross_product_id' | 'preferred_cross_tension' | 'play_level' | 'player_notes'
> & {
  preferred_main?: PreferredString | null;
  preferred_cross?: PreferredString | null;
};

/** The customer's columns plus their preferred strings. */
export const PROFILE_SELECT =
  '*, preferred_main:products!customers_preferred_main_product_id_fkey ( brand, name, attributes ), ' +
  'preferred_cross:products!customers_preferred_cross_product_id_fkey ( brand, name, attributes )';

/** A profile's limits, matching the database's (0136). */
export const TENSION_MIN = 10;
export const TENSION_MAX = 90;
export const PLAY_LEVEL_MAX = 40;
export const PLAYER_NOTES_MAX = 500;

function specsOf(string: PreferredString | null | undefined): Record<string, JsonValue> {
  return string?.attributes ?? {};
}

/**
 * The preferred setup as a job setup, for the drop-off form. Crosses left
 * empty string like the mains. Null when the profile has no setup at all.
 */
export function preferredSetup(customer: ProfileCustomer): StringSetup | null {
  const mains = customer.preferred_main ?? null;
  const crosses = customer.preferred_cross ?? mains;
  const mainTension = customer.preferred_main_tension != null ? Number(customer.preferred_main_tension) : null;
  const crossTension = customer.preferred_cross_tension != null ? Number(customer.preferred_cross_tension) : mainTension;
  if (!mains && !crosses && mainTension == null && crossTension == null) return null;
  return {
    main_brand: mains?.brand ?? null,
    main_string: mains?.name ?? null,
    main_specs: specsOf(mains),
    main_tension: mainTension,
    main_customer_supplied: false,
    cross_brand: crosses?.brand ?? null,
    cross_string: crosses?.name ?? null,
    cross_specs: specsOf(crosses),
    cross_tension: crossTension,
    cross_customer_supplied: false,
  };
}

export interface ProfileForm {
  mainProductId: string;
  mainTension: string;
  crossProductId: string;
  crossTension: string;
  playLevel: string;
  playerNotes: string;
}

export function profileToForm(customer: ProfileCustomer): ProfileForm {
  return {
    mainProductId: customer.preferred_main_product_id ?? '',
    mainTension: customer.preferred_main_tension != null ? String(Number(customer.preferred_main_tension)) : '',
    crossProductId: customer.preferred_cross_product_id ?? '',
    crossTension: customer.preferred_cross_tension != null ? String(Number(customer.preferred_cross_tension)) : '',
    playLevel: customer.play_level ?? '',
    playerNotes: customer.player_notes ?? '',
  };
}

export type ProfileUpdate = Pick<
  Customer,
  'preferred_main_product_id' | 'preferred_main_tension' | 'preferred_cross_product_id' | 'preferred_cross_tension' | 'play_level' | 'player_notes'
>;

function parseTension(text: string, side: string): number | null | { error: string } {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  if (!/^\d+(\.\d)?$/.test(trimmed) || value < TENSION_MIN || value > TENSION_MAX) {
    return { error: `${side} tension: enter ${TENSION_MIN} to ${TENSION_MAX} lbs, to a tenth (or leave it empty).` };
  }
  return value;
}

/** The columns to save, or what's wrong with the form. */
export function parseProfileForm(form: ProfileForm): { update: ProfileUpdate } | { error: string } {
  const mainTension = parseTension(form.mainTension, 'Mains');
  if (mainTension && typeof mainTension === 'object') return mainTension;
  const crossTension = parseTension(form.crossTension, 'Crosses');
  if (crossTension && typeof crossTension === 'object') return crossTension;
  const playLevel = form.playLevel.trim();
  if (playLevel.length > PLAY_LEVEL_MAX) return { error: `Level: use at most ${PLAY_LEVEL_MAX} characters.` };
  const playerNotes = form.playerNotes.trim();
  if (playerNotes.length > PLAYER_NOTES_MAX) return { error: `Notes: use at most ${PLAYER_NOTES_MAX} characters.` };
  return {
    update: {
      preferred_main_product_id: form.mainProductId || null,
      preferred_main_tension: mainTension,
      preferred_cross_product_id: form.crossProductId || null,
      preferred_cross_tension: crossTension,
      play_level: playLevel || null,
      player_notes: playerNotes || null,
    },
  };
}

/** One line for the customer page, e.g. "Luxilon ALU 16 @52 / RPM 17 @50"; null with no setup. */
export function preferredSetupText(customer: ProfileCustomer, summarize: (setup: StringSetup) => string): string | null {
  const setup = preferredSetup(customer);
  return setup ? summarize(setup) : null;
}
