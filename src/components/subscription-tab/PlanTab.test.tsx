import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanDelivery, PlanTabView } from "@/lib/plans";
import type { Box, MyBoxes } from "@/lib/subscriptionBoxes";
import { LARGE, SMALL, TODAY, activeMonthly, packLine, monthlyPreview, runoutPreview, tabItem, tabPlanItem, tabWipesItem, tabWipesPlanItem } from "@/test/planFixtures";
import { SubscriptionTab } from "./SubscriptionTab";

/**
 * The Subscription tab with a live plan (NH-55 P3; spec §5.2 "Tab" and "Tab states"): the plan line and its switch
 * (AC 4, 37), the next basket or delivery (AC 17–20, 22a, 25a), the items and their sheet (AC 21, 22d, 33, 37).
 */

const api = vi.hoisted(() => ({ mine: vi.fn(), pause: vi.fn(), stop: vi.fn(), resume: vi.fn(), removeExtra: vi.fn(), pay: vi.fn() }));
const plans = vi.hoisted(() => ({ previewChange: vi.fn(), change: vi.fn(), setUsage: vi.fn(), previewBasket: vi.fn(), setBasket: vi.fn(), topUp: vi.fn() }));
vi.mock("@/lib/subscriptionBoxes", async (original) => ({ ...(await original<typeof import("@/lib/subscriptionBoxes")>()), subscriptionBoxesApi: api }));
vi.mock("@/lib/plans", async (original) => ({ ...(await original<typeof import("@/lib/plans")>()), plansApi: plans }));
vi.mock("@/hooks/useSubscribeEnabled", () => ({ resetSubscribeEnabled: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ session: { access_token: "tok" }, user: { id: "u1" }, walletBalance: 0, signOut: vi.fn() }) }));
const pending = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock("@/contexts/PendingExtrasContext", () => ({ usePendingExtras: () => pending }));
const navigate = vi.hoisted(() => vi.fn());
vi.mock("react-router-dom", async (original) => ({ ...(await original<typeof import("react-router-dom")>()), useNavigate: () => navigate }));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

