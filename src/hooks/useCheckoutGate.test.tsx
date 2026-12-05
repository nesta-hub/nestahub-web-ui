import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CartProvider, useCart, type CartItem } from "@/contexts/CartContext";
import type { CartCheckLine } from "@/lib/api";
import Cart from "@/pages/Cart";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { CART_CHECK_TIMEOUT_MS } from "./useCheckoutGate";

/**
 * NH-17, item 1: the Checkout check on every entry point (the mobile cart page, the desktop cart and the cart
 * drawer), signed in and signed out. The api is stood in for at fetch, so api.checkCart itself is exercised.
 */

const auth = vi.hoisted(() => ({ value: { user: null as unknown, session: null as unknown } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.value }));
vi.mock("@/components/layout", () => ({ Layout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/wallet/WalletBalancePill", () => ({ WalletBalancePill: () => null }));
vi.mock("@/lib/metaPixel", () => ({ metaPixel: { initiateCheckout: vi.fn(), customEvent: vi.fn(), purchase: vi.fn() } }));

const signIn = () => {
  auth.value = { user: { id: "u1" }, session: { access_token: "tok" } };
};

// ---- the cart ------------------------------------------------------------------------------
const item = (over: Partial<CartItem>): CartItem => ({
  variantId: "v", productId: "p", productName: "Product", brand: "Brand", slug: "product", typeId: "_default", typeName: "", attributes: [], quantity: 1, unitPrice: 100_000,
  ...over,
});
const milk = item({ variantId: "v-milk", productId: "p-milk", productName: "Full Cream Milk Powder", brand: "Peak", quantity: 2, unitPrice: 380_000, attributes: [{ attributeName: "Size", value: "400g", displayValue: "400g tin" }] });
const oil = item({ variantId: "v-oil", productId: "p-oil", productName: "Vegetable Oil", brand: "Kings", quantity: 1, unitPrice: 980_000, attributes: [{ attributeName: "Size", value: "3l", displayValue: "3L" }] });
const pasta = item({ variantId: "v-pasta", productId: "p-pasta", productName: "Spaghetti", brand: "Honeywell", quantity: 4, unitPrice: 125_000 });
const semo = item({ variantId: "v-semo", productId: "p-semo", productName: "Semovita", brand: "Golden Penny", quantity: 1, unitPrice: 360_000 });

const available = (i: CartItem, over: Partial<CartCheckLine> = {}): CartCheckLine => ({
  variantId: i.variantId, status: "available", productName: i.productName, brand: i.brand, variantLabel: i.attributes?.[0]?.displayValue ?? null,
  hasMultipleVariants: (i.attributes?.length ?? 0) > 0, price: i.unitPrice, subscriptionPrice: null, ...over,
});

// ---- the api, at fetch ---------------------------------------------------------------------
type Answer = { lines: CartCheckLine[] } | "network" | 500 | "hang";
let cartCheck: Answer;
let pendingMatch: { match: false } | { match: true; orderNumber: string; totalAmount: number; paymentOption: string | null };
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  if (url.endsWith("/orders/cart-check")) {
    if (cartCheck === "network") throw new TypeError("Failed to fetch");
    if (cartCheck === 500) return new Response("{}", { status: 500 });
    if (cartCheck === "hang") {
      return new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))));
    }
    return new Response(JSON.stringify(cartCheck), { status: 200 });
  }
  if (url.endsWith("/orders/check-pending-match")) return new Response(JSON.stringify(pendingMatch), { status: 200 });
  throw new Error(`unexpected fetch ${url}`);
});
const cartCheckCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/orders/cart-check"));

// ---- the page around it --------------------------------------------------------------------
function CheckoutProbe() {
  const location = useLocation();
  return <pre data-testid="checkout">{JSON.stringify(location.state ?? null)}</pre>;
}
function OpenDrawer() {
  const { openCart } = useCart();
  useEffect(() => openCart(), [openCart]);
  return <CartDrawer />;
}
function CartLines() {
  const { items } = useCart();
  return <ul data-testid="stored">{items.map((i) => <li key={i.variantId}>{`${i.variantId}:${i.quantity}:${i.unitPrice}`}</li>)}</ul>;
}

