import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PlanApiError, type PlanSetupInput } from "@/lib/plans";
import { DIAPERS_ITEM, FORMULA_ITEM, LARGE, MULTI, SMALL, WIPES_ITEM, basketItem, monthlyPreview, packLine, runoutPreview, setupItem, setupResult, setupView } from "@/test/planFixtures";
import { PlanSetupPage } from "./PlanSetup";
import SubscribeSetup from "./SubscribeSetup";

/**
 * The plan setup (NH-55 P2; AC 1–9, 13, 22–22d), against the plans contract §5 with the api stood in for. The story
 * is the design's: Adaeze's order NST-20417, 2 large packs of diapers and 2 multipacks of wipes, today Sun 6 Dec.
 */

const api = vi.hoisted(() => ({ setup: vi.fn(), preview: vi.fn(), commit: vi.fn(), previewAddItems: vi.fn(), addItems: vi.fn() }));
vi.mock("@/lib/plans", async (original) => ({ ...(await original<typeof import("@/lib/plans")>()), plansApi: api }));
const plans = vi.hoisted(() => ({ status: "on" as "on" | "off" | "loading" }));
vi.mock("@/hooks/useSubscribeEnabled", () => ({ usePlansStatus: () => plans.status, useSubscribeStatus: () => "on", useSubscribeEnabled: () => true }));
const auth = vi.hoisted(() => ({ value: { session: { access_token: "tok" } as { access_token: string } | null, user: { id: "u1" } as { id: string } | null, loading: false, signOut: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.value }));
vi.mock("@/components/layout", () => ({ Layout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/auth/SignInForm", () => ({ SignInForm: ({ title }: { title: string }) => <div>{title}</div> }));

function show(path = "/subscriptions/setup/NST-20417") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/subscriptions/setup/:orderNumber" element={<SubscribeSetup />} />
          <Route path="/subscriptions/start/:token" element={<PlanSetupPage token="the-token" />} />
          <Route path="/subscriptions" element={<p>the Subscription page</p>} />
          <Route path="/shop" element={<p>the shop</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const button = (name: string | RegExp) => screen.getByRole("button", { name, hidden: true });
const radio = (name: string | RegExp) => screen.getByRole("radio", { name, hidden: true });
const lastPreview = (): PlanSetupInput => api.preview.mock.calls.at(-1)?.[1];

/** Step 1 with a buyer type, then Continue. */
async function stepOne(buyer: "Once a month" | "When it runs out") {
  await screen.findByRole("heading", { name: "Never run out of diapers & wipes" });
  fireEvent.click(radio(new RegExp(buyer)));
  fireEvent.click(button("Continue"));
  await screen.findByRole("heading", { name: "What we need to know" });
}

/** Step 2: Answer now (typical) for each question, or Not sure? for the ones named. */
function answerAll(track: string[] = []) {
  for (const group of screen.getAllByRole("radiogroup", { hidden: true })) {
    const label = group.getAttribute("aria-labelledby");
    const question = label ? document.getElementById(label)?.textContent ?? "" : "";
    fireEvent.click(within(group).getByRole("radio", { name: track.includes(question) ? "Not sure?" : "Answer now", hidden: true }));
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  plans.status = "on";
  auth.value = { session: { access_token: "tok" }, user: { id: "u1" }, loading: false, signOut: vi.fn() };
  Element.prototype.scrollIntoView = vi.fn();
  api.setup.mockResolvedValue(setupView());
  api.preview.mockImplementation(async (_tok: string, input: PlanSetupInput) => (input.buyerType === "monthly" ? monthlyPreview() : runoutPreview()));
  api.commit.mockResolvedValue(setupResult());
});

describe("getting in", () => {
  it("is the Subscription page while plans are off", async () => {
    plans.status = "off";
    show("/subscriptions/start/the-token");
    expect(await screen.findByText("the Subscription page")).toBeInTheDocument();
    expect(api.setup).not.toHaveBeenCalled();
  });

  it("asks for a sign-in from an order with no sign-in", async () => {
    auth.value = { ...auth.value, session: null, user: null };
    show();
    expect(await screen.findByText("Sign in to set up your plan")).toBeInTheDocument();
  });

  it("a personal link needs no sign-in, and says so on step 1 (AC 2)", async () => {
    auth.value = { ...auth.value, session: null, user: null };
    api.setup.mockResolvedValue(setupView({ viaLink: true, source: "ops_link" }));
    show("/subscriptions/start/the-token");
    expect(await screen.findByText("Your personal link. No sign-in needed.")).toBeInTheDocument();
    expect(api.setup).toHaveBeenCalledWith(null, { orderNumber: undefined, token: "the-token" });
  });

  it.each([
    [new PlanApiError("expired", 401, "PLAN_LINK_INVALID"), "This link has expired"],
    [new PlanApiError("other", 403, "PLAN_LINK_OTHER_ACCOUNT"), "This link is for another account"],
    [new PlanApiError("missing", 404), "We couldn't find that order."],
    [new PlanApiError("no", 409, "PLAN_ORDER_NOT_ELIGIBLE"), "This order can't start a plan"],
    [new Error("offline"), "We couldn't load your items."],
  ])("says what went wrong: %s", async (error, text) => {
    api.setup.mockRejectedValue(error);
    show();
    expect(await screen.findByRole("heading", { name: text })).toBeInTheDocument();
  });

  it("says when everything here is already on her plan", async () => {
    api.setup.mockResolvedValue(setupView({ status: "nothing", items: [] }));
    show();
    expect(await screen.findByText("Already on your plan")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See my plan" })).toHaveAttribute("href", "/subscriptions");
  });
});

describe("step 1: her items, and how she likes to stock up (AC 1, 3, 4)", () => {
  it("ticks every eligible item, says why one cannot go on, and chooses no buyer type for her", async () => {
    api.setup.mockResolvedValue(setupView({ items: [DIAPERS_ITEM, WIPES_ITEM, setupItem({ variantId: "x", productName: "Diapers", size: "Size 4", eligible: false, reason: "already_on_plan", preselected: false })] }));
    show();
    expect(await screen.findByRole("heading", { name: "Never run out of diapers & wipes" })).toBeInTheDocument();
    expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Items for your plan" });
    const boxes = within(list).getAllByRole("checkbox");
    expect(boxes.map((b) => (b as HTMLInputElement).checked)).toEqual([true, true, false]);
    expect(boxes[2]).toBeDisabled();
    expect(within(list).getByText("Already on your plan")).toBeInTheDocument();
    expect(radio(/Once a month/)).toHaveAttribute("aria-checked", "false");
    expect(radio(/When it runs out/)).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("Choose how you like to buy.")).toBeInTheDocument();
    expect(button("Continue")).toBeDisabled();
  });

  it("needs at least one item", async () => {
    show();
    await screen.findByRole("heading", { name: "Never run out of diapers & wipes" });
    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
    fireEvent.click(radio(/When it runs out/));
    expect(screen.getByText("Pick at least one.")).toBeInTheDocument();
    expect(button("Continue")).toBeDisabled();
  });

  it("Once a month asks the day: 25th, 26th (suggested, picked), 28th, Last day, Other", async () => {
    show();
    await screen.findByRole("heading", { name: "Never run out of diapers & wipes" });
    fireEvent.click(radio(/Once a month/));
    const days = within(screen.getByRole("radiogroup", { name: "Which day?" })).getAllByRole("radio");
    expect(days.map((d) => d.textContent)).toEqual(["25th", "26th· suggested", "28th", "Last day of the month", "Other day"]);
    expect(radio(/26th/)).toHaveAttribute("aria-checked", "true");
    expect(button("Continue")).toBeEnabled();
  });

  it("Other day opens a 1–31 grid that glides into view; 29–31 say shorter months use the last day", async () => {
    show();
    await screen.findByRole("heading", { name: "Never run out of diapers & wipes" });
    fireEvent.click(radio(/Once a month/));
    fireEvent.click(radio("Other day"));
    const grid = screen.getByRole("radiogroup", { name: "Day of the month" });
    expect(within(grid).getAllByRole("radio")).toHaveLength(31);
    expect(Element.prototype.scrollIntoView).toHaveBeenLastCalledWith({ behavior: "smooth", block: "end" });
    expect(screen.getByText("Pick a day.")).toBeInTheDocument();
    expect(button("Continue")).toBeDisabled();

    fireEvent.click(within(grid).getByRole("radio", { name: "15th of the month" }));
    expect(screen.queryByText("Shorter months: the last day.")).toBeNull();
    fireEvent.click(within(grid).getByRole("radio", { name: "30th of the month" }));
    expect(screen.getByText("Shorter months: the last day.")).toBeInTheDocument();
    expect(radio("30th")).toHaveAttribute("aria-checked", "true");
    expect(button("Continue")).toBeEnabled();
  });

  it("Back on step 1 leaves the setup", async () => {
    show();
    await screen.findByRole("heading", { name: "Never run out of diapers & wipes" });
    fireEvent.click(button("Back to your order"));
    expect(await screen.findByText("the shop")).toBeInTheDocument();
  });
});

describe("step 2: what we need to know (AC 5, 6)", () => {
  it("asks only what her items need: changes a day once, under the diapers; wipes per change, with the typical figure", async () => {
    show();
    await stepOne("When it runs out");
    expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
    const diapers = screen.getByRole("region", { name: "Kisskids Diapers" });
    expect(within(diapers).getByText("How many diaper changes a day?")).toBeInTheDocument();
    expect(within(diapers).getByText("Size 3 babies: about 7")).toBeInTheDocument();
    const wipes = screen.getByRole("region", { name: "Kisskids Baby Wipes" });
    expect(within(wipes).getByText("How many wipes per change?")).toBeInTheDocument();
    expect(within(wipes).getByText("Most mums: about 3")).toBeInTheDocument();
    expect(within(wipes).queryByText("How many diaper changes a day?")).toBeNull();
    expect(within(wipes).getByText("Changes a day: from your diapers.")).toBeInTheDocument();
    expect(screen.getByText("Answer each question, or tap Not sure?")).toBeInTheDocument();
    expect(button("Proceed")).toBeDisabled();
  });

  it("wipes without diapers ask the changes a day too; formula asks bottles and scoops", async () => {
    api.setup.mockResolvedValue(setupView({ items: [WIPES_ITEM, FORMULA_ITEM] }));
    show();
    await screen.findByRole("heading", { name: "Never run out of wipes & formula" });
    fireEvent.click(radio(/When it runs out/));
    fireEvent.click(button("Continue"));
    const wipes = await screen.findByRole("region", { name: "Kisskids Baby Wipes" });
    expect(within(wipes).getByText("How many diaper changes a day?")).toBeInTheDocument();
    expect(within(wipes).getByText("Most babies: about 7")).toBeInTheDocument();
    expect(within(wipes).getByText("How many wipes per change?")).toBeInTheDocument();
    const formula = screen.getByRole("region", { name: "Nestle NAN Optipro 1" });
    expect(within(formula).getByText("How many bottles a day?")).toBeInTheDocument();
    expect(within(formula).getByText("Stage 1: about 6")).toBeInTheDocument();
    expect(within(formula).getByText("How many scoops per bottle?")).toBeInTheDocument();
  });

  it("Answer now starts the stepper on the typical number; out of range says so and holds Proceed", async () => {
    show();
    await stepOne("When it runs out");
    const diapers = screen.getByRole("region", { name: "Kisskids Diapers" });
    fireEvent.click(within(diapers).getByRole("radio", { name: "Answer now" }));
    const input = within(diapers).getByRole("textbox", { name: "How many diaper changes a day?" });
    expect(input).toHaveValue("7");
    fireEvent.click(within(diapers).getByRole("button", { name: "More changes" }));
    expect(input).toHaveValue("8");
    fireEvent.change(input, { target: { value: "25" } });
    expect(within(diapers).getByRole("alert")).toHaveTextContent("1 to 20, please.");
    expect(input).toHaveAttribute("aria-invalid", "true");

    const wipes = screen.getByRole("region", { name: "Kisskids Baby Wipes" });
    fireEvent.click(within(wipes).getByRole("radio", { name: "Answer now" }));
    fireEvent.change(within(wipes).getByRole("textbox", { name: "How many wipes per change?" }), { target: { value: "11" } });
    expect(within(wipes).getByRole("alert")).toHaveTextContent("1 to 10, please.");
    expect(button("Proceed")).toBeDisabled();

    fireEvent.change(input, { target: { value: "8" } });
    fireEvent.change(within(wipes).getByRole("textbox", { name: "How many wipes per change?" }), { target: { value: "2" } });
    expect(button("Proceed")).toBeEnabled();
  });

  it("Not sure? explains the 2-day count; Why? gives the reason", async () => {
    show();
    await stepOne("When it runs out");
    const diapers = screen.getByRole("region", { name: "Kisskids Diapers" });
    fireEvent.click(within(diapers).getByRole("radio", { name: "Not sure?" }));
    expect(within(diapers).getByText("No problem. Keep count for the next 2 days.")).toBeInTheDocument();
    expect(within(diapers).getByText(/At 7pm each evening we'll message you on WhatsApp/)).toBeInTheDocument();
    fireEvent.click(within(diapers).getByRole("button", { name: "Why?" }));
    expect(within(diapers).getByText("It tells us how long a pack lasts.")).toBeInTheDocument();
    expect(within(diapers).queryByText("Size 3 babies: about 7")).toBeNull();
  });
});

describe("step 3: your plan (AC 7, 9, 18, 19)", () => {
  it("When it runs out: each item's run-out, the shared delivery, and nothing to pay; Start sets it up", async () => {
    show();
    await stepOne("When it runs out");
    answerAll();
    fireEvent.click(button("Proceed"));
    expect(await screen.findByText("Diapers last to")).toBeInTheDocument();
    expect(screen.getByText("Step 3 of 3")).toBeInTheDocument();
    expect(lastPreview()).toEqual({
      orderNumber: "NST-20417",
      variantIds: [LARGE.variantId, MULTI.variantId],
      buyerType: "runout",
      figures: [
        { figure: "changes_per_day", variantId: null, mode: "answer", value: 7 },
        { figure: "wipes_per_change", variantId: MULTI.variantId, mode: "answer", value: 3 },
      ],
    });
    const rows = screen.getByRole("list", { name: "When each one runs out" });
    expect(within(rows).getByText("Thu 24 Dec")).toBeInTheDocument();
    expect(within(rows).getByText("Pay link Fri 18 Dec · delivery Mon 21 Dec")).toBeInTheDocument();
    expect(within(rows).getByText("Wipes last to")).toBeInTheDocument();
    expect(within(rows).getByText("Tue 29 Dec")).toBeInTheDocument();
    expect(within(rows).getByText("Same delivery as diapers")).toBeInTheDocument();
    expect(screen.getByText("A reminder a few days before each one runs out. Nothing to pay today.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Your 2-day count" })).toBeNull();
    expect(screen.queryByText(/every \d+ weeks?/i)).toBeNull(); // AC 9: no frequency anywhere

    api.commit.mockResolvedValue(setupResult({ plan: runoutPreview() }));
    fireEvent.click(button("Start my plan"));
    expect(await screen.findByText("Your plan is set up")).toBeInTheDocument();
    expect(api.commit).toHaveBeenCalledWith("tok", lastPreview());
    expect(screen.getByText("We'll remind you before you run out. Each reminder has a one-tap pay link.")).toBeInTheDocument();
    const next = screen.getByRole("list", { name: "What happens next" });
    expect(within(next).getByText("Fri 18 Dec")).toBeInTheDocument();
    expect(within(next).getByText("Reminder, before your diapers & wipes run out")).toBeInTheDocument();
    expect(within(next).getByText("Mon 21 Dec")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See my plan" })).toHaveAttribute("href", "/subscriptions");
  });

  it("Once a month: the top-up proposal must be answered; it folds to one line with Undo (AC 22, 22a, 22b)", async () => {
    show();
    await stepOne("Once a month");
    answerAll();
    fireEvent.click(button("Proceed"));
    const topUp = await screen.findByRole("region", { name: "Top-up" });
    expect(lastPreview()).toMatchObject({ buyerType: "monthly", monthlyDay: 26 });
    expect(topUp).toHaveTextContent("Your just-purchased diapers run out Thu 24 Dec, 2 days before the 26th.");
    expect(within(topUp).getByText("Top-up: 1 × Small pack")).toBeInTheDocument();
    expect(within(topUp).getByText("Mon 21 Dec · gets you to the 26th")).toBeInTheDocument();
    expect(within(topUp).getByText("₦8,800")).toBeInTheDocument();
    expect(screen.getByText("Add the top-up, or choose I'll manage.")).toBeInTheDocument();
    expect(button("Start my plan")).toBeDisabled();

    fireEvent.click(within(topUp).getByRole("button", { name: "I'll manage" }));
    expect(screen.getByRole("status", { name: "" })).toBeTruthy();
    expect(screen.getByText(/You'll manage to the 26th\./)).toBeInTheDocument();
    fireEvent.click(button("Undo"));
    fireEvent.click(within(screen.getByRole("region", { name: "Top-up" })).getByRole("button", { name: "Add top-up" }));
    expect(screen.getByText(/1 × Small pack, Mon 21 Dec/)).toBeInTheDocument();
    expect(button("Start my plan")).toBeEnabled();

    const basket = screen.getByRole("region", { name: "Your proposed monthly basket" });
    expect(within(basket).getByText("Your proposed basket")).toBeInTheDocument();
    expect(within(basket).getByRole("heading", { name: "Monthly basket for 26 Dec" })).toBeInTheDocument();
    expect(within(basket).getByText("Lasts till Fri 29 Jan · for 8 diapers a day")).toBeInTheDocument();
    expect(within(basket).getByText("Diapers · 3 × Large pack")).toBeInTheDocument();
    expect(within(basket).getByText("₦52,800")).toBeInTheDocument();
    expect(within(basket).getByText("₦70,000")).toBeInTheDocument();
    expect(screen.getByText("Reminder Wed 23 Dec, then before the 26th each month. Nothing to pay today.")).toBeInTheDocument();

    fireEvent.click(button("Start my plan"));
    expect(await screen.findByText("Your plan is set up")).toBeInTheDocument();
    expect(api.commit.mock.calls[0][1]).toMatchObject({ buyerType: "monthly", monthlyDay: 26, topUp: "add" });
    const next = screen.getByRole("list", { name: "What happens next" });
    expect(within(next).getByText("Reminder for your top-up")).toBeInTheDocument();
    expect(within(next).getByText("Reminder for your basket")).toBeInTheDocument();
    expect(within(next).getByText("Basket arrives")).toBeInTheDocument();
  });

  it("Change: every product's packs, lasts till worked out as she taps, days short, and Remind me for a top-up (AC 21, 22d)", async () => {
    show();
    await stepOne("Once a month");
    answerAll();
    fireEvent.click(button("Proceed"));
    await screen.findByRole("region", { name: "Top-up" });
    fireEvent.click(button("Change"));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("Your basket for 26 Dec")).toBeInTheDocument();
    const diapers = within(sheet).getByRole("region", { name: "Kisskids Diapers" });
    expect(within(diapers).getByRole("status")).toHaveTextContent("Lasts till Fri 29 Jan");
    fireEvent.click(within(diapers).getByRole("button", { name: "One less Large pack (84)" }));
    expect(within(diapers).getByRole("status")).toHaveTextContent("Runs out Tue 19 Jan · 7 days short of 26 Jan");
    expect(within(sheet).getByRole("button", { name: /Save · ₦52,400/ })).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole("button", { name: "Remind me for a top-up" }));
    expect(within(sheet).getByRole("button", { name: "Remind me for a top-up" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(sheet).getByRole("button", { name: /Save/ }));
    await waitFor(() => expect(lastPreview().basketOverrides).toEqual({ [LARGE.variantId]: [{ variantId: LARGE.variantId, quantity: 2 }, { variantId: SMALL.variantId, quantity: 0 }] }));

    fireEvent.click(within(screen.getByRole("region", { name: "Top-up", hidden: true })).getByRole("button", { name: "Add top-up", hidden: true }));
    fireEvent.click(button("Start my plan"));
    await screen.findByText("Your plan is set up");
    expect(api.commit.mock.calls[0][1]).toMatchObject({ remindTopUp: true, basketOverrides: { [LARGE.variantId]: expect.any(Array) } });
  });

  it("Change offers every pack, even one the shop has marked unavailable: plans ignore stock (NH-55 round 1b)", async () => {
    // An older api could still say a pack is unavailable; the plan offers it all the same.
    const preview = monthlyPreview();
    const diapers = basketItem([LARGE, { ...SMALL, available: false }], [packLine(LARGE, 3), packLine(SMALL, 0)]);
    api.preview.mockImplementation(async (_tok: string, input: PlanSetupInput) =>
      input.buyerType === "monthly" ? { ...preview, basket: { ...preview.basket!, items: [diapers, preview.basket!.items[1]] } } : runoutPreview(),
    );
    show();
    await stepOne("Once a month");
    answerAll();
    fireEvent.click(button("Proceed"));
    await screen.findByRole("region", { name: "Top-up" });
    fireEvent.click(button("Change"));
    const sheet = await screen.findByRole("dialog");
    const region = within(sheet).getByRole("region", { name: "Kisskids Diapers" });
    expect(within(region).getByRole("button", { name: "One more Small pack (40)" })).toBeEnabled();
    expect(within(region).getByRole("button", { name: "One more Large pack (84)" })).toBeEnabled();
    expect(sheet).not.toHaveTextContent(/out of stock|back in stock/i);
  });

  it("Back to our suggestion puts the suggested packs back", async () => {
    show();
    await stepOne("Once a month");
    answerAll();
    fireEvent.click(button("Proceed"));
    await screen.findByRole("region", { name: "Top-up" });
    fireEvent.click(button("Change"));
    const sheet = await screen.findByRole("dialog");
    const diapers = within(sheet).getByRole("region", { name: "Kisskids Diapers" });
    fireEvent.click(within(diapers).getByRole("button", { name: "One less Large pack (84)" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Back to our suggestion" }));
    expect(within(diapers).getByRole("status")).toHaveTextContent("Lasts till Fri 29 Jan");
  });
});

describe("Once a month with enough this month (D6)", () => {
  it("says how long her stock lasts when no basket is needed, from each item's Enough until", async () => {
    api.preview.mockImplementation(async () => {
      const p = monthlyPreview({ basket: null, topUp: null });
      return { ...p, items: p.items.map((i, n) => ({ ...i, enoughUntil: n === 0 ? "2027-02-25" : "2027-03-04" })) };
    });
    show();
    await stepOne("Once a month");
    answerAll(["How many diaper changes a day?"]);
    fireEvent.click(button("Proceed"));
    const basket = await screen.findByRole("region", { name: "Your proposed monthly basket" });
    expect(within(basket).getByRole("heading", { level: 3 })).toHaveTextContent("Enough until 25 Feb");
  });
});

describe("tracking: Not sure? (AC 7, 8, 10)", () => {
  const tracked = () => {
    api.preview.mockImplementation(async () => {
      const p = monthlyPreview({ estimate: true, topUp: null });
      return { ...p, items: p.items.map((i) => ({ ...i, estimate: i.kind === "diapers" })) };
    });
  };

  it("the dates are an estimate, there is no top-up yet, and her WhatsApp is asked for, pre-filled, as consent", async () => {
    tracked();
    api.commit.mockResolvedValue(setupResult({ state: "tracking", tracking: { firstEvening: "2026-12-06", secondEvening: "2026-12-07", hour: 19, channel: "whatsapp" } }));
    show();
    await stepOne("Once a month");
    answerAll(["How many diaper changes a day?"]);
    fireEvent.click(button("Proceed"));
    const basket = await screen.findByRole("region", { name: "Your proposed monthly basket" });
    expect(within(basket).getByText("Estimate")).toBeInTheDocument();
    expect(within(basket).getByText(/for about 8 diapers a day/)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Top-up" })).toBeNull();
    expect(lastPreview().figures[0]).toEqual({ figure: "changes_per_day", variantId: null, mode: "track" });

    const count = screen.getByRole("region", { name: "Your 2-day count" });
    expect(within(count).getByLabelText("WhatsApp for your count")).toHaveValue("0801 234 5678");
    expect(within(count).getByText("Starting means you agree to 2 count messages.")).toBeInTheDocument();
    fireEvent.click(button("Start my plan"));
    await screen.findByText("Your plan is set up");
    expect(api.commit.mock.calls[0][1]).toMatchObject({ whatsappNumber: "0801 234 5678" });
    expect(api.commit.mock.calls[0][1].noWhatsapp).toBeUndefined();
    expect(screen.getByText("Next, your 2-day count. Then we'll remind you before you run out.")).toBeInTheDocument();
    expect(screen.getByText("Tonight, 7pm")).toBeInTheDocument();
    expect(screen.getByText("Reply with today's count")).toBeInTheDocument();
    expect(screen.getByText("Tomorrow, 7pm")).toBeInTheDocument();
  });

  it("a number that is not a Nigerian mobile holds Start", async () => {
    tracked();
    show();
    await stepOne("When it runs out");
    answerAll(["How many diaper changes a day?"]);
    fireEvent.click(button("Proceed"));
    const field = await screen.findByLabelText("WhatsApp for your count");
    fireEvent.change(field, { target: { value: "12345" } });
    expect(screen.getByText("Enter a Nigerian mobile number, like 0801 234 5678.")).toBeInTheDocument();
    expect(screen.getByText("Add your WhatsApp number, or tick I don't use WhatsApp.")).toBeInTheDocument();
    expect(button("Start my plan")).toBeDisabled();
  });

  it("I don't use WhatsApp: the count comes by email, and no number is sent", async () => {
    tracked();
    api.commit.mockResolvedValue(setupResult({ state: "tracking", tracking: { firstEvening: "2026-12-07", secondEvening: "2026-12-08", hour: 19, channel: "email" } }));
    show();
    await stepOne("When it runs out");
    answerAll(["How many diaper changes a day?"]);
    fireEvent.click(button("Proceed"));
    await screen.findByRole("region", { name: "Your 2-day count" });
    fireEvent.click(screen.getByRole("checkbox", { name: "I don't use WhatsApp" }));
    expect(screen.queryByLabelText("WhatsApp for your count")).toBeNull();
    expect(screen.getByText(/at 7pm, (tonight and tomorrow|tomorrow and the day after)\./)).toBeInTheDocument();
    fireEvent.click(button("Start my plan"));
    await screen.findByText("Your plan is set up");
    expect(api.commit.mock.calls[0][1]).toMatchObject({ noWhatsapp: true });
    expect(api.commit.mock.calls[0][1].whatsappNumber).toBeUndefined();
    expect(screen.getByText("Tomorrow, 7pm")).toBeInTheDocument();
    expect(screen.getAllByText("Count link by email")).toHaveLength(1);
  });

  it("a refused Start says why and keeps her on the step", async () => {
    tracked();
    api.commit.mockRejectedValue(new PlanApiError("bad", 400, "PLAN_WHATSAPP_INVALID"));
    show();
    await stepOne("When it runs out");
    answerAll(["How many diaper changes a day?"]);
    fireEvent.click(button("Proceed"));
    await screen.findByRole("region", { name: "Your 2-day count" });
    fireEvent.click(button("Start my plan"));
    expect(await screen.findByText("Please check your WhatsApp number.")).toBeInTheDocument();
    expect(screen.queryByText("Your plan is set up")).toBeNull();
  });
});

describe("other ways in", () => {
  it("restart after Setup not finished: her type, day and answers are kept, and she starts on step 2 (AC 13)", async () => {
    api.setup.mockResolvedValue(
      setupView({
        mode: "restart",
        plan: { id: "plan-1", state: "setup_cancelled", buyerType: "monthly", monthlyDay: 28, noWhatsapp: false },
        savedFigures: [
          { figure: "wipes_per_change", variantId: MULTI.variantId, subscriptionId: null, mode: "answer", value: 3, source: "answered", status: "complete", day1: null, day2: null, rule: null },
          { figure: "changes_per_day", variantId: null, subscriptionId: null, mode: "track", value: null, source: null, status: "missing", day1: null, day2: null, rule: null },
        ],
      }),
    );
    show();
    expect(await screen.findByRole("heading", { name: "What we need to know" })).toBeInTheDocument();
    expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
    const wipes = screen.getByRole("region", { name: "Kisskids Baby Wipes" });
    expect(within(wipes).getByRole("textbox", { name: "How many wipes per change?" })).toHaveValue("3");
    const diapers = screen.getByRole("region", { name: "Kisskids Diapers" });
    expect(within(diapers).getByRole("radio", { name: "Answer now" })).toHaveAttribute("aria-checked", "false");
    fireEvent.click(within(diapers).getByRole("radio", { name: "Answer now" }));
    fireEvent.click(button("Proceed"));
    await screen.findByRole("region", { name: "Top-up" });
    expect(lastPreview()).toMatchObject({ buyerType: "monthly", monthlyDay: 28 });
  });

  it("adding to a live plan skips step 1 and saves through add-items", async () => {
    api.setup.mockResolvedValue(setupView({ mode: "add", items: [WIPES_ITEM], plan: { id: "plan-1", state: "active", buyerType: "monthly", monthlyDay: 26, noWhatsapp: false } }));
    api.previewAddItems.mockResolvedValue(monthlyPreview({ topUp: null }));
    api.addItems.mockResolvedValue(setupResult());
    show();
    expect(await screen.findByRole("heading", { name: "What we need to know" })).toBeInTheDocument();
    expect(screen.getByText("Step 1 of 2")).toBeInTheDocument();
    answerAll();
    fireEvent.click(button("Proceed"));
    expect(await screen.findByText("Joins your monthly basket")).toBeInTheDocument();
    expect(api.preview).not.toHaveBeenCalled();
    expect(api.previewAddItems.mock.calls[0][1]).not.toHaveProperty("buyerType");
    fireEvent.click(button("Add to my plan"));
    expect(await screen.findByText("Added to your plan")).toBeInTheDocument();
    expect(api.commit).not.toHaveBeenCalled();
    expect(api.addItems).toHaveBeenCalledWith("tok", expect.objectContaining({ orderNumber: "NST-20417", variantIds: [MULTI.variantId] }));
  });
});
