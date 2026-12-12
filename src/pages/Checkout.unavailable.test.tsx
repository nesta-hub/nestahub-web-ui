import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CartProvider, type CartItem } from "@/contexts/CartContext";
import type { CheckoutCarry } from "@/hooks/useCheckoutGate";
import Checkout from "./Checkout";

/**
 * NH-17, 1.10–1.11 on the checkout page: the api refuses an order whose lines became unavailable after the
 * cart's check. The same notice opens, and removing the lines keeps the shopper here with every detail they
 * entered; it does not place the order. Also the notes the cart's check hands on (1.4, 1.9).
 */

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1", name: "", phone: "" },
    session: { access_token: "tok", user: { email: "ada@example.com" } },
    walletBalance: 0,
    loading: false,
  }),
}));
vi.mock("@/components/layout", () => ({ Layout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
const flag = vi.hoisted(() => ({ plans: false }));
vi.mock("@/hooks/useSubscribeEnabled", () => ({ useSubscribeEnabled: () => flag.plans, usePlansEnabled: () => flag.plans, usePlansStatus: () => (flag.plans ? "on" : "off") }));
vi.mock("@/hooks/useGifting", () => ({ useGiftBundle: () => ({ data: undefined }), usePackagingOptions: () => ({ data: [] }) }));
vi.mock("@/hooks/useOrderConfirmationPoll", () => ({ useOrderConfirmationPoll: () => ({ state: "idle", status: null }) }));
vi.mock("@/hooks/useDeliveryOptions", () => ({
  useDeliveryOptions: () => ({ options: null, isLoading: false, error: null, refetch: vi.fn(), choice: null, setChoice: vi.fn(), selected: null, orderFields: null, applyStale: vi.fn() }),
}));
vi.mock("@/lib/metaPixel", () => ({ metaPixel: { initiateCheckout: vi.fn(), customEvent: vi.fn(), purchase: vi.fn() } }));
vi.mock("@/components/subscribe-offer/SubscribeOffer", () => ({ SubscribeOffer: () => null }));
vi.mock("@/components/auth/SignInForm", () => ({ SignInForm: () => <p>sign in</p> }));
// The delivery, pickup and contact sections, stood in for by the least that lets the shopper fill them in.
vi.mock("@/components/checkout", () => ({
  CheckoutDeliverySection: ({ onSelectMethod }: { onSelectMethod: (m: string) => void }) => (
    <button type="button" onClick={() => onSelectMethod("pickup")}>
      Pick up
    </button>
  ),
  CheckoutPickupSection: ({ onSelectStation }: { onSelectStation: (s: unknown) => void }) => (
    <button type="button" onClick={() => onSelectStation({ id: "st-yaba", name: "Yaba" })}>
      Choose Yaba
    </button>
  ),
  ContactForm: (p: { fullName: string; phoneNumber: string; onFullNameChange: (v: string) => void; onPhoneChange: (v: string) => void }) => (
    <>
      <input aria-label="Full Name" value={p.fullName} onChange={(e) => p.onFullNameChange(e.target.value)} />
      <input aria-label="Phone Number" value={p.phoneNumber} onChange={(e) => p.onPhoneChange(e.target.value)} />
    </>
  ),
  CheckoutAddressSection: () => null,
  CheckoutPaymentOptionSection: () => null,
  DeliveryOptionsSection: () => null,
  CheckoutPaymentView: () => <p>payment screen</p>,
  CheckoutSuccessView: () => <p>success screen</p>,
}));

const item = (over: Partial<CartItem>): CartItem => ({
  variantId: "v", productId: "p", productName: "Product", brand: "Brand", slug: "product", typeId: "_default", typeName: "", attributes: [], quantity: 1, unitPrice: 100_000,
  ...over,
});
const milk = item({ variantId: "v-milk", productId: "p-milk", productName: "Full Cream Milk Powder", brand: "Peak", quantity: 2, unitPrice: 380_000 });
const oil = item({ variantId: "v-oil", productId: "p-oil", productName: "Vegetable Oil", brand: "Kings", quantity: 1, unitPrice: 980_000 });
const pasta = item({ variantId: "v-pasta", productId: "p-pasta", productName: "Spaghetti", brand: "Honeywell", quantity: 4, unitPrice: 125_000 });

const refusal = (...lines: CartItem[]) => ({
  code: "ORDER_ITEMS_UNAVAILABLE",
  message: "Some items are currently unavailable",
  items: lines.map((l) => ({ variantId: l.variantId, productName: l.productName, brand: l.brand, variantLabel: null, hasMultipleVariants: false, reason: "product_inactive" })),
});

let orderAnswers: Array<{ status: number; body: unknown }>;
const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
  if (url.endsWith("/orders")) {
    const answer = orderAnswers.shift()!;
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  }
  throw new Error(`unexpected fetch ${url}`);
});
const orderCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/orders"));

function show(width: number, cart: CartItem[], state?: CheckoutCarry) {
  localStorage.setItem("nesta_cart_items", JSON.stringify(cart));
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[{ pathname: "/checkout", state }]}>
        <CartProvider>
          <Routes>
            <Route path="/checkout" element={<Checkout />} />
            <Route path="/cart" element={<p>the cart page</p>} />
            <Route path="/catalogue" element={<p>the catalogue</p>} />
          </Routes>
        </CartProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function fillIn() {
  fireEvent.click(await screen.findByRole("button", { name: "Pick up" }));
  fireEvent.click(screen.getByRole("button", { name: "Choose Yaba" }));
  fireEvent.change(screen.getByLabelText("Full Name"), { target: { value: "Adaeze Okafor" } });
  fireEvent.change(screen.getByLabelText("Phone Number"), { target: { value: "08012345678" } });
}
// `hidden`: in jsdom the mobile Drawer's closing animation never ends, so the page behind it stays aria-hidden.
const proceed = () => fireEvent.click(screen.getByRole("button", { name: "Proceed to Payment", hidden: true }));
/** The mobile Drawer re-renders its content as it opens, so wait for it, then click what is there now. */
async function click(name: string) {
  await waitFor(() => expect(screen.getByRole("button", { name })).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name }));
}

