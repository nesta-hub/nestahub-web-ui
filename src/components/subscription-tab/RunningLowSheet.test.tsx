import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanTabView, RunningLowItem, RunningLowPreview } from "@/lib/plans";
import type { MyBoxes } from "@/lib/subscriptionBoxes";
import { LARGE, MULTI, SINGLE, SMALL, TODAY, activeMonthly, packLine, tabItem, tabWipesItem } from "@/test/planFixtures";
import { SubscriptionTab } from "./SubscriptionTab";

/**
 * "Running low?" on the tab (NH-55 P3; AC 27, v3.5 #2 and #8, v3.6 #3; design running-low, running-low-paid,
 * running-low-both): nothing pre-selected, several items, a stepper per pack, the paid top-up bridge, one delivery fee.
 */

const api = vi.hoisted(() => ({ mine: vi.fn(), pay: vi.fn() }));
const plans = vi.hoisted(() => ({ previewRunningLow: vi.fn(), runningLow: vi.fn() }));
vi.mock("@/lib/subscriptionBoxes", async (original) => ({ ...(await original<typeof import("@/lib/subscriptionBoxes")>()), subscriptionBoxesApi: api }));
vi.mock("@/lib/plans", async (original) => ({ ...(await original<typeof import("@/lib/plans")>()), plansApi: plans }));
vi.mock("@/hooks/useSubscribeEnabled", () => ({ resetSubscribeEnabled: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ session: { access_token: "tok" }, user: { id: "u1" }, walletBalance: 0, signOut: vi.fn() }) }));
vi.mock("@/contexts/PendingExtrasContext", () => ({ usePendingExtras: () => ({ start: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/checkout/CheckoutPaymentView", () => ({
  CheckoutPaymentView: (p: { orderId: string; totalAmount: number }) => (
    <p>
      pay screen {p.orderId} {p.totalAmount}
    </p>
  ),
}));

function show(plan: PlanTabView = activeMonthly()) {
  const data: MyBoxes = { boxes: [], items: [tabItem(), tabWipesItem()], defaultDelivery: null, plan };
  api.mine.mockResolvedValue(data);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SubscriptionTab plans />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** Her diapers: about 2 days left (16 at 8 a day), 2 large suggested, reaching Tue 29 Dec, past her basket on Sat 26 Dec. */
const diapersLow = (over: Partial<RunningLowItem> = {}): RunningLowItem => ({
  subscriptionId: "s1",
  assumedUnitsLeft: 16,
  dailyUse: 8,
  lines: [packLine(LARGE, 2), packLine(SMALL, 0)],
  suggested: [packLine(LARGE, 2), packLine(SMALL, 0)],
  packs: [LARGE, SMALL],
  target: { kind: "basket", date: "2026-12-26" },
  reachesDate: "2026-12-29",
  short: false,
  purpose: "topup",
  replacesUnpaidTopUp: null,
  paidTopUp: null,
  ...over,
});

/** Her wipes: 1 multipack + 2 single packs (400) on top of about 37 left, at 18.4 a day: Tue 29 Dec. */
const wipesLow = (): RunningLowItem => ({
  subscriptionId: "s2",
  assumedUnitsLeft: 36.8,
  dailyUse: 18.4,
  lines: [packLine(MULTI, 1), packLine(SINGLE, 2)],
  suggested: [packLine(MULTI, 1), packLine(SINGLE, 2)],
  packs: [MULTI, SINGLE],
  target: { kind: "basket", date: "2026-12-26" },
  reachesDate: "2026-12-29",
  short: false,
  purpose: "topup",
  replacesUnpaidTopUp: null,
  paidTopUp: null,
});

const lowPreview = (items: RunningLowItem[]): RunningLowPreview => {
  const subtotalKobo = items.reduce((t, i) => t + i.lines.reduce((s, l) => s + l.lineTotalKobo, 0), 0);
  return { today: TODAY, earliest: { date: "2026-12-07", payBy: "2026-12-06T11:00:00.000Z" }, deliveryFeeKobo: 150_000, items, subtotalKobo, totalKobo: subtotalKobo + 150_000 };
};

/** The server answers for the items it is asked about, with her packs when she sent them. */
function answerWith(make: Record<string, () => RunningLowItem>) {
  plans.previewRunningLow.mockImplementation(async (_t: string, input: { items: Array<{ subscriptionId: string; lines?: Array<{ variantId: string; quantity: number }> }> }) =>
    lowPreview(
      input.items.map(({ subscriptionId, lines }) => {
        const item = make[subscriptionId]();
        if (!lines) return item;
        const chosen = item.packs.map((p) => packLine(p, lines.find((l) => l.variantId === p.variantId)?.quantity ?? 0));
        return { ...item, lines: chosen };
      }),
    ),
  );
}

async function openSheet() {
  const card = await screen.findByRole("region", { name: "Next basket" });
  fireEvent.click(within(card).getByRole("button", { name: /Running low/ }));
  return screen.findByRole("dialog", { name: "Running low?" });
}

beforeEach(() => {
  vi.clearAllMocks();
  answerWith({ s1: diapersLow, s2: wipesLow });
  plans.runningLow.mockResolvedValue({ boxId: "b-low", deliveryDate: "2026-12-07", confirmBy: "2026-12-06T11:00:00.000Z", totalKobo: 3_670_000, replacedBoxIds: [] });
  api.pay.mockResolvedValue({ orderNumber: "NST-LOW", totalKobo: 3_670_000, claimToken: null });
});

describe("Running low? (AC 27)", () => {
  it("opens as a modal dialog and takes the keyboard focus; Escape closes it and focus goes back to Running low? (D10)", async () => {
    show();
    const card = await screen.findByRole("region", { name: "Next basket" });
    const trigger = within(card).getByRole("button", { name: /Running low/ });
    trigger.focus();
    fireEvent.click(trigger);
    const sheet = await screen.findByRole("dialog", { name: "Running low?" });

    expect(sheet).toHaveAttribute("aria-modal", "true");
    await waitFor(() => expect(sheet).toContainElement(document.activeElement as HTMLElement));

    fireEvent.keyDown(sheet, { key: "Escape" });
    await waitFor(() => expect(sheet).toHaveAttribute("data-state", "closed"));
    // The slide away ends (jsdom runs no CSS animations), and the sheet leaves the page.
    const animationName = getComputedStyle(sheet).animationName;
    act(() => {
      sheet.dispatchEvent(Object.assign(new Event("animationend"), { animationName }));
    });
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("nothing is pre-selected: every item is offered, nothing is asked yet, and Pay waits for a choice", async () => {
    show();
    const sheet = await openSheet();
    expect(within(sheet).getByText("Tap what's running low. We'll send it as soon as we can.")).toBeInTheDocument();
    const group = within(sheet).getByRole("group", { name: "What's running low" });
    expect(within(group).getByRole("button", { name: "Diapers" })).toHaveAttribute("aria-pressed", "false");
    expect(within(group).getByRole("button", { name: "Wipes" })).toHaveAttribute("aria-pressed", "false");
    expect(within(sheet).getByText("We'll suggest a top-up for each item you choose.")).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Choose an item" })).toBeDisabled();
    expect(plans.previewRunningLow).not.toHaveBeenCalled();
  });

  it("one item: the server's suggestion from about 2 days left, what it reaches, the earliest delivery and its fee", async () => {
    show();
    const sheet = await openSheet();
    fireEvent.click(within(sheet).getByRole("button", { name: "Diapers" }));
    const section = await within(sheet).findByRole("region", { name: "Kisskids Diapers top-up" });
    await waitFor(() => expect(plans.previewRunningLow).toHaveBeenCalledWith("tok", { items: [{ subscriptionId: "s1" }] }));
    expect(within(section).getByText("Size 3 · assuming about 2 days left")).toBeInTheDocument();
    expect(await within(section).findByText("Gets you to about Tue 29 Dec, past your basket on Sat 26 Dec.")).toBeInTheDocument();
    expect(within(section).getByText("Large pack (84)").closest("div")?.parentElement).toHaveTextContent("2");
    // 2 large (₦35,200) + the one ₦1,500 fee.
    expect(within(sheet).getByRole("button", { name: "Pay now · ₦36,700" })).toBeEnabled();
    expect(within(sheet).getByText("Earliest delivery Mon 7 Dec if you pay by 12:00 today. Includes the ₦1,500 delivery fee.")).toBeInTheDocument();
  });

  it("a pack stepper answers at once with the page's maths, then asks the server with her packs", async () => {
    show();
    const sheet = await openSheet();
    fireEvent.click(within(sheet).getByRole("button", { name: "Diapers" }));
    const section = await within(sheet).findByRole("region", { name: "Kisskids Diapers top-up" });
    await within(section).findByText(/past your basket/);
    fireEvent.click(within(section).getByRole("button", { name: "One less Large pack (84)" }));
    // 16 left + 84 = 100 at 8 a day: 12 days, Fri 18 Dec, before the basket.
    expect(within(section).getByText("Gets you to about Fri 18 Dec, before your basket on Sat 26 Dec.")).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Pay now · ₦19,100" })).toBeInTheDocument();
    await waitFor(() =>
      expect(plans.previewRunningLow).toHaveBeenLastCalledWith("tok", {
        items: [{ subscriptionId: "s1", lines: [{ variantId: LARGE.variantId, quantity: 1 }, { variantId: SMALL.variantId, quantity: 0 }] }],
      }),
    );
    // Every pack taken out: nothing to send.
    fireEvent.click(within(section).getByRole("button", { name: "One less Large pack (84)" }));
    expect(within(section).getByText("Add at least one pack.")).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Choose an item" })).toBeDisabled();
  });

  it("several items share one delivery and one delivery fee", async () => {
    show();
    const sheet = await openSheet();
    fireEvent.click(within(sheet).getByRole("button", { name: "Diapers" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Wipes" }));
    expect(await within(sheet).findByRole("region", { name: "Kisskids Baby Wipes top-up" })).toBeInTheDocument();
    await waitFor(() => expect(plans.previewRunningLow).toHaveBeenLastCalledWith("tok", { items: [{ subscriptionId: "s1" }, { subscriptionId: "s2" }] }));
    // ₦35,200 diapers + ₦11,000 wipes (1 × ₦6,200 + 2 × ₦2,400) + one ₦1,500 fee.
    expect(await within(sheet).findByRole("button", { name: "Pay now · ₦47,700" })).toBeInTheDocument();
    expect(within(sheet).getAllByText(/Includes the ₦1,500 delivery fee/)).toHaveLength(1);
  });

  it("with a paid top-up: it still comes, and this only bridges the gap to it (v3.6 #3)", async () => {
    answerWith({
      s1: () =>
        diapersLow({
          lines: [packLine(LARGE, 1), packLine(SMALL, 1)],
          suggested: [packLine(LARGE, 1), packLine(SMALL, 1)],
          target: { kind: "paid_topup", date: "2026-12-21" },
          reachesDate: "2026-12-23",
          purpose: "bridge",
          paidTopUp: { boxId: "b21", date: "2026-12-21" },
        }),
      s2: wipesLow,
    });
    show();
    const sheet = await openSheet();
    fireEvent.click(within(sheet).getByRole("button", { name: "Diapers" }));
    const section = await within(sheet).findByRole("region", { name: "Kisskids Diapers top-up" });
    expect(await within(section).findByText("Your paid top-up still comes Mon 21 Dec. This bridges the gap.")).toBeInTheDocument();
    expect(within(section).getByText("Gets you to about Wed 23 Dec, past your paid top-up on Mon 21 Dec.")).toBeInTheDocument();
    expect(within(section).queryByText(/Replaces your unpaid/)).toBeNull();
  });

  it("an unpaid planned top-up is replaced, and says so", async () => {
    answerWith({ s1: () => diapersLow({ replacesUnpaidTopUp: { boxId: "b21", date: "2026-12-21" } }), s2: wipesLow });
    show();
    const sheet = await openSheet();
    fireEvent.click(within(sheet).getByRole("button", { name: "Diapers" }));
    expect(await within(sheet).findByText("Replaces your unpaid Mon 21 Dec top-up.")).toBeInTheDocument();
  });

  it("Pay now makes the earliest delivery with the packs she sees, then pays its box with the existing pay", async () => {
    show();
    const sheet = await openSheet();
    fireEvent.click(within(sheet).getByRole("button", { name: "Diapers" }));
    fireEvent.click(await within(sheet).findByRole("button", { name: "Pay now · ₦36,700" }));
    await waitFor(() =>
      expect(plans.runningLow).toHaveBeenCalledWith("tok", { items: [{ subscriptionId: "s1", lines: [{ variantId: LARGE.variantId, quantity: 2 }, { variantId: SMALL.variantId, quantity: 0 }] }] }),
    );
    await waitFor(() => expect(api.pay).toHaveBeenCalledWith("tok", "b-low", 3_670_000));
    expect(await screen.findByText("pay screen NST-LOW 3670000")).toBeInTheDocument();
  });

  it("not offered while the plan is paused or on a fixed schedule (the api refuses them)", async () => {
    show(activeMonthly({ screen: "fixed", state: "fixed" }));
    await screen.findByText("Make your dates fit your baby");
    expect(screen.queryByRole("button", { name: /Running low/ })).toBeNull();
  });
});

describe("Running low? ignores stock (NH-55 round 1b)", () => {
  it("offers every pack of the item, even one the shop has marked unavailable", async () => {
    // An older api could still say a pack is unavailable; the plan offers it all the same.
    answerWith({ s1: () => diapersLow({ packs: [LARGE, { ...SMALL, available: false }] }), s2: wipesLow });
    show();
    const sheet = await openSheet();
    fireEvent.click(within(sheet).getByRole("button", { name: "Diapers" }));
    const section = await within(sheet).findByRole("region", { name: "Kisskids Diapers top-up" });
    const more = await within(section).findByRole("button", { name: "One more Small pack (40)" });
    expect(more).toBeEnabled();
    expect(within(section).getByRole("button", { name: "One more Large pack (84)" })).toBeEnabled();
    expect(sheet).not.toHaveTextContent(/out of stock|back in stock/i);
    fireEvent.click(more);
    await waitFor(() =>
      expect(plans.previewRunningLow).toHaveBeenLastCalledWith("tok", {
        items: [{ subscriptionId: "s1", lines: [{ variantId: LARGE.variantId, quantity: 2 }, { variantId: SMALL.variantId, quantity: 1 }] }],
      }),
    );
  });
});
