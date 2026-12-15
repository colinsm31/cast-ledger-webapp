// Group prices at the register (0138, 0139). Mirrors group_line_price:
// products get the group's percent off the catalog price (as discount_each
// would take it); a string job's labour comes down to the group's labour
// price; neither takes off more than the line's price. The server checks the
// customer is really in the group.
import { discountEachCents, discountValue } from './discounts';
import { toCents } from './saleMath';
import type { CustomerGroup } from './customerGroups';

export interface GroupPricedLineInput {
  productId?: string;
  stringJobId?: string;
  giftCardId?: string;
  /** Unit price as typed. */
  price: string | number;
  /** The catalog price the line was added at; a product's group cut comes off this. */
  listPrice?: number | null;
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
    const listCents = line.listPrice != null ? toCents(line.listPrice) : priceCents;
    return Math.min(priceCents, discountEachCents(listCents, percent / 100));
  }
  if (line.stringJobId && group.stringing_labor_price != null && line.laborPrice != null) {
    const off = toCents(line.laborPrice) - toCents(group.stringing_labor_price);
    return Math.max(0, Math.min(priceCents, off));
  }
  return 0;
}

/** The lines with every group price the cashier took off put back on (the same array when none was). */
export function withGroupPricesOn<Line extends { noGroupPrice?: boolean }>(lines: Line[]): Line[] {
  return lines.some((line) => line.noGroupPrice) ? lines.map((line) => ({ ...line, noGroupPrice: false })) : lines;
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
  /** The group price could apply, but the cashier took it off (or a bigger discount was typed). */
  groupPriceAvailable?: GroupPrice | null;
  /** A discount typed on the line takes more off than the group, so it's used instead. */
  typedDiscountWins?: boolean;
  /** A discount typed on the line takes less off than the group, so the group's is used. */
  typedDiscountSetAside?: boolean;
}

/** What the line's own discount box takes off each item, in cents (0 when blank or not valid). */
function typedDiscountCents(line: GroupPricedLineInput & { discount?: string }): number {
  try {
    return discountEachCents(toCents(line.price), discountValue(line.discount));
  } catch {
    return 0;
  }
}

/**
 * Each line with its best group price, unless the cashier took it off or typed
 * a discount that takes more off. The typed discount is never changed: while
 * the group's price is used it isn't sent (the server refuses both on one line).
 * A typed discount that takes more off replaces the group's price, so all of
 * it counts against the staff discount limit, not just the part beyond the
 * group's: the cashier chose it, and the sale records it as theirs.
 */
export function applyGroupPrices<L extends GroupPricedLineInput & { discount?: string }>(
  lines: L[],
  groups: PricingGroup[],
): (L & GroupPricedFields)[] {
  return lines.map((line) => {
    const none = { groupId: undefined, groupName: undefined, groupDiscountEachCents: undefined };
    const best = groups.length > 0 ? bestGroupPrice(line, groups) : null;
    if (!best) return { ...line, ...none, groupPriceAvailable: null };
    if (line.noGroupPrice) return { ...line, ...none, groupPriceAvailable: best };
    const typed = typedDiscountCents(line);
    if (typed > best.eachCents) return { ...line, ...none, groupPriceAvailable: best, typedDiscountWins: true };
    return {
      ...line,
      groupId: best.groupId,
      groupName: best.groupName,
      groupDiscountEachCents: best.eachCents,
      groupPriceAvailable: best,
      typedDiscountSetAside: typed > 0,
    };
  });
}
