import type { CartItem } from '@/contexts/CartContext';

/**
 * Plans on (NH-55 P5, AC 9a and 41a): the cart has no auto-renew. Every subscribe field comes off each line, so it is
 * a normal item at the normal price. Answers the lines (the same array when there was nothing to take off) and how
 * many of them were on auto-renew.
 */
export function stripSubscribeFields(items: CartItem[]): { items: CartItem[]; autoRenewed: number } {
  const has = (item: CartItem) => item.isAutoRenew !== undefined || item.renewalFrequency !== undefined || item.frequencyWeeks !== undefined || item.firstRenewalDate !== undefined;
  if (!items.some(has)) return { items, autoRenewed: 0 };
  const autoRenewed = items.filter((item) => item.isAutoRenew).length;
  return {
    items: items.map((item) => {
      if (!has(item)) return item;
      const { isAutoRenew, renewalFrequency, frequencyWeeks, firstRenewalDate, ...rest } = item;
      return rest;
    }),
    autoRenewed,
  };
}
