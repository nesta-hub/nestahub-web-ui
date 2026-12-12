import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AutoRenewNotice } from "@/components/cart/AutoRenewNotice";
import { CartItemRow } from "@/components/cart/CartItemRow";
import { stripSubscribeFields } from "@/lib/cartPlans";
import { CartProvider, useCart, type CartItem } from "./CartContext";

/**
 * The cart with plans on (NH-55 P5; AC 9, 9a, 41a; spec §5.2 Cart, §6 point 3; design cart, cart-migrated): lines that
 * were on auto-renew become normal lines at the normal price once, the cart says so once, and rows have no auto-renew
 * label. Plans off: exactly as before.
 */

const flag = vi.hoisted(() => ({ plans: "on" as "on" | "off" | "loading" }));
vi.mock("@/hooks/useSubscribeEnabled", () => ({ usePlansStatus: () => flag.plans, usePlansEnabled: () => flag.plans === "on" }));

const line = (over: Partial<CartItem> = {}): CartItem => ({
  variantId: "v1", productId: "p1", productName: "Diapers", brand: "Kisskids", slug: "diapers", typeId: "_default", typeName: "", quantity: 2, unitPrice: 1_850_000, subscriptionPrice: 1_760_000, ...over,
});

const AUTO_RENEW: CartItem[] = [
  line({ isAutoRenew: true, frequencyWeeks: 4, renewalFrequency: { kind: "month_date", day: 25 } }),
  line({ variantId: "v2", productName: "Baby Wipes", unitPrice: 650_000, subscriptionPrice: 620_000, isAutoRenew: true, frequencyWeeks: 3, renewalFrequency: { kind: "weeks", every: 3 }, firstRenewalDate: "2026-12-01" }),
  line({ variantId: "v3", productName: "Lotion", unitPrice: 450_000, subscriptionPrice: undefined, isAutoRenew: false }),
];

function Probe() {
  const { items, totalAmount } = useCart();
  return (
    <>
      <pre data-testid="cart">{JSON.stringify(items)}</pre>
      <pre data-testid="total">{totalAmount}</pre>
      {items.map((i) => (
        <CartItemRow key={i.variantId} item={i} />
      ))}
    </>
  );
}

function show({ notice = true } = {}) {
  return render(
    <CartProvider>
      {notice && <AutoRenewNotice />}
      <Probe />
    </CartProvider>,
  );
}

const cart = () => JSON.parse(screen.getByTestId("cart").textContent ?? "[]") as CartItem[];

beforeEach(() => {
  localStorage.clear();
  flag.plans = "on";
  localStorage.setItem("nesta_cart_items", JSON.stringify(AUTO_RENEW));
});

describe("stripSubscribeFields", () => {
  it("takes every subscribe field off, and counts the lines that were on auto-renew", () => {
    const { items, autoRenewed } = stripSubscribeFields(AUTO_RENEW);
    expect(autoRenewed).toBe(2);
    for (const item of items) {
      for (const key of ["isAutoRenew", "renewalFrequency", "frequencyWeeks", "firstRenewalDate"]) expect(item).not.toHaveProperty(key);
    }
    // The rest of the line is kept, including its subscription price for later.
    expect(items[0]).toMatchObject({ variantId: "v1", quantity: 2, unitPrice: 1_850_000, subscriptionPrice: 1_760_000 });
  });

  it("a cart with nothing to take off is left as it is", () => {
    const plain = [line()];
    expect(stripSubscribeFields(plain)).toEqual({ items: plain, autoRenewed: 0 });
  });
});

describe("the cart with plans on (AC 41a)", () => {
  it("auto-renew lines become normal lines at the normal price, saved that way", () => {
    show();
    expect(cart().some((i) => "isAutoRenew" in i || "renewalFrequency" in i || "frequencyWeeks" in i || "firstRenewalDate" in i)).toBe(false);
    // 2 × ₦18,500 + 2 × ₦6,500 + 2 × ₦4,500, never the subscription price.
    expect(screen.getByTestId("total")).toHaveTextContent("5900000");
    expect(JSON.parse(localStorage.getItem("nesta_cart_items") ?? "[]")[0]).not.toHaveProperty("isAutoRenew");
  });

  it("says so once: Auto-renew is now a plan, for the 2 lines that were on it", () => {
    const first = show();
    const notice = screen.getByRole("status");
    expect(notice).toHaveTextContent("Auto-renew is now a plan");
    expect(notice).toHaveTextContent("These 2 items are at the normal price. Set up a plan after you pay.");
    first.unmount();
    // The next time she opens the cart, nothing.
    show();
    expect(screen.queryByText("Auto-renew is now a plan")).toBeNull();
  });

  it("the notice waits for the cart to be opened, even if the lines were changed before", () => {
    const first = show({ notice: false });
    first.unmount();
    show();
    expect(screen.getByText("Auto-renew is now a plan")).toBeInTheDocument();
  });

  it("one line: says it in the singular", () => {
    localStorage.setItem("nesta_cart_items", JSON.stringify([AUTO_RENEW[0]]));
    show();
    expect(screen.getByRole("status")).toHaveTextContent("This item is at the normal price. Set up a plan after you pay.");
  });

  it("a cart with no auto-renew line says nothing", () => {
    localStorage.setItem("nesta_cart_items", JSON.stringify([AUTO_RENEW[2]]));
    show();
    expect(screen.queryByText("Auto-renew is now a plan")).toBeNull();
  });

  it("rows have no auto-renew or one-time label", () => {
    show();
    expect(screen.queryByText("One-time")).toBeNull();
    expect(screen.queryByText(/every month|Every \d weeks/i)).toBeNull();
  });

  it("plans coming on while she is here: the lines change then", () => {
    flag.plans = "loading";
    const view = show();
    expect(cart()[0]).toMatchObject({ isAutoRenew: true });
    flag.plans = "on";
    act(() => view.rerender(<CartProvider><AutoRenewNotice /><Probe /></CartProvider>));
    expect(cart()[0]).not.toHaveProperty("isAutoRenew");
    expect(screen.getByText("Auto-renew is now a plan")).toBeInTheDocument();
  });
});

describe("the cart with plans off: exactly as before", () => {
  it("keeps auto-renew lines, their subscription price and their labels, and says nothing", () => {
    flag.plans = "off";
    show();
    expect(cart()[0]).toMatchObject({ isAutoRenew: true, frequencyWeeks: 4, renewalFrequency: { kind: "month_date", day: 25 } });
    expect(screen.getByTestId("total")).toHaveTextContent(String(2 * 1_760_000 + 2 * 620_000 + 2 * 450_000));
    expect(screen.getByText("On the 25th of every month")).toBeInTheDocument();
    expect(screen.getByText("One-time")).toBeInTheDocument();
    expect(screen.queryByText("Auto-renew is now a plan")).toBeNull();
  });
});
