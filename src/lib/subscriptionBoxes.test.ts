import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BOX_CODES, BoxApiError, clearBoxToken, clearPlanToken, setBoxToken, setPlanToken, subscriptionBoxesApi } from "./subscriptionBoxes";

const fetchMock = vi.fn();
const answer = (status: number, body: unknown) => fetchMock.mockResolvedValue({ ok: status < 400, status, text: async () => JSON.stringify(body), json: async () => body });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  clearBoxToken();
  clearPlanToken();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("setExtras (NH-55 P0: the box version)", () => {
  it("sends the version of the box she saw alongside the items", async () => {
    answer(200, { version: 5 });
    await subscriptionBoxesApi.setExtras("tok", "b1", [{ variantId: "v1", quantity: 2 }], 4);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/subscription-boxes\/b1\/extras$/);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ items: [{ variantId: "v1", quantity: 2 }], expectedVersion: 4 });
  });

  it("always needs the version: the api refuses extras without one (checked by tsc -b)", () => {
    // @ts-expect-error expectedVersion is required, so no call can leave it out and get last-write-wins.
    const withoutVersion = () => subscriptionBoxesApi.setExtras("tok", "b1", [{ variantId: "v1", quantity: 2 }]);
    expect(withoutVersion).toBeTypeOf("function");
  });

  it("turns the server's 'this box changed' into an error the sheet can recognise", async () => {
    setBoxToken("link-1");
    answer(409, { code: "BOX_CHANGED", message: "This box changed. Please check it again." });
    const error = await subscriptionBoxesApi.setExtras(null, "b1", [{ variantId: "v1", quantity: 2 }], 4).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BoxApiError);
    expect(error).toMatchObject({ status: 409, code: BOX_CODES.boxChanged });
    expect(fetchMock.mock.calls[0][1].headers["x-box-token"]).toBe("link-1");
  });
});

describe("a plan link's token on the tab's routes (NH-55 plans contract §2.2)", () => {
  const BOX = "6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f";
  const sent = (call = 0) => fetchMock.mock.calls[call][1].headers["x-plan-token"];

  it("goes with the switch, the tab read, and viewing and paying one box (a turn-back-on link's own box)", async () => {
    setPlanToken("plan-tok");
    answer(200, { enabled: true, plans: true });
    await subscriptionBoxesApi.config(null);
    answer(200, { boxes: [], items: [], defaultDelivery: null });
    await subscriptionBoxesApi.mine(null);
    answer(200, { id: BOX, totalKobo: 4_910_000 });
    const box = await subscriptionBoxesApi.one(null, BOX);
    answer(200, { orderNumber: "NST-8", totalKobo: 4_910_000, claimToken: "claim" });
    await subscriptionBoxesApi.pay(null, BOX, 4_910_000);
    expect([sent(0), sent(1), sent(2), sent(3)]).toEqual(["plan-tok", "plan-tok", "plan-tok", "plan-tok"]);
    expect(fetchMock.mock.calls[2][0]).toMatch(new RegExp(`/subscription-boxes/${BOX}$`));
    expect(fetchMock.mock.calls[2][1].method).toBe("GET");
    expect(box).toMatchObject({ id: BOX, totalKobo: 4_910_000 });
    expect(fetchMock.mock.calls[3][0]).toMatch(new RegExp(`/subscription-boxes/${BOX}/pay$`));
    expect(JSON.parse(fetchMock.mock.calls[3][1].body)).toEqual({ expectedTotalKobo: 4_910_000 });
  });

  it("is not sent anywhere else, where the api does not take it", async () => {
    setPlanToken("plan-tok");
    answer(200, { ok: true });
    await subscriptionBoxesApi.skip("tok", BOX);
    await subscriptionBoxesApi.deliveryOptions("tok", BOX, 6.5, 3.4);
    await subscriptionBoxesApi.pause("tok", BOX, "enough_for_now");
    expect([sent(0), sent(1), sent(2)]).toEqual([undefined, undefined, undefined]);
  });
});
