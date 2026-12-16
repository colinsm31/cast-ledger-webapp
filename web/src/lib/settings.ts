import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { errorMessage } from './errors';
import { hasSubCent } from './money';
import { browserTimeZone } from './reportPeriod';
import { STATUS_LINK_BASE_PATTERN } from './jobStatus';
import type { SetupStepKey } from './shopSetup';

/** The QuickBooks account each daily-summary figure posts to (0101). */
export const QB_ACCOUNT_FIELDS = [
  { key: 'qb_cash_account', label: 'Cash' },
  { key: 'qb_card_account', label: 'Card payments' },
  { key: 'qb_check_account', label: 'Checks' },
  { key: 'qb_gift_card_account', label: 'Gift card liability' },
  { key: 'qb_store_credit_account', label: 'Store credit liability' },
  { key: 'qb_sales_tax_account', label: 'Sales tax payable' },
  { key: 'qb_sales_account', label: 'Item sales income' },
  { key: 'qb_stringing_account', label: 'Stringing income' },
] as const;

export type QbAccountKey = (typeof QB_ACCOUNT_FIELDS)[number]['key'];
export type QbAccounts = Record<QbAccountKey, string>;

/** An account name's longest length, matching the database's (0101). */
export const QB_ACCOUNT_MAX = 100;

export interface Settings extends QbAccounts {
  tax_rate: number; // percent
  tax_stringing: boolean;
  stringing_labor: number;
  default_reorder_point: number | null;
  block_oversell: boolean;
  week_starts_monday: boolean;
  accept_checks: boolean;
  /** Percent below catalog price staff can sell without an admin's approval. */
  staff_discount_cap: number;
  /** Receipt text (0059); null when not set. */
  shop_name: string | null;
  shop_address: string | null;
  return_policy: string | null;
  receipt_footer: string | null;
  /** Hours a held ticket is kept before it expires (0061). */
  held_ticket_hours: number;
  /** Hours after drop-off a string job is promised by default (0063). */
  stringing_turnaround_hours: number;
  /** Days a demo loan lasts by default (0071). */
  demo_loan_days: number;
  /** The "stringing ready" message templates (0086). */
  ready_email_subject: string;
  ready_email_body: string;
  ready_sms_body: string;
  /** The shop's time zone, e.g. "America/Chicago" (0108); null until an admin sets it. */
  time_zone: string | null;
  /** Cash can only be taken or given back while the register's drawer is open (0109). */
  cash_needs_drawer: boolean;
  /** The shop's web address for customer job links (0135); null = links off. */
  status_link_base_url: string | null;
  /** Days a job link keeps working after pickup or cancel (0135). */
  status_link_days: number;
  /** When an admin finished the setup checklist (0140); null = still offered on Home. */
  setup_finished_at: string | null;
  /** Setup steps an admin ticked off by hand (0141). */
  setup_checked_steps: SetupStepKey[];
}

interface SettingsRow extends QbAccounts {
  tax_rate: number | string;
  tax_stringing: boolean;
  stringing_labor: number | string;
  default_reorder_point: number | null;
  block_oversell: boolean;
  week_starts_monday: boolean;
  accept_checks: boolean;
  staff_discount_cap: number | string;
  shop_name: string | null;
  shop_address: string | null;
  return_policy: string | null;
  receipt_footer: string | null;
  held_ticket_hours: number;
  stringing_turnaround_hours: number;
  demo_loan_days: number;
  ready_email_subject: string;
  ready_email_body: string;
  ready_sms_body: string;
  time_zone: string | null;
  cash_needs_drawer: boolean;
  status_link_base_url: string | null;
  status_link_days: number;
  setup_finished_at: string | null;
  setup_checked_steps: SetupStepKey[] | null;
}

/**
 * Whether cash needs this register's drawer open: the shop's setting, once its
 * time zone is set (drawers can't be opened before that, 0114).
 */
export function cashNeedsOpenDrawer(settings: Pick<Settings, 'cash_needs_drawer' | 'time_zone'> | null): boolean {
  return Boolean(settings?.cash_needs_drawer && settings.time_zone);
}

