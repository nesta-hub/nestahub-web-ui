import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanTabView, ResumeResult } from "@/lib/plans";
import type { MyBoxes } from "@/lib/subscriptionBoxes";
import { activeMonthly, tabItem, tabPlanItem, tabWipesItem, tabWipesPlanItem } from "@/test/planFixtures";
import { SubscriptionTab, type LinkAction } from "./SubscriptionTab";

/**
 * A paused plan on the plan page, and turning it back on (NH-55 P3; AC 34 amended by v3.5 #4; design paused, resume,
 * resume-left, resume-done): "Still about {n} a day?" (Yes, or Count again), then "How much is left?", then what it
 * planned. The plan's resume link opens the tab with the sheet.
 */

const api = vi.hoisted(() => ({ mine: vi.fn(), one: vi.fn(), pay: vi.fn(), resume: vi.fn() }));
const plans = vi.hoisted(() => ({ resume: vi.fn() }));
vi.mock("@/lib/subscriptionBoxes", async (original) => ({ ...(await original<typeof import("@/lib/subscriptionBoxes")>()), subscriptionBoxesApi: api }));
vi.mock("@/lib/plans", async (original) => ({ ...(await original<typeof import("@/lib/plans")>()), plansApi: plans }));
vi.mock("@/hooks/useSubscribeEnabled", () => ({ resetSubscribeEnabled: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ session: { access_token: "tok" }, user: { id: "u1" }, walletBalance: 0, signOut: vi.fn() }) }));
vi.mock("@/contexts/PendingExtrasContext", () => ({ usePendingExtras: () => ({ start: vi.fn() }) }));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/components/checkout/CheckoutPaymentView", () => ({
  CheckoutPaymentView: (p: { orderId: string; totalAmount: number }) => (
    <p>
      pay screen {p.orderId} {p.totalAmount}
    </p>
  ),
}));

/** When it runs out, paused after 2 silent reminders: no next delivery for either item. */
const pausedPlan = (over: Partial<PlanTabView> = {}): PlanTabView =>
  activeMonthly({ state: "paused", screen: "paused", buyerType: "runout", monthlyDay: null, next: null, paused: { at: "2026-12-01T10:00:00.000Z", bySystem: true, silentCycles: 2 }, ...over });

const pausedItems = () => [tabItem({ plan: tabPlanItem({ next: null, basket: null }) }), tabWipesItem({ plan: tabWipesPlanItem({ next: null, basket: null }) })];

