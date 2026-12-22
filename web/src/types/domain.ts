// Domain types mirroring the AceStock retail Postgres schema (migration 0008).
// Flexible JSONB columns (attributes, variant_values, enum_values) are typed as
// JsonValue.

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

// ---- Attributes ----

export type AttributeValueType = 'number' | 'text' | 'enum' | 'bool';

export interface Category {
  id: string;
  name: string;
  sort_order: number;
  // Products in this category are tracked as individual serialized units (rackets).
  serialized_default: boolean;
  created_at: string;
}

export interface AttributeDef {
  id: string;
  category_id: string;
  name: string;
  value_type: AttributeValueType;
  unit: string | null;
  required: boolean;
  enum_values: JsonValue | null;
  sort_order: number;
  created_at: string;
}

// ---- Products & variants ----

export interface Product {
  id: string;
  category_id: string;
  brand: string | null;
  name: string;
  description: string | null;
  attributes: Record<string, JsonValue>;
  sell_price: number | null;
  cost: number | null;
  reorder_point: number | null;
  sku: string | null;
  barcode: string | null;
  // True when this product is tracked as individual serialized units (rackets):
  // stock is the count of in_stock units and each unit has its own barcode.
  is_serialized: boolean;
  is_active: boolean;
  /** Shown as a one-tap button at the register (0060). */
  quick_pick: boolean;
  /** The vendor this product is usually ordered from, and its code there (0119). */
  vendor_id: string | null;
  vendor_sku: string | null;
  created_at: string;
  updated_at: string;
}

// A product joined with its category (PostgREST embedded select).
export interface ProductWithCategory extends Product {
  categories: { name: string } | null;
  /** The default vendor's name, when the select asks for it. */
  vendors?: { name: string } | null;
}

// One physical serialized item (e.g. an individual racket) under a product.
/** in_transit: on its way to another store (0159). */
export type ProductUnitStatus = 'in_stock' | 'sold' | 'demo' | 'assigned' | 'retired' | 'in_transit';

export interface ProductUnit {
  id: string;
  /** The store the frame is in (0153). */
  location_id: string;
  product_id: string;
  barcode: string | null;
  status: ProductUnitStatus;
  customer_id: string | null;
  sale_id: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

// One status a frame has had (0067): received, sold, moved, returned.
export interface UnitStatusChange {
  id: string;
  product_unit_id: string;
  from_status: ProductUnitStatus | null;
  to_status: ProductUnitStatus;
  reason: string | null;
  sale_id: string | null;
  refund_id: string | null;
  /** The transfer that sent or received it (0159). */
  stock_transfer_id?: string | null;
  changed_by: string | null;
  changed_at: string;
}

// One time a demo frame was lent to a customer (0071). back_* are set when
// it's checked in.
export interface DemoLoan {
  id: string;
  /** The store it was lent from (0155). */
  location_id: string;
  loan_number: number;
  product_unit_id: string;
  customer_id: string;
  out_at: string;
  out_by: string | null;
  due_back_at: string;
  deposit_note: string | null;
  note: string | null;
  back_at: string | null;
  back_by: string | null;
  back_status: 'demo' | 'retired' | null;
  back_reason: string | null;
  /** The sale the demo led to (0072). */
  sale_id: string | null;
}

// On-hand + low-stock per product, at one store (location_stock) or at every
// store together (product_stock). Products are
// the stock-tracked items directly — there is no variant layer.
export interface ProductStock {
  product_id: string;
  on_hand: number;
  reorder_point: number | null;
  is_low: boolean;
}

// On-hand, committed (reserved by entered string jobs), and available on-hand
// minus committed (location_available, or product_available for every store).
export interface ProductAvailable {
  product_id: string;
  on_hand: number;
  committed: number;
  available: number;
}

// ---- Inventory ledger ----

export type InventoryTxnType = 'receive' | 'adjust' | 'sell' | 'transfer';

export interface InventoryTxn {
  id: string;
  txn_type: InventoryTxnType;
  product_id: string;
  qty: number;
  unit_cost: number | null;
  location: string | null;
  sale_id: string | null;
  note: string | null;
  user_id: string | null;
  created_at: string;
}

// ---- Sales (light POS) ----

export type PaymentMethod = 'credit' | 'cash' | 'gift_card' | 'store_credit' | 'check';

// A sale line is the original charge, or (for a paid string job whose strings
// changed) the difference charged for the new strings.
export type SaleLineKind = 'charge' | 'string_change';

/** Display name for a stringing sale line. */
export function stringingLineName(kind: SaleLineKind | undefined): string {
  return kind === 'string_change' ? 'String change' : 'Stringing';
}

export interface Sale {
  id: string;
  sold_at: string;
  subtotal: number;
  payment_method: PaymentMethod | 'split' | null;
  note: string | null;
  customer_id: string | null;
  user_id: string | null;
  created_at: string;
}

// One tender on a sale (split payment).
export interface SalePayment {
  id: string;
  sale_id: string;
  method: PaymentMethod;
  amount: number;
  gift_card_id: string | null;
  created_at: string;
}

// A gift card's current balance (from the gift_card_balance view).
export interface GiftCardBalance {
  gift_card_id: string;
  code: string;
  customer_id: string | null;
  balance: number;
  /** An inactive card (e.g. lost) can't be loaded or spent (0076). */
  is_active: boolean;
}

/** Why and when a customer or gift card was made inactive (0076); null while active. */
export interface Deactivation {
  deactivated_at?: string | null;
  deactivated_reason?: string | null;
}

/** "Gift card GC-1 is inactive, …", worded as the database refuses it (0076). */
export function inactiveGiftCardMessage(code: string): string {
  return `Gift card ${code} is inactive, so it can't be used: make it active again first.`;
}

// ---- Customers ----

export interface Customer extends Deactivation {
  id: string;
  first_name: string;
  last_name: string;
  phone_number: string | null;
  email: string | null;
  is_active: boolean;
  /** Sales to them charge no tax (0058); only an admin can change it. */
  tax_exempt: boolean;
  tax_exempt_id: string | null;
  /** They agreed to be emailed / texted when their stringing is ready (0085). */
  email_opt_in: boolean;
  sms_opt_in: boolean;
  /** Player profile (0136): preferred setup, level and notes. */
  preferred_main_product_id: string | null;
  preferred_main_tension: number | null;
  preferred_cross_product_id: string | null;
  preferred_cross_tension: number | null;
  play_level: string | null;
  player_notes: string | null;
  created_at: string;
  updated_at: string;
}

// Display helper: "First Last".
export function customerName(c: Pick<Customer, 'first_name' | 'last_name'>): string {
  return `${c.first_name} ${c.last_name}`.trim();
}

// Display helper: "Last, First" (for name search / directory listings).
export function customerNameLastFirst(c: Pick<Customer, 'first_name' | 'last_name'>): string {
  return [c.last_name?.trim(), c.first_name?.trim()].filter(Boolean).join(', ');
}

// One purchased line for a customer's history (sale_line joined up to product).
export interface PurchaseHistoryRow {
  sale_id: string;
  sold_at: string;
  qty: number;
  unit_price: number;
  category: string;
  brand: string | null;
  product_name: string;
  attributes: Record<string, JsonValue>;
}

// A racket a customer owns (optionally linked to a catalog racket product).
export interface CustomerRacket {
  id: string;
  customer_id: string;
  product_id: string | null;
  brand: string | null;
  model: string;
  grip_size: string | null;
  barcode: string | null;
  notes: string | null;
  is_active: boolean;
  // The frame it came from, when it was bought here (0069).
  product_unit_id: string | null;
  created_at: string;
  updated_at: string;
}

// A string job for a customer's racket (mains + crosses) with a lifecycle.
export type StringJobStatus = 'entered' | 'complete' | 'delivered' | 'cancelled';

export interface StringJob {
  id: string;
  /** The store doing the stringing (0153). */
  location_id: string;
  customer_racket_id: string;
  status: StringJobStatus;

