import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BOX_CODES, BoxApiError, clearBoxToken, setBoxToken, subscriptionBoxesApi } from "./subscriptionBoxes";

const fetchMock = vi.fn();
const answer = (status: number, body: unknown) => fetchMock.mockResolvedValue({ ok: status < 400, status, text: async () => JSON.stringify(body), json: async () => body });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  clearBoxToken();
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

  it("leaves the version out when there is none to send", async () => {
    answer(200, { version: 5 });
    await subscriptionBoxesApi.setExtras("tok", "b1", [{ variantId: "v1", quantity: 2 }]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ items: [{ variantId: "v1", quantity: 2 }] });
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
