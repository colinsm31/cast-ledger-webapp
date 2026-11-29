// Vendors (0119): who the shop buys from. Admins add and edit them; everyone
// signed in reads them. Each product may name a default vendor and that
// vendor's SKU for it.

import { supabase } from './supabase';
import { isValidEmail } from './notificationOptIn';

/** Longest lengths, matching the database's checks (0119). */
export const VendorLimits = {
  name: 100,
  contactName: 100,
  phone: 40,
  address: 500,
  accountNumber: 60,
  terms: 100,
  notes: 2000,
  vendorSku: 60,
} as const;

export interface Vendor {
  id: string;
  name: string;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  account_number: string | null;
  terms: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
}

/** What the vendor form edits, as typed. */
export interface VendorDraft {
  name: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  accountNumber: string;
  terms: string;
  notes: string;
  isActive: boolean;
}

export const emptyVendorDraft: VendorDraft = {
  name: '',
  contactName: '',
  email: '',
  phone: '',
  address: '',
  accountNumber: '',
  terms: '',
  notes: '',
  isActive: true,
};

export function vendorToDraft(vendor: Vendor): VendorDraft {
  return {
    name: vendor.name,
    contactName: vendor.contact_name ?? '',
    email: vendor.email ?? '',
    phone: vendor.phone ?? '',
    address: vendor.address ?? '',
    accountNumber: vendor.account_number ?? '',
    terms: vendor.terms ?? '',
    notes: vendor.notes ?? '',
    isActive: vendor.is_active,
  };
}

/** The first thing wrong with a draft, or null when it can be saved. */
export function vendorDraftProblem(draft: VendorDraft): string | null {
  if (!draft.name.trim()) return 'Vendor name: enter a name.';
  if (draft.name.trim().length > VendorLimits.name) return `Vendor name: keep it to ${VendorLimits.name} characters.`;
  if (draft.email.trim() && !isValidEmail(draft.email.trim())) return 'Email: enter an address like orders@vendor.com.';
  const tooLong: [string, string, number][] = [
    ['Contact', draft.contactName, VendorLimits.contactName],
    ['Phone', draft.phone, VendorLimits.phone],
    ['Address', draft.address, VendorLimits.address],
    ['Account number', draft.accountNumber, VendorLimits.accountNumber],
    ['Terms', draft.terms, VendorLimits.terms],
    ['Notes', draft.notes, VendorLimits.notes],
  ];
  for (const [label, value, max] of tooLong) {
    if (value.trim().length > max) return `${label}: keep it to ${max} characters.`;
  }
  return null;
}

/** The row to save; blank boxes save as empty, not as spaces. */
export function vendorPayload(draft: VendorDraft) {
  const optional = (value: string) => value.trim() || null;
  return {
    name: draft.name.trim(),
    contact_name: optional(draft.contactName),
    email: optional(draft.email),
    phone: optional(draft.phone),
    address: optional(draft.address),
    account_number: optional(draft.accountNumber),
    terms: optional(draft.terms),
    notes: optional(draft.notes),
    is_active: draft.isActive,
  };
}

/** Every vendor, by name (active and inactive). */
export async function fetchVendors(): Promise<Vendor[]> {
  const { data, error } = await supabase.from('vendors').select('*').order('name');
  if (error) throw error;
  return (data ?? []) as Vendor[];
}

/** One vendor; throws the database error (including "not found"). */
export async function fetchVendor(id: string): Promise<Vendor> {
  const { data, error } = await supabase.from('vendors').select('*').eq('id', id).single();
  if (error) throw error;
  return data as Vendor;
}

/** A duplicate name gets a plain message instead of the generic one. */
export function vendorSaveError(error: { code?: string; message?: string }): string {
  if (error.code === '23505') return 'A vendor with that name already exists.';
  if (error.code === '42501') return 'Only admins can add or change vendors.';
  return error.message || 'Something went wrong.';
}
