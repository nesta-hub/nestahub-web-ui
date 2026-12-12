import { render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CheckoutSuccessView } from "@/components/checkout/CheckoutSuccessView";
import { DesktopCheckoutSuccessView } from "@/components/checkout/DesktopCheckoutSuccessView";
import { PaymentOutcomeView } from "@/components/gifting/PaymentOutcomeView";
import { usePlanOffer } from "@/hooks/usePlanOffer";
import { PlanApiError } from "@/lib/plans";
import { resolveOutcomeCopy } from "@/lib/giftOutcomeCopy";
import { offer, offerItem } from "@/test/planFixtures";
import { NeverRunOutCard } from "./NeverRunOutCard";

/**
 * AC 1 and revision 3 point 3: after paying, the order-placed screen carries the "Never run out" card (variant A)
 * when the server says so, or is today's screen (variant B): nothing eligible, already on her plan, or she has seen
 * the card after 2 orders without setting up a plan.
 */

const api = vi.hoisted(() => ({ offer: vi.fn() }));
vi.mock("@/lib/plans", async (original) => ({ ...(await original<typeof import("@/lib/plans")>()), plansApi: api }));
const plans = vi.hoisted(() => ({ status: "on" as "on" | "off" | "loading" }));
vi.mock("@/hooks/useSubscribeEnabled", () => ({ usePlansStatus: () => plans.status }));
const auth = vi.hoisted(() => ({ value: { session: { access_token: "tok" } as { access_token: string } | null } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.value }));

beforeEach(() => {
  vi.clearAllMocks();
  plans.status = "on";
  auth.value = { session: { access_token: "tok" } };
});

