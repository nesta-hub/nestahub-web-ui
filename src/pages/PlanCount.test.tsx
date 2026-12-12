import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PlanApiError } from "@/lib/plans";
import { countView } from "@/test/planFixtures";
import { PlanCountPage } from "./PlanCount";

/**
 * The web count for a mum without WhatsApp (AC 8; plans contract §8): evening 1, "Thanks, got it", evening 2, then
 * her result (AC 12). The same questions and ranges as the WhatsApp bot (AC 10).
 */

const api = vi.hoisted(() => ({ count: vi.fn(), saveCount: vi.fn() }));
vi.mock("@/lib/plans", async (original) => ({ ...(await original<typeof import("@/lib/plans")>()), plansApi: api }));
const auth = vi.hoisted(() => ({ value: { session: null as { access_token: string } | null } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.value }));
vi.mock("@/components/layout", () => ({ Layout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PlanCountPage token="count-tok" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const field = () => screen.getByRole("textbox", { name: "How many diapers did you use today?" });

beforeEach(() => {
  vi.clearAllMocks();
  api.count.mockResolvedValue(countView());
});

describe("the web count", () => {
  it("evening 1: the question, the range, and Save waits for a number from 1 to 20", async () => {
    show();
    expect(await screen.findByText("Evening 1 of 2 · Sun 6 Dec")).toBeInTheDocument();
    expect(api.count).toHaveBeenCalledWith(null, "count-tok");
    expect(screen.getByText("Kisskids Diapers Size 3")).toBeInTheDocument();
    expect(screen.getByText("Count every change, including the night ones.")).toBeInTheDocument();
    expect(field()).toHaveAttribute("placeholder", "7");
    expect(screen.getByText("A number from 1 to 20.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save today's count" })).toBeDisabled();

    fireEvent.change(field(), { target: { value: "25" } });
    expect(screen.getByText("Enter a number from 1 to 20.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save today's count" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Fewer" }));
    expect(field()).toHaveValue("20");
    fireEvent.change(field(), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(field()).toHaveValue("7"); // starts on the typical number
    expect(screen.getByRole("button", { name: "Save today's count" })).toBeEnabled();
  });

  it("saving evening 1 says thanks and when the next count comes", async () => {
    api.saveCount.mockResolvedValue(countView({ status: "waiting", evening: null, eveningDay: null, nextEvening: "2026-12-07" }));
    show();
    await screen.findByText("Evening 1 of 2 · Sun 6 Dec");
    fireEvent.change(field(), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "Save today's count" }));
    expect(await screen.findByRole("heading", { name: "Thanks, got it: 7" })).toBeInTheDocument();
    expect(api.saveCount).toHaveBeenCalledWith(null, { answers: [{ figure: "changes_per_day", variantId: null, value: 7 }] });
    expect(screen.getByText("We'll email you tomorrow at about 7pm for one more count.")).toBeInTheDocument();
  });

  it("the next count's hour is the one settings give (eveningHour)", async () => {
    api.saveCount.mockResolvedValue(countView({ status: "waiting", evening: null, eveningDay: null, nextEvening: "2026-12-07", eveningHour: 20 }));
    show();
    await screen.findByText("Evening 1 of 2 · Sun 6 Dec");
    fireEvent.change(field(), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "Save today's count" }));
    expect(await screen.findByText("We'll email you tomorrow at about 8pm for one more count.")).toBeInTheDocument();
    expect(screen.getByText("Evening 1 of 2 · Sun 6 Dec")).toBeInTheDocument();
  });

  it("the last evening gives her result: usage in her words and her date (AC 12)", async () => {
    api.count.mockResolvedValue(countView({ evening: 2, eveningDay: "2026-12-07", figures: [{ ...countView().figures[0], saved: null }] }));
    api.saveCount.mockResolvedValue(
      countView({
        status: "done",
        evening: null,
        eveningDay: null,
        nextEvening: null,
        figures: [],
        result: { items: [{ subscriptionId: "s1", kind: "diapers", dailyUse: 8, runOutDate: "2026-12-24", deliveryDate: "2026-12-21", reminderDate: "2026-12-18", basket: null }], topUp: null, packs: null },
      }),
    );
    show();
    expect(await screen.findByText("Evening 2 of 2 · Mon 7 Dec")).toBeInTheDocument();
    fireEvent.change(field(), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Save today's count" }));
    expect(await screen.findByRole("heading", { name: "You use about 8 diapers a day" })).toBeInTheDocument();
    expect(screen.getByText(/Your diapers last until about/)).toHaveTextContent("Your diapers last until about Thu 24 Dec. We'll remind you Fri 18 Dec to pay for delivery on Mon 21 Dec.");
  });

  it("with her packs known, the result says how long they last, as the design does", async () => {
    const done = (packs: Array<{ label: string; quantity: number }>) =>
      countView({
        status: "done",
        evening: null,
        eveningDay: null,
        figures: [],
        result: { items: [{ subscriptionId: "s1", kind: "diapers", dailyUse: 8, runOutDate: "2026-12-24", deliveryDate: "2026-12-21", reminderDate: "2026-12-18", basket: null }], topUp: null, packs },
      });
    api.count.mockResolvedValue(done([{ label: "Large pack", quantity: 2 }]));
    const { unmount } = show();
    expect(await screen.findByText(/last until about/)).toHaveTextContent("Your 2 packs last until about Thu 24 Dec. We'll remind you Fri 18 Dec to pay for delivery on Mon 21 Dec.");
    unmount();
    api.count.mockResolvedValue(done([{ label: "Large pack", quantity: 1 }]));
    show();
    expect(await screen.findByText(/lasts until about/)).toHaveTextContent("Your 1 pack lasts until about Thu 24 Dec.");
  });

  it("a monthly result shows the basket's covers-to, and points to the tab for the top-up", async () => {
    api.count.mockResolvedValue(
      countView({
        status: "done",
        evening: null,
        eveningDay: null,
        figures: [],
        result: {
          items: [
            { subscriptionId: "s1", kind: "diapers", dailyUse: 8, runOutDate: "2026-12-24", deliveryDate: null, reminderDate: null, basket: { date: "2026-12-26", coversTo: "2027-01-29" } },
            { subscriptionId: "s2", kind: "wipes", dailyUse: 18.4, runOutDate: "2026-12-29", deliveryDate: null, reminderDate: null, basket: { date: "2026-12-26", coversTo: "2027-02-01" } },
          ],
          topUp: { status: "proposed", deliveryDate: "2026-12-21", reminderDate: null, payLinkNow: false, lastsTo: "2026-12-26", items: [], totalKobo: 880_000, boxId: null },
          packs: [{ label: "Large pack", quantity: 2 }, { label: "Multipack", quantity: 2 }],
        },
      }),
    );
    show();
    expect(await screen.findByRole("heading", { name: "Thanks, your counts are in" })).toBeInTheDocument();
    expect(screen.getByText(/Diapers: about 8 diapers a day/)).toBeInTheDocument();
    expect(screen.getByText(/Wipes: about 18 wipes a day/)).toBeInTheDocument();
    expect(screen.getAllByText(/covers you to/)[0]).toHaveTextContent("Your basket on Sat 26 Dec covers you to Fri 29 Jan.");
    expect(screen.getByRole("link", { name: "See your plan" })).toHaveAttribute("href", "/subscriptions");
  });

  it("formula asks bottles and scoops together, on one save", async () => {
    const formula = { productId: "p-f", productName: "NAN Optipro 1", brand: "Nestle", kind: "formula" as const, size: "Stage 1", variantLabel: null, imageUrl: null };
    api.count.mockResolvedValue(
      countView({
        figures: [
          { figure: "bottles", variantId: "f-900", item: formula, min: 1, max: 10, typical: 6, saved: null },
          { figure: "scoops", variantId: "f-900", item: formula, min: 1, max: 10, typical: 4, saved: 4 },
        ],
      }),
    );
    api.saveCount.mockResolvedValue(countView({ status: "waiting", evening: null, eveningDay: null, nextEvening: "2026-12-07" }));
    show();
    const card = await screen.findByRole("region", { name: "Nestle NAN Optipro 1" });
    expect(within(card).getByRole("textbox", { name: "How many scoops in each bottle?" })).toHaveValue("4");
    fireEvent.change(within(card).getByRole("textbox", { name: "How many bottles of formula today?" }), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save today's count" }));
    expect(await screen.findByRole("heading", { name: "Thanks, got it: 5 and 4" })).toBeInTheDocument();
    expect(api.saveCount.mock.calls[0][1].answers).toEqual([
      { figure: "bottles", variantId: "f-900", value: 5 },
      { figure: "scoops", variantId: "f-900", value: 4 },
    ]);
  });

  it.each([
    [countView({ status: "closed", evening: null, eveningDay: null, figures: [] }), "This count has closed"],
    [countView({ status: "waiting", evening: null, eveningDay: null, nextEvening: "2026-12-07" }), "Not yet"],
  ])("says when there is nothing to count now (%#)", async (view, heading) => {
    api.count.mockResolvedValue(view);
    show();
    expect(await screen.findByRole("heading", { name: heading })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save today's count" })).toBeNull();
  });

  it("an expired link asks her to sign in", async () => {
    api.count.mockRejectedValue(new PlanApiError("expired", 401, "PLAN_LINK_INVALID"));
    show();
    expect(await screen.findByRole("heading", { name: "This link has expired" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/subscriptions?login=1");
  });

  it("a count that closed meanwhile shows it closed, not an error", async () => {
    api.saveCount.mockRejectedValue(new PlanApiError("closed", 409, "PLAN_COUNT_CLOSED"));
    show();
    await screen.findByText("Evening 1 of 2 · Sun 6 Dec");
    api.count.mockResolvedValue(countView({ status: "closed", evening: null, eveningDay: null, figures: [] }));
    fireEvent.change(field(), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "Save today's count" }));
    expect(await screen.findByRole("heading", { name: "This count has closed" })).toBeInTheDocument();
  });
});