beforeEach(() => {
  flag.plans = false;
  Element.prototype.scrollIntoView = vi.fn();
  orderAnswers = [];
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe.each([
  ["desktop", 1280],
  ["mobile", 390],
])("checkout on %s", (_, width) => {
  it("opens the notice when the api refuses the order, naming the lines (1.10, 1.11)", async () => {
    orderAnswers = [{ status: 409, body: refusal(oil) }];
    show(width, [milk, oil]);
    await fillIn();

    proceed();

    await waitFor(() => expect(screen.getByText("1 item is currently unavailable")).toBeInTheDocument());
    expect(
      screen.getByText("An item became unavailable while you were checking out, so it can't be ordered right now. Your delivery and contact details are kept."),
    ).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Items currently unavailable" })).getByText("Kings Vegetable Oil")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Not now" })).toBeInTheDocument();
  });

  it("'Remove and continue' removes the lines, keeps every detail and does not place the order", async () => {
    orderAnswers = [{ status: 409, body: refusal(oil) }];
    show(width, [milk, oil]);
    await fillIn();
    proceed();

    await click("Remove and continue");

    expect(await screen.findByText("1 unavailable item removed.")).toBeInTheDocument();
    expect(screen.getByText(/Your total is now ₦7,600\. Your details are kept\./)).toBeInTheDocument();
    expect(screen.getByLabelText("Full Name")).toHaveValue("Adaeze Okafor");
    expect(screen.getByLabelText("Phone Number")).toHaveValue("08012345678");
    expect(orderCalls()).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem("nesta_cart_items")!).map((i: CartItem) => i.variantId)).toEqual(["v-milk"]);

    // The shopper places it themself, with what is left.
    orderAnswers = [{ status: 201, body: { orderNumber: "NST1", totalAmount: 760_000, status: "order_submitted" } }];
    proceed();
    await waitFor(() => expect(orderCalls()).toHaveLength(2));
    expect(JSON.parse(String(orderCalls()[1][1]?.body)).items.map((i: { variantId: string }) => i.variantId)).toEqual(["v-milk"]);
  });

  it("'Not now' marks the lines, explains above the button, and the button reopens the notice", async () => {
    orderAnswers = [{ status: 409, body: refusal(oil, pasta) }];
    show(width, [milk, oil, pasta]);
    await fillIn();
    proceed();

    await click("Not now");

    expect(await screen.findByText("2 items are currently unavailable. Remove them to place your order.")).toBeInTheDocument();
    expect(screen.getAllByText("Currently unavailable")).toHaveLength(2);
    // N2: the marked lines in the summary are readable (shop-muted).
    expect(screen.getByText("Vegetable Oil")).toHaveClass("text-shop-muted");
    expect(screen.getByText("₦9,800")).toHaveClass("text-shop-muted", "line-through");
    proceed();
    expect(await screen.findByRole("button", { name: "Remove and continue" })).toBeInTheDocument();
    expect(orderCalls()).toHaveLength(1);
  });

  it("with every line unavailable, 'Remove and go back to cart' leads to the empty cart, not the catalogue", async () => {
    orderAnswers = [{ status: 409, body: refusal(oil, pasta) }];
    show(width, [oil, pasta]);
    await fillIn();
    proceed();

    await waitFor(() => expect(screen.getByText("The items in your cart are currently unavailable")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Not now" })).not.toBeInTheDocument();
    await click("Remove and go back to cart");

    expect(await screen.findByText("the cart page")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("nesta_cart_items")!)).toEqual([]);
  });

  it("any other refusal is shown as before", async () => {
    orderAnswers = [{ status: 400, body: { message: "Selected gift box size is invalid or inactive" } }];
    show(width, [milk]);
    await fillIn();

    proceed();

    expect(await screen.findByText("Selected gift box size is invalid or inactive")).toBeInTheDocument();
  });

  it("says how many unavailable lines were removed on the cart (1.4)", async () => {
    show(width, [milk], { removedCount: 2 });

    expect(await screen.findByText("2 unavailable items removed.")).toBeInTheDocument();
    expect(screen.getByText(/Your total is ₦7,600\./)).toBeInTheDocument();
  });

  it("lists the prices that changed, and the notice can be dismissed (1.9)", async () => {
    show(width, [{ ...milk, unitPrice: 415_000 }], {
      priceChanges: [{ variantId: "v-milk", brand: "Peak", productName: "Full Cream Milk Powder", variantLabel: null, quantity: 2, was: 380_000, now: 415_000 }],
    });

    expect(await screen.findByText("A price has changed since you added it")).toBeInTheDocument();
    expect(screen.getByText("Your total uses today's price. You can carry on as normal.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss price changes" }));
    expect(screen.queryByText("A price has changed since you added it")).not.toBeInTheDocument();
  });
});

