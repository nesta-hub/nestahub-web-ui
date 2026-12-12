import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Subscriptions from "./Subscriptions";
import SubscriptionLink from "./SubscriptionLink";

const auth = vi.hoisted(() => ({ value: { user: { id: "u1" } as unknown, loading: false } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.value }));

const status = vi.hoisted(() => ({ value: "off" as "loading" | "on" | "off", plans: "off" as "loading" | "on" | "off" }));
vi.mock("@/hooks/useSubscribeEnabled", () => ({ useSubscribeStatus: () => status.value, useSubscribeEnabled: () => status.value === "on", usePlansStatus: () => status.plans }));

const token = vi.hoisted(() => ({ set: vi.fn(), clear: vi.fn(), setPlan: vi.fn(), clearPlan: vi.fn() }));
vi.mock("@/lib/subscriptionBoxes", async (original) => ({
  ...(await original<typeof import("@/lib/subscriptionBoxes")>()),
  setBoxToken: token.set,
  clearBoxToken: token.clear,
  setPlanToken: token.setPlan,
  clearPlanToken: token.clearPlan,
}));

// The two experiences, and everything around them, are stood in for: this checks which one is chosen.
vi.mock("@/components/layout", () => ({ Layout: ({ children, showNav = true }: { children: React.ReactNode; showNav?: boolean }) => <div data-nav={String(showNav)}>{children}</div> }));
vi.mock("@/components/account/SubscriptionsView", () => ({ SubscriptionsView: () => <p>the old subscriptions page (phone)</p> }));
vi.mock("@/components/account/DesktopSubscriptionsView", () => ({ DesktopSubscriptionsView: () => <p>the old subscriptions page (desktop)</p> }));
vi.mock("@/components/subscription-tab/SubscriptionTab", () => ({ SubscriptionTab: ({ linkAction }: { linkAction?: string }) => <p>the new Subscription tab {linkAction ?? "signed-in"}</p> }));
vi.mock("@/components/auth/SignInForm", () => ({ SignInForm: ({ title }: { title: string }) => <p>sign in: {title}</p> }));
vi.mock("./PlanSetup", () => ({ PlanSetupPage: ({ token: t }: { token?: string }) => <p>the plan setup with {t}</p> }));
vi.mock("./PlanCount", () => ({ PlanCountPage: ({ token: t }: { token: string }) => <p>the web count with {t}</p> }));
vi.mock("./PlanCheckin", () => ({ PlanCheckinPage: ({ token: t }: { token: string }) => <p>the check-in answer page with {t}</p> }));

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/subscriptions" element={<Subscriptions />} />
        <Route path="/subscriptions/:action/:token" element={<SubscriptionLink />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  auth.value = { user: { id: "u1" }, loading: false };
  status.value = "off";
  status.plans = "off";
});