export const SETTINGS_LOAD_ERROR = "Couldn't load the shop settings";

// Throws if the settings can't be read: there are no defaults to fall back on,
// so a failed load never shows up as 0% tax (code review #11).
export async function fetchSettings(): Promise<Settings> {
  const { data, error } = await supabase.from('settings').select('*').eq('id', true).maybeSingle();
  if (error) throw new Error(`${SETTINGS_LOAD_ERROR}: ${errorMessage(error)}`);
  if (!data) throw new Error(`${SETTINGS_LOAD_ERROR}: the settings row is missing.`);
  const r = data as SettingsRow;
  return {
    tax_rate: Number(r.tax_rate),
    tax_stringing: r.tax_stringing,
    stringing_labor: Number(r.stringing_labor),
    default_reorder_point: r.default_reorder_point ?? null,
    block_oversell: r.block_oversell,
    week_starts_monday: r.week_starts_monday,
    accept_checks: r.accept_checks,
    staff_discount_cap: Number(r.staff_discount_cap),
    shop_name: r.shop_name ?? null,
    shop_address: r.shop_address ?? null,
    return_policy: r.return_policy ?? null,
    receipt_footer: r.receipt_footer ?? null,
    held_ticket_hours: r.held_ticket_hours,
    stringing_turnaround_hours: r.stringing_turnaround_hours,
    demo_loan_days: r.demo_loan_days,
    ready_email_subject: r.ready_email_subject,
    ready_email_body: r.ready_email_body,
    ready_sms_body: r.ready_sms_body,
    time_zone: r.time_zone ?? null,
    cash_needs_drawer: r.cash_needs_drawer,
    status_link_base_url: r.status_link_base_url ?? null,
    status_link_days: r.status_link_days,
    setup_finished_at: r.setup_finished_at ?? null,
    setup_checked_steps: r.setup_checked_steps ?? [],
    ...pickQbAccounts(r),
  };
}

function pickQbAccounts(source: QbAccounts): QbAccounts {
  return Object.fromEntries(QB_ACCOUNT_FIELDS.map(({ key }) => [key, source[key]])) as QbAccounts;
}

export interface SettingsState {
  /** Null until the first successful load. */
  settings: Settings | null;
  /** The last load's error; the last good settings are kept. */
  error: string | null;
  reload: () => void;
}

// Reactive settings, reloaded whenever the window regains focus so a page left
// open picks up changes made elsewhere.
export function useSettings(): SettingsState {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadCount, setLoadCount] = useState(0);
  const reload = useCallback(() => setLoadCount((count) => count + 1), []);

  useEffect(() => {
    let active = true;
    fetchSettings().then(
      (loaded) => {
        if (!active) return;
        setSettings(loaded);
        setError(null);
      },
      (err: unknown) => {
        if (active) setError(errorMessage(err));
      },
    );
    return () => {
      active = false;
    };
  }, [loadCount]);

  useEffect(() => {
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);

  return { settings, error, reload };
}

// ---------------------------------------------------------------------------
// The settings form: typed text checked strictly, so "8.25%" is refused rather
// than saved as 0. The limits match the database's (0047).
// ---------------------------------------------------------------------------

export interface SettingsForm {
  taxRate: string;
  taxStringing: boolean;
  stringingLabor: string;
  defaultReorder: string;
  blockOversell: boolean;
  weekStartsMonday: boolean;
  acceptChecks: boolean;
  staffDiscountCap: string;
  shopName: string;
  shopAddress: string;
  returnPolicy: string;
  receiptFooter: string;
  heldTicketHours: string;
  turnaroundHours: string;
  demoLoanDays: string;
  readyEmailSubject: string;
  readyEmailBody: string;
  readySmsBody: string;
  timeZone: string;
  cashNeedsDrawer: boolean;
  statusLinkBaseUrl: string;
  statusLinkDays: string;
  qbAccounts: QbAccounts;
}

/** The receipt text's limits, matching the database's (0059). */
export const RECEIPT_TEXT_LIMITS = {
  shopName: { label: 'Shop name', max: 100 },
  shopAddress: { label: 'Address', max: 300 },
  returnPolicy: { label: 'Return policy', max: 1000 },
  receiptFooter: { label: 'Receipt footer', max: 500 },
} as const;

