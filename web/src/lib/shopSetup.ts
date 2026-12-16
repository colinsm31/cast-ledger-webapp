// The guided setup checklist (0140–0141): which steps a new shop has done,
// worked out by the database from the shop's own data, plus the steps an
// admin ticked off by hand (reviewed, or not needed here).

import { supabase } from './supabase';

export type SetupStepKey = 'shop' | 'tax' | 'stringing' | 'categories' | 'staff' | 'drawers' | 'products';

export interface SetupStepInfo {
  key: SetupStepKey;
  title: string;
  description: string;
  /** Where the step is done. */
  path: string;
  linkLabel: string;
  /** The button that ticks the step off by hand. */
  tickLabel: string;
}

export const SETUP_STEPS: readonly SetupStepInfo[] = [
  {
    key: 'shop',
    title: 'Shop details',
    description: 'The shop’s name and address for receipts, and its time zone for cash drawers and the day close.',
    path: '/settings#shop',
    linkLabel: 'Open Settings',
    tickLabel: 'Mark done',
  },
  {
    key: 'tax',
    title: 'Sales tax',
    description: 'The tax rate, and whether stringing is taxed.',
    path: '/settings#taxes',
    linkLabel: 'Set the tax rate',
    tickLabel: 'No sales tax here',
  },
  {
    key: 'stringing',
    title: 'Stringing price',
    description: 'The labour charge added to the string price on a string job.',
    path: '/settings#stringing',
    linkLabel: 'Set the labour price',
    tickLabel: 'Not needed',
  },
  {
    key: 'categories',
    title: 'Categories',
    description:
      'The shop starts with Rackets, Strings, Grips, Balls, Shoes, Apparel, Bags and Accessories. Add your own, and rename or delete any except Strings, which string jobs use.',
    path: '/categories',
    linkLabel: 'Review categories',
    tickLabel: 'These are right',
  },
  {
    key: 'staff',
    title: 'Staff accounts',
    description: 'An account for each person who works the register.',
    path: '/users',
    linkLabel: 'Add staff',
    tickLabel: 'Just me',
  },
  {
    key: 'drawers',
    title: 'Cash drawers',
    description: 'The shop’s named cash drawers, each opened with a float and closed with a count.',
    path: '/settings#drawers',
    linkLabel: 'Add a drawer',
    tickLabel: 'No cash drawer',
  },
  {
    key: 'products',
    title: 'Products',
    description: 'Bring in your catalog and stock from your old system, or add products by hand.',
    path: '/import',
    linkLabel: 'Import products',
    tickLabel: 'Mark done',
  },
];

export interface SetupStepStatus {
  step: SetupStepKey;
  /** The shop's data shows it done. */
  done: boolean;
  /** An admin ticked it off by hand. */
  checked: boolean;
}

export async function fetchShopSetupStatus(): Promise<SetupStepStatus[]> {
  const { data, error } = await supabase.rpc('shop_setup_status');
  if (error) throw error;
  return (data ?? []) as SetupStepStatus[];
}

/** A step needs nothing more when the data shows it done or an admin ticked it off. */
export function isStepComplete(status: SetupStepStatus | undefined): boolean {
  return !!status && (status.done || status.checked);
}

/** How many steps need nothing more, out of all of them. */
export function setupProgress(statuses: readonly SetupStepStatus[]): { complete: number; total: number } {
  return { complete: statuses.filter(isStepComplete).length, total: SETUP_STEPS.length };
}

/**
 * Ticks one step off by hand, or undoes it; false when nothing was saved (not
 * an admin). Only that step changes (0150), so two tabs never undo each other.
 */
export async function setSetupStep(step: SetupStepKey, checked: boolean): Promise<boolean> {
  const { data, error } = await supabase.rpc('set_setup_step', { p_step: step, p_checked: checked });
  if (error) throw error;
  return data === true;
}

/** Saves when setup was finished (null = not yet); false when nothing was saved (not an admin). */
export async function saveSetupFinished(finishedAt: string | null): Promise<boolean> {
  const { data, error } = await supabase
    .from('settings')
    .update({ setup_finished_at: finishedAt, updated_at: new Date().toISOString() })
    .eq('id', true)
    .select('id');
  if (error) throw error;
  return !!data && data.length > 0;
}
