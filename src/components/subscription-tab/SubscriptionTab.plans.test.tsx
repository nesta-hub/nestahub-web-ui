import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanItemView, PlanTabView } from "@/lib/plans";
import type { MyBoxes, SubscribedItem } from "@/lib/subscriptionBoxes";
import { LARGE, MULTI, SINGLE, SMALL, TODAY, packLine, tabPlan } from "@/test/planFixtures";
import { SubscriptionTab } from "./SubscriptionTab";

/**
 * The Subscription tab with plans on (NH-55 P2; AC 37 for tracking, revision 3 point 4 for no plan): the plan's
 * header line and its card for tracking, setup not finished and no plan. Other states keep today's tab for now.
 */

const api = vi.hoisted(() => ({ mine: vi.fn(), offer: vi.fn(), catalog: vi.fn() }));
vi.mock("@/lib/subscriptionBoxes", async (original) => ({ ...(await original<typeof import("@/lib/subscriptionBoxes")>()), subscriptionBoxesApi: api }));
vi.mock("@/hooks/useSubscribeEnabled", () => ({ resetSubscribeEnabled: vi.fn() }));
const auth = vi.hoisted(() => ({ value: { session: { access_token: "tok" }, user: { id: "u1" }, walletBalance: 0, signOut: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.value }));
vi.mock("@/contexts/PendingExtrasContext", () => ({ usePendingExtras: () => ({ start: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

function show(data: MyBoxes) {
  api.mine.mockResolvedValue(data);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SubscriptionTab />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const planItem = (over: Partial<PlanItemView> = {}): PlanItemView => ({
  productId: "p-d",
  productName: "Diapers",
  brand: "Kisskids",
  kind: "diapers",
  size: "Size 3",
  variantLabel: "Size 3 · 6–10 kg",
  imageUrl: null,
  usageMode: "usage",
  dailyUse: 7,
  usageSource: "typical",
  usageSourceAt: null,
  usageConfirmed: false,
  estimate: true,
  figures: [],
  stock: { anchorDate: "2026-12-03", anchorUnits: 168 },
  runOutDate: "2026-12-27",
  next: { date: "2026-12-26", boxId: null, purpose: "cycle", lines: [packLine(LARGE, 3), packLine(SMALL, 0)], totalKobo: 5_280_000, reminderDate: "2026-12-23" },
  basket: null,
  enoughUntil: null,
  topUp: null,
  packs: [LARGE, SMALL],
  sizeSwitch: null,
  lastCorrection: null,
  maths: { dailyUse: 7, stockAnchorDate: "2026-12-03", stockAnchorUnits: 168, bufferDays: 3 },
  ...over,
});

const item = (over: Partial<SubscribedItem> = {}): SubscribedItem => ({
  id: "s1", status: "active", variantId: LARGE.variantId, productId: "p-d", productName: "Diapers", brand: "Kisskids", slug: null,
  variantLabel: "Size 3", imageUrl: null, quantity: 3, unitPriceKobo: 1_760_000, regularPriceKobo: 1_850_000, subscriptionPriceKobo: 1_760_000, recommendedFrequencyWeeks: null,
  frequency: { kind: "weeks", every: 4 }, frequencyLabel: "Every 4 weeks", nextDue: "2026-12-26", boxId: null, problem: null, enrolSource: "plan", plan: planItem(), ...over,
});
const wipesItem = item({
  id: "s2", variantId: MULTI.variantId, productId: "p-w", productName: "Baby Wipes", variantLabel: "Fragrance free",
  plan: planItem({ productId: "p-w", productName: "Baby Wipes", kind: "wipes", size: "Fragrance free", estimate: true, next: { date: "2026-12-26", boxId: null, purpose: "cycle", lines: [packLine(MULTI, 2), packLine(SINGLE, 2)], totalKobo: 1_720_000, reminderDate: "2026-12-23" } }),
});

const data = (plan: PlanTabView, over: Partial<MyBoxes> = {}): MyBoxes => ({ boxes: [], items: [], defaultDelivery: null, plan, ...over });

const tracking = (over: Partial<PlanTabView> = {}) =>
  tabPlan({
    id: "plan-1",
    state: "tracking",
    screen: "tracking",
    buyerType: "monthly",
    monthlyDay: 26,
    firstMonthlyDate: "2026-12-26",
    nextMonthlyDate: "2027-01-26",
    tracking: { eveningNumber: 1, nextEvening: TODAY, hour: 19, channel: "whatsapp", figures: [] },
    next: {
      kind: "basket", date: "2026-12-26", boxId: null, coversTo: "2027-01-31", estimate: true, reminderDate: "2026-12-23", payBy: null,
      items: [{ subscriptionId: "s1", lines: [packLine(LARGE, 3)], priceKobo: 5_280_000 }, { subscriptionId: "s2", lines: [packLine(MULTI, 2), packLine(SINGLE, 2)], priceKobo: 1_720_000 }],
      extras: [], totalKobo: 7_000_000, deliveryFeeKobo: 150_000, topUp: null, canAddExtras: false,
    },
    empty: null,
    ...over,
  });

beforeEach(() => {
  vi.clearAllMocks();
  api.offer.mockResolvedValue({ state: "none", orderNumber: null, eligible: [], subscribed: [] });
});

describe("no plan (revision 3 point 4)", () => {
  it("the Never run out card, her last order's diapers and wipes, and Set up a plan for that order", async () => {
    show(data(tabPlan()));
    expect(await screen.findByRole("heading", { name: "Never run out" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Subscriptions" })).toBeInTheDocument();
    expect(screen.getByText("Tell us how you like to buy and what your baby uses. We remind you just before you run out, and you simply pay.")).toBeInTheDocument();
    const last = screen.getByRole("list", { name: "From your last order" });
    expect(within(last).getByText("Kisskids Diapers")).toBeInTheDocument();
    expect(within(last).getByText("Kisskids Baby Wipes")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Set up a plan" })).toHaveAttribute("href", "/subscriptions/setup/NST-20417");
    // Not today's empty tab, and no plan line.
    expect(screen.queryByText("Subscribe to an item")).toBeNull();
    expect(screen.queryByText("Change")).toBeNull();
  });

  it("never bought diapers, wipes or formula: the same card, and Choose products", async () => {
    show(data(tabPlan({ empty: { fromLastOrder: [], orderNumber: null } })));
    expect(await screen.findByRole("heading", { name: "Never run out" })).toBeInTheDocument();
    expect(screen.queryByText("From your last order")).toBeNull();
    expect(screen.getByRole("link", { name: "Choose products" })).toHaveAttribute("href", "/subscriptions/add");
  });

  it.each(["stopped", "stopped_staff", "setup"] as const)("a %s plan shows the same empty page", async (state) => {
    show(data(tabPlan({ id: "plan-1", state, screen: "empty", buyerType: "monthly", monthlyDay: 26 })));
    expect(await screen.findByRole("link", { name: "Set up a plan" })).toBeInTheDocument();
  });
});

describe("setup not finished (AC 13)", () => {
  it("says the counts did not come, that her answers are kept, and links to finish; no items", async () => {
    show(data(tabPlan({ id: "plan-1", state: "setup_cancelled", screen: "unfinished", buyerType: "monthly", monthlyDay: 28, setupCancelled: { at: "2026-12-09T18:00:00.000Z", answersKept: true }, empty: null })));
    const card = await screen.findByRole("region", { name: "Setup not finished" });
    expect(within(card).getByText("SETUP NOT FINISHED")).toBeInTheDocument();
    expect(within(card).getByRole("heading", { name: "We didn't get your counts" })).toBeInTheDocument();
    expect(within(card).getByText("So your plan didn't start. Your answers are saved.")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "Finish setting up" })).toHaveAttribute("href", "/subscriptions/setup");
    expect(screen.getByRole("heading", { level: 1, name: "Subscription" })).toBeInTheDocument();
    expect(screen.queryByText("Subscribed items")).toBeNull();
    expect(screen.queryByText(/Once a month/)).toBeNull();
  });
});

describe("tracking: the 2-day count (AC 7, 10, 37)", () => {
  it("the plan line, the count banner, the next basket as an estimate, and her items", async () => {
    show(data(tracking(), { items: [item(), wipesItem] }));
    expect(await screen.findByText("Count tonight, 7pm (1 of 2)")).toBeInTheDocument();
    expect(screen.getByText(/We'll ask on WhatsApp\. Dates are estimates until then\./)).toBeInTheDocument();
    expect(screen.getByText("Once a month · 26th")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change" })).toBeInTheDocument();

    const card = screen.getByRole("region", { name: "Next basket" });
    expect(card).toHaveAttribute("id", "plan");
    expect(within(card).getByText("NEXT BASKET")).toBeInTheDocument();
    expect(within(card).getByRole("heading", { name: "Sat 26 Dec" })).toBeInTheDocument();
    expect(within(card).getByText(/Covers you to/)).toHaveTextContent("Covers you to Sun 31 Jan · estimate");
    const contents = within(card).getByRole("list", { name: "In this basket" });
    expect(within(contents).getByText("Diapers · 3 × Large pack")).toBeInTheDocument();
    expect(within(contents).getByText("Wipes · 2 × Multipack + 2 × Single pack")).toBeInTheDocument();
    expect(within(card).getByText("Reminder Wed 23 Dec.")).toBeInTheDocument();

    const items = screen.getByRole("list", { name: "Your plan items" });
    expect(within(items).getByText("Kisskids Diapers")).toBeInTheDocument();
    expect(within(items).getAllByText("Estimate")).toHaveLength(2);
    expect(within(items).getByText("3 × Large pack")).toBeInTheDocument();
    expect(within(items).getByText("₦52,800")).toBeInTheDocument();
    expect(within(items).getAllByText("Delivery Sat 26 Dec")).toHaveLength(2);
    expect(within(items).getByRole("link", { name: "Subscribe to more products" })).toHaveAttribute("href", "/subscriptions/add");
    // No frequency anywhere (AC 9).
    expect(screen.queryByText(/every 4 weeks/i)).toBeNull();
  });

  it("When it runs out, counting by email tomorrow: the next delivery", async () => {
    show(
      data(
        tracking({
          buyerType: "runout",
          monthlyDay: null,
          tracking: { eveningNumber: 1, nextEvening: "2026-12-07", hour: 19, channel: "email", figures: [] },
          next: { kind: "deliveries", split: false, deliveries: [{ date: "2026-12-21", boxId: null, subscriptionIds: ["s1", "s2"], reminderDate: "2026-12-18", payBy: null, late: false, totalKobo: null, canPay: false, cause: null, movedAnswer: null }] },
        }),
        { items: [item(), wipesItem] },
      ),
    );
    expect(await screen.findByText("Count tomorrow, 7pm (1 of 2)")).toBeInTheDocument();
    expect(screen.getByText(/We'll email you a link to answer\./)).toBeInTheDocument();
    expect(screen.getByText("When it runs out")).toBeInTheDocument();
    const card = screen.getByRole("region", { name: "Next delivery" });
    expect(within(card).getByRole("heading", { name: "Mon 21 Dec" })).toBeInTheDocument();
    expect(within(card).getByText("Diapers & wipes, before you run out · estimate")).toBeInTheDocument();
    expect(within(card).getByText("Reminder Fri 18 Dec.")).toBeInTheDocument();
  });
});

describe("other plan states", () => {
  it("an active plan shows the plan line over her plan items (P3)", async () => {
    show(data(tabPlan({ id: "plan-1", state: "active", screen: "active", buyerType: "runout", empty: null }), { items: [item({ plan: planItem({ estimate: false }) })] }));
    expect(await screen.findByText("When it runs out")).toBeInTheDocument();
    expect(screen.getByText("Subscribed items")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Kisskids Diapers/ })).toBeInTheDocument();
  });

  it("an item card is named by what it shows, starting with the item's name (D13, WCAG 2.5.3 label in name)", async () => {
    show(data(tabPlan({ id: "plan-1", state: "active", screen: "active", buyerType: "runout", empty: null }), { items: [item({ plan: planItem({ estimate: true }) })] }));
    const card = await screen.findByRole("button", { name: /^Kisskids Diapers/ });
    // Everything she sees on the card is in its name, in the same order (axe: label-content-name-mismatch).
    expect(card).not.toHaveAttribute("aria-label");
    expect(card).toHaveAccessibleName("Kisskids Diapers Size 3 Estimate 3 × Large pack Delivery Sat 26 Dec ₦52,800");
  });

  it("a paused plan has its own page (AC 34), not today's tab", async () => {
    show(data(tabPlan({ id: "plan-1", state: "paused", screen: "paused", buyerType: "runout", empty: null }), { items: [item({ status: "paused", plan: planItem({ estimate: false, next: null }) })] }));
    expect(await screen.findByRole("heading", { name: "Your plan is paused" })).toBeInTheDocument();
    expect(screen.queryByText("Your subscribed items")).toBeNull();
  });

  it("with plans off (no plan block) the tab is exactly today's", async () => {
    show({ boxes: [], items: [], defaultDelivery: null });
    expect(await screen.findByText("Subscribe to an item")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Never run out" })).toBeNull();
  });
});