/** The ready templates' limits, matching the database's (0086). */
export const READY_TEMPLATE_LIMITS = {
  readyEmailSubject: { label: 'Ready email subject', max: 150 },
  readyEmailBody: { label: 'Ready email', max: 2000 },
  readySmsBody: { label: 'Ready text', max: 320 },
} as const;

const PLAIN_NUMBER = /^\d+(\.\d+)?$/;
const WHOLE_NUMBER = /^\d+$/;

function decimals(text: string): number {
  return /\.(\d*?)0*$/.exec(text)?.[1].length ?? 0;
}

export function settingsToForm(settings: Settings): SettingsForm {
  return {
    taxRate: String(settings.tax_rate),
    taxStringing: settings.tax_stringing,
    stringingLabor: String(settings.stringing_labor),
    defaultReorder: settings.default_reorder_point != null ? String(settings.default_reorder_point) : '',
    blockOversell: settings.block_oversell,
    weekStartsMonday: settings.week_starts_monday,
    acceptChecks: settings.accept_checks,
    staffDiscountCap: String(settings.staff_discount_cap),
    shopName: settings.shop_name ?? '',
    shopAddress: settings.shop_address ?? '',
    returnPolicy: settings.return_policy ?? '',
    receiptFooter: settings.receipt_footer ?? '',
    heldTicketHours: String(settings.held_ticket_hours),
    turnaroundHours: String(settings.stringing_turnaround_hours),
    demoLoanDays: String(settings.demo_loan_days),
    readyEmailSubject: settings.ready_email_subject,
    readyEmailBody: settings.ready_email_body,
    readySmsBody: settings.ready_sms_body,
    // Until it's set, suggest this browser's zone.
    timeZone: settings.time_zone ?? browserTimeZone(),
    cashNeedsDrawer: settings.cash_needs_drawer,
    statusLinkBaseUrl: settings.status_link_base_url ?? '',
    statusLinkDays: String(settings.status_link_days),
    qbAccounts: pickQbAccounts(settings),
  };
}

/** The settings to save, or a message saying what's wrong with the form. */
/** What the Settings form saves: everything but the setup checklist's own fields (0140–0141). */
export type SettingsFormValues = Omit<Settings, 'setup_finished_at' | 'setup_checked_steps'>;