function show(data: MyBoxes | Promise<MyBoxes>, props: { plans?: boolean } = {}) {
  if (data instanceof Promise) api.mine.mockReturnValue(data);
  else api.mine.mockResolvedValue(data);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SubscriptionTab plans={props.plans} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** A sheet that was closed (the drawer may stay in the page while it slides away). */
const closed = (name: string) => {
  const sheet = screen.queryByRole("dialog", { name });
  return !sheet || sheet.getAttribute("data-state") === "closed";
};

const tab = (plan: PlanTabView, over: Partial<MyBoxes> = {}): MyBoxes => ({ boxes: [], items: [tabItem(), tabWipesItem()], defaultDelivery: null, plan, ...over });

beforeEach(() => {
  vi.clearAllMocks();
  for (const fn of [...Object.values(api), ...Object.values(plans)]) fn.mockReset();
  plans.change.mockResolvedValue({ ok: true });
  plans.setUsage.mockResolvedValue({ ok: true });
  plans.setBasket.mockResolvedValue({ ok: true });
  api.pause.mockResolvedValue({ ok: true });
  api.stop.mockResolvedValue({ ok: true });
});

describe("the plan line and How you buy (AC 4, 37: one choice for the whole plan)", () => {
  it("Change opens How you buy as a modal dialog that takes the keyboard focus; Escape gives it back to Change (D10)", async () => {
    show(tab(activeMonthly()));
    const trigger = await screen.findByRole("button", { name: "Change" });
    trigger.focus();
    fireEvent.click(trigger);
    const sheet = await screen.findByRole("dialog", { name: "How you buy" });

    expect(sheet).toHaveAttribute("aria-modal", "true");
    await waitFor(() => expect(sheet).toContainElement(document.activeElement as HTMLElement));

    fireEvent.keyDown(sheet, { key: "Escape" });
    await waitFor(() => expect(closed("How you buy")).toBe(true));
    // The slide away ends (jsdom runs no CSS animations), and the sheet leaves the page.
    const animationName = getComputedStyle(sheet).animationName;
    act(() => {
      sheet.dispatchEvent(Object.assign(new Event("animationend"), { animationName }));
    });
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("Change opens the sheet; switching to When it runs out shows every item replanned, then saves for the whole plan", async () => {
    plans.previewChange.mockResolvedValue(runoutPreview());
    show(tab(activeMonthly()));
    expect(await screen.findByText("Once a month · 26th")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Change" }));

    const sheet = await screen.findByRole("dialog", { name: "How you buy" });
    expect(within(sheet).getByText("One choice for your whole plan: diapers & wipes.")).toBeInTheDocument();
    expect(within(sheet).getByRole("radio", { name: /Once a month/ })).toHaveAttribute("aria-checked", "true");
    // Nothing changed yet: nothing to replan.
    expect(within(sheet).queryByText("Every item, replanned")).toBeNull();
    expect(plans.previewChange).not.toHaveBeenCalled();

    fireEvent.click(within(sheet).getByRole("radio", { name: /When it runs out/ }));
    expect(plans.previewChange).toHaveBeenCalledWith("tok", { buyerType: "runout" });
    expect(await within(sheet).findByText("Diapers run out about Thu 24 Dec.")).toBeInTheDocument();
    expect(within(sheet).getByText("Wipes run out about Tue 29 Dec.")).toBeInTheDocument();
    expect(within(sheet).getByText("One delivery on Mon 21 Dec, reminder Fri 18 Dec. No monthly basket and no top-up.")).toBeInTheDocument();

    api.mine.mockClear();
    fireEvent.click(within(sheet).getByRole("button", { name: "Switch my plan to When it runs out" }));
    expect(plans.change).toHaveBeenCalledWith("tok", { buyerType: "runout" });
    // The tab reads itself again, and the sheet closes.
    await waitFor(() => expect(api.mine).toHaveBeenCalled());
    await waitFor(() => expect(closed("How you buy")).toBe(true));
  });

  it("from When it runs out to Once a month on the 28th: the basket and the proposed top-up, which the switch adds", async () => {
    plans.previewChange.mockImplementation(async (_t, input) => monthlyPreview({ monthlyDay: input.monthlyDay, basket: { ...monthlyPreview().basket!, date: "2026-12-28" } }));
    show(tab(activeMonthly({ buyerType: "runout", monthlyDay: null, next: null })));
    expect(await screen.findByText("When it runs out")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    const sheet = await screen.findByRole("dialog", { name: "How you buy" });

    fireEvent.click(within(sheet).getByRole("radio", { name: /Once a month/ }));
    // The suggested day is picked to start with; she picks the 28th.
    fireEvent.click(within(sheet).getByRole("radio", { name: "28th" }));
    expect(plans.previewChange).toHaveBeenLastCalledWith("tok", { buyerType: "monthly", monthlyDay: 28 });
    expect(await within(sheet).findByText("One basket on the 28th (Mon 28 Dec): 3 × Large pack of diapers and 2 × Multipack + 2 × Single pack of wipes, covering you to Fri 29 Jan.")).toBeInTheDocument();
    expect(within(sheet).getByText("A top-up of 1 × Small pack on Mon 21 Dec, because your diapers run out Thu 24 Dec.")).toBeInTheDocument();

    fireEvent.click(within(sheet).getByRole("button", { name: "Switch my plan to Once a month" }));
    expect(plans.change).toHaveBeenCalledWith("tok", { buyerType: "monthly", monthlyDay: 28, topUp: "add" });
  });

  it("Once a month starts on the day the plan block suggests (settings), marked suggested", async () => {
    plans.previewChange.mockImplementation(async (_t, input) => monthlyPreview({ monthlyDay: input.monthlyDay }));
    show(tab(activeMonthly({ buyerType: "runout", monthlyDay: null, next: null, suggestedMonthlyDay: 25 })));
    fireEvent.click(await screen.findByRole("button", { name: "Change" }));
    const sheet = await screen.findByRole("dialog", { name: "How you buy" });
    fireEvent.click(within(sheet).getByRole("radio", { name: /Once a month/ }));
    expect(within(sheet).getByRole("radio", { name: /25th/ })).toHaveAttribute("aria-checked", "true");
    expect(within(sheet).getByRole("radio", { name: /25th/ })).toHaveTextContent("· suggested");
    await waitFor(() => expect(plans.previewChange).toHaveBeenLastCalledWith("tok", { buyerType: "monthly", monthlyDay: 25 }));
  });

  it("only the day changes: the basket moves to the new day", async () => {
    plans.previewChange.mockResolvedValue(monthlyPreview({ topUp: null, monthlyDay: 31 }));
    show(tab(activeMonthly()));
    fireEvent.click(await screen.findByRole("button", { name: "Change" }));
    const sheet = await screen.findByRole("dialog", { name: "How you buy" });
    fireEvent.click(within(sheet).getByRole("radio", { name: "Last day of the month" }));
    fireEvent.click(await within(sheet).findByRole("button", { name: "Move my basket to the last day of the month" }));
    expect(plans.change).toHaveBeenCalledWith("tok", { buyerType: "monthly", monthlyDay: 31 });
  });

  it("a refused switch (the plan changed meanwhile) keeps the sheet open and says so", async () => {
    const { PlanApiError } = await import("@/lib/plans");
    plans.previewChange.mockResolvedValue(runoutPreview());
    plans.change.mockRejectedValue(new PlanApiError("conflict", 409, "PLAN_STATE_CONFLICT"));
    show(tab(activeMonthly()));
    fireEvent.click(await screen.findByRole("button", { name: "Change" }));
    const sheet = await screen.findByRole("dialog", { name: "How you buy" });
    fireEvent.click(within(sheet).getByRole("radio", { name: /When it runs out/ }));
    fireEvent.click(await within(sheet).findByRole("button", { name: "Switch my plan to When it runs out" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Your plan changed meanwhile. Please try again."));
    expect(screen.getByRole("dialog", { name: "How you buy" })).toBeInTheDocument();
  });

  it("a fixed schedule has no Change", async () => {
    show(tab(activeMonthly({ state: "fixed", screen: "fixed", next: null })));
    expect(await screen.findByText("Fixed schedule")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change" })).toBeNull();
  });
});

describe("loading and a failed read (design: loading, error)", () => {
  it("while her plan loads: the plan's placeholder", async () => {
    show(new Promise<MyBoxes>(() => undefined), { plans: true });
    expect(await screen.findByRole("status", { name: "Loading your plan" })).toBeInTheDocument();
  });

  it("a read that fails: We could not load your plan, and Try again reads it again", async () => {
    api.mine.mockRejectedValue(new Error("down"));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <SubscriptionTab plans />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("We could not load your plan.");
    api.mine.mockResolvedValue(tab(activeMonthly()));
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Once a month · 26th")).toBeInTheDocument();
  });

  it("with plans off, loading is today's", async () => {
    show(new Promise<MyBoxes>(() => undefined));
    expect(await screen.findByLabelText("Loading your subscription")).toBeInTheDocument();
  });
});

/** The basket's box once it exists: diapers, wipes and a one-time extra (the existing box view). */
const basketBox = (over: Partial<Box> = {}): Box => ({
  id: "b26", status: "asked", deliveryDate: "2026-12-26", confirmBy: "2026-12-23T11:00:00.000Z", late: false, version: 3, editable: true,
  delivery: { type: "community", zoneName: "Gbagada", address: "12 Soluyi Road", lat: 6.55, lng: 3.38, pickupStationId: null, pickupStationName: null },
  needsDelivery: false,
  items: [
    { id: "l1", subscriptionId: "s1", variantId: LARGE.variantId, productName: "Diapers", brand: "Kisskids", variantLabel: "Size 3", imageUrl: null, quantity: 3, unitPriceKobo: 1_760_000, lineTotalKobo: 5_280_000, dueDate: "2026-12-26", kind: "subscription" },
    { id: "lx", subscriptionId: null, variantId: "lotion", productName: "Baby lotion 400 ml", brand: null, variantLabel: null, imageUrl: null, quantity: 1, unitPriceKobo: 450_000, lineTotalKobo: 450_000, dueDate: null, kind: "one_time" },
  ],
  subtotalKobo: 7_450_000, deliveryFeeKobo: 150_000, totalKobo: 7_600_000, order: null, canPay: true, canUndoSkip: false, openDays: [],
  ...over,
});

const delivery = (over: Partial<PlanDelivery> = {}): PlanDelivery => ({
  date: "2026-12-21", boxId: null, subscriptionIds: ["s1", "s2"], reminderDate: "2026-12-18", payBy: null, late: false, totalKobo: null, canPay: false, cause: null, movedAnswer: null, ...over,
});

describe("the next basket, once a month (AC 18, 20, 22a; design monthly, extras, topup-paid)", () => {
  it("the day, how long it covers her, what is in it, the top-up she added and the reminder's day", async () => {
    show(tab(activeMonthly()));
    const card = await screen.findByRole("region", { name: "Next basket" });
    expect(within(card).getByText("NEXT BASKET")).toBeInTheDocument();
    expect(within(card).getByRole("heading", { name: "Sat 26 Dec" })).toBeInTheDocument();
    expect(within(card).getByText(/Covers you to/)).toHaveTextContent(/^Covers you to Fri 29 Jan$/);
    const contents = within(card).getByRole("list", { name: "In this basket" });
    expect(within(contents).getByText("Diapers · 3 × Large pack")).toBeInTheDocument();
    expect(within(contents).getByText("Wipes · 2 × Multipack + 2 × Single pack")).toBeInTheDocument();
    expect(within(card).getByText("Top-up Mon 21 Dec").parentElement).toHaveTextContent("Top-up Mon 21 Dec · 1 × Small pack · reminder Fri 18 Dec");
    expect(within(card).getByText("Reminder Wed 23 Dec.")).toBeInTheDocument();
    // No box yet: nothing to add extras to (contract assumption 28); Running low? is there (AC 27).
    expect(within(card).queryByRole("button", { name: /Add to this basket/ })).toBeNull();
    expect(within(card).getByRole("button", { name: /Running low/ })).toBeInTheDocument();
  });

  it("a paid top-up says paid", async () => {
    const plan = activeMonthly();
    if (plan.next?.kind === "basket" && plan.next.topUp) plan.next.topUp.status = "paid";
    show(tab(plan));
    const card = await screen.findByRole("region", { name: "Next basket" });
    expect(within(card).getByText("Top-up Mon 21 Dec").parentElement).toHaveTextContent("Top-up Mon 21 Dec · 1 × Small pack · paid");
  });

  it("once its box exists: her extras with Remove, Pay now, and Add to this basket opens the shop for this box", async () => {
    const plan = activeMonthly();
    if (plan.next?.kind === "basket") {
      Object.assign(plan.next, { boxId: "b26", canAddExtras: true, extras: [{ lineId: "lx", variantId: "lotion", productName: "Baby lotion 400 ml", quantity: 1, lineTotalKobo: 450_000 }] });
    }
    api.removeExtra.mockResolvedValue({ ok: true });
    show(tab(plan, { boxes: [basketBox()] }));
    const card = await screen.findByRole("region", { name: "Next basket" });
    expect(within(card).getByText("Baby lotion 400 ml · extra")).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Remove Baby lotion 400 ml (extra)" }));
    await waitFor(() => expect(api.removeExtra).toHaveBeenCalledWith("tok", "b26", "lx"));

    expect(within(card).getByRole("button", { name: "Pay now · ₦76,000" })).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: /Add to this basket/ }));
    expect(pending.start).toHaveBeenCalledWith("b26");
    expect(navigate).toHaveBeenCalledWith("/shop");
  });

  it("Pay now pays the basket's box with the existing pay", async () => {
    const plan = activeMonthly();
    if (plan.next?.kind === "basket") Object.assign(plan.next, { boxId: "b26", canAddExtras: true });
    api.pay.mockResolvedValue({ orderNumber: "NST-1", totalKobo: 7_600_000, claimToken: null });
    show(tab(plan, { boxes: [basketBox()] }));
    fireEvent.click(await screen.findByRole("button", { name: "Pay now · ₦76,000" }));
    await waitFor(() => expect(api.pay).toHaveBeenCalledWith("tok", "b26", 7_600_000));
  });

  it("enough this month (D6): Enough until, and the next basket's day", async () => {
    show(tab(activeMonthly({ next: { kind: "enough", until: "2027-01-30", nextMonthlyDate: "2027-01-26" } }), {
      items: [tabItem({ plan: tabPlanItem({ next: null, basket: null, enoughUntil: "2027-01-30" }) })],
    }));
    const card = await screen.findByRole("region", { name: "Next basket" });
    expect(within(card).getByRole("heading", { name: "Enough until Sat 30 Jan" })).toBeInTheDocument();
    expect(within(card).getByText("Your next basket is for Tue 26 Jan.")).toBeInTheDocument();
    // The item says it too, instead of a basket.
    expect(within(screen.getByRole("list", { name: "Your plan items" })).getByText("Enough until Sat 30 Jan")).toBeInTheDocument();
  });
});

describe("the next delivery, when it runs out (AC 17, 19, 25a; design runout, split)", () => {
  const runout = (next: PlanTabView["next"]) => activeMonthly({ buyerType: "runout", monthlyDay: null, firstMonthlyDate: null, nextMonthlyDate: null, next });

  it("one delivery for both items, before they run out, with the reminder's day", async () => {
    show(tab(runout({ kind: "deliveries", split: false, deliveries: [delivery()] })));
    const card = await screen.findByRole("region", { name: "Next delivery" });
    expect(within(card).getByText("NEXT DELIVERY")).toBeInTheDocument();
    expect(within(card).getByRole("heading", { name: "Mon 21 Dec" })).toBeInTheDocument();
    expect(within(card).getByText("Diapers & wipes, before you run out.")).toBeInTheDocument();
    expect(within(card).getByText("Reminder Fri 18 Dec.")).toBeInTheDocument();
  });

  it("no open day before it runs out: says it may be late (AC 21)", async () => {
    show(tab(runout({ kind: "deliveries", split: false, deliveries: [delivery({ late: true })] })));
    expect(await screen.findByText("Our first delivery day after it runs out, so it may be late.")).toBeInTheDocument();
  });

  it("a split (AC 25a): the kept wipes first, with their own Pay; the moved diapers under it, and why", async () => {
    const wipesBox = basketBox({ id: "bw", deliveryDate: "2026-12-21", items: [], totalKobo: 1_390_000 });
    api.pay.mockResolvedValue({ orderNumber: "NST-2", totalKobo: 1_390_000, claimToken: null });
    show(
      tab(
        runout({
          kind: "deliveries",
          split: true,
          deliveries: [
            delivery({ subscriptionIds: ["s2"], boxId: "bw", canPay: true, totalKobo: 1_390_000, reminderDate: TODAY, cause: "kept_split" }),
            delivery({ date: "2026-12-29", subscriptionIds: ["s1"], reminderDate: "2026-12-26", cause: "moved_not_yet", movedAnswer: "two_weeks" }),
          ],
        }),
        {
          boxes: [wipesBox],
          items: [
            tabItem({ plan: tabPlanItem({ basket: null, next: { ...tabPlanItem().next!, date: "2026-12-29", reminderDate: "2026-12-26" } }) }),
            tabWipesItem({ plan: tabWipesPlanItem({ basket: null, next: { ...tabWipesPlanItem().next!, date: "2026-12-21", boxId: "bw", reminderDate: TODAY } }) }),
          ],
        },
      ),
    );
    const card = await screen.findByRole("region", { name: "Next deliveries" });
    expect(within(card).getByText("NEXT · WIPES")).toBeInTheDocument();
    expect(within(card).getByRole("heading", { name: "Mon 21 Dec" })).toBeInTheDocument();
    expect(within(card).getByText("Kept, so your wipes don't run out.")).toBeInTheDocument();
    expect(within(card).getByText("Diapers: Tue 29 Dec").parentElement).toHaveTextContent("Diapers: Tue 29 Dec · moved after your “2 weeks+”");
    // Each item says when it comes; the kept one says kept.
    const items = screen.getByRole("list", { name: "Your plan items" });
    expect(within(items).getByText("Delivery Mon 21 Dec (kept)")).toBeInTheDocument();
    expect(within(items).getByText("Delivery Tue 29 Dec")).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Pay for wipes · ₦13,900" }));
    await waitFor(() => expect(api.pay).toHaveBeenCalledWith("tok", "bw", 1_390_000));
  });
});

describe("an item's sheet (AC 35, 37; design item, usage, stop)", () => {
  const openItem = async (name: string | RegExp = /^Kisskids Diapers/) => {
    fireEvent.click(await screen.findByRole("button", { name }));
    return screen.findByRole("dialog");
  };

  it("Basket, Usage with its source, Size with no fit check (NH-55 round 1b), Pause, and Stop this item", async () => {
    show(tab(activeMonthly()));
    const sheet = within(await openItem());
    expect(sheet.getByText("Size 3", { selector: "span.text-shop-muted" })).toBeInTheDocument();
    const rows = sheet.getAllByText(/^(Basket|Usage|Size|Pause)$/).map((el) => el.closest("div, button")?.textContent);
    expect(rows).toEqual([
      "BasketCovers you to Fri 29 Jan3 × Large pack · ₦52,800",
      "UsageCounted Mon 7 DecAbout 8 a day",
      "SizeSize 3",
      "PauseNo reminders until you turn it back on",
    ]);
    expect(sheet.queryByText(/check the (fit|feed)/)).toBeNull();
    expect(sheet.getByRole("button", { name: "Stop this item" })).toBeInTheDocument();
    // Legacy options are not offered on a plan item (no frequency: AC 9).
    expect(sheet.queryByText("Change renewal frequency")).toBeNull();
  });

  it("typed usage: her count, a number in range, saved for the item (not capped)", async () => {
    show(tab(activeMonthly()));
    const sheet = within(await openItem());
    fireEvent.click(sheet.getByRole("button", { name: /Usage/ }));
    expect(sheet.getByText("How many a day?")).toBeInTheDocument();
    expect(sheet.getByText("About 8 a day · Counted")).toBeInTheDocument();
    expect(sheet.getByText("Your count: 7 on Sun 6 Dec, 9 on Mon 7 Dec.")).toBeInTheDocument();
    const input = sheet.getByLabelText("Type a new number (1–20)");
    expect(input).toHaveValue("8");
    // Unchanged: nothing to save.
    expect(sheet.getByRole("button", { name: "Save · about 8 a day" })).toBeDisabled();

    fireEvent.change(input, { target: { value: "25" } });
    expect(sheet.getByRole("alert")).toHaveTextContent("1 to 20, please.");
    expect(sheet.getByRole("button", { name: "Save" })).toBeDisabled();

    // Twice what it was: a typed number is hers, so it is sent as is (D4).
    fireEvent.change(input, { target: { value: "16" } });
    fireEvent.click(sheet.getByRole("button", { name: "Save · about 16 a day" }));
    await waitFor(() => expect(plans.setUsage).toHaveBeenCalledWith("tok", "s1", { figures: [{ figure: "changes_per_day", value: 16 }] }));
  });

  it("wipes: wipes per change", async () => {
    show(tab(activeMonthly()));
    const sheet = within(await openItem(/^Kisskids Baby Wipes/));
    fireEvent.click(sheet.getByRole("button", { name: /Usage/ }));
    expect(sheet.getByText("How many wipes per change?")).toBeInTheDocument();
    const input = sheet.getByLabelText("Type a new number (1–10)");
    expect(input).toHaveValue("2");
    fireEvent.change(input, { target: { value: "3" } });
    fireEvent.click(sheet.getByRole("button", { name: "Save · 3 per change" }));
    await waitFor(() => expect(plans.setUsage).toHaveBeenCalledWith("tok", "s2", { figures: [{ figure: "wipes_per_change", value: 3 }] }));
  });

  it("stop with a one-tap reason: says what stays on, then stops with the reason", async () => {
    show(tab(activeMonthly()));
    const sheet = within(await openItem());
    fireEvent.click(sheet.getByRole("button", { name: "Stop this item" }));
    expect(sheet.getByText("Stop your diapers plan?")).toBeInTheDocument();
    expect(sheet.getByText("No more reminders for this item. Your wipes stay on.")).toBeInTheDocument();
    expect(sheet.getAllByRole("radio").map((r) => r.textContent)).toEqual(["I have enough for now", "My baby moved on from these", "I buy them elsewhere", "Too many messages", "Something else"]);
    fireEvent.click(sheet.getByRole("radio", { name: "I buy them elsewhere" }));
    fireEvent.click(sheet.getByRole("button", { name: "Stop diapers" }));
    await waitFor(() => expect(api.stop).toHaveBeenCalledWith("tok", "s1", "buy_elsewhere"));
  });

  it("the reason is optional; Keep it goes back", async () => {
    show(tab(activeMonthly()));
    const sheet = within(await openItem());
    fireEvent.click(sheet.getByRole("button", { name: "Stop this item" }));
    fireEvent.click(sheet.getByRole("button", { name: "Keep it" }));
    expect(sheet.getByRole("button", { name: /Usage/ })).toBeInTheDocument();
    fireEvent.click(sheet.getByRole("button", { name: "Stop this item" }));
    fireEvent.click(sheet.getByRole("button", { name: "Stop diapers" }));
    await waitFor(() => expect(api.stop).toHaveBeenCalledWith("tok", "s1", undefined));
  });

  it("pause with a reason", async () => {
    show(tab(activeMonthly()));
    const sheet = within(await openItem());
    fireEvent.click(sheet.getByRole("button", { name: /^Pause/ }));
    expect(sheet.getByText("Pause your diapers?")).toBeInTheDocument();
    fireEvent.click(sheet.getByRole("radio", { name: "Too many messages" }));
    fireEvent.click(sheet.getByRole("button", { name: "Pause diapers" }));
    await waitFor(() => expect(api.pause).toHaveBeenCalledWith("tok", "s1", "too_many_messages"));
  });

  it("stopping her last item stops the plan: the tab reads itself again and shows Never run out (stopped)", async () => {
    show(tab(activeMonthly(), { items: [tabItem()] }));
    const sheet = within(await openItem());
    fireEvent.click(sheet.getByRole("button", { name: "Stop this item" }));
    expect(sheet.getByText("No more reminders for this item. This stops your plan.")).toBeInTheDocument();
    api.mine.mockResolvedValue({ boxes: [], items: [], defaultDelivery: null, plan: activeMonthly({ state: "stopped", screen: "empty", next: null, empty: { fromLastOrder: [], orderNumber: null } }) });
    fireEvent.click(sheet.getByRole("button", { name: "Stop diapers" }));
    expect(await screen.findByRole("heading", { name: "Never run out" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Choose products" })).toBeInTheDocument();
  });
});

describe("plan states (spec §5.2 Tab states; contract §6.1)", () => {
  it("fixed schedule (AC 39, 40): Make your dates fit your baby, Answer 2 quick questions (setup, fixed count), her old dates; no Change", async () => {
    const fixedItem = (over: Parameters<typeof tabItem>[0]) => ({ ...over, nextDue: "2026-12-14", plan: { ...(over?.plan ?? tabPlanItem()), usageMode: "fixed" as const, usageSource: "fixed" as const, dailyUse: null, next: null, basket: null } });
    show(
      tab(activeMonthly({ state: "fixed", screen: "fixed", canCount: true, next: null }), {
        items: [tabItem(fixedItem({ quantity: 2 })), tabWipesItem(fixedItem({ quantity: 1, unitPriceKobo: 620_000, plan: tabWipesPlanItem() }))],
      }),
    );
    const card = await screen.findByRole("region", { name: "Fixed schedule" });
    expect(within(card).getByText("FIXED SCHEDULE")).toBeInTheDocument();
    expect(within(card).getByRole("heading", { name: "Make your dates fit your baby" })).toBeInTheDocument();
    expect(card).toHaveTextContent("Two quick questions about your baby help us estimate properly how long your diapers & wipes last.");
    expect(within(card).getByRole("link", { name: "Answer 2 quick questions" })).toHaveAttribute("href", "/subscriptions/setup");
    expect(within(card).getByText("Until then: every 4 weeks, next Mon 14 Dec.")).toBeInTheDocument();
    expect(screen.getByText("Fixed schedule", { selector: "span" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change" })).toBeNull();

    // Her items keep their packs and dates.
    const items = screen.getByRole("list", { name: "Your plan items" });
    expect(within(items).getByText("2 × Large pack")).toBeInTheDocument();
    expect(within(items).getByText("₦35,200")).toBeInTheDocument();
    expect(within(items).getByText("1 × Multipack")).toBeInTheDocument();
    expect(within(items).getAllByText("Delivery Mon 14 Dec")).toHaveLength(2);

    // Her sheet: the schedule, no usage to type.
    fireEvent.click(within(items).getByRole("button", { name: /^Kisskids Diapers/ }));
    const sheet = within(await screen.findByRole("dialog"));
    expect(sheet.getByText("Every 4 weeks, next Mon 14 Dec")).toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: /Usage/ })).toBeNull();
  });

  // Every plan item is diapers, wipes or formula (fix round 2b), so the api sends canCount true on a Fixed plan. The
  // card still honours a false (defensive: it keeps the dates and offers no questions) rather than inviting a count
  // the api says it can't take.
  it.each([
    ["canCount false (defensive, the api no longer sends it on a Fixed plan): no questions offered", false, false],
    ["canCount true: the questions are offered", true, true],
    ["canCount absent (an older api): the questions are offered", undefined, true],
  ] as const)("fixed schedule, %s", async (_name, canCount, offered) => {
    const fixed = tabItem({ nextDue: "2026-12-14", plan: { ...tabPlanItem(), usageMode: "fixed", usageSource: "fixed", dailyUse: null, next: null, basket: null } });
    const plan = activeMonthly({ state: "fixed", screen: "fixed", next: null });
    show(tab(canCount === undefined ? plan : { ...plan, canCount }, { items: [fixed] }));
    const card = await screen.findByRole("region", { name: "Fixed schedule" });
    expect(within(card).getByText("FIXED SCHEDULE")).toBeInTheDocument();
    if (offered) {
      expect(within(card).getByRole("heading", { name: "Make your dates fit your baby" })).toBeInTheDocument();
      expect(within(card).getByRole("link", { name: "Answer 2 quick questions" })).toHaveAttribute("href", "/subscriptions/setup");
      expect(within(card).getByText("Until then: every 4 weeks, next Mon 14 Dec.")).toBeInTheDocument();
    } else {
      expect(within(card).queryByRole("heading", { name: "Make your dates fit your baby" })).toBeNull();
      expect(within(card).queryByRole("link", { name: "Answer 2 quick questions" })).toBeNull();
      expect(card).not.toHaveTextContent("Two quick questions");
      expect(within(card).getByText("Every 4 weeks, next Mon 14 Dec.")).toBeInTheDocument();
    }
  });

  it("a fixed schedule's box that asks to be paid keeps today's order card", async () => {
    const asked = basketBox({ id: "bf", deliveryDate: "2026-12-14", totalKobo: 4_140_000 });
    show(tab(activeMonthly({ state: "fixed", screen: "fixed", next: null }), { boxes: [asked], items: [tabItem({ plan: { ...tabPlanItem(), usageMode: "fixed", next: null, basket: null } })] }));
    expect(await screen.findByRole("region", { name: "Fixed schedule" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pay now/ })).toBeInTheDocument();
  });

  it("a basket cut below what she needs (AC 22d): runs out, days short, and Remind me for a top-up", async () => {
    const short = tabPlanItem({
      basket: { ...tabPlanItem().basket!, lines: [packLine(LARGE, 2), packLine(SMALL, 0)], overridden: true, coversTo: "2027-01-19", shortDays: 7 },
    });
    show(tab(activeMonthly(), { items: [tabItem({ plan: short }), tabWipesItem()] }));
    const card = await screen.findByRole("region", { name: "Next basket" });
    const notice = within(card).getByText("Diapers run out Tue 19 Jan · 7 days short of 26 Jan").parentElement as HTMLElement;
    fireEvent.click(within(notice).getByRole("button", { name: "Remind me for a top-up" }));
    await waitFor(() =>
      expect(plans.setBasket).toHaveBeenCalledWith("tok", "s1", {
        lines: [
          { variantId: LARGE.variantId, quantity: 2 },
          { variantId: SMALL.variantId, quantity: 0 },
        ],
        remindTopUp: true,
      }),
    );
  });

  it("below need with the top-up reminder already set: says when", async () => {
    const short = tabPlanItem({ basket: { ...tabPlanItem().basket!, overridden: true, coversTo: "2027-01-19", shortDays: 7, topupReminderDate: "2027-01-12" } });
    show(tab(activeMonthly(), { items: [tabItem({ plan: short }), tabWipesItem()] }));
    expect(await screen.findByText("Top-up reminder Tue 12 Jan.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remind me for a top-up" })).toBeNull();
  });

  it.each(["stopped", "stopped_staff"] as const)("%s: shown as no plan, with the way to set one up again", async (state) => {
    show({ boxes: [], items: [], defaultDelivery: null, plan: activeMonthly({ state, screen: "empty", next: null, empty: { fromLastOrder: [], orderNumber: null } }) });
    expect(await screen.findByRole("heading", { name: "Never run out" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Choose products" })).toHaveAttribute("href", "/subscriptions/add");
    expect(screen.queryByRole("button", { name: "Change" })).toBeNull();
  });
});

describe("Change basket from the tab (AC 21, 22d; design basket, basket-short)", () => {
  const openBasket = async () => {
    fireEvent.click(await screen.findByRole("button", { name: /^Kisskids Diapers/ }));
    fireEvent.click(await screen.findByRole("button", { name: /^Basket/ }));
    return screen.findByRole("dialog", { name: "Your basket for 26 Dec" });
  };

  it("cutting a pack: lasts-till and days short at once (the page's maths), then the server's word; Save with a top-up reminder", async () => {
    plans.previewBasket.mockImplementation(async (_t, id, input) => ({
      ...tabPlanItem().basket!,
      subscriptionId: id,
      lines: input.lines.map((l: { variantId: string; quantity: number }) => packLine(l.variantId === LARGE.variantId ? LARGE : SMALL, l.quantity)),
      overridden: true,
      coversTo: "2027-01-18",
      shortDays: 8,
    }));
    show(tab(activeMonthly()));
    const sheet = within(await openBasket());
    expect(sheet.getByText("Lasts till Fri 29 Jan")).toBeInTheDocument();
    expect(sheet.getByText("Lasts till Mon 1 Feb")).toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: "Remind me for a top-up" })).toBeNull();

    fireEvent.click(sheet.getByRole("button", { name: "One less Large pack (84)" }));
    // 2 large (168) + 24 left on the 26th at 8 a day: 24 days, to Tue 19 Jan, 7 days short of 26 Jan.
    expect(sheet.getByText("Runs out Tue 19 Jan · 7 days short of 26 Jan")).toBeInTheDocument();
    // A moment later the server answers for that basket, and its answer is the one shown.
    await waitFor(() => expect(plans.previewBasket).toHaveBeenCalledWith("tok", "s1", { lines: [{ variantId: LARGE.variantId, quantity: 2 }, { variantId: SMALL.variantId, quantity: 0 }] }));
    expect(await sheet.findByText("Runs out Mon 18 Jan · 8 days short of 26 Jan")).toBeInTheDocument();
    // The wipes were not changed: not asked about.
    expect(plans.previewBasket).not.toHaveBeenCalledWith("tok", "s2", expect.anything());

    fireEvent.click(sheet.getByRole("button", { name: "Remind me for a top-up" }));
    fireEvent.click(sheet.getByRole("button", { name: "Save · ₦52,400" }));
    await waitFor(() =>
      expect(plans.setBasket).toHaveBeenCalledWith("tok", "s1", { lines: [{ variantId: LARGE.variantId, quantity: 2 }, { variantId: SMALL.variantId, quantity: 0 }], remindTopUp: true }),
    );
    expect(plans.setBasket).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(closed("Your basket for 26 Dec")).toBe(true));
  });

  it("a basket delivered before her monthly day lasts till its delivery day + floor(units ÷ d), not the monthly day's (§2.4, R1-2)", async () => {
    // Bisi after Running low: her basket stays on Tue 22 Dec for her 26th, resized to 9 × Large (756) at 21 a day, nothing
    // left. 22 Dec + floor(756 ÷ 21) = 36 days = Wed 27 Jan; counted from the 26th it would wrongly be Sun 31 Jan.
    const bisi = tabPlanItem({
      dailyUse: 21,
      basket: {
        ...tabPlanItem().basket!,
        lines: [packLine(LARGE, 9), packLine(SMALL, 0)],
        suggested: [packLine(LARGE, 9), packLine(SMALL, 0)],
        unitsTotal: 756,
        coversTo: "2027-01-27",
        maths: { dailyUse: 21, deliveryDate: "2026-12-26", leftoverAtDelivery: 0, nextMonthlyDate: "2027-01-26", packs: [LARGE, SMALL] },
      },
    });
    const base = activeMonthly();
    const next = base.next as Extract<NonNullable<typeof base.next>, { kind: "basket" }>;
    show(tab(activeMonthly({ next: { ...next, date: "2026-12-22", coversTo: "2027-01-27", topUp: null } }), { items: [tabItem({ plan: bisi }), tabWipesItem()] }));
    fireEvent.click(await screen.findByRole("button", { name: /^Kisskids Diapers/ }));
    fireEvent.click(await screen.findByRole("button", { name: /^Basket/ }));
    const sheet = within(await screen.findByRole("dialog", { name: "Your basket for 22 Dec" }));
    expect(sheet.getByText("Lasts till Wed 27 Jan")).toBeInTheDocument();
    expect(sheet.queryByText("Lasts till Sun 31 Jan")).toBeNull();
  });

  it("Back to our suggestion on a basket she had cut: the item goes back to the suggestion (lines null)", async () => {
    const cut = tabPlanItem({ basket: { ...tabPlanItem().basket!, lines: [packLine(LARGE, 2), packLine(SMALL, 0)], overridden: true, coversTo: "2027-01-19", shortDays: 7 } });
    show(tab(activeMonthly(), { items: [tabItem({ plan: cut }), tabWipesItem()] }));
    const sheet = within(await openBasket());
    fireEvent.click(sheet.getByRole("button", { name: "Back to our suggestion" }));
    fireEvent.click(sheet.getByRole("button", { name: "Save · ₦70,000" }));
    await waitFor(() => expect(plans.setBasket).toHaveBeenCalledWith("tok", "s1", { lines: null }));
    expect(plans.setBasket).toHaveBeenCalledTimes(1);
  });

  it("nothing changed: Save just closes", async () => {
    show(tab(activeMonthly()));
    const sheet = within(await openBasket());
    fireEvent.click(sheet.getByRole("button", { name: "Save · ₦70,000" }));
    await waitFor(() => expect(closed("Your basket for 26 Dec")).toBe(true));
    expect(plans.setBasket).not.toHaveBeenCalled();
  });

  it("a basket whose order she started paying can't change: says so", async () => {
    const { PlanApiError } = await import("@/lib/plans");
    plans.previewBasket.mockResolvedValue(tabPlanItem().basket!);
    plans.setBasket.mockRejectedValue(new PlanApiError("payment started", 409, "BOX_PAYMENT_STARTED"));
    show(tab(activeMonthly()));
    const sheet = within(await openBasket());
    fireEvent.click(sheet.getByRole("button", { name: "One more Small pack (40)" }));
    fireEvent.click(sheet.getByRole("button", { name: "Save · ₦78,800" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("This order can no longer be changed."));
  });

  it("no Basket to change when the plan has no basket (When it runs out)", async () => {
    show(tab(activeMonthly({ buyerType: "runout", monthlyDay: null, next: { kind: "deliveries", split: false, deliveries: [delivery()] } }), {
      items: [tabItem({ plan: tabPlanItem({ basket: null, next: { ...tabPlanItem().next!, date: "2026-12-21", reminderDate: "2026-12-18" } }) }), tabWipesItem()],
    }));
    fireEvent.click(await screen.findByRole("button", { name: /^Kisskids Diapers/ }));
    const sheet = within(await screen.findByRole("dialog"));
    expect(sheet.queryByRole("button", { name: /^Basket/ })).toBeNull();
    expect(sheet.getByText("Next delivery").parentElement?.parentElement).toHaveTextContent("Delivery Mon 21 Dec · runs out Thu 24 Dec · reminder Fri 18 Dec");
  });
});

describe("the top-up on the tab (AC 22a, 22b)", () => {
  const proposed = () => {
    const plan = activeMonthly();
    if (plan.next?.kind === "basket" && plan.next.topUp) plan.next.topUp.status = "proposed";
    return plan;
  };

  it("proposed after her count: when she runs out, the packs and price, Add top-up saves it", async () => {
    plans.topUp.mockResolvedValue({ decision: "add", boxId: "bt", deliveryDate: "2026-12-21", payLinkNow: false });
    show(tab(proposed()));
    const card = await screen.findByRole("region", { name: "Top-up" });
    expect(card).toHaveTextContent("Your diapers run out Thu 24 Dec, 2 days before the 26th.");
    expect(within(card).getByText("Top-up: 1 × Small pack")).toBeInTheDocument();
    expect(within(card).getByText("₦8,800")).toBeInTheDocument();
    // Not yet on the basket card: it isn't added.
    expect(within(screen.getByRole("region", { name: "Next basket" })).queryByText(/Top-up Mon 21 Dec/)).toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: "Add top-up" }));
    await waitFor(() => expect(plans.topUp).toHaveBeenCalledWith("tok", "add"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Top-up added."));
  });

  it("I'll manage declines it and changes nothing else", async () => {
    plans.topUp.mockResolvedValue({ decision: "declined", boxId: null, deliveryDate: null, payLinkNow: false });
    show(tab(proposed()));
    fireEvent.click(within(await screen.findByRole("region", { name: "Top-up" })).getByRole("button", { name: "I'll manage" }));
    await waitFor(() => expect(plans.topUp).toHaveBeenCalledWith("tok", "declined"));
    expect(plans.setBasket).not.toHaveBeenCalled();
    expect(plans.change).not.toHaveBeenCalled();
  });

  it("hidden while the dates are estimates", async () => {
    const plan = proposed();
    if (plan.next?.kind === "basket") plan.next.estimate = true;
    show(tab({ ...plan, state: "tracking", screen: "tracking", tracking: { eveningNumber: 1, nextEvening: TODAY, hour: 19, channel: "whatsapp", figures: [] } }));
    expect(await screen.findByRole("region", { name: "Next basket" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Top-up" })).toBeNull();
  });
});
