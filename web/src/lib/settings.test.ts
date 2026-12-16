import { describe, expect, it, vi } from 'vitest';
import type { Settings, SettingsForm } from './settings';

// A fake `supabase.from('settings').select().eq().maybeSingle()` returning `result`.
let result: { data: unknown; error: unknown } = { data: null, error: null };
const query = { select: () => query, eq: () => query, maybeSingle: async () => result };
vi.mock('./supabase', () => ({ supabase: { from: () => query } }));

const { cashNeedsOpenDrawer, fetchSettings, parseSettingsForm, settingsToForm } = await import('./settings');

const saved: Settings = {
  tax_rate: 8.25,
  tax_stringing: false,
  stringing_labor: 18,
  default_reorder_point: 2,
  block_oversell: true,
  week_starts_monday: false,
  accept_checks: false,
  staff_discount_cap: 20,
  shop_name: 'Ace Racquets',
  shop_address: '12 Court St\nSpringfield',
  return_policy: null,
  receipt_footer: null,
  held_ticket_hours: 72,
  stringing_turnaround_hours: 24,
  demo_loan_days: 3,
  ready_email_subject: 'Ready at {shop_name}',
  ready_email_body: 'Hi {first_name}, your racquet is ready.',
  ready_sms_body: 'Hi {first_name}, ready at {shop_name}.',
  qb_cash_account: 'Undeposited Funds',
  qb_card_account: 'Undeposited Funds',
  qb_check_account: 'Undeposited Funds',
  qb_gift_card_account: 'Gift Card Liability',
  qb_store_credit_account: 'Store Credit Liability',
  qb_sales_tax_account: 'Sales Tax Payable',
  qb_sales_account: 'Sales',
  qb_stringing_account: 'Stringing Income',
  time_zone: 'America/Chicago',
  cash_needs_drawer: true,
  status_link_base_url: 'https://shop.example.com',
  status_link_days: 30,
  setup_finished_at: null,
  setup_checked_steps: [],
};

function form(changes: Partial<SettingsForm>): SettingsForm {
  return { ...settingsToForm(saved), ...changes };
}

