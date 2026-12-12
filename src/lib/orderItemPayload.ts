import type { CartItem } from '@/contexts/CartContext';
import { legacyWeeks } from '@/lib/renewalFrequency';
import type { RenewalFrequency } from '@/lib/subscriptionBoxes';

/** One line of the create-order call. */
export interface OrderItemPayload {
  variantId: string;
  quantity: number;
  isAutoRenew: boolean;
  frequencyWeeks?: number | null;
  subscriptionId?: string;
  renewalFrequency?: RenewalFrequency;
  firstRenewalDate?: string;
}

/**
 * A cart line as the create-order call wants it.
 *
 * `newStyle` is the Subscribe experience being on for her. Off, the line is exactly what it has always been
 * (`isAutoRenew` and `frequencyWeeks`). On, a subscription line also says how often it renews in the new way, and for
 * a weekly one the day she wants the first renewal. A subscription line that did not come from the new card (it was
 * switched on in the cart) is sent as "every N weeks", so every new subscription from then on counts from its delivery.
 *
 * `plans` is plans being on for her (NH-55 P5, AC 9a): an order is never a subscription, so no subscribe field is
 * sent (`isAutoRenew` stays, false, as the api requires it).
 */
export function toOrderItem(item: CartItem, newStyle: boolean, plans = false): OrderItemPayload {
  if (plans) return { variantId: item.variantId, quantity: item.quantity, isAutoRenew: false, subscriptionId: item.subscriptionId ?? undefined };
  const frequency = item.isAutoRenew ? (item.renewalFrequency ?? { kind: 'weeks' as const, every: item.frequencyWeeks ?? 4 }) : null;
  return {
    variantId: item.variantId,
    quantity: item.quantity,
    isAutoRenew: item.isAutoRenew ?? false,
    // One source for the old column: the choice itself when there is one, else what the cart holds.
    frequencyWeeks: item.isAutoRenew ? (item.renewalFrequency ? legacyWeeks(item.renewalFrequency) : (item.frequencyWeeks ?? null)) : null,
    subscriptionId: item.subscriptionId ?? undefined,
    ...(newStyle && frequency
      ? {
          renewalFrequency: frequency,
          ...(frequency.kind === 'weeks' && item.firstRenewalDate ? { firstRenewalDate: item.firstRenewalDate } : {}),
        }
      : {}),
  };
}
