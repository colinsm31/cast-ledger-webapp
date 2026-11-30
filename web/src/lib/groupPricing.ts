// Group prices at the register (0138). Mirrors group_line_price: products get
// the group's percent off (as discount_each would take it); a string job's
// labour comes down to the group's labour price, never below a price already
// lowered. The server checks the customer is really in the group.
import { discountEachCents } from './discounts';
import { toCents } from './saleMath';
import type { CustomerGroup } from './customerGroups';

export interface GroupPricedLineInput {
  productId?: string;
  stringJobId?: string;
  giftCardId?: string;
  /** Unit price as typed. */
  price: string | number;
  /** A string job's labour charge (string_jobs.labor_price), when known. */
  laborPrice?: number | null;
  /** The cashier took the group price off this line. */
  noGroupPrice?: boolean;
}

export type PricingGroup = Pick<CustomerGroup, 'id' | 'name' | 'is_active' | 'product_discount_percent' | 'stringing_labor_price'>;

/** What one group takes off one item, in cents (0 when it doesn't apply). */
export function groupDiscountEachCents(line: GroupPricedLineInput, group: PricingGroup): number {
  if (!group.is_active || line.giftCardId) return 0;
  const priceCents = toCents(line.price);
  if (line.productId) {
    const percent = Number(group.product_discount_percent);
    if (!(percent > 0)) return 0;
    return discountEachCents(priceCents, percent / 100);
  }
  if (line.stringJobId && group.stringing_labor_price != null && line.laborPrice != null) {
    const off = toCents(line.laborPrice) - toCents(group.stringing_labor_price);
    return Math.max(0, Math.min(priceCents, off));
  }
  return 0;
}

export interface GroupPrice {
  groupId: string;
  groupName: string;
  eachCents: number;
}

/** The customer's group that takes the most off this line, or null. Ties go to the name first in order. */
export function bestGroupPrice(line: GroupPricedLineInput, groups: PricingGroup[]): GroupPrice | null {
  let best: GroupPrice | null = null;
  for (const group of [...groups].sort((a, b) => a.name.localeCompare(b.name))) {
    const eachCents = groupDiscountEachCents(line, group);
    if (eachCents > 0 && (!best || eachCents > best.eachCents)) {
      best = { groupId: group.id, groupName: group.name, eachCents };
    }
  }
  return best;
}

/** What the register adds to a line that gets a group price. */
export interface GroupPricedFields {
  groupId?: string;
  groupName?: string;
  groupDiscountEachCents?: number;
  /** The group price could apply, but the cashier took it off. */
  groupPriceAvailable?: GroupPrice | null;
}

/**
 * Each line with its best group price, unless the cashier took it off. A line
 * with a group price drops its own discount box (the server refuses both).
 */
export function applyGroupPrices<L extends GroupPricedLineInput & { discount?: string }>(
  lines: L[],
  groups: PricingGroup[],
): (L & GroupPricedFields)[] {
  return lines.map((line) => {
    const best = groups.length > 0 ? bestGroupPrice(line, groups) : null;
    if (!best) return { ...line, groupId: undefined, groupName: undefined, groupDiscountEachCents: undefined, groupPriceAvailable: null };
    if (line.noGroupPrice) {
      return { ...line, groupId: undefined, groupName: undefined, groupDiscountEachCents: undefined, groupPriceAvailable: best };
    }
    return {
      ...line,
      discount: '',
      groupId: best.groupId,
      groupName: best.groupName,
      groupDiscountEachCents: best.eachCents,
      groupPriceAvailable: best,
    };
  });
}