// Fix round 1, D2 (WCAG 2.4.3): focus goes back to Proceed to Payment when the refused-order notice closes.
describe("focus returns to Proceed to Payment (D2)", () => {
  it.each([
    ["Not now", () => fireEvent.click(screen.getByRole("button", { name: "Not now" }))],
    ["Esc", () => fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })],
  ])("desktop, %s", async (_, close) => {
    orderAnswers = [{ status: 409, body: refusal(oil) }];
    show(1280, [milk, oil]);
    await fillIn();
    const button = screen.getByRole("button", { name: "Proceed to Payment" });
    button.focus();
    fireEvent.click(button);
    await screen.findByText("1 item is currently unavailable");

    close();

    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Proceed to Payment" })));
  });
});

// Fix round 2, N1: the first time the notice opens on mobile (after "Placing your order…" gives way to the form
// again), focus goes into the notice and stays there; it is not pulled back to Proceed to Payment behind it.
describe("focus moves into the notice when it opens (N1)", () => {
  it.each([
    ["mobile", 390],
    ["desktop", 1280],
  ])("%s, first open after the refusal", async (_, width) => {
    orderAnswers = [{ status: 409, body: refusal(oil) }];
    show(width, [milk, oil]);
    await fillIn();
    const button = screen.getByRole("button", { name: "Proceed to Payment" });
    button.focus();
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByText("1 item is currently unavailable")).toBeInTheDocument());

    // Long enough for any late focus move (focusWhenReady retries for up to ~0.5 s).
    await new Promise((r) => setTimeout(r, 600));

    expect(document.activeElement).toHaveTextContent(/^Remove and continue$/);
  });
});