type Entry = "mobile cart page" | "desktop cart" | "cart drawer";
function show(entry: Entry, cart: CartItem[]) {
  localStorage.setItem("nesta_cart_items", JSON.stringify(cart));
  Object.defineProperty(window, "innerWidth", { configurable: true, value: entry === "mobile cart page" ? 390 : 1280 });
  return render(
    <MemoryRouter initialEntries={["/cart"]}>
      <CartProvider>
        <Routes>
          <Route path="/cart" element={entry === "cart drawer" ? <OpenDrawer /> : <Cart />} />
          <Route path="/checkout" element={<CheckoutProbe />} />
        </Routes>
        <CartLines />
      </CartProvider>
    </MemoryRouter>,
  );
}

const checkoutButton = () => screen.getByRole("button", { name: /^(Checkout|Proceed to Checkout)$/ });
const carried = () => JSON.parse(screen.getByTestId("checkout").textContent || "null");
// Read straight from the DOM: an open Dialog or Drawer hides the rest of the page from role queries.
const stored = () => Array.from(screen.getByTestId("stored").querySelectorAll("li")).map((li) => li.textContent);

beforeEach(() => {
  auth.value = { user: null, session: null };
  cartCheck = { lines: [] };
  pendingMatch = { match: false };
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const ENTRIES: Entry[] = ["mobile cart page", "desktop cart", "cart drawer"];

describe.each(ENTRIES)("Checkout from the %s", (entry) => {
  it("checks the cart before /checkout opens, signed out, sending no token (1.1, 1.2)", async () => {
    cartCheck = { lines: [available(milk), available(semo)] };
    show(entry, [milk, semo]);

    fireEvent.click(checkoutButton());

    expect(await screen.findByTestId("checkout")).toBeInTheDocument();
    const [[, init]] = cartCheckCalls();
    expect(JSON.parse(String(init?.body))).toEqual({ items: [{ variantId: "v-milk", isAutoRenew: false }, { variantId: "v-semo", isAutoRenew: false }] });
    expect((init?.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(carried()).toBeNull();
  });

  it("checks the cart signed in too (1.2)", async () => {
    signIn();
    cartCheck = { lines: [available(milk)] };
    show(entry, [milk]);

    fireEvent.click(checkoutButton());

    expect(await screen.findByTestId("checkout")).toBeInTheDocument();
    expect(cartCheckCalls()).toHaveLength(1);
  });

  it("keeps the shopper on the cart and names every unavailable line (1.3)", async () => {
    cartCheck = { lines: [available(milk), available(oil, { status: "variant_inactive" }), available(pasta, { status: "product_inactive", hasMultipleVariants: false })] };
    show(entry, [milk, oil, pasta]);

    fireEvent.click(checkoutButton());

    expect(await screen.findByText("2 items are currently unavailable")).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Items currently unavailable" });
    expect(within(list).getByText("Kings Vegetable Oil")).toBeInTheDocument();
    expect(within(list).getByText("3L · Qty 1")).toBeInTheDocument();
    expect(within(list).getByText("Honeywell Spaghetti")).toBeInTheDocument();
    expect(within(list).getByText("Qty 4")).toBeInTheDocument();
    expect(screen.queryByTestId("checkout")).not.toBeInTheDocument();
  });

  it("removes only the unavailable lines, keeps the other quantities and continues (1.4)", async () => {
    cartCheck = { lines: [available(milk), available(oil, { status: "variant_inactive" }), available(semo)] };
    show(entry, [milk, oil, semo]);
    fireEvent.click(checkoutButton());

    fireEvent.click(await screen.findByRole("button", { name: "Remove and continue to checkout" }));

    expect(await screen.findByTestId("checkout")).toBeInTheDocument();
    expect(carried()).toEqual({ removedCount: 1 });
    expect(stored()).toEqual(["v-milk:2:380000", "v-semo:1:360000"]);
  });

  it("lets the shopper stay on the cart with the lines marked and left out of the total (1.5)", async () => {
    cartCheck = { lines: [available(milk), available(oil, { status: "product_inactive" })] };
    show(entry, [milk, oil]);
    fireEvent.click(checkoutButton());

    fireEvent.click(await screen.findByRole("button", { name: "Stay on cart" }));

    // The cart says so next to Checkout (the drawer, in its footer).
    await screen.findByText(entry === "cart drawer" ? "1 item is currently unavailable and not included in the total." : "1 item in your cart is currently unavailable.");
    expect(screen.getByText("Currently unavailable")).toBeInTheDocument();
    expect(screen.getAllByText("₦7,600").length).toBeGreaterThan(0); // milk only: 2 × ₦3,800
    expect(screen.queryByTestId("checkout")).not.toBeInTheDocument();
    expect(stored()).toEqual(["v-milk:2:380000", "v-oil:1:980000"]);
    // N2: the marked line and the total's note are readable (shop-muted, 5.68:1 on the page, 5.94:1 on a card).
    expect(screen.getByText("Qty 1")).toHaveClass("text-shop-muted");
    if (entry !== "cart drawer") expect(screen.getByText("Unavailable items are not included.")).toHaveClass("text-shop-muted");
    if (entry === "desktop cart") {
      for (const struck of screen.getAllByText((_, el) => el?.tagName === "SPAN" && el.className.includes("line-through") && /Vegetable Oil|₦9,800/.test(el.textContent ?? ""))) {
        expect(struck).toHaveClass("text-shop-muted");
      }
    }
  });

  it("with every line unavailable, only offers removal, then shows the empty cart (1.6)", async () => {
    cartCheck = { lines: [available(oil, { status: "variant_inactive" }), available(pasta, { status: "variant_deleted", productName: null, brand: null, price: null })] };
    show(entry, [oil, pasta]);
    fireEvent.click(checkoutButton());

    expect(await screen.findByText("The items in your cart are currently unavailable")).toBeInTheDocument();
    expect(screen.getByText("Remove them to continue shopping.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stay on cart" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove items" }));

    expect(await screen.findByText("Your cart is empty")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(Checkout|Proceed to Checkout)$/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId("checkout")).not.toBeInTheDocument();
  });

  it.each([
    ["a network error", "network" as const],
    ["a server error", 500 as const],
  ])("lets the shopper through on %s (1.8)", async (_, answer) => {
    cartCheck = answer;
    show(entry, [milk]);

    fireEvent.click(checkoutButton());

    expect(await screen.findByTestId("checkout")).toBeInTheDocument();
    expect(carried()).toBeNull();
  });

  it("lets the shopper through when the check takes longer than 8 seconds (1.8)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    cartCheck = "hang";
    show(entry, [milk]);

    fireEvent.click(checkoutButton());
    expect(await screen.findByText("Checking…")).toBeInTheDocument();
    expect(screen.queryByTestId("checkout")).not.toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(CART_CHECK_TIMEOUT_MS);
    });

    expect(await screen.findByTestId("checkout")).toBeInTheDocument();
    expect(CART_CHECK_TIMEOUT_MS).toBe(8000);
  });

  it("stores today's prices and carries the changes on to the checkout page (1.9)", async () => {
    cartCheck = { lines: [available(milk, { price: 415_000 }), available(semo)] };
    show(entry, [milk, semo]);

    fireEvent.click(checkoutButton());

    expect(await screen.findByTestId("checkout")).toBeInTheDocument();
    expect(carried().priceChanges).toMatchObject([{ variantId: "v-milk", brand: "Peak", productName: "Full Cream Milk Powder", was: 380_000, now: 415_000 }]);
    expect(stored()).toEqual(["v-milk:2:415000", "v-semo:1:360000"]);
  });

  it("shows a price change together with the unavailable lines (1.9)", async () => {
    cartCheck = { lines: [available(milk, { price: 415_000 }), available(oil, { status: "variant_inactive" })] };
    show(entry, [milk, oil]);

    fireEvent.click(checkoutButton());

    expect(await screen.findByText("A price has also changed")).toBeInTheDocument();
    const prices = screen.getByRole("list", { name: "Prices that changed" });
    expect(within(prices).getByText("₦3,800")).toBeInTheDocument();
    expect(within(prices).getByText("₦4,150")).toBeInTheDocument();
  });
});

describe("with everything available, Checkout behaves as today (1.7)", () => {
  it.each(["mobile cart page", "desktop cart"] as const)("the %s still offers to resume an unfinished order", async (entry) => {
    signIn();
    cartCheck = { lines: [available(milk)] };
    pendingMatch = { match: true, orderNumber: "NSTK7Q2M9", totalAmount: 760_000, paymentOption: "pay-now" };
    show(entry, [milk]);

    fireEvent.click(checkoutButton());

    await waitFor(() => expect(screen.getByText("You have a similar unfinished order!")).toBeInTheDocument());
    const [[, init]] = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/orders/check-pending-match"));
    expect(JSON.parse(String(init?.body))).toEqual({ items: [{ variantId: "v-milk", quantity: 2, isAutoRenew: false, frequencyWeeks: null }] });
    expect(screen.queryByTestId("checkout")).not.toBeInTheDocument();
  });

  it("the cart drawer goes straight on to /checkout, as it always did", async () => {
    signIn();
    cartCheck = { lines: [available(milk)] };
    pendingMatch = { match: true, orderNumber: "NSTK7Q2M9", totalAmount: 760_000, paymentOption: "pay-now" };
    show("cart drawer", [milk]);

    fireEvent.click(checkoutButton());

    expect(await screen.findByTestId("checkout")).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/orders/check-pending-match"))).toBe(false);
  });

  it("after removing unavailable lines, looks for an unfinished order with what is left", async () => {
    signIn();
    cartCheck = { lines: [available(milk), available(oil, { status: "variant_inactive" })] };
    show("desktop cart", [milk, oil]);
    fireEvent.click(checkoutButton());

    fireEvent.click(await screen.findByRole("button", { name: "Remove and continue to checkout" }));

    expect(await screen.findByTestId("checkout")).toBeInTheDocument();
    const [[, init]] = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/orders/check-pending-match"));
    expect(JSON.parse(String(init?.body)).items.map((i: { variantId: string }) => i.variantId)).toEqual(["v-milk"]);
  });
});

// Fix round 1, D2 (WCAG 2.4.3): with the keyboard, focus goes back to Checkout when the notice is dismissed.
describe("focus returns to the Checkout button when the notice is dismissed (D2)", () => {
  const someUnavailable = () => ({ lines: [available(milk), available(oil, { status: "variant_inactive" })] });
  /** Focus Checkout and activate it, as Enter does. */
  const pressCheckout = () => {
    checkoutButton().focus();
    fireEvent.click(document.activeElement!);
  };

  it.each([
    ["Esc", () => fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })],
    ["Stay on cart", () => fireEvent.click(screen.getByRole("button", { name: "Stay on cart" }))],
    ["✕", () => fireEvent.click(screen.getByRole("button", { name: "Close" }))],
  ])("desktop cart, %s", async (_, close) => {
    cartCheck = someUnavailable();
    show("desktop cart", [milk, oil]);
    pressCheckout();
    await screen.findByText("1 item is currently unavailable");
    await waitFor(() => expect(screen.getByRole("dialog")).toContainElement(document.activeElement as HTMLElement));

    close();

    await waitFor(() => expect(document.activeElement).toBe(checkoutButton()));
  });

  it("cart drawer, Stay on cart (the notice replaced the button, which comes back focused)", async () => {
    cartCheck = someUnavailable();
    show("cart drawer", [milk, oil]);
    pressCheckout();

    fireEvent.click(await screen.findByRole("button", { name: "Stay on cart", hidden: true }));

    await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Checkout$/));
  });
});