const inRouter = (ui: ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe("the card", () => {
  it("says what she bought, shows 2 pictures and +N, and its two actions", () => {
    inRouter(<NeverRunOutCard offer={offer({ kinds: ["diapers", "wipes", "formula"], items: [offerItem(), offerItem({ variantId: "w", kind: "wipes" }), offerItem({ variantId: "f", kind: "formula" })] })} />);
    const card = screen.getByRole("region", { name: "Never run out" });
    expect(within(card).getByRole("heading", { name: "Never run out of baby essentials" })).toBeInTheDocument();
    expect(within(card).getByText("Before you go")).toBeInTheDocument();
    expect(within(card).getByText("We'll remind you before you run out. Then pay in one tap, no reordering.")).toBeInTheDocument();
    expect(within(card).getByText("From this order")).toBeInTheDocument();
    expect(within(card).getByText("Diapers & wipes +1 more")).toBeInTheDocument();
    expect(within(card).getByText("+1")).toBeInTheDocument();
    expect(card.querySelectorAll("img")).toHaveLength(2);
    expect(within(card).getByRole("link", { name: "Yes, I'd love that" })).toHaveAttribute("href", "/subscriptions/setup/NST-20417");
    expect(within(card).getByRole("link", { name: "Not now" })).toHaveAttribute("href", "/shop");
  });

  it.each([
    [["diapers"], "Never run out of diapers"],
    [["wipes"], "Never run out of wipes"],
    [["formula"], "Never run out of formula"],
    [["diapers", "wipes"], "Never run out of diapers & wipes"],
  ] as const)("is captioned for %j", (kinds, caption) => {
    inRouter(<NeverRunOutCard offer={offer({ kinds: [...kinds], items: kinds.map((kind, i) => offerItem({ variantId: `v${i}`, kind })) })} />);
    expect(screen.getByRole("heading", { name: caption })).toBeInTheDocument();
    expect(screen.queryByText(/\+\d/)).toBeNull();
  });
});

describe("the order-placed screens", () => {
  it("phone, variant A: the card replaces What happens next and the two buttons", () => {
    inRouter(<CheckoutSuccessView orderId="NST-20417" deliverySummary="Community Delivery, Thu 3 Dec" subscribeDesign afterContent={<p>legacy offer</p>} planOffer={offer()} />);
    expect(screen.getByRole("heading", { name: "Order placed" })).toBeInTheDocument();
    // The order's total after its ID, from the offer (orderTotalKobo).
    expect(screen.getByText("NST-20417").closest("p")).toHaveTextContent("Order ID NST-20417 · ₦51,500");
    expect(screen.getByTestId("delivery-summary")).toHaveTextContent("Delivery: Community Delivery, Thu 3 Dec");
    expect(screen.getByText("We'll verify your payment and send a confirmation via Email. Please keep your phone handy!")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Never run out" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "What happens next" })).toBeNull();
    expect(screen.queryByRole("button", { name: "View Order Status" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Return to Shop" })).toBeNull();
    expect(screen.queryByText("legacy offer")).toBeNull();
  });

  it("phone, variant B: today's screen when there is no offer", () => {
    inRouter(<CheckoutSuccessView orderId="NST-20417" subscribeDesign planOffer={null} />);
    expect(screen.getByRole("region", { name: "What happens next" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View Order Status" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Return to Shop" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Never run out" })).toBeNull();
  });

  it("while the answer is on its way, the card's place is held and today's buttons are not flashed", () => {
    inRouter(<CheckoutSuccessView orderId="NST-20417" subscribeDesign planOffer="loading" />);
    expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View Order Status" })).toBeNull();
    // No total until the offer has come.
    expect(screen.getByText("NST-20417").closest("p")).toHaveTextContent(/^Order ID NST-20417$/);
  });

  it("desktop, variant A and B", () => {
    const props = { orderId: "NST-20417", message: "We're verifying your payment.", onViewOrder: vi.fn(), onReturnToShop: vi.fn() };
    const { unmount } = inRouter(<DesktopCheckoutSuccessView {...props} planOffer={offer()} />);
    expect(screen.getByRole("region", { name: "Never run out" })).toBeInTheDocument();
    expect(screen.getByText("We're verifying your payment.")).toBeInTheDocument();
    expect(screen.queryByText("What happens next")).toBeNull();
    expect(screen.queryByRole("button", { name: "Return to Shop" })).toBeNull();
    unmount();

    inRouter(<DesktopCheckoutSuccessView {...props} planOffer={null} />);
    expect(screen.getByText("What happens next")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Return to Shop" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Never run out" })).toBeNull();
  });

  it("after a transfer is confirmed, the outcome screen carries the card too", () => {
    const copy = resolveOutcomeCopy({ authState: "user", deliveryMethod: "link", confirmed: true, orderKind: "other", buyerEmail: "a@b.c" });
    inRouter(<PaymentOutcomeView copy={copy} giftCards={[]} onAction={vi.fn()} subscribeDesign={{ orderId: "NST-20417" }} planOffer={offer()} />);
    expect(screen.getByRole("heading", { name: copy.heading })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Never run out" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "What happens next" })).toBeNull();
  });
});

describe("usePlanOffer: the server decides, the 2-order cap included", () => {
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;

  it("asks for this order and gives the offer when it is to be shown", async () => {
    api.offer.mockResolvedValue(offer());
    const { result } = renderHook(() => usePlanOffer("NST-20417", true), { wrapper });
    expect(result.current).toBe("loading");
    await waitFor(() => expect(result.current).toMatchObject({ show: true, kinds: ["diapers", "wipes"] }));
    expect(api.offer).toHaveBeenCalledWith("tok", "NST-20417");
  });

  it.each(["cap_reached", "nothing_eligible", "all_on_plan", "order_not_paid"] as const)("is today's screen when the answer is not to show (%s)", async (reason) => {
    api.offer.mockResolvedValue(offer({ show: false, reason }));
    const { result } = renderHook(() => usePlanOffer("NST-20417", true), { wrapper });
    await waitFor(() => expect(api.offer).toHaveBeenCalled());
    await waitFor(() => expect(result.current).toBeNull());
  });

  it("is today's screen if the call fails", async () => {
    api.offer.mockRejectedValue(new PlanApiError("boom", 500));
    const { result } = renderHook(() => usePlanOffer("NST-20417", true), { wrapper });
    await waitFor(() => expect(api.offer).toHaveBeenCalled());
    await waitFor(() => expect(result.current).toBeNull());
  });

  it.each([
    ["plans are off", () => (plans.status = "off"), true],
    ["plans are still being found out", () => (plans.status = "loading"), true],
    ["she is not signed in", () => (auth.value = { session: null }), true],
    ["it is not a shop order", () => undefined, false],
  ])("does not ask, and is today's screen, when %s", async (_label, arrange, enabled) => {
    arrange();
    const { result } = renderHook(() => usePlanOffer("NST-20417", enabled), { wrapper });
    expect(result.current).toBeNull();
    expect(api.offer).not.toHaveBeenCalled();
  });
});
