import { describe, expect, it } from 'vitest';
import { applyGroupPrices, bestGroupPrice, groupDiscountEachCents, type PricingGroup, withGroupPricesOn } from './groupPricing';

const kim: PricingGroup = { id: 'g1', name: 'Kim Academy', is_active: true, product_discount_percent: 10, stringing_labor_price: 15 };
const lions: PricingGroup = { id: 'g2', name: 'Lions', is_active: true, product_discount_percent: 15, stringing_labor_price: null };
const old: PricingGroup = { id: 'g3', name: 'Old Club', is_active: false, product_discount_percent: 50, stringing_labor_price: 0 };

describe('groupDiscountEachCents (mirrors group_line_price)', () => {
  it('takes the percent off a product, rounded like discount_each', () => {
    expect(groupDiscountEachCents({ productId: 'p', price: '20' }, kim)).toBe(200);
    expect(groupDiscountEachCents({ productId: 'p', price: '9.95' }, kim)).toBe(100); // 0.995 rounds up
    expect(groupDiscountEachCents({ productId: 'p', price: '20' }, { ...kim, product_discount_percent: 100 })).toBe(2000);
    expect(groupDiscountEachCents({ productId: 'p', price: '20' }, { ...kim, product_discount_percent: 0 })).toBe(0);
  });
  it('brings a job\'s labour down to the group price, never below the price', () => {
    expect(groupDiscountEachCents({ stringJobId: 'j', price: '45', laborPrice: 25 }, kim)).toBe(1000);
    expect(groupDiscountEachCents({ stringJobId: 'j', price: '5', laborPrice: 25 }, kim)).toBe(500);
    expect(groupDiscountEachCents({ stringJobId: 'j', price: '45', laborPrice: 10 }, kim)).toBe(0);
    expect(groupDiscountEachCents({ stringJobId: 'j', price: '45', laborPrice: null }, kim)).toBe(0);
    expect(groupDiscountEachCents({ stringJobId: 'j', price: '45', laborPrice: 25 }, lions)).toBe(0);
  });
  it('gives nothing for a gift card or an inactive group', () => {
    expect(groupDiscountEachCents({ giftCardId: 'gc', price: '50' }, kim)).toBe(0);
    expect(groupDiscountEachCents({ productId: 'p', price: '20' }, old)).toBe(0);
  });
});

describe('bestGroupPrice', () => {
  it('picks the group that takes the most off', () => {
    expect(bestGroupPrice({ productId: 'p', price: '20' }, [kim, lions])).toEqual({ groupId: 'g2', groupName: 'Lions', eachCents: 300 });
    expect(bestGroupPrice({ stringJobId: 'j', price: '45', laborPrice: 25 }, [kim, lions])).toEqual({ groupId: 'g1', groupName: 'Kim Academy', eachCents: 1000 });
    expect(bestGroupPrice({ productId: 'p', price: '20' }, [old])).toBeNull();
  });
  it('breaks a tie by name', () => {
    const zed = { ...kim, id: 'g9', name: 'Zed' };
    expect(bestGroupPrice({ productId: 'p', price: '20' }, [zed, kim])?.groupName).toBe('Kim Academy');
  });
});

describe('applyGroupPrices', () => {
  it('puts the best group price on each line, keeping (not sending) a smaller typed discount', () => {
    const [product, card] = applyGroupPrices(
      [
        { productId: 'p', price: '20', discount: '0.05' },
        { giftCardId: 'gc', price: '50' },
      ],
      [kim],
    );
    expect(product).toMatchObject({ groupId: 'g1', groupDiscountEachCents: 200, discount: '0.05', typedDiscountSetAside: true });
    expect(card).toMatchObject({ groupId: undefined, groupPriceAvailable: null });
  });

  it('lets a bigger typed discount win over the group (0139)', () => {
    const [line] = applyGroupPrices([{ productId: 'p', price: '20', discount: '0.5' }], [kim]);
    expect(line).toMatchObject({ groupId: undefined, discount: '0.5', typedDiscountWins: true, groupPriceAvailable: { eachCents: 200 } });
  });

  it('takes a product\'s cut off the catalog price, never more than the line (0139)', () => {
    expect(groupDiscountEachCents({ productId: 'p', price: '200', listPrice: 20 }, kim)).toBe(200);
    expect(groupDiscountEachCents({ productId: 'p', price: '1', listPrice: 20 }, kim)).toBe(100);
    expect(groupDiscountEachCents({ productId: 'p', price: '18', listPrice: 20 }, kim)).toBe(200);
  });

  it('ignores a typed discount that isn\'t valid', () => {
    const [line] = applyGroupPrices([{ productId: 'p', price: '20', discount: '30' }], [kim]);
    expect(line).toMatchObject({ groupId: 'g1', typedDiscountSetAside: false });
  });

  it('leaves a line the cashier took it off, offering it back', () => {
    const [line] = applyGroupPrices([{ productId: 'p', price: '20', noGroupPrice: true, discount: '0.05' }], [kim]);
    expect(line).toMatchObject({ groupId: undefined, discount: '0.05', groupPriceAvailable: { groupId: 'g1', eachCents: 200 } });
  });
  it('changes nothing without groups', () => {
    const [line] = applyGroupPrices([{ productId: 'p', price: '20', discount: '0.05' }], []);
    expect(line).toMatchObject({ groupId: undefined, discount: '0.05' });
  });
});

describe('withGroupPricesOn', () => {
  it('puts back the group prices taken off, and leaves other tickets alone', () => {
    const lines = [{ key: 'a', noGroupPrice: true }, { key: 'b' }];
    expect(withGroupPricesOn(lines).every((line) => !line.noGroupPrice)).toBe(true);
    const untouched = [{ key: 'a', noGroupPrice: false }];
    expect(withGroupPricesOn(untouched)).toBe(untouched);
  });
});
