import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanTabView, SizeSwitchView } from "@/lib/plans";
import type { MyBoxes } from "@/lib/subscriptionBoxes";
import { activeMonthly, tabItem, tabPlanItem, tabWipesItem } from "@/test/planFixtures";
import { SubscriptionTab } from "./SubscriptionTab";

/**
 * Size switched by an order, with Undo (NH-55 P4; AC 31, spec §2.9; design size-switched): she bought Size 4 of her
 * plan's diapers in a normal order, so the item follows; Undo puts it back within 14 days.
 */

const api = vi.hoisted(() => ({ mine: vi.fn() }));
const plans = vi.hoisted(() => ({ sizeUndo: vi.fn() }));
vi.mock("@/lib/subscriptionBoxes", async (original) => ({ ...(await original<typeof import("@/lib/subscriptionBoxes")>()), subscriptionBoxesApi: api }));
vi.mock("@/lib/plans", async (original) => ({ ...(await original<typeof import("@/lib/plans")>()), plansApi: plans }));
vi.mock("@/hooks/useSubscribeEnabled", () => ({ resetSubscribeEnabled: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ session: { access_token: "tok" }, user: { id: "u1" }, walletBalance: 0, signOut: vi.fn() }) }));
vi.mock("@/contexts/PendingExtrasContext", () => ({ usePendingExtras: () => ({ start: vi.fn() }) }));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const SWITCH: SizeSwitchView = { subscriptionId: "s1", fromSize: "Size 3", toSize: "Size 4", switchedAt: "2026-12-05T10:00:00.000Z", undoUntil: "2026-12-19T10:00:00.000Z" };

function show(plan: PlanTabView) {
  const data: MyBoxes = { boxes: [], items: [tabItem({ plan: tabPlanItem({ size: "Size 4", sizeSwitch: SWITCH }) }), tabWipesItem()], defaultDelivery: null, plan };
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

beforeEach(() => {
  vi.clearAllMocks();
  plans.sizeUndo.mockResolvedValue({ ok: true });
});

describe("size switched by an order (AC 31)", () => {
  it("says which item moved to which size, and why, above the plan's card", async () => {
    show(activeMonthly({ sizeSwitches: [SWITCH] }));
    const note = await screen.findByText("Diapers moved to Size 4");
    const card = note.closest("[role=status]") as HTMLElement;
    expect(card).toHaveTextContent("You bought Size 4, so your plan follows.");
    // Before the next basket card.
    const next = screen.getByRole("region", { name: "Next basket" });
    expect(card.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("Undo puts the item back (POST /plans/items/:id/size-undo) and the tab reads itself again", async () => {
    show(activeMonthly({ sizeSwitches: [SWITCH] }));
    const card = (await screen.findByText("Diapers moved to Size 4")).closest("[role=status]") as HTMLElement;
    api.mine.mockClear();
    fireEvent.click(within(card).getByRole("button", { name: "Undo: back to Size 3" }));
    await waitFor(() => expect(plans.sizeUndo).toHaveBeenCalledWith("tok", "s1"));
    await waitFor(() => expect(api.mine).toHaveBeenCalled());
  });

  it("after 14 days the server refuses, and the tab says it's too late", async () => {
    const { PlanApiError } = await import("@/lib/plans");
    plans.sizeUndo.mockRejectedValue(new PlanApiError("expired", 409, "PLAN_UNDO_EXPIRED"));
    show(activeMonthly({ sizeSwitches: [SWITCH] }));
    fireEvent.click(await screen.findByRole("button", { name: "Undo: back to Size 3" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("It's too late to undo that now."));
  });

  it("nothing switched: no card", async () => {
    show(activeMonthly());
    await screen.findByRole("region", { name: "Next basket" });
    expect(screen.queryByText(/moved to/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Undo/ })).toBeNull();
  });
});