describe("/subscriptions", () => {
  it("is the old page while the switch is off", () => {
    at("/subscriptions");
    expect(screen.getByText(/the old subscriptions page/)).toBeInTheDocument();
    expect(screen.queryByText(/the new Subscription tab/)).toBeNull();
  });

  it("is the new tab, with the nav, while it is on", () => {
    status.value = "on";
    const { container } = at("/subscriptions");
    expect(screen.getByText("the new Subscription tab signed-in")).toBeInTheDocument();
    expect(container.querySelector("[data-nav]")).toHaveAttribute("data-nav", "true");
  });

  it("shows neither while it is still finding out, so nothing flashes", () => {
    status.value = "loading";
    at("/subscriptions");
    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(screen.queryByText(/old subscriptions page/)).toBeNull();
    expect(screen.queryByText(/new Subscription tab/)).toBeNull();
  });

  it("shows neither while sign-in is loading", () => {
    auth.value = { user: null, loading: true };
    status.value = "on";
    at("/subscriptions");
    expect(screen.getByText("Loading...")).toBeInTheDocument();
  });

  it("the old page asks a signed-out visitor to sign in", () => {
    auth.value = { user: null, loading: false };
    at("/subscriptions");
    expect(screen.getByText("sign in: Sign in to manage subscriptions")).toBeInTheDocument();
  });

  it("the new tab shows a signed-out visitor the advert and one Log in button, with the nav, and no sign-in form yet", () => {
    auth.value = { user: null, loading: false };
    status.value = "on";
    const { container } = at("/subscriptions");
    expect(screen.getByRole("region", { name: "What Subscribe does" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Subscriptions" })).toBeInTheDocument();
    expect(screen.queryByText(/^sign in:/)).toBeNull();
    expect(screen.queryByText(/the new Subscription tab/)).toBeNull();
    expect(container.querySelector("[data-nav]")).toHaveAttribute("data-nav", "true");
  });

  it("the advert shows what the WhatsApp reminder looks like, as a picture: nothing in it can be tapped", () => {
    auth.value = { user: null, loading: false };
    status.value = "on";
    at("/subscriptions");
    const preview = screen.getByRole("figure", { name: "An example WhatsApp reminder" });
    expect(preview).toHaveTextContent("Hi Ada, your subscribed item: Kisskids Diapers ×2 is due for renewal. We have an order ready for you.");
    expect(preview).toHaveTextContent("Delivery: Saturday");
    expect(preview).toHaveTextContent("Pay by: Friday, 4pm");
    for (const label of ["Pay now", "Make changes", "Skip this time"]) expect(within(preview).getByText(label)).toBeInTheDocument();
    expect(within(preview).queryAllByRole("button")).toHaveLength(0);
  });

  it("the advert has the login button where the three steps go, inside the card, and no steps", () => {
    auth.value = { user: null, loading: false };
    status.value = "on";
    at("/subscriptions");
    const card = screen.getByRole("region", { name: "What Subscribe does" });
    expect(within(card).getByRole("button", { name: "Log in to get started" })).toBeInTheDocument();
    expect(screen.queryByText("You get reminders")).toBeNull();
  });

  it("Log in opens the full sign-in page, and Back returns to the advert", () => {
    auth.value = { user: null, loading: false };
    status.value = "on";
    at("/subscriptions");
    fireEvent.click(screen.getByRole("button", { name: "Log in to get started" }));
    expect(screen.getByText("sign in: Sign in to start subscribing")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "What Subscribe does" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("region", { name: "What Subscribe does" })).toBeInTheDocument();
  });
});

describe("a link from a message: /subscriptions/<action>/<token>", () => {
  it.each(["pay", "edit", "open", "resume"])("%s opens the tab with that action, and keeps the token for the visit", (action) => {
    status.value = "on";
    at(`/subscriptions/${action}/the-token`);
    expect(screen.getByText(`the new Subscription tab ${action}`)).toBeInTheDocument();
    expect(token.set).toHaveBeenCalledWith("the-token");
  });

  it("works with no sign-in at all", () => {
    auth.value = { user: null, loading: false };
    status.value = "on";
    at("/subscriptions/pay/the-token");
    expect(screen.getByText("the new Subscription tab pay")).toBeInTheDocument();
  });

  it("waits while it is finding out, rather than sending her to the old page", () => {
    status.value = "loading";
    at("/subscriptions/pay/the-token");
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByText(/old subscriptions page/)).toBeNull();
  });

  it("goes to the ordinary page when the new experience is off, and forgets the token", () => {
    status.value = "off";
    at("/subscriptions/pay/the-token");
    expect(screen.getByText(/the old subscriptions page/)).toBeInTheDocument();
    expect(token.clear).toHaveBeenCalled();
  });

  it("goes to /subscriptions for an address it does not know", () => {
    status.value = "on";
    at("/subscriptions/dance/the-token");
    expect(screen.queryByText(/the new Subscription tab dance/)).toBeNull();
    expect(screen.getByText("the new Subscription tab signed-in")).toBeInTheDocument();
  });
});

/** Plan links (NH-55, plans contract §2.1): the token is kept as the plan token, never as a box token. */
describe("a plan link: /subscriptions/start|restart|count|turn-on|checkin/<token>", () => {
  it.each([
    ["start", "the plan setup with the-token"],
    ["restart", "the plan setup with the-token"],
    ["count", "the web count with the-token"],
    ["turn-on", "the new Subscription tab turn-on"],
    ["checkin", "the check-in answer page with the-token"],
  ])("%s opens its page, with no sign-in, and keeps the token as the plan token", (action, page) => {
    auth.value = { user: null, loading: false };
    status.value = "on";
    status.plans = "on";
    at(`/subscriptions/${action}/the-token`);
    expect(screen.getByText(page)).toBeInTheDocument();
    expect(token.setPlan).toHaveBeenCalledWith("the-token");
    expect(token.set).not.toHaveBeenCalled();
  });

  it("waits while plans are being found out", () => {
    status.value = "on";
    status.plans = "loading";
    at("/subscriptions/start/the-token");
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByText(/the plan setup/)).toBeNull();
  });

  it("goes to the Subscriptions page while plans are off, and forgets the plan token", () => {
    status.value = "on";
    status.plans = "off";
    at("/subscriptions/count/the-token");
    expect(screen.getByText("the new Subscription tab signed-in")).toBeInTheDocument();
    expect(token.clearPlan).toHaveBeenCalled();
  });

  it.each(["start", "count", "turn-on", "checkin"])("%s drops a box link kept from earlier in the visit, which the api would read first", (action) => {
    status.value = "on";
    status.plans = "on";
    at(`/subscriptions/${action}/the-token`);
    expect(token.setPlan).toHaveBeenCalledWith("the-token");
    expect(token.clear).toHaveBeenCalled();
  });

  it("today's box links are unchanged by plans being on", () => {
    status.value = "on";
    status.plans = "on";
    at("/subscriptions/resume/the-token");
    expect(screen.getByText("the new Subscription tab resume")).toBeInTheDocument();
    expect(token.set).toHaveBeenCalledWith("the-token");
    expect(token.setPlan).not.toHaveBeenCalled();
    // A plan link kept from earlier in the visit is dropped: the box link is the one she opened now.
    expect(token.clearPlan).toHaveBeenCalled();
  });
});
