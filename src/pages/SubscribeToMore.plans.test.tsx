import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanCatalogItem } from "@/lib/plans";
import { FORMULA_ITEM, LARGE, MULTI, monthlyPreview, packLine, runoutPreview, setupResult, setupView } from "@/test/planFixtures";
import SubscribeToMore from "./SubscribeToMore";

/**
 * "Subscribe to more products" with plans on (NH-55 P3; spec §5.2, §5.4a; design add-items, add-items-picked,
 * add-items-setup, add-items-plan): the plan products from GET /plans/catalog, then What we need to know and Your plan,
 * saved with POST /plans/add-items. A monthly plan: the new product joins the next basket with the top-up proposal;
 * When it runs out: its first delivery on the earliest open day. Plans off: today's page.
 */

const plans = vi.hoisted(() => ({ catalog: vi.fn(), setup: vi.fn(), previewAddItems: vi.fn(), addItems: vi.fn(), preview: vi.fn(), commit: vi.fn() }));
vi.mock("@/lib/plans", async (original) => ({ ...(await original<typeof import("@/lib/plans")>()), plansApi: plans }));
const boxes = vi.hoisted(() => ({ catalog: vi.fn(), enrol: vi.fn() }));
vi.mock("@/lib/subscriptionBoxes", async (original) => ({ ...(await original<typeof import("@/lib/subscriptionBoxes")>()), subscriptionBoxesApi: boxes }));
const flag = vi.hoisted(() => ({ plans: "on" as "on" | "off" | "loading" }));
vi.mock("@/hooks/useSubscribeEnabled", () => ({ useSubscribeStatus: () => "on", useSubscribeEnabled: () => true, usePlansStatus: () => flag.plans }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" }, session: { access_token: "tok" }, loading: false, signOut: vi.fn() }) }));
vi.mock("@/components/layout", () => ({ Layout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/auth/SignInForm", () => ({ SignInForm: ({ title }: { title: string }) => <p>{title}</p> }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const tile = (over: Partial<PlanCatalogItem>): PlanCatalogItem => ({
  productId: "p-d",
  productName: "Diapers",
  brand: "Kisskids",
  kind: "diapers",
  size: "Size 3",
  variantLabel: "Size 3 · 6–10 kg",
  imageUrl: null,
  variantId: LARGE.variantId,
  packLabel: "Large pack",
  unitsPerPack: 84,
  priceKobo: 1_850_000,
  planPriceKobo: 1_760_000,
  onPlan: true,
  available: true,
  ...over,
});

const CATALOG = {
  items: [
    tile({}),
    tile({ productId: "p-w", productName: "Baby Wipes", kind: "wipes", size: "Fragrance free", variantId: MULTI.variantId, packLabel: "Multipack", priceKobo: 650_000, planPriceKobo: 620_000 }),
    tile({ productId: "p-f", productName: "NAN Optipro 1", brand: "Nestle", kind: "formula", size: "Stage 1", variantId: FORMULA_ITEM.variantId, packLabel: "900 g tin", priceKobo: 2_950_000, planPriceKobo: 2_830_000, onPlan: false }),
    tile({ productId: "p-p", productName: "Baby-Dry", brand: "Pampers", variantId: "pam-3", packLabel: "78 pack", priceKobo: 2_100_000, planPriceKobo: 1_990_000, onPlan: false }),
  ],
};

const MONTHLY_PLAN = { id: "plan-1", state: "active" as const, buyerType: "monthly" as const, monthlyDay: 26, noWhatsapp: false };

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/subscriptions/add"]}>
        <Routes>
          <Route path="/subscriptions/add" element={<SubscribeToMore />} />
          <Route path="/subscriptions" element={<p>the Subscription page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const button = (name: string | RegExp) => screen.getByRole("button", { name, hidden: true });

/** Step "What we need to know": Answer now (the typical figure) for every question. */
function answerAll() {
  for (const group of screen.getAllByRole("radiogroup", { hidden: true })) fireEvent.click(within(group).getByRole("radio", { name: "Answer now", hidden: true }));
}

async function pickFormulaAndContinue() {
  fireEvent.click(await screen.findByRole("button", { name: "Add: Nestle NAN Optipro 1 Stage 1" }));
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  flag.plans = "on";
  Element.prototype.scrollIntoView = vi.fn();
  plans.catalog.mockResolvedValue(CATALOG);
  plans.setup.mockResolvedValue(setupView({ mode: "add", source: "add_items", orderNumber: null, items: [{ ...FORMULA_ITEM, bought: [], stock: { anchorDate: null, anchorUnits: 0, from: "none", delivered: false } }], plan: MONTHLY_PLAN }));
  plans.addItems.mockResolvedValue(setupResult());
});

describe("the plan products (design add-items)", () => {
  it("a shop-like grid: plan price with the normal price struck, what is on her plan marked, Continue once something is picked", async () => {
    show();
    expect(await screen.findByRole("heading", { name: "Add to your plan" })).toBeInTheDocument();
    expect(screen.getByText("We'll remind you before each one runs out.")).toBeInTheDocument();
    expect(plans.catalog).toHaveBeenCalledWith("tok");
    const grid = screen.getByRole("list", { name: "Products for your plan" });
    expect(within(grid).getAllByRole("listitem")).toHaveLength(4);
    const nan = within(grid).getByText("Nestle NAN Optipro 1").closest("li") as HTMLElement;
    expect(nan).toHaveTextContent("Stage 1 · 900 g tin");
    expect(within(nan).getByText("₦28,300")).toBeInTheDocument();
    expect(within(nan).getByText("₦29,500")).toHaveClass("line-through");
    const onPlan = within(grid).getByText("Kisskids Diapers").closest("li") as HTMLElement;
    expect(within(onPlan).getByText("On your plan")).toBeInTheDocument();
    expect(within(onPlan).queryByRole("button")).toBeNull();
    expect(screen.getByText("picked yet")).toBeInTheDocument();
    expect(button("Continue")).toBeDisabled();

    fireEvent.click(within(nan).getByRole("button", { name: "Add: Nestle NAN Optipro 1 Stage 1" }));
    expect(within(nan).getByRole("button", { name: "Added: Nestle NAN Optipro 1 Stage 1" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("product")).toBeInTheDocument();
    expect(button("Continue")).toBeEnabled();
  });

  it("a product the shop has marked unavailable can still be added: plans ignore stock (NH-55 round 1b)", async () => {
    // An older api could still say a product is unavailable; the plan offers it all the same.
    plans.catalog.mockResolvedValue({ items: CATALOG.items.map((item) => (item.productId === "p-p" ? { ...item, available: false } : item)) });
    show();
    const grid = await screen.findByRole("list", { name: "Products for your plan" });
    const pampers = within(grid).getByText("Pampers Baby-Dry").closest("li") as HTMLElement;
    expect(within(pampers).queryByText(/out of stock/i)).toBeNull();
    fireEvent.click(within(pampers).getByRole("button", { name: "Add: Pampers Baby-Dry Size 3" }));
    expect(within(pampers).getByRole("button", { name: "Added: Pampers Baby-Dry Size 3" })).toHaveAttribute("aria-pressed", "true");
    expect(button("Continue")).toBeEnabled();
  });

  it("the chips show one kind at a time", async () => {
    show();
    await screen.findByRole("list", { name: "Products for your plan" });
    const chips = screen.getByRole("group", { name: "Categories" });
    expect(within(chips).getAllByRole("button").map((b) => b.textContent)).toEqual(["All", "Diapers", "Wipes", "Formula"]);
    fireEvent.click(within(chips).getByRole("button", { name: "Formula" }));
    const grid = screen.getByRole("list", { name: "Products for your plan" });
    expect(within(grid).getAllByRole("listitem")).toHaveLength(1);
    expect(within(grid).getByText("Nestle NAN Optipro 1")).toBeInTheDocument();
  });
});

describe("adding to her plan (spec §5.4a)", () => {
  it("monthly: What we need to know, then it joins her next basket with the top-up proposal; Add to my plan saves through add-items", async () => {
    plans.previewAddItems.mockResolvedValue(monthlyPreview());
    show();
    await pickFormulaAndContinue();
    expect(await screen.findByRole("heading", { name: "What we need to know" })).toBeInTheDocument();
    expect(plans.setup).toHaveBeenCalledWith("tok", { variantIds: [FORMULA_ITEM.variantId] });
    // How she stocks up is already set for the plan: 2 steps.
    expect(screen.getByText("Step 1 of 2")).toBeInTheDocument();
    answerAll();
    fireEvent.click(button("Proceed"));

    expect(await screen.findByText("Joins your monthly basket")).toBeInTheDocument();
    expect(plans.previewAddItems).toHaveBeenCalledWith("tok", expect.objectContaining({ variantIds: [FORMULA_ITEM.variantId] }));
    expect(plans.previewAddItems.mock.calls[0][1]).not.toHaveProperty("buyerType");
    // Stock unknown, so treated as 0: the v3.4 top-up proposal applies (Add the top-up or I'll manage first).
    const topUp = screen.getByRole("region", { name: "Top-up", hidden: true });
    expect(within(topUp).getByText("Top-up: 1 × Small pack")).toBeInTheDocument();
    expect(button("Add to my plan")).toBeDisabled();
    fireEvent.click(within(topUp).getByRole("button", { name: "Add top-up", hidden: true }));
    fireEvent.click(button("Add to my plan"));

    expect(await screen.findByText("Added to your plan")).toBeInTheDocument();
    expect(plans.addItems).toHaveBeenCalledWith("tok", expect.objectContaining({ variantIds: [FORMULA_ITEM.variantId], topUp: "add" }));
    expect(plans.addItems.mock.calls[0][1]).not.toHaveProperty("buyerType");
    expect(plans.addItems.mock.calls[0][1]).not.toHaveProperty("orderNumber");
    expect(plans.commit).not.toHaveBeenCalled();
  });

  it("when it runs out: the new product's first delivery is the earliest open day", async () => {
    plans.setup.mockResolvedValue(setupView({ mode: "add", source: "add_items", orderNumber: null, items: [FORMULA_ITEM], plan: { ...MONTHLY_PLAN, buyerType: "runout", monthlyDay: null } }));
    const plan = runoutPreview();
    plans.previewAddItems.mockResolvedValue(
      runoutPreview({
        items: [{ ...plan.items[0], kind: "formula", productName: "NAN Optipro 1", variantId: FORMULA_ITEM.variantId, runOutDate: null, stock: { anchorDate: null, anchorUnits: 0 } }],
        deliveries: [{ date: "2026-12-07", reminderDate: "2026-12-06", late: false, variantIds: [FORMULA_ITEM.variantId], lines: [packLine(LARGE, 1)], totalKobo: 2_830_000 }],
        firstReminderDate: "2026-12-06",
      }),
    );
    show();
    await pickFormulaAndContinue();
    await screen.findByRole("heading", { name: "What we need to know" });
    answerAll();
    fireEvent.click(button("Proceed"));
    const rows = await screen.findByRole("list", { name: "When each one runs out", hidden: true });
    expect(within(rows).getByText("Formula: first delivery")).toBeInTheDocument();
    expect(within(rows).getByText("Mon 7 Dec")).toBeInTheDocument();
    expect(within(rows).getByText("Pay link Sun 6 Dec · delivery Mon 7 Dec")).toBeInTheDocument();
    fireEvent.click(button("Add to my plan"));
    await waitFor(() => expect(plans.addItems).toHaveBeenCalledWith("tok", expect.objectContaining({ variantIds: [FORMULA_ITEM.variantId] })));
  });

  it("no plan yet (Choose products): the whole 3-step setup for what she picked", async () => {
    plans.setup.mockResolvedValue(setupView({ mode: "new", source: "add_items", orderNumber: null, items: [FORMULA_ITEM] }));
    show();
    await pickFormulaAndContinue();
    // Step 1 asks how she stocks up, for the products she picked.
    expect(await screen.findByRole("heading", { name: "Never run out of formula" })).toBeInTheDocument();
    expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
  });

  it("Back on the first question returns to the products, with her pick kept", async () => {
    show();
    await pickFormulaAndContinue();
    await screen.findByRole("heading", { name: "What we need to know" });
    fireEvent.click(button("Back to products"));
    expect(await screen.findByRole("heading", { name: "Add to your plan" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Added: Nestle NAN Optipro 1 Stage 1" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("plans off", () => {
  it("is today's Subscribe to something else page, from today's catalog", async () => {
    flag.plans = "off";
    boxes.catalog.mockResolvedValue({ categories: [], items: [] });
    show();
    expect(await screen.findByText("Only items that can be subscribed to are listed here.")).toBeInTheDocument();
    expect(boxes.catalog).toHaveBeenCalled();
    expect(plans.catalog).not.toHaveBeenCalled();
  });
});
