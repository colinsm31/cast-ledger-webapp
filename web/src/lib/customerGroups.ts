// Coach, team and club groups (0137) and their pricing (0138).
import { supabase } from './supabase';
import { formatMoney, hasSubCent } from './money';
import { errorMessage } from './errors';

export type GroupKind = 'coach' | 'team' | 'club';

export const GROUP_KINDS: { value: GroupKind; label: string }[] = [
  { value: 'coach', label: 'Coach' },
  { value: 'team', label: 'Team' },
  { value: 'club', label: 'Club' },
];

export function groupKindLabel(kind: GroupKind): string {
  return GROUP_KINDS.find((k) => k.value === kind)?.label ?? kind;
}

export interface CustomerGroup {
  id: string;
  name: string;
  kind: GroupKind;
  contact_customer_id: string | null;
  product_discount_percent: number;
  stringing_labor_price: number | null;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  /** The coach or contact, when read with the group. */
  contact?: { first_name: string; last_name: string } | null;
}

export const GROUP_SELECT = '*, contact:customers!customer_groups_contact_customer_id_fkey ( first_name, last_name )';

/** A group's limits, matching the database's (0137). */
export const GROUP_NAME_MAX = 80;
export const GROUP_NOTES_MAX = 500;

/** Numbers come back from the database as text; make them numbers. */
export function toGroup(row: CustomerGroup): CustomerGroup {
  return {
    ...row,
    product_discount_percent: Number(row.product_discount_percent),
    stringing_labor_price: row.stringing_labor_price != null ? Number(row.stringing_labor_price) : null,
  };
}

/** "10% off products · $15.00 stringing labour", or "No group pricing". */
export function groupPricingText(group: Pick<CustomerGroup, 'product_discount_percent' | 'stringing_labor_price'>): string {
  const parts: string[] = [];
  if (group.product_discount_percent > 0) parts.push(`${Number(group.product_discount_percent)}% off products`);
  if (group.stringing_labor_price != null) parts.push(`${formatMoney(group.stringing_labor_price)} stringing labour`);
  return parts.length ? parts.join(' · ') : 'No group pricing';
}

export interface GroupForm {
  name: string;
  kind: GroupKind;
  contactCustomerId: string | null;
  contactName: string;
  discountPercent: string;
  laborPrice: string;
  isActive: boolean;
  notes: string;
}

export const EMPTY_GROUP_FORM: GroupForm = {
  name: '',
  kind: 'team',
  contactCustomerId: null,
  contactName: '',
  discountPercent: '0',
  laborPrice: '',
  isActive: true,
  notes: '',
};

export function groupToForm(group: CustomerGroup): GroupForm {
  return {
    name: group.name,
    kind: group.kind,
    contactCustomerId: group.contact_customer_id,
    contactName: group.contact ? `${group.contact.first_name} ${group.contact.last_name}`.trim() : '',
    discountPercent: String(group.product_discount_percent),
    laborPrice: group.stringing_labor_price != null ? group.stringing_labor_price.toFixed(2) : '',
    isActive: group.is_active,
    notes: group.notes ?? '',
  };
}

export type GroupSave = Pick<
  CustomerGroup,
  'name' | 'kind' | 'contact_customer_id' | 'product_discount_percent' | 'stringing_labor_price' | 'is_active' | 'notes'
>;

/** The columns to save, or what's wrong with the form. */
export function parseGroupForm(form: GroupForm): { group: GroupSave } | { error: string } {
  const name = form.name.trim().replace(/\s+/g, ' ');
  if (!name) return { error: 'Name: enter the coach, team or club name.' };
  if (name.length > GROUP_NAME_MAX) return { error: `Name: use at most ${GROUP_NAME_MAX} characters.` };

  const percent = form.discountPercent.trim() || '0';
  if (!/^\d+(\.\d{1,2})?$/.test(percent) || Number(percent) > 100) {
    return { error: 'Percent off products: enter 0 to 100, to the hundredth (0 for none).' };
  }

  const labor = form.laborPrice.trim().replace(/^\$/, '');
  if (labor && (!/^\d+(\.\d+)?$/.test(labor) || hasSubCent(labor))) {
    return { error: 'Stringing labour price: enter an amount like 15.00, or leave it empty for the usual price.' };
  }

  const notes = form.notes.trim();
  if (notes.length > GROUP_NOTES_MAX) return { error: `Notes: use at most ${GROUP_NOTES_MAX} characters.` };

  return {
    group: {
      name,
      kind: form.kind,
      contact_customer_id: form.contactCustomerId,
      product_discount_percent: Number(percent),
      stringing_labor_price: labor ? Number(labor) : null,
      is_active: form.isActive,
      notes: notes || null,
    },
  };
}

/** A database refusal in the admin's words. */
export function groupSaveError(error: unknown): string {
  const raw = error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : '';
  if (raw.includes('customer_groups_name_key')) return 'There is already a group with this name.';
  if (raw.includes('customer_group_members_pkey')) return 'They are already in this group.';
  if (raw.includes('row-level security')) return 'Only admins can change groups.';
  return errorMessage(error);
}

/** The groups a customer is in, active first, then by name. */
export async function fetchCustomerGroups(customerId: string): Promise<CustomerGroup[]> {
  const { data, error } = await supabase
    .from('customer_group_members')
    .select(`customer_groups ( ${GROUP_SELECT} )`)
    .eq('customer_id', customerId);
  if (error) throw error;
  return ((data ?? []) as unknown as { customer_groups: CustomerGroup | null }[])
    .map((row) => row.customer_groups)
    .filter((group): group is CustomerGroup => group !== null)
    .map(toGroup)
    .sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.name.localeCompare(b.name));
}