describe('parseSettingsForm', () => {
  it('round-trips saved settings, leaving the setup checklist\'s own fields alone', () => {
    const { setup_finished_at: _finished, setup_checked_steps: _checked, ...formValues } = saved;
    expect(parseSettingsForm(settingsToForm(saved))).toEqual({ settings: formValues });
  });

  it('suggests the browser\'s time zone until one is set, and needs one to save', () => {
    expect(settingsToForm({ ...saved, time_zone: null }).timeZone).toBe(
      Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    );
    expect(parseSettingsForm(form({ timeZone: ' ' }))).toEqual({
      error: 'Shop time zone: choose the time zone the shop is in.',
    });
  });

  it('refuses a tax rate that isn\'t a plain number from 0 to 100', () => {
    for (const taxRate of ['8.25%', 'abc', '', '-1', '100.5', '1e2']) {
      expect(parseSettingsForm(form({ taxRate }))).toEqual({
        error: 'Sales tax rate: enter a number from 0 to 100, like 8.25.',
      });
    }
  });

  it('allows 0, 100 and up to 3 decimal places of tax', () => {
    for (const taxRate of ['0', '100', ' 8.875 ', '8.2500']) {
      expect(parseSettingsForm(form({ taxRate }))).toHaveProperty('settings');
    }
    expect(parseSettingsForm(form({ taxRate: '8.2501' }))).toEqual({
      error: 'Sales tax rate: use at most 3 decimal places.',
    });
  });

  it('trims the receipt text, saves blank as none, and limits its length', () => {
    expect(parseSettingsForm(form({ shopName: '  Ace  ', receiptFooter: '   ' }))).toMatchObject({
      settings: { shop_name: 'Ace', receipt_footer: null },
    });
    expect(parseSettingsForm(form({ shopName: 'x'.repeat(101) }))).toEqual({
      error: 'Shop name: use at most 100 characters.',
    });
    expect(parseSettingsForm(form({ returnPolicy: 'x'.repeat(1001) }))).toEqual({
      error: 'Return policy: use at most 1000 characters.',
    });
  });

  it('keeps held tickets for 1 to 720 whole hours', () => {
    for (const heldTicketHours of ['0', '721', '1.5', '', 'a day']) {
      expect(parseSettingsForm(form({ heldTicketHours }))).toEqual({
        error: 'Held tickets expire after: enter whole hours from 1 to 720 (30 days).',
      });
    }
    expect(parseSettingsForm(form({ heldTicketHours: ' 24 ' }))).toHaveProperty('settings.held_ticket_hours', 24);
  });

  it('promises string jobs 1 to 720 whole hours after drop-off', () => {
    for (const turnaroundHours of ['0', '721', '2.5', '', 'tomorrow']) {
      expect(parseSettingsForm(form({ turnaroundHours }))).toEqual({
        error: 'Promise string jobs after: enter whole hours from 1 to 720 (30 days).',
      });
    }
    expect(parseSettingsForm(form({ turnaroundHours: ' 48 ' }))).toHaveProperty('settings.stringing_turnaround_hours', 48);
  });

  it('lends demos for 1 to 60 whole days', () => {
    for (const demoLoanDays of ['0', '61', '1.5', '', 'a week']) {
      expect(parseSettingsForm(form({ demoLoanDays }))).toEqual({
        error: 'Demo loans last: enter whole days from 1 to 60.',
      });
    }
    expect(parseSettingsForm(form({ demoLoanDays: ' 7 ' }))).toHaveProperty('settings.demo_loan_days', 7);
  });

  it('needs a staff discount limit from 0 to 100, to the hundredth', () => {
    for (const staffDiscountCap of ['', '20%', '-5', '100.5']) {
      expect(parseSettingsForm(form({ staffDiscountCap }))).toEqual({
        error: 'Staff discount limit: enter a percent from 0 to 100, like 20.',
      });
    }
    expect(parseSettingsForm(form({ staffDiscountCap: '12.505' }))).toEqual({
      error: 'Staff discount limit: use at most 2 decimal places.',
    });
    expect(parseSettingsForm(form({ staffDiscountCap: ' 0 ' }))).toHaveProperty('settings.staff_discount_cap', 0);
    expect(parseSettingsForm(form({ staffDiscountCap: '100' }))).toHaveProperty('settings.staff_discount_cap', 100);
  });

  it('needs a labor charge in whole cents, 0 for none', () => {
    expect(parseSettingsForm(form({ stringingLabor: '' }))).toHaveProperty('error');
    expect(parseSettingsForm(form({ stringingLabor: '$18' }))).toHaveProperty('error');
    expect(parseSettingsForm(form({ stringingLabor: '18.005' }))).toEqual({
      error: 'Base labor charge: use at most 2 decimal places.',
    });
    expect(parseSettingsForm(form({ stringingLabor: '0' }))).toHaveProperty('settings.stringing_labor', 0);
  });

  it('takes the shop\'s web address for job links, or none', () => {
    expect(parseSettingsForm(form({ statusLinkBaseUrl: '  ' }))).toHaveProperty('settings.status_link_base_url', null);
    expect(parseSettingsForm(form({ statusLinkBaseUrl: ' http://localhost:5174 ' }))).toHaveProperty(
      'settings.status_link_base_url',
      'http://localhost:5174',
    );
    for (const statusLinkBaseUrl of ['shop.example.com', 'ftp://shop.example.com', 'https://shop example.com', 'https://a.com/?x=1', `https://${'a'.repeat(200)}.com`]) {
      expect(parseSettingsForm(form({ statusLinkBaseUrl }))).toEqual({
        error: 'Shop web address: enter the address staff use for AceStock, like https://shop.example.com (or leave it empty).',
      });
    }
  });

  it('keeps job links working 1 to 365 whole days after pickup', () => {
    for (const statusLinkDays of ['0', '366', '1.5', '']) {
      expect(parseSettingsForm(form({ statusLinkDays }))).toEqual({ error: 'Job links work for: enter whole days from 1 to 365.' });
    }
    expect(parseSettingsForm(form({ statusLinkDays: ' 14 ' }))).toHaveProperty('settings.status_link_days', 14);
  });

  it('needs each ready template, within its limit', () => {
    expect(parseSettingsForm(form({ readySmsBody: '  ' }))).toEqual({
      error: 'Ready text: enter the message (placeholders like {first_name} are filled in).',
    });
    expect(parseSettingsForm(form({ readySmsBody: 'x'.repeat(321) }))).toEqual({
      error: 'Ready text: use at most 320 characters.',
    });
    expect(parseSettingsForm(form({ readyEmailSubject: 'x'.repeat(151) }))).toEqual({
      error: 'Ready email subject: use at most 150 characters.',
    });
    expect(parseSettingsForm(form({ readyEmailBody: ' Ready! ' }))).toHaveProperty('settings.ready_email_body', 'Ready!');
  });

  it('trims each QuickBooks account name and needs one, within 100 characters', () => {
    const accounts = (changes: Partial<SettingsForm['qbAccounts']>) => form({ qbAccounts: { ...settingsToForm(saved).qbAccounts, ...changes } });
    expect(parseSettingsForm(accounts({ qb_cash_account: '  Cash Drawer ' }))).toMatchObject({
      settings: { qb_cash_account: 'Cash Drawer' },
    });
    expect(parseSettingsForm(accounts({ qb_sales_account: '  ' }))).toEqual({
      error: 'QuickBooks account for item sales income: enter the account name.',
    });
    expect(parseSettingsForm(accounts({ qb_check_account: 'x'.repeat(101) }))).toEqual({
      error: 'QuickBooks account for checks: use at most 100 characters.',
    });
  });

  it('takes an empty or whole-number reorder point', () => {
    expect(parseSettingsForm(form({ defaultReorder: '' }))).toHaveProperty('settings.default_reorder_point', null);
    for (const defaultReorder of ['1.5', '-1', 'two']) {
      expect(parseSettingsForm(form({ defaultReorder }))).toEqual({
        error: 'Default reorder point: enter a whole number, or leave it empty.',
      });
    }
  });
});

describe('fetchSettings', () => {
  it('reads the settings row, with numbers as numbers', async () => {
    result = {
      data: { ...saved, tax_rate: '8.250', stringing_labor: '18.00', default_reorder_point: null, staff_discount_cap: '20.00' },
      error: null,
    };
    await expect(fetchSettings()).resolves.toEqual({ ...saved, default_reorder_point: null });
  });

  it('fails rather than falling back to 0% tax', async () => {
    result = { data: null, error: { message: 'permission denied for table settings' } };
    await expect(fetchSettings()).rejects.toThrow(
      "Couldn't load the shop settings: permission denied for table settings",
    );
    result = { data: null, error: null };
    await expect(fetchSettings()).rejects.toThrow('the settings row is missing');
  });
});

describe('cashNeedsOpenDrawer', () => {
  it('needs both the setting and the time zone', () => {
    expect(cashNeedsOpenDrawer({ cash_needs_drawer: true, time_zone: 'UTC' })).toBe(true);
    expect(cashNeedsOpenDrawer({ cash_needs_drawer: true, time_zone: null })).toBe(false);
    expect(cashNeedsOpenDrawer({ cash_needs_drawer: false, time_zone: 'UTC' })).toBe(false);
    expect(cashNeedsOpenDrawer(null)).toBe(false);
  });
});