function show(plan: PlanTabView = pausedPlan(), linkAction?: LinkAction) {
  const data: MyBoxes = { boxes: [], items: pausedItems(), defaultDelivery: null, plan };
  api.mine.mockResolvedValue(data);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SubscriptionTab plans linkAction={linkAction} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const resumed = (over: Partial<ResumeResult> = {}): ResumeResult => ({
  usage: { recount: false, items: [{ subscriptionId: "s1", dailyUse: 8, usageSource: "counted" }] },
  items: [
    { subscriptionId: "s1", runOutDate: "2026-12-11", deliveryDate: "2026-12-08" },
    { subscriptionId: "s2", runOutDate: "2026-12-14", deliveryDate: "2026-12-08" },
  ],
  delivery: { date: "2026-12-08", earliest: false, boxId: "b8", payBy: "2026-12-07T11:00:00.000Z" },
  payLink: "now",
  reminderDate: null,
  totalKobo: 4_910_000,
  packs: [
    { label: "Large pack", quantity: 2 },
    { label: "Multipack", quantity: 2 },
  ],
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  plans.resume.mockResolvedValue(resumed());
  api.pay.mockResolvedValue({ orderNumber: "NST-8", totalKobo: 4_910_000, claimToken: null });
  api.one.mockResolvedValue({ id: "b8", totalKobo: 4_910_000 });
});

describe("a paused plan (AC 34)", () => {
  it("shows on the plan page: Your plan is paused, nothing was cancelled, Turn back on; her items say Paused", async () => {
    show();
    const card = await screen.findByRole("region", { name: "Plan paused" });
    expect(within(card).getByText("PAUSED")).toBeInTheDocument();
    expect(within(card).getByRole("heading", { name: "Your plan is paused" })).toBeInTheDocument();
    expect(within(card).getByText("No reply to your last 2 reminders. Nothing was cancelled.")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Turn back on" })).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Your plan items" });
    expect(within(list).getAllByText("Paused")).toHaveLength(2);
    // Not today's tab, and no switch while paused.
    expect(screen.queryByText("Your subscribed items")).toBeNull();
    expect(screen.queryByRole("button", { name: "Change" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Running low/ })).toBeNull();
  });

  it("Yes, about 8, then About a week: turns the plan back on and says what it planned, with Pay now", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Turn back on" }));
    const sheet = await screen.findByRole("dialog", { name: "Still about 8 a day?" });
    expect(within(sheet).getByText("Kisskids Diapers Size 3 · before we turn your plan back on")).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole("button", { name: "Yes, about 8" }));

    const left = await screen.findByRole("dialog", { name: "How much is left?" });
    expect(within(left).getByText("Diapers & wipes · so your next delivery comes at the right time")).toBeInTheDocument();
    // "Out or almost out" is what no answer means, so it starts picked.
    expect(within(left).getByRole("radio", { name: /Out or almost out/ })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(within(left).getByRole("radio", { name: /About a week/ }));
    fireEvent.click(within(left).getByRole("button", { name: "Turn my plan back on" }));
    await waitFor(() => expect(plans.resume).toHaveBeenCalledWith("tok", { usage: "same", left: "week" }));

    const done = await screen.findByRole("dialog", { name: "Your plan is back on" });
    expect(within(done).getByText("When it runs out · about 8 diapers a day")).toBeInTheDocument();
    expect(within(done).getByRole("status")).toHaveTextContent("Next delivery: Tue 8 Dec");
    expect(within(done).getByRole("status")).toHaveTextContent(
      "Your diapers run out about Fri 11 Dec. Pay by 12:00 tomorrow to keep Tue 8 Dec. 2 large packs of diapers and 2 multipacks of wipes.",
    );
    expect(within(done).getByText(/Not needed after all\? Just don't pay/)).toBeInTheDocument();
    // The box it made is read as it stands, for the total Pay now pays.
    expect(api.one).toHaveBeenCalledWith("tok", "b8");
    fireEvent.click(within(done).getByRole("button", { name: "Pay now · ₦49,100" }));
    await waitFor(() => expect(api.pay).toHaveBeenCalledWith("tok", "b8", 4_910_000));
    expect(await screen.findByText("pay screen NST-8 4910000")).toBeInTheDocument();
  });

  it("Count again: a new count, and the stock answer still plans the next delivery (out or almost out: the earliest)", async () => {
    plans.resume.mockResolvedValue(
      resumed({ usage: { recount: true, items: [] }, delivery: { date: "2026-12-07", earliest: true, boxId: "b7", payBy: "2026-12-06T11:00:00.000Z" }, totalKobo: 4_910_000 }),
    );
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Turn back on" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Still about 8 a day?" })).getByRole("button", { name: "Count again" }));
    const left = await screen.findByRole("dialog", { name: "How much is left?" });
    fireEvent.click(within(left).getByRole("button", { name: "Turn my plan back on" }));
    await waitFor(() => expect(plans.resume).toHaveBeenCalledWith("tok", { usage: "count", left: "out" }));
    const done = await screen.findByRole("dialog", { name: "Your plan is back on" });
    expect(within(done).getByText("When it runs out · we'll ask for a new count")).toBeInTheDocument();
    expect(within(done).getByRole("status")).toHaveTextContent("Earliest delivery: Mon 7 Dec");
    expect(within(done).getByRole("status")).toHaveTextContent("Pay by 12:00 today to keep Mon 7 Dec.");
    expect(within(done).getByRole("status")).not.toHaveTextContent("run out about");
  });

  it("2 weeks+: nothing to pay now, a reminder on its day, and Done", async () => {
    plans.resume.mockResolvedValue(
      resumed({
        items: [{ subscriptionId: "s1", runOutDate: "2026-12-20", deliveryDate: "2026-12-17" }],
        delivery: { date: "2026-12-17", earliest: false, boxId: null, payBy: null },
        payLink: "reminder",
        reminderDate: "2026-12-14",
        totalKobo: null,
      }),
    );
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Turn back on" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Still about 8 a day?" })).getByRole("button", { name: "Yes, about 8" }));
    const left = await screen.findByRole("dialog", { name: "How much is left?" });
    fireEvent.click(within(left).getByRole("radio", { name: /2 weeks\+/ }));
    fireEvent.click(within(left).getByRole("button", { name: "Turn my plan back on" }));
    const done = await screen.findByRole("dialog", { name: "Your plan is back on" });
    expect(within(done).getByRole("status")).toHaveTextContent("Next delivery: Thu 17 Dec");
    expect(within(done).getByRole("status")).toHaveTextContent("Your diapers run out about Sun 20 Dec. We'll remind you on Mon 14 Dec to pay.");
    expect(within(done).queryByRole("button", { name: /Pay now/ })).toBeNull();
    fireEvent.click(within(done).getByRole("button", { name: "Done" }));
    expect(api.pay).not.toHaveBeenCalled();
    expect(api.one).not.toHaveBeenCalled();
  });

  /** Turn back on, About a week, to the done step. */
  const turnOnToDone = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Turn back on" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Still about 8 a day?" })).getByRole("button", { name: "Yes, about 8" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "How much is left?" })).getByRole("button", { name: "Turn my plan back on" }));
    return screen.findByRole("dialog", { name: "Your plan is back on" });
  };

  it("Pay now shows and pays the total of the box it made as it stands now", async () => {
    api.one.mockResolvedValue({ id: "b8", totalKobo: 5_000_000 });
    show(pausedPlan(), "turn-on");
    await screen.findByRole("dialog", { name: "Still about 8 a day?" });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Yes, about 8" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "How much is left?" })).getByRole("button", { name: "Turn my plan back on" }));
    const done = await screen.findByRole("dialog", { name: "Your plan is back on" });
    fireEvent.click(within(done).getByRole("button", { name: "Pay now · ₦50,000" }));
    await waitFor(() => expect(api.pay).toHaveBeenCalledWith("tok", "b8", 5_000_000));
  });

  it("a box that cannot be read keeps the total turning back on gave", async () => {
    api.one.mockRejectedValue(new Error("offline"));
    show();
    const done = await turnOnToDone();
    expect(within(done).getByRole("button", { name: "Pay now · ₦49,100" })).toBeInTheDocument();
  });

  it("one kind of pack shared by two items is not named with a kind", async () => {
    plans.resume.mockResolvedValue(resumed({ packs: [{ label: "Large pack", quantity: 1 }, { label: "Single pack", quantity: 3 }] }));
    const both = [tabItem({ plan: tabPlanItem({ next: null, basket: null }) }), tabWipesItem({ plan: tabWipesPlanItem({ next: null, basket: null, packs: [{ ...tabWipesPlanItem().packs[0], packLabel: "Large pack" }] }) })];
    api.mine.mockResolvedValue({ boxes: [], items: both, defaultDelivery: null, plan: pausedPlan() });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <SubscriptionTab plans />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const done = await turnOnToDone();
    expect(within(done).getByRole("status")).toHaveTextContent("1 large pack and 3 single packs.");
  });

  it("through the link, a box with nowhere to deliver says so rather than opening a sheet the link cannot use", async () => {
    const { BoxApiError } = await import("@/lib/subscriptionBoxes");
    api.pay.mockRejectedValue(new BoxApiError("Tell us where to deliver first", 409, "BOX_NEEDS_DELIVERY"));
    show(pausedPlan(), "turn-on");
    await screen.findByRole("dialog", { name: "Still about 8 a day?" });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Yes, about 8" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "How much is left?" })).getByRole("button", { name: "Turn my plan back on" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Your plan is back on" })).getByRole("button", { name: /Pay now/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Tell us where to deliver first"));
    expect(screen.queryByRole("dialog", { name: /Change/ })).toBeNull();
  });

  it("a refused turn-on (the plan changed meanwhile) stays on the question and says so", async () => {
    const { PlanApiError } = await import("@/lib/plans");
    plans.resume.mockRejectedValue(new PlanApiError("conflict", 409, "PLAN_STATE_CONFLICT"));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Turn back on" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Still about 8 a day?" })).getByRole("button", { name: "Yes, about 8" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "How much is left?" })).getByRole("button", { name: "Turn my plan back on" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Your plan changed meanwhile. Please try again."));
    expect(screen.getByRole("dialog", { name: "How much is left?" })).toBeInTheDocument();
  });

  it("a box link used to turn the plan back on is asked to sign in, in plain words", async () => {
    const { PlanApiError } = await import("@/lib/plans");
    plans.resume.mockRejectedValue(new PlanApiError("Sign in to do this", 401, "BOX_SIGN_IN_REQUIRED"));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Turn back on" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Still about 8 a day?" })).getByRole("button", { name: "Yes, about 8" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "How much is left?" })).getByRole("button", { name: "Turn my plan back on" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Please sign in to do this."));
  });

  it("the plan's resume link (/subscriptions/turn-on/:token) opens the tab with the sheet", async () => {
    show(pausedPlan(), "turn-on");
    expect(await screen.findByRole("dialog", { name: "Still about 8 a day?" })).toBeInTheDocument();
  });

  it("the resume link on a plan that is no longer paused opens nothing", async () => {
    show(activeMonthly(), "turn-on");
    await screen.findByRole("region", { name: "Next basket" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
