// Reading demo loans (0071) with what the screens show next to them.
import { supabase } from '../../lib/supabase';
import { atLocation } from '../../lib/deviceStore';
import type { Customer, DemoLoan } from '../../types/domain';

type CustomerRef = Pick<Customer, 'id' | 'first_name' | 'last_name' | 'phone_number'>;

/** A loan with its borrower. */
export type LoanWithCustomer = DemoLoan & { customers: CustomerRef | null };

/** A loan with its borrower and the frame (barcode, racquet). */
export type LoanWithFrame = LoanWithCustomer & {
  product_units: {
    id: string;
    barcode: string | null;
    product_id: string;
    products: { brand: string | null; name: string } | null;
  } | null;
};

const CUSTOMER = 'customers ( id, first_name, last_name, phone_number )';
const FRAME = 'product_units ( id, barcode, product_id, products ( brand, name ) )';

/** The open loan of each of these frames, by frame id. */
export async function fetchOpenLoansForUnits(unitIds: string[]): Promise<Map<string, LoanWithCustomer>> {
  if (unitIds.length === 0) return new Map();
  const { data, error } = await supabase
    .from('demo_loans')
    .select(`*, ${CUSTOMER}`)
    .is('back_at', null)
    .in('product_unit_id', unitIds);
  if (error) throw error;
  return new Map(((data ?? []) as unknown as LoanWithCustomer[]).map((loan) => [loan.product_unit_id, loan]));
}

/** Every loan still out, from any store: a demo can come back to either one. */
export async function fetchOpenLoans(): Promise<LoanWithFrame[]> {
  const { data, error } = await supabase
    .from('demo_loans')
    .select(`*, ${CUSTOMER}, ${FRAME}`)
    .is('back_at', null)
    .order('due_back_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as LoanWithFrame[];
}

/** A customer's demos, newest first. */
export async function fetchCustomerLoans(customerId: string): Promise<LoanWithFrame[]> {
  const { data, error } = await supabase
    .from('demo_loans')
    .select(`*, ${CUSTOMER}, ${FRAME}`)
    .eq('customer_id', customerId)
    .order('out_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as LoanWithFrame[];
}

/** How many checked-in demos the Returned list shows. */
export const RETURNED_LIMIT = 100;

/** Demos lent from this store and checked in, the latest back first. */
export async function fetchReturnedLoans(): Promise<LoanWithFrame[]> {
  const { data, error } = await atLocation(supabase.from('demo_loans').select(`*, ${CUSTOMER}, ${FRAME}`))
    .not('back_at', 'is', null)
    .order('back_at', { ascending: false })
    .limit(RETURNED_LIMIT);
  if (error) throw error;
  return (data ?? []) as unknown as LoanWithFrame[];
}

/** "Head Speed MP" from a frame's racquet. */
export function frameRacquetName(loan: LoanWithFrame): string {
  const product = loan.product_units?.products;
  return product ? [product.brand, product.name].filter(Boolean).join(' ') : 'Racquet';
}
