import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box, MyBoxes } from "@/lib/subscriptionBoxes";
import { CONFIRM_POLL_LIMIT_MS, CONFIRM_POLL_MS, useSubscriptionTab } from "./useSubscriptionTab";

/** NH-55 P0: the tab checks back every 10 seconds while a payment she made is being confirmed, for 10 minutes at most. */

const api = vi.hoisted(() => ({ mine: vi.fn() }));
vi.mock("@/lib/subscriptionBoxes", async (original) => ({ ...(await original<typeof import("@/lib/subscriptionBoxes")>()), subscriptionBoxesApi: api }));
vi.mock("@/hooks/useSubscribeEnabled", () => ({ resetSubscribeEnabled: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ session: { access_token: "tok" }, user: { id: "u1" } }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const box = (order: Box["order"], over: Partial<Box> = {}): Box => ({
  id: "b1", status: "asked", deliveryDate: "2026-11-24", confirmBy: "2026-11-23T15:00:00.000Z", late: false, version: 1, editable: false,
  delivery: { type: "community", zoneName: "Gbagada", address: "12 Soluyi Road", lat: 6.55, lng: 3.38, pickupStationId: null, pickupStationName: null },
  needsDelivery: false, items: [], subtotalKobo: 0, deliveryFeeKobo: 0, totalKobo: 0, order, canPay: false, canUndoSkip: false, openDays: [], ...over,
});
const tab = (boxes: Box[]): MyBoxes => ({ boxes, items: [], defaultDelivery: null });
const confirming = tab([box({ orderNumber: "NSTA1", status: "payment_made" })]);
const paid = tab([box({ orderNumber: "NSTA1", status: "processing" }, { status: "paid" })]);

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useSubscriptionTab(), { wrapper });
}
/** Let this much time pass, and everything it sets off settle. */
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  api.mine.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("checking back while a payment is being confirmed", () => {
  it("checks every 10 seconds", async () => {
    api.mine.mockResolvedValue(confirming);
    const { result } = mount();
    await wait(0);
    expect(api.mine).toHaveBeenCalledTimes(1);
    await wait(CONFIRM_POLL_MS);
    expect(api.mine).toHaveBeenCalledTimes(2);
    await wait(CONFIRM_POLL_MS);
    expect(api.mine).toHaveBeenCalledTimes(3);
    expect(result.current.confirmPollStopped).toBe(false);
  });

  it("stops after 10 minutes, and says so, so a tab left open does not ask forever", async () => {
    api.mine.mockResolvedValue(confirming);
    const { result } = mount();
    await wait(0);
    await wait(CONFIRM_POLL_LIMIT_MS);
    const atTheLimit = api.mine.mock.calls.length;
    expect(atTheLimit).toBeGreaterThanOrEqual(CONFIRM_POLL_LIMIT_MS / CONFIRM_POLL_MS);
    expect(atTheLimit).toBeLessThanOrEqual(CONFIRM_POLL_LIMIT_MS / CONFIRM_POLL_MS + 1);
    expect(result.current.confirmPollStopped).toBe(true);

    await wait(60 * 60_000); // another hour
    expect(api.mine).toHaveBeenCalledTimes(atTheLimit);
    expect(result.current.confirmPollStopped).toBe(true);
  });

  it("stops as soon as the payment is confirmed, without saying it gave up", async () => {
    api.mine.mockResolvedValueOnce(confirming).mockResolvedValue(paid);
    const { result } = mount();
    await wait(0);
    await wait(CONFIRM_POLL_MS);
    expect(api.mine).toHaveBeenCalledTimes(2);
    await wait(5 * CONFIRM_POLL_MS);
    expect(api.mine).toHaveBeenCalledTimes(2);
    expect(result.current.confirmPollStopped).toBe(false);
  });

  it("does not check back at all when nothing is being confirmed", async () => {
    api.mine.mockResolvedValue(tab([box(null, { status: "scheduled", editable: true, canPay: true })]));
    mount();
    await wait(0);
    await wait(5 * CONFIRM_POLL_MS);
    expect(api.mine).toHaveBeenCalledTimes(1);
  });
});