// Fix round 1, D4: in the cart drawer, the all-unavailable notice can't be closed by Esc, the overlay or a swipe.
// Change round 3 (user, 2026-12-05; replaces D4): with every line unavailable the notice can be dismissed. The
// cart stays, marked and at ₦0, Checkout is disabled with a reason, and "Remove all" is the way on.
describe("dismissing the all-unavailable notice (1.6, change round 3)", () => {
  // jsdom has no PointerEvent, so a pointer event would lose its clientY: stand one in from MouseEvent.
  beforeAll(() => {
    if (!("PointerEvent" in window)) Object.defineProperty(window, "PointerEvent", { configurable: true, value: class extends MouseEvent {} });
  });

  const everything = () => ({ lines: [available(oil, { status: "variant_inactive" }), available(pasta, { status: "product_inactive", hasMultipleVariants: false })] });
  const title = "The items in your cart are currently unavailable";

  async function openAll(entry: Entry) {
    cartCheck = everything();
    show(entry, [oil, pasta]);
    checkoutButton().focus();
    fireEvent.click(document.activeElement!);
    await screen.findByText(title);
  }

  /** What the cart shows once the notice is gone: marked lines, ₦0, Checkout disabled, "Remove all" focused. */
  async function expectBlockedCart() {
    await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Remove all$/));
    expect(screen.getAllByText("Currently unavailable")).toHaveLength(2);
    expect(screen.getAllByText("₦0").length).toBeGreaterThan(0);
    // `hidden`: in jsdom a closed mobile Drawer's animation never ends, so the page behind stays aria-hidden.
    const checkout = screen.getByRole("button", { name: /^(Checkout|Proceed to Checkout)$/, hidden: true });
    expect(checkout).toBeDisabled();
    expect(checkout).toHaveAccessibleDescription("Nothing in your cart can be ordered right now.");
    expect(screen.queryByTestId("checkout")).not.toBeInTheDocument();
  }

  it.each([
    ["Esc", () => fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })],
    ["✕", () => fireEvent.click(screen.getByRole("button", { name: "Close" }))],
    ["a click outside", () => fireEvent.pointerDown(document.body)],
  ])("desktop cart, %s", async (_, dismiss) => {
    await openAll("desktop cart");

    dismiss();

    await waitFor(() => expect(screen.queryByText(title)).not.toBeInTheDocument());
    expect(screen.getByText("Unavailable items are not included.")).toBeInTheDocument();
    await expectBlockedCart();
  });

  it("mobile cart page, ✕", async () => {
    await openAll("mobile cart page");

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(await screen.findByText("2 items in your cart are currently unavailable.")).toBeInTheDocument();
    await expectBlockedCart();
  });

  it("'Remove all' then empties the cart", async () => {
    await openAll("desktop cart");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Remove all$/));

    fireEvent.click(screen.getByRole("button", { name: "Remove all" }));

    expect(await screen.findByText("Your cart is empty")).toBeInTheDocument();
    expect(stored()).toEqual([]);
  });

  it("with one line, the link says 'Remove item'", async () => {
    cartCheck = { lines: [available(oil, { status: "variant_inactive" })] };
    show("desktop cart", [oil]);
    fireEvent.click(checkoutButton());
    await screen.findByText("The item in your cart is currently unavailable");

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Remove item$/));
    expect(checkoutButton()).toBeDisabled();
  });

  // The cart drawer: the notice is inside it. Dismissing the notice leaves the drawer open; the next Esc closes it.
  const drawerDialog = () => screen.getByRole("dialog", { hidden: true });
  it.each([
    ["Esc", () => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" })],
    ["✕", () => fireEvent.click(screen.getByRole("button", { name: "Close", hidden: true }))],
    ["a tap outside", () => fireEvent.pointerDown(document.body)],
    [
      "a swipe down",
      () => {
        fireEvent.pointerDown(screen.getByText(title), { clientY: 400 });
        fireEvent.pointerUp(screen.getByText(title), { clientY: 520 });
      },
    ],
  ])("cart drawer, %s dismisses the notice and leaves the drawer open", async (_, dismiss) => {
    await openAll("cart drawer");

    dismiss();

    await waitFor(() => expect(screen.queryByText(title)).not.toBeInTheDocument());
    expect(drawerDialog()).toHaveAttribute("data-state", "open");
    expect(screen.getByText("2 items are currently unavailable and not included in the total.")).toBeInTheDocument();
    await expectBlockedCart();

    // A second Esc closes the drawer as usual.
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(drawerDialog()).toHaveAttribute("data-state", "closed"));
  });

  it("a short tap in the drawer is not a swipe", async () => {
    await openAll("cart drawer");

    fireEvent.pointerDown(screen.getByText(title), { clientY: 400 });
    fireEvent.pointerUp(screen.getByText(title), { clientY: 410 });

    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByText(title)).toBeInTheDocument();
  });

  it("an ordinary cart drawer still closes on Esc, as before", async () => {
    show("cart drawer", [milk]);
    const drawer = await screen.findByRole("dialog", { hidden: true });

    fireEvent.keyDown(checkoutButton(), { key: "Escape" });

    await waitFor(() => expect(drawer).toHaveAttribute("data-state", "closed"));
  });
});

describe("focus returns to Checkout on the mobile cart page (D2, kept by N1)", () => {
  it("first open goes into the notice, and Stay on cart brings focus back", async () => {
    cartCheck = { lines: [available(milk), available(oil, { status: "variant_inactive" })] };
    show("mobile cart page", [milk, oil]);
    checkoutButton().focus();
    fireEvent.click(document.activeElement!);
    await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Remove and continue to checkout$/));
    await new Promise((r) => setTimeout(r, 300));
    expect(document.activeElement).toHaveTextContent(/^Remove and continue to checkout$/);

    fireEvent.click(screen.getByRole("button", { name: "Stay on cart" }));

    await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Checkout$/));
  });
});
