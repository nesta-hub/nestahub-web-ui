import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PlanApiError, type CheckinResult } from "@/lib/plans";
import { checkinView } from "@/test/planFixtures";
import { PlanCheckinPage } from "./PlanCheckin";

/**
 * The usage check-in answered from its email (R1-5, notes/checkin-contract.md): Still right asks for one tap, Changed
 * opens the form, and opening the page never answers by itself (email scanners open links).
 */

const api = vi.hoisted(() => ({ checkin: { get: vi.fn(), answer: vi.fn() } }));
vi.mock("@/lib/plans", async (original) => ({ ...(await original<typeof import("@/lib/plans")>()), plansApi: api }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ session: null }) }));
vi.mock("@/components/layout", () => ({ Layout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
const token = vi.hoisted(() => ({ clearPlan: vi.fn() }));
vi.mock("@/lib/subscriptionBoxes", async (original) => ({ ...(await original<typeof import("@/lib/subscriptionBoxes")>()), clearPlanToken: token.clearPlan }));

function show(answer?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[answer ? `/subscriptions/checkin/checkin-tok?answer=${answer}` : "/subscriptions/checkin/checkin-tok"]}>
        <PlanCheckinPage token="checkin-tok" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const done = (answeredWith: CheckinResult["answeredWith"], result: Partial<CheckinResult["result"]> = {}): CheckinResult => ({
  status: "answered",
  answeredWith,
  result: { phrase: null, runOutDate: null, trackingFrom: null, ...result },
});

const formulaView = () =>
  checkinView({
    kind: "formula",
    phrase: "Still 6 bottles of 4 scoops a day?",
    current: { changesPerDay: null, bottles: 6, scoops: 4, wipesPerChange: null, wipesPerDay: null },
    productName: "NAN Optipro Stage 1",
  });

/** A plan of wipes alone (fix round 2b): 8 changes a day of 3 wipes (× 1.15) is about 28 wipes a day. */
const wipesView = () =>
  checkinView({
    kind: "wipes",
    phrase: "Still about 28 wipes a day?",
    current: { changesPerDay: 8, bottles: null, scoops: null, wipesPerChange: 3, wipesPerDay: 28 },
    productName: "Kisskids Baby Wipes",
  });

const tabLink = () => screen.getByRole("link", { name: "Go to Subscription" });

beforeEach(() => {
  vi.clearAllMocks();
  api.checkin.get.mockResolvedValue(checkinView());
});

describe("Still right (?answer=still_right)", () => {
  it("shows the question with one tap to confirm; opening the page posts nothing", async () => {
    show("still_right");
    expect(await screen.findByRole("heading", { name: "Still about 8 diapers a day?" })).toBeInTheDocument();
    expect(api.checkin.get).toHaveBeenCalledWith(null, "checkin-tok");
    expect(screen.getByText("Adaeze, a quick question about your plan")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Yes, still right" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "No, it changed" })).toBeInTheDocument();
    expect(api.checkin.answer).not.toHaveBeenCalled();
  });

  it("Yes, still right posts { answer: still_right } and shows the result", async () => {
    api.checkin.answer.mockResolvedValue(done("still_right", { runOutDate: "2026-12-24" }));
    show("still_right");
    fireEvent.click(await screen.findByRole("button", { name: "Yes, still right" }));
    expect(await screen.findByRole("heading", { name: "Thanks, your plan stays as it is" })).toBeInTheDocument();
    expect(api.checkin.answer).toHaveBeenCalledTimes(1);
    expect(api.checkin.answer).toHaveBeenCalledWith(null, { answer: "still_right" });
    expect(screen.getByText(/Your diapers last until about/)).toHaveTextContent("Your diapers last until about Thu 24 Dec.");
    expect(tabLink()).toHaveAttribute("href", "/subscriptions");
  });

  it("No, it changed switches to the form without posting", async () => {
    show("still_right");
    fireEvent.click(await screen.findByRole("button", { name: "No, it changed" }));
    expect(screen.getByRole("textbox", { name: "How many diaper changes a day now?" })).toHaveValue("8");
    expect(api.checkin.answer).not.toHaveBeenCalled();
  });

  it("with no answer in the address, it asks the same one-tap question", async () => {
    show();
    expect(await screen.findByRole("button", { name: "Yes, still right" })).toBeInTheDocument();
    expect(api.checkin.answer).not.toHaveBeenCalled();
  });
});

describe("Changed (?answer=changed)", () => {
  it("diapers: the stepper starts on her current changes a day, keeps to 1–20, and Save posts changesPerDay", async () => {
    api.checkin.answer.mockResolvedValue(done("changed", { phrase: "About 9 diapers a day from now on.", runOutDate: "2026-12-22" }));
    show("changed");
    const field = await screen.findByRole("textbox", { name: "How many diaper changes a day now?" });
    expect(field).toHaveValue("8");
    expect(screen.getByText("A number from 1 to 20.")).toBeInTheDocument();
    expect(api.checkin.answer).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: "25" } });
    expect(screen.getByText("Enter a number from 1 to 20.")).toBeInTheDocument();
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Fewer" }));
    expect(field).toHaveValue("20");
    fireEvent.change(field, { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(field).toHaveValue("9");

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("heading", { name: "About 9 diapers a day from now on." })).toBeInTheDocument();
    expect(api.checkin.answer).toHaveBeenCalledWith(null, { answer: "changed", changesPerDay: 9 });
    expect(screen.getByText(/last until about/)).toHaveTextContent("Your diapers last until about Tue 22 Dec.");
    expect(tabLink()).toBeInTheDocument();
  });

  it("formula: bottles then scoops, each starting on current and kept to 1–10; Save posts both", async () => {
    api.checkin.get.mockResolvedValue(formulaView());
    api.checkin.answer.mockResolvedValue(done("changed", { phrase: "About 5 bottles of 3 scoops a day from now on." }));
    show("changed");
    expect(await screen.findByRole("heading", { name: "Still 6 bottles of 4 scoops a day?" })).toBeInTheDocument();
    const bottles = screen.getByRole("textbox", { name: "How many bottles of formula a day now?" });
    const scoops = screen.getByRole("textbox", { name: "How many scoops in each bottle?" });
    // Bottles come first.
    expect(bottles.compareDocumentPosition(scoops) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bottles).toHaveValue("6");
    expect(scoops).toHaveValue("4");

    fireEvent.change(scoops, { target: { value: "11" } });
    expect(screen.getByText("Enter a number from 1 to 10.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(scoops, { target: { value: "3" } });
    fireEvent.change(bottles, { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("heading", { name: "About 5 bottles of 3 scoops a day from now on." })).toBeInTheDocument();
    expect(api.checkin.answer).toHaveBeenCalledWith(null, { answer: "changed", bottles: 5, scoops: 3 });
  });

  it("diapers and formula show no wipes per change", async () => {
    show("changed");
    expect(await screen.findByRole("textbox", { name: "How many diaper changes a day now?" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "How many wipes per change?" })).toBeNull();
  });

  it("diapers: Save posts changesPerDay alone, with no wipesPerChange", async () => {
    api.checkin.answer.mockResolvedValue(done("changed", { phrase: "About 8 diapers a day from now on." }));
    show("changed");
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    expect(await screen.findByRole("heading", { name: "About 8 diapers a day from now on." })).toBeInTheDocument();
    expect(api.checkin.answer).toHaveBeenCalledWith(null, { answer: "changed", changesPerDay: 8 });
  });

  it("Not sure? Track for 2 days posts { answer: track } and says when the count starts", async () => {
    api.checkin.answer.mockResolvedValue(done("track", { trackingFrom: "2026-12-07" }));
    show("changed");
    fireEvent.click(await screen.findByRole("button", { name: "Not sure? Track for 2 days" }));
    expect(await screen.findByRole("heading", { name: "Thanks, we'll count for 2 days" })).toBeInTheDocument();
    expect(api.checkin.answer).toHaveBeenCalledWith(null, { answer: "track" });
    expect(screen.getByText("We'll ask you on the evening of Mon 7 Dec, and the evening after.")).toBeInTheDocument();
    expect(tabLink()).toBeInTheDocument();
  });

  it("a figure the api refuses as out of range shows its message and stays on the form", async () => {
    api.checkin.answer.mockRejectedValue(new PlanApiError("changesPerDay must be from 1 to 20", 400, "PLAN_FIGURE_OUT_OF_RANGE"));
    show("changed");
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("changesPerDay must be from 1 to 20");
    expect(screen.getByRole("textbox", { name: "How many diaper changes a day now?" })).toBeInTheDocument();
  });
});

describe("wipes alone (fix round 2b)", () => {
  it("Still right: her wipes a day as the question, one tap posts { answer: still_right }, and her wipes' run-out day", async () => {
    api.checkin.get.mockResolvedValue(wipesView());
    api.checkin.answer.mockResolvedValue(done("still_right", { runOutDate: "2026-12-24" }));
    show("still_right");
    expect(await screen.findByRole("heading", { name: "Still about 28 wipes a day?" })).toBeInTheDocument();
    expect(screen.getByText("Kisskids Baby Wipes")).toBeInTheDocument();
    expect(api.checkin.answer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Yes, still right" }));
    expect(await screen.findByRole("heading", { name: "Thanks, your plan stays as it is" })).toBeInTheDocument();
    expect(api.checkin.answer).toHaveBeenCalledWith(null, { answer: "still_right" });
    expect(screen.getByText(/last until about/)).toHaveTextContent("Your wipes last until about Thu 24 Dec.");
  });

  it("Changed: changes a day then wipes per change, each starting on current; Save posts both and shows the result", async () => {
    api.checkin.get.mockResolvedValue(wipesView());
    api.checkin.answer.mockResolvedValue(done("changed", { phrase: "About 58 wipes a day from now on.", runOutDate: "2026-12-20" }));
    show("changed");
    const changes = await screen.findByRole("textbox", { name: "How many diaper changes a day now?" });
    const wipes = screen.getByRole("textbox", { name: "How many wipes per change?" });
    // Changes a day come first, as WhatsApp asks them.
    expect(changes.compareDocumentPosition(wipes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(changes).toHaveValue("8");
    expect(wipes).toHaveValue("3");
    expect(screen.getByText("A number from 1 to 20.")).toBeInTheDocument();
    expect(screen.getByText("A number from 1 to 10.")).toBeInTheDocument();

    fireEvent.change(changes, { target: { value: "10" } });
    fireEvent.change(wipes, { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("heading", { name: "About 58 wipes a day from now on." })).toBeInTheDocument();
    expect(api.checkin.answer).toHaveBeenCalledTimes(1);
    expect(api.checkin.answer).toHaveBeenCalledWith(null, { answer: "changed", changesPerDay: 10, wipesPerChange: 5 });
    expect(screen.getByText(/last until about/)).toHaveTextContent("Your wipes last until about Sun 20 Dec.");
    expect(tabLink()).toHaveAttribute("href", "/subscriptions");
  });

  it.each([
    ["wipes per change above 10", "How many wipes per change?", "11", "Enter a number from 1 to 10."],
    ["wipes per change of 0", "How many wipes per change?", "0", "Enter a number from 1 to 10."],
    ["changes a day above 20", "How many diaper changes a day now?", "21", "Enter a number from 1 to 20."],
  ] as const)("Changed: %s is out of range and Save stays off", async (_name, label, value, message) => {
    api.checkin.get.mockResolvedValue(wipesView());
    show("changed");
    const field = await screen.findByRole("textbox", { name: label });
    fireEvent.change(field, { target: { value } });
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(api.checkin.answer).not.toHaveBeenCalled();
  });

  it("Changed: the wipes stepper keeps to its range from the view", async () => {
    api.checkin.get.mockResolvedValue(checkinView({ ...wipesView(), current: { ...wipesView().current, wipesPerChange: 10 } }));
    show("changed");
    const wipes = await screen.findByRole("textbox", { name: "How many wipes per change?" });
    const more = screen.getAllByRole("button", { name: "More" });
    fireEvent.click(more[1]);
    expect(wipes).toHaveValue("10");
    fireEvent.change(wipes, { target: { value: "1" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Fewer" })[1]);
    expect(wipes).toHaveValue("1");
  });

  it("Changed with no wipes figure on file: the field starts empty and Save waits for it", async () => {
    api.checkin.get.mockResolvedValue(checkinView({ ...wipesView(), current: { ...wipesView().current, wipesPerChange: null } }));
    show("changed");
    const wipes = await screen.findByRole("textbox", { name: "How many wipes per change?" });
    expect(wipes).toHaveValue("");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.click(screen.getAllByRole("button", { name: "More" })[1]);
    expect(wipes).toHaveValue("1");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("Not sure? Track for 2 days posts { answer: track }", async () => {
    api.checkin.get.mockResolvedValue(wipesView());
    api.checkin.answer.mockResolvedValue(done("track", { trackingFrom: "2026-12-07" }));
    show("changed");
    fireEvent.click(await screen.findByRole("button", { name: "Not sure? Track for 2 days" }));
    expect(await screen.findByRole("heading", { name: "Thanks, we'll count for 2 days" })).toBeInTheDocument();
    expect(api.checkin.answer).toHaveBeenCalledWith(null, { answer: "track" });
  });
});

describe("answered, closed and invalid links", () => {
  it("already answered: a plain message with the Subscription tab, and no buttons to answer", async () => {
    api.checkin.get.mockResolvedValue(checkinView({ status: "answered", answeredWith: "changed" }));
    show("still_right");
    expect(await screen.findByRole("heading", { name: "You've already answered this" })).toBeInTheDocument();
    expect(screen.getByText(/You told us it changed/)).toBeInTheDocument();
    expect(tabLink()).toHaveAttribute("href", "/subscriptions");
    expect(screen.queryByRole("button", { name: "Yes, still right" })).toBeNull();
  });

  it("closed: a plain message with the Subscription tab", async () => {
    api.checkin.get.mockResolvedValue(checkinView({ status: "closed" }));
    show("changed");
    expect(await screen.findByRole("heading", { name: "This question has closed" })).toBeInTheDocument();
    expect(tabLink()).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("an unknown or expired link: a plain message, and the Subscription tab without the dead token", async () => {
    api.checkin.get.mockRejectedValue(new PlanApiError("Link invalid", 401, "PLAN_LINK_INVALID"));
    show("still_right");
    expect(await screen.findByRole("heading", { name: "This link has expired" })).toBeInTheDocument();
    fireEvent.click(tabLink());
    expect(token.clearPlan).toHaveBeenCalled();
  });

  it("a link that expired since the page opened (401 on the answer): the expired message, never the form again", async () => {
    api.checkin.answer.mockRejectedValue(new PlanApiError("Link invalid", 401, "PLAN_LINK_INVALID"));
    show("still_right");
    fireEvent.click(await screen.findByRole("button", { name: "Yes, still right" }));
    expect(await screen.findByRole("heading", { name: "This link has expired" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Yes, still right" })).toBeNull();
    expect(api.checkin.answer).toHaveBeenCalledTimes(1);
  });

  it("answered elsewhere since the page opened (409 PLAN_CHECKIN_ANSWERED): the answered message", async () => {
    api.checkin.answer.mockRejectedValue(new PlanApiError("Already answered", 409, "PLAN_CHECKIN_ANSWERED", { code: "PLAN_CHECKIN_ANSWERED", answeredWith: "still_right" }));
    show("still_right");
    fireEvent.click(await screen.findByRole("button", { name: "Yes, still right" }));
    expect(await screen.findByRole("heading", { name: "You've already answered this" })).toBeInTheDocument();
    expect(screen.getByText(/You told us it's still right/)).toBeInTheDocument();
  });

  it("closed since the page opened (409 PLAN_CHECKIN_CLOSED): the closed message", async () => {
    api.checkin.answer.mockRejectedValue(new PlanApiError("Closed", 409, "PLAN_CHECKIN_CLOSED"));
    show("changed");
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    expect(await screen.findByRole("heading", { name: "This question has closed" })).toBeInTheDocument();
  });
});
