import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation, type Location } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CartProvider, type CartItem } from "@/contexts/CartContext";
import Checkout from "./Checkout";

/**
 * NH-55 D4: on desktop the order-placed screen (the "Never run out" card) must stay put once the order is placed.
 * The cart is emptied as soon as the order exists, so a desktop checkout that mounts again (a reload, a dev-server
 * refresh, Back from the next page) used to see an empty cart, not the screen it was on, and its empty-cart
 * redirect sent her to the shop. The screen is now kept in the history entry, as the phone keeps it in the URL.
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
vi.mock("@/hooks/useSubscribeEnabled", () => ({ useSubscribeEnabled: () => true, usePlansEnabled: () => true, usePlansStatus: () => "on" }));
// The offer is on its way: the order-placed screen (variant A) with the card's placeholder.
vi.mock("@/hooks/usePlanOffer", () => ({ usePlanOffer: (orderNumber: string | null, enabled: boolean) => (orderNumber && enabled ? "loading" : null) }));
vi.mock("@/hooks/useGifting", () => ({ useGiftBundle: () => ({ data: undefined }), usePackagingOptions: () => ({ data: [] }) }));
vi.mock("@/hooks/useOrderConfirmationPoll", () => ({
  useOrderConfirmationPoll: (orderNumber: string | null) => ({ state: orderNumber ? "confirmed" : "idle", status: null }),
}));
vi.mock("@/hooks/useDeliveryOptions", () => ({
  useDeliveryOptions: () => ({ options: null, isLoading: false, error: null, refetch: vi.fn(), choice: null, setChoice: vi.fn(), selected: null, orderFields: null, applyStale: vi.fn() }),
}));
vi.mock("@/lib/metaPixel", () => ({ metaPixel: { initiateCheckout: vi.fn(), customEvent: vi.fn(), purchase: vi.fn() } }));
vi.mock("@/components/subscribe-offer/SubscribeOffer", () => ({ SubscribeOffer: () => null }));
vi.mock("@/components/auth/SignInForm", () => ({ SignInForm: () => <p>sign in</p> }));
vi.mock("@/components/checkout/DesktopCheckoutPaymentView", () => ({
  DesktopCheckoutPaymentView: (p: { onPaymentConfirmed: () => void; onGiftCardFullCoverage: () => void }) => (
    <>
      <p>desktop payment screen</p>
      <button type="button" onClick={p.onPaymentConfirmed}>
        I have paid
      </button>
      <button type="button" onClick={p.onGiftCardFullCoverage}>
        Covered in full
      </button>
    </>
  ),
}));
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
  CheckoutPaymentView: () => <p>mobile payment screen</p>,
  CheckoutSuccessView: () => <p>mobile success screen</p>,
}));

const milk: CartItem = {
  variantId: "v-milk", productId: "p-milk", productName: "Full Cream Milk Powder", brand: "Peak", slug: "milk", typeId: "_default", typeName: "", attributes: [], quantity: 2, unitPrice: 380_000,
};

const fetchMock = vi.fn(async (url: string) => {
  if (url.endsWith("/orders")) {
    return new Response(JSON.stringify({ orderNumber: "NST42", totalAmount: 760_000, status: "order_submitted" }), { status: 201 });
  }
  throw new Error(`unexpected fetch ${url}`);
});

/** Where the router is now, history state included: what a reload of this tab starts from. */
let current: Location;
function Spy() {
  current = useLocation();
  return null;
}

/** The checkout, with a way to mount it again in place (what a dev-server refresh or a parent's remount does). */
function Remountable() {
  const [mount, setMount] = useState(0);
  return (
    <>
      <button type="button" onClick={() => setMount((n) => n + 1)}>
        remount
      </button>
      <Checkout key={mount} />
    </>
  );
}

function show(entry: Partial<Location> = { pathname: "/checkout" }) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[entry]}>
        <CartProvider>
          <Spy />
          <Routes>
            <Route path="/checkout" element={<Remountable />} />
            <Route path="/catalogue" element={<p>the catalogue</p>} />
          </Routes>
        </CartProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function placeOrder() {
  fireEvent.click(await screen.findByRole("button", { name: "Pick up" }));
  fireEvent.click(screen.getByRole("button", { name: "Choose Yaba" }));
  fireEvent.change(screen.getByLabelText("Full Name"), { target: { value: "Adaeze Okafor" } });
  fireEvent.change(screen.getByLabelText("Phone Number"), { target: { value: "08012345678" } });
  fireEvent.click(screen.getByRole("button", { name: "Proceed to Payment" }));
  expect(await screen.findByText("desktop payment screen")).toBeInTheDocument();
  // The cart is emptied once the order exists.
  await waitFor(() => expect(JSON.parse(localStorage.getItem("nesta_cart_items") ?? "[]")).toEqual([]));
}

/** The order-placed screen (variant A): its heading, and the "Never run out" card (still loading here) under it. */
async function orderPlaced(heading = "Order placed") {
  const h = await screen.findByRole("heading", { name: heading });
  expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
  return h;
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  localStorage.clear();
  localStorage.setItem("nesta_cart_items", JSON.stringify([milk]));
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
});
afterEach(() => vi.unstubAllGlobals());

describe("desktop checkout after the order is placed (D4)", () => {
  it.each([
    ["a bank transfer, once the payment check is over", "I have paid", "Payment Confirmed"],
    ["covered in full by the wallet or a gift card", "Covered in full", "Order placed"],
  ])("keeps the order-placed screen when the view mounts again: %s", async (_, paid, heading) => {
    show();
    await placeOrder();
    fireEvent.click(screen.getByRole("button", { name: paid }));
    expect(await orderPlaced(heading)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "remount" }));

    expect(await orderPlaced(heading)).toBeInTheDocument();
    expect(screen.getByText("NST42")).toBeInTheDocument();
    expect(screen.queryByText("the catalogue")).not.toBeInTheDocument();
    expect(current.pathname).toBe("/checkout");
  });

  it("keeps the order-placed screen across a reload of the tab (the history entry is what survives)", async () => {
    const first = show();
    await placeOrder();
    fireEvent.click(screen.getByRole("button", { name: "I have paid" }));
    expect(await orderPlaced("Payment Confirmed")).toBeInTheDocument();
    const entry = current;
    first.unmount();

    show(entry);

    expect(await orderPlaced("Payment Confirmed")).toBeInTheDocument();
    expect(screen.queryByText("the catalogue")).not.toBeInTheDocument();
  });

  it("keeps the payment screen when the view mounts again before she pays", async () => {
    show();
    await placeOrder();

    fireEvent.click(screen.getByRole("button", { name: "remount" }));

    expect(await screen.findByText("desktop payment screen")).toBeInTheDocument();
    expect(current.pathname).toBe("/checkout");
  });

  it("still sends a genuinely empty cart to the shop", async () => {
    localStorage.clear();
    show();
    expect(await screen.findByText("the catalogue")).toBeInTheDocument();
  });
});
