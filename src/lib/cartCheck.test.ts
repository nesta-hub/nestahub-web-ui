import { describe, expect, it } from "vitest";
import type { CartItem } from "@/contexts/CartContext";
import type { CartCheckLine } from "@/lib/api";
import { chargedUnit, evaluateCartCheck, noticeLinesFromRefusal, noticeName } from "./cartCheck";

// NH-17: turning the Checkout check's answer into what the shopper is told. Prices are kobo.

const item = (over: Partial<CartItem> = {}): CartItem => ({
  variantId: "v-milk", productId: "p-milk", productName: "Full Cream Milk Powder", brand: "Peak", slug: "peak-milk", typeId: "_default", typeName: "",
  attributes: [{ attributeName: "Size", value: "400g", displayValue: "400g tin" }], quantity: 2, unitPrice: 380_000, ...over,
});

const line = (over: Partial<CartCheckLine> = {}): CartCheckLine => ({
  variantId: "v-milk", status: "available", productName: "Full Cream Milk Powder", brand: "Peak", variantLabel: "400g tin", hasMultipleVariants: true,
  price: 380_000, subscriptionPrice: null, ...over,
});

describe("evaluateCartCheck", () => {
  it("finds nothing to say when every line is available at its cart price", () => {
    const outcome = evaluateCartCheck([item()], [line()]);

    expect(outcome.unavailable).toEqual([]);
    expect(outcome.priceChanges).toEqual([]);
    expect(outcome.currentPrices).toEqual({ "v-milk": { unitPrice: 380_000, subscriptionPrice: undefined } });
  });

  it("names unavailable lines, with the variant only when the product has several (1.3)", () => {
    const items = [
      item(),
      item({ variantId: "v-oil", productName: "Vegetable Oil", brand: "Kings", quantity: 1 }),
      item({ variantId: "v-pasta", productName: "Spaghetti", brand: "Honeywell", quantity: 4 }),
    ];
    const outcome = evaluateCartCheck(items, [
      line(),
      line({ variantId: "v-oil", status: "variant_inactive", productName: "Vegetable Oil", brand: "Kings", variantLabel: "3L" }),
      line({ variantId: "v-pasta", status: "product_inactive", productName: "Spaghetti", brand: "Honeywell", variantLabel: "500g", hasMultipleVariants: false }),
    ]);

    expect(outcome.unavailable.map((l) => [noticeName(l), l.variantLabel, l.quantity])).toEqual([
      ["Kings Vegetable Oil", "3L", 1],
      ["Honeywell Spaghetti", null, 4],
    ]);
    // Unavailable lines keep their cart prices: no current price is stored for them.
    expect(Object.keys(outcome.currentPrices)).toEqual(["v-milk"]);
  });

  it("names a deleted variant from the cart line itself", () => {
    const outcome = evaluateCartCheck(
      [item({ variantId: "v-gone", productName: "Baby-Dry Diapers", brand: "Pampers", attributes: [{ attributeName: "Size", value: "3", displayValue: "Size 3" }] })],
      [line({ variantId: "v-gone", status: "variant_deleted", productName: null, brand: null, variantLabel: null, hasMultipleVariants: false, price: null })],
    );

    expect(outcome.unavailable).toEqual([
      { variantId: "v-gone", brand: "Pampers", productName: "Baby-Dry Diapers", variantLabel: "Size 3", quantity: 2, image: undefined },
    ]);
  });

  it("reports a one-time price change with the old and new unit price (1.9)", () => {
    const outcome = evaluateCartCheck([item()], [line({ price: 415_000 })]);

    expect(outcome.priceChanges).toMatchObject([{ variantId: "v-milk", was: 380_000, now: 415_000, quantity: 2 }]);
    expect(outcome.currentPrices["v-milk"]).toEqual({ unitPrice: 415_000, subscriptionPrice: undefined });
  });

  it("compares an auto-renew line on its subscription price, the price it is charged", () => {
    const sub = item({ isAutoRenew: true, frequencyWeeks: 2, subscriptionPrice: 350_000 });

    expect(evaluateCartCheck([sub], [line({ price: 400_000, subscriptionPrice: 350_000 })]).priceChanges).toEqual([]);
    expect(evaluateCartCheck([sub], [line({ price: 380_000, subscriptionPrice: 360_000 })]).priceChanges).toMatchObject([{ was: 350_000, now: 360_000 }]);
    // The subscription price was taken away: it is now charged the full price.
    expect(evaluateCartCheck([sub], [line({ price: 380_000, subscriptionPrice: null })]).priceChanges).toMatchObject([{ was: 350_000, now: 380_000 }]);
  });

  it("does not call a subscription-price change on a one-time line a price change", () => {
    const outcome = evaluateCartCheck([item({ subscriptionPrice: 350_000 })], [line({ subscriptionPrice: 340_000 })]);

    expect(outcome.priceChanges).toEqual([]);
    expect(outcome.currentPrices["v-milk"]).toEqual({ unitPrice: 380_000, subscriptionPrice: 340_000 });
  });

  it("finds unavailable lines and price changes together", () => {
    const outcome = evaluateCartCheck(
      [item(), item({ variantId: "v-oil" })],
      [line({ price: 415_000 }), line({ variantId: "v-oil", status: "product_inactive" })],
    );

    expect(outcome.unavailable.map((l) => l.variantId)).toEqual(["v-oil"]);
    expect(outcome.priceChanges.map((l) => l.variantId)).toEqual(["v-milk"]);
  });
});

describe("chargedUnit", () => {
  it("is the subscription price only on an auto-renew line that has one", () => {
    expect(chargedUnit({ unitPrice: 100, subscriptionPrice: 90, isAutoRenew: true })).toBe(90);
    expect(chargedUnit({ unitPrice: 100, subscriptionPrice: 90, isAutoRenew: false })).toBe(100);
    expect(chargedUnit({ unitPrice: 100, isAutoRenew: true })).toBe(100);
  });
});

describe("noticeLinesFromRefusal (1.11)", () => {
  it("lists the cart lines a refused order named, in cart order", () => {
    const items = [item(), item({ variantId: "v-oil", productName: "Vegetable Oil", brand: "Kings", quantity: 1 }), item({ variantId: "v-pasta" })];

    const lines = noticeLinesFromRefusal(items, [
      { variantId: "v-pasta", productName: "Spaghetti", brand: "Honeywell", variantLabel: null, hasMultipleVariants: false, reason: "product_inactive" },
      { variantId: "v-oil", productName: "Vegetable Oil", brand: "Kings", variantLabel: "3L", hasMultipleVariants: true, reason: "variant_inactive" },
      { variantId: "v-not-in-cart", productName: "X", brand: "Y", variantLabel: null, hasMultipleVariants: false, reason: "variant_inactive" },
    ]);

    expect(lines.map((l) => [l.variantId, noticeName(l), l.variantLabel])).toEqual([
      ["v-oil", "Kings Vegetable Oil", "3L"],
      ["v-pasta", "Honeywell Spaghetti", null],
    ]);
  });
});