  // Optional catalog link to the string product used.
  main_product_id: string | null;
  main_brand: string | null;
  main_string: string | null;
  // Picked string attribute values keyed by their attribute names
  // (e.g. { gauge: '16', color: 'Black' }), captured at job time.
  main_specs: Record<string, JsonValue>;
  main_tension: number | null;

  cross_product_id: string | null;
  cross_brand: string | null;
  cross_string: string | null;
  cross_specs: Record<string, JsonValue>;
  cross_tension: number | null;

  price: number | null;
  strung_by: string | null;
  notes: string | null;
  // The sale that paid for this job, if any (null = unpaid).
  paid_sale_id: string | null;
  // When the customer was told it would be ready (null on jobs before 0063),
  // and whether it's a rush.
  promised_at: string | null;
  is_rush: boolean;
  // The stringer a waiting job is assigned to (0064); null = unassigned.
  assigned_to: string | null;
  // The job's number, printed on its tag as J<number> (0066).
  job_number: number;
  // The secret in the customer's job status link (0135).
  status_token: string;
  // The customer brought this side's string (0065): no catalog product.
  main_customer_supplied: boolean;
  cross_customer_supplied: boolean;

  entered_at: string;
  completed_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  // Set when the job's charge was refunded (0074); the job stays on record.
  refunded_at?: string | null;
  refund_id?: string | null;
  // Staff (profiles.id) behind each status change; null when not recorded.
  entered_by: string | null;
  completed_by: string | null;
  delivered_by: string | null;
  cancelled_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SaleLine {
  id: string;
  sale_id: string;
  // Exactly one of product_id / string_job_id is set (product sale vs stringing).
  product_id: string | null;
  string_job_id: string | null;
  qty: number;
  unit_price: number;
  created_at: string;
}

// ---- Lookups (pick-or-add) ----

export interface LookupValue {
  id: string;
  kind: string;
  value: string;
  created_at: string;
}

export type LookupKind = 'brand' | 'color' | 'unit' | string;

// ---- RPC param shapes ----

export interface ReceiveStockParams {
  p_product_id: string;
  p_qty: number;
  p_unit_cost: number | null;
  p_location: string | null;
  p_note: string | null;
}

export interface AdjustStockParams {
  p_product_id: string;
  p_qty: number;
  p_note: string | null;
}

// A sale line references exactly one of a product or a string job (service).
export interface SaleLineInput {
  product_id?: string | null;
  // For a serialized product line, the specific physical unit being sold.
  product_unit_id?: string | null;
  string_job_id?: string | null;
  qty: number;
  unit_price: number;
}

export interface RecordSaleParams {
  p_lines: SaleLineInput[];
  p_customer_id: string | null;
  p_note: string | null;
}
