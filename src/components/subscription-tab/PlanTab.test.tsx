import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanTabView } from "@/lib/plans";
import type { MyBoxes } from "@/lib/subscriptionBoxes";
import { LARGE, MULTI, activeMonthly, monthlyPreview, runoutPreview, tabItem, tabWipesItem } from "@/test/planFixtures";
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

// Keep the pack fixtures referenced (used by later suites in this file).
void LARGE;
void MULTI;
