import type { CartItem } from "@/contexts/CartContext";
import type { CartCheckLine, UnavailableOrderItem } from "@/lib/api";

/** A cart line as the unavailable-items notice and the price list name it. */
export interface NoticeLine {
  variantId: string;
  brand: string;
  productName: string;
  /** Only when the product has more than one variant (1.3). */
  variantLabel: string | null;
  quantity: number;
  image?: string;
}

/** A line whose price changed since it was added (1.9). Unit prices in kobo, as charged. */
export interface PriceChange extends NoticeLine {
  was: number;
  now: number;
}

/** Today's prices for a line, in kobo, as CartContext stores them. */
export interface CurrentPrice {
  unitPrice: number;
  subscriptionPrice?: number;
}

export interface CartCheckOutcome {
  unavailable: NoticeLine[];
  priceChanges: PriceChange[];
  /** Today's prices for every available line, to store in the cart. */
  currentPrices: Record<string, CurrentPrice>;
}

/** What a line is charged per unit: the subscription price on an auto-renew line that has one. The api uses the same rule. */
export function chargedUnit(line: Pick<CartItem, "isAutoRenew" | "unitPrice" | "subscriptionPrice">): number {
  return line.isAutoRenew && line.subscriptionPrice ? line.subscriptionPrice : line.unitPrice;
}

/** "Kings Vegetable Oil". */
export const noticeName = (line: Pick<NoticeLine, "brand" | "productName">) => `${line.brand} ${line.productName}`.trim();

/** The label the cart stored for the line, for a variant the server no longer knows. */
function cartVariantLabel(item: CartItem): string | null {
  const parts = (item.attributes ?? []).map((a) => a.displayValue || a.value).filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

type ServerName = Pick<CartCheckLine, "productName" | "brand" | "variantLabel" | "hasMultipleVariants">;

/** Names the line from the server when it can, and from the cart for a deleted variant. */
function toNoticeLine(item: CartItem, server: ServerName | undefined): NoticeLine {
  const named = !!server?.productName;
  return {
    variantId: item.variantId,
    brand: named ? (server!.brand ?? "") : item.brand,
    productName: named ? server!.productName! : item.productName,
    variantLabel: named ? (server!.hasMultipleVariants ? server!.variantLabel : null) : cartVariantLabel(item),
    quantity: item.quantity,
    image: item.image,
  };
}

/** Turns the Checkout check's answer and the cart into what the shopper is told (1.3, 1.9). */
export function evaluateCartCheck(items: CartItem[], lines: CartCheckLine[]): CartCheckOutcome {
  const byId = new Map(lines.map((l) => [l.variantId, l]));
  const outcome: CartCheckOutcome = { unavailable: [], priceChanges: [], currentPrices: {} };

  for (const item of items) {
    const line = byId.get(item.variantId);
    if (!line) continue; // Not answered for: nothing to say about it.
    if (line.status !== "available") {
      outcome.unavailable.push(toNoticeLine(item, line));
      continue;
    }
    if (line.price == null) continue;
    const current: CurrentPrice = { unitPrice: line.price, subscriptionPrice: line.subscriptionPrice ?? undefined };
    outcome.currentPrices[item.variantId] = current;
    const was = chargedUnit(item);
    const now = chargedUnit({ isAutoRenew: item.isAutoRenew, ...current });
    if (was !== now) outcome.priceChanges.push({ ...toNoticeLine(item, line), was, now });
  }
  return outcome;
}

/** The cart lines a refused order named (1.11), in cart order. */
export function noticeLinesFromRefusal(items: CartItem[], refused: UnavailableOrderItem[]): NoticeLine[] {
  const byId = new Map(refused.map((r) => [r.variantId, r]));
  return items.filter((item) => byId.has(item.variantId)).map((item) => toNoticeLine(item, byId.get(item.variantId)));
}