export function parseSettingsForm(form: SettingsForm): { settings: SettingsFormValues } | { error: string } {
  const taxRate = form.taxRate.trim();
  if (!PLAIN_NUMBER.test(taxRate) || Number(taxRate) > 100) {
    return { error: 'Sales tax rate: enter a number from 0 to 100, like 8.25.' };
  }
  if (decimals(taxRate) > 3) {
    return { error: 'Sales tax rate: use at most 3 decimal places.' };
  }

  const stringingLabor = form.stringingLabor.trim();
  if (!PLAIN_NUMBER.test(stringingLabor)) {
    return { error: 'Base labor charge: enter an amount, like 18.00 (0 for none).' };
  }
  if (hasSubCent(stringingLabor)) {
    return { error: 'Base labor charge: use at most 2 decimal places.' };
  }

  const defaultReorder = form.defaultReorder.trim();
  if (defaultReorder && !WHOLE_NUMBER.test(defaultReorder)) {
    return { error: 'Default reorder point: enter a whole number, or leave it empty.' };
  }

  const staffDiscountCap = form.staffDiscountCap.trim();
  if (!PLAIN_NUMBER.test(staffDiscountCap) || Number(staffDiscountCap) > 100) {
    return { error: 'Staff discount limit: enter a percent from 0 to 100, like 20.' };
  }
  if (decimals(staffDiscountCap) > 2) {
    return { error: 'Staff discount limit: use at most 2 decimal places.' };
  }

  for (const field of Object.keys(RECEIPT_TEXT_LIMITS) as (keyof typeof RECEIPT_TEXT_LIMITS)[]) {
    const { label, max } = RECEIPT_TEXT_LIMITS[field];
    if (form[field].trim().length > max) return { error: `${label}: use at most ${max} characters.` };
  }
  const optionalText = (text: string) => text.trim() || null;

  const heldTicketHours = form.heldTicketHours.trim();
  if (!WHOLE_NUMBER.test(heldTicketHours) || Number(heldTicketHours) < 1 || Number(heldTicketHours) > 720) {
    return { error: 'Held tickets expire after: enter whole hours from 1 to 720 (30 days).' };
  }

  const turnaroundHours = form.turnaroundHours.trim();
  if (!WHOLE_NUMBER.test(turnaroundHours) || Number(turnaroundHours) < 1 || Number(turnaroundHours) > 720) {
    return { error: 'Promise string jobs after: enter whole hours from 1 to 720 (30 days).' };
  }

  const demoLoanDays = form.demoLoanDays.trim();
  if (!WHOLE_NUMBER.test(demoLoanDays) || Number(demoLoanDays) < 1 || Number(demoLoanDays) > 60) {
    return { error: 'Demo loans last: enter whole days from 1 to 60.' };
  }

  for (const field of Object.keys(READY_TEMPLATE_LIMITS) as (keyof typeof READY_TEMPLATE_LIMITS)[]) {
    const { label, max } = READY_TEMPLATE_LIMITS[field];
    const text = form[field].trim();
    if (!text) return { error: `${label}: enter the message (placeholders like {first_name} are filled in).` };
    if (text.length > max) return { error: `${label}: use at most ${max} characters.` };
  }

  const timeZone = form.timeZone.trim();
  if (!timeZone) return { error: 'Shop time zone: choose the time zone the shop is in.' };

  const statusLinkBaseUrl = form.statusLinkBaseUrl.trim();
  if (statusLinkBaseUrl && (!STATUS_LINK_BASE_PATTERN.test(statusLinkBaseUrl) || statusLinkBaseUrl.length > 200)) {
    return { error: 'Shop web address: enter the address staff use for AceStock, like https://shop.example.com (or leave it empty).' };
  }
  const statusLinkDays = form.statusLinkDays.trim();
  if (!WHOLE_NUMBER.test(statusLinkDays) || Number(statusLinkDays) < 1 || Number(statusLinkDays) > 365) {
    return { error: 'Job links work for: enter whole days from 1 to 365.' };
  }

  const qbAccounts = {} as QbAccounts;
  for (const { key, label } of QB_ACCOUNT_FIELDS) {
    const name = form.qbAccounts[key].trim();
    if (!name) return { error: `QuickBooks account for ${label.toLowerCase()}: enter the account name.` };
    if (name.length > QB_ACCOUNT_MAX) return { error: `QuickBooks account for ${label.toLowerCase()}: use at most ${QB_ACCOUNT_MAX} characters.` };
    qbAccounts[key] = name;
  }

  return {
    settings: {
      tax_rate: Number(taxRate),
      tax_stringing: form.taxStringing,
      stringing_labor: Number(stringingLabor),
      default_reorder_point: defaultReorder ? Number(defaultReorder) : null,
      block_oversell: form.blockOversell,
      week_starts_monday: form.weekStartsMonday,
      accept_checks: form.acceptChecks,
      staff_discount_cap: Number(staffDiscountCap),
      shop_name: optionalText(form.shopName),
      shop_address: optionalText(form.shopAddress),
      return_policy: optionalText(form.returnPolicy),
      receipt_footer: optionalText(form.receiptFooter),
      held_ticket_hours: Number(heldTicketHours),
      stringing_turnaround_hours: Number(turnaroundHours),
      demo_loan_days: Number(demoLoanDays),
      ready_email_subject: form.readyEmailSubject.trim(),
      ready_email_body: form.readyEmailBody.trim(),
      ready_sms_body: form.readySmsBody.trim(),
      time_zone: timeZone,
      cash_needs_drawer: form.cashNeedsDrawer,
      status_link_base_url: statusLinkBaseUrl || null,
      status_link_days: Number(statusLinkDays),
      ...qbAccounts,
    },
  };
}