describe("focus returns to Proceed to Payment on mobile too (D2, kept by N1)", () => {
  it("mobile, Not now", async () => {
    orderAnswers = [{ status: 409, body: refusal(oil) }];
    show(390, [milk, oil]);
    await fillIn();
    const button = screen.getByRole("button", { name: "Proceed to Payment" });
    button.focus();
    fireEvent.click(button);
    await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Remove and continue$/));

    fireEvent.click(screen.getByRole("button", { name: "Not now" }));

    await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Proceed to Payment$/));
  });
});

/**
 * jsdom runs no CSS animations, so a mobile Drawer that has fully opened never gets the `animationend` that lets
 * it unmount (and return focus) when it closes. Send the one a browser sends at the end of the closing slide.
 */
function finishClosingAnimations() {
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="closed"]'))) {
    const end = new Event("animationend", { bubbles: true });
    Object.defineProperty(end, "animationName", { value: getComputedStyle(el).animationName });
    el.dispatchEvent(end);
  }
}

// Change round 3 (user, 2026-12-05): with every line refused, the notice can be dismissed; Proceed to Payment then
// stays disabled, with the red note, and "Review items" (which has focus) reopens the notice.
describe("dismissing the notice when every line was refused (1.6, change round 3)", () => {
  it.each([
    ["desktop", "Esc", 1280],
    ["desktop", "✕", 1280],
    ["mobile", "✕", 390],
    ["mobile", "Esc", 390],
  ])("%s, %s", async (_, how, width) => {
    orderAnswers = [{ status: 409, body: refusal(oil, pasta) }];
    show(width, [oil, pasta]);
    await fillIn();
    proceed();
    await waitFor(() => expect(screen.getByText("The items in your cart are currently unavailable")).toBeInTheDocument());

    // Dismiss it once it has fully opened, as a shopper would.
    await new Promise((r) => setTimeout(r, 300));
    if (how === "Esc") fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    else await click("Close");
    finishClosingAnimations();

    expect(await screen.findByText("2 items are currently unavailable. Remove them to place your order.", {}, { timeout: 2000 })).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Review items$/));
    expect(screen.getByRole("button", { name: "Proceed to Payment", hidden: true })).toBeDisabled();
    expect(screen.queryByText("the catalogue")).not.toBeInTheDocument();
    expect(orderCalls()).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Review items", hidden: true }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove and go back to cart", hidden: true })).toBeInTheDocument());
  });
});

/** Plans on (NH-55 P5, AC 9a, 41a): an order never carries a subscription, even from a cart that had auto-renew. */
describe("checkout with plans on", () => {
  it("sends every line with no subscribe field", async () => {
    flag.plans = true;
    orderAnswers = [{ status: 400, body: { message: "stop here" } }];
    show(1280, [{ ...milk, isAutoRenew: true, frequencyWeeks: 4, renewalFrequency: { kind: "month_date", day: 25 }, subscriptionPrice: 360_000 }, oil]);
    await fillIn();
    proceed();
    await waitFor(() => expect(orderCalls()).toHaveLength(1));
    const body = JSON.parse(String(orderCalls()[0][1]?.body)) as { items: Array<Record<string, unknown>> };
    expect(body.items).toEqual([
      { variantId: "v-milk", quantity: 2, isAutoRenew: false },
      { variantId: "v-oil", quantity: 1, isAutoRenew: false },
    ]);
  });
});
