import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getBoxToken, getPlanToken, setBoxToken, setPlanToken } from "@/lib/subscriptionBoxes";
import { AuthProvider, useAuth } from "./AuthContext";

/**
 * NH-55 P0: a reminder link's token (kept for the visit) must not outlive a change of who is signed in. Kept, it is
 * sent with the next person's sign-in, the server says the two do not match, and her tab shows a 403 until the
 * browser tab is closed.
 */

type Listener = (event: string, session: unknown) => void;
const supa = vi.hoisted(() => ({
  session: null as unknown,
  listeners: [] as Array<(event: string, session: unknown) => void>,
  signInWithOAuth: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: supa.session } }),
      onAuthStateChange: (listener: Listener) => {
        supa.listeners.push(listener);
        return { data: { subscription: { unsubscribe: () => undefined } } };
      },
      signInWithOAuth: (...args: unknown[]) => supa.signInWithOAuth(...args),
      signOut: () => supa.signOut(),
    },
  },
}));
vi.mock("@/lib/api", () => ({
  api: {},
  getWalletSummary: () => Promise.resolve({ balance: 0 }),
  attributeReferral: () => Promise.resolve(),
  getAllClaimTokens: () => ({}),
  claimGuestOrder: () => Promise.resolve(),
}));

const sessionFor = (id: string) => ({ access_token: `tok-${id}`, user: { id } });
/** Supabase telling the app something changed; the sign-in it may start settles before the test goes on. */
const emit = (event: string, session: unknown) =>
  act(async () => {
    supa.listeners.forEach((l) => l(event, session));
    await new Promise((r) => setTimeout(r, 0));
  });

const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>;

/** The provider, once it knows who is signed in (nobody, or `as`). */
async function mount(as: string | null) {
  supa.session = as ? sessionFor(as) : null;
  const view = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  // Supabase tells a new listener who is signed in as it starts.
  await emit("INITIAL_SESSION", supa.session);
  return view;
}

beforeEach(() => {
  sessionStorage.clear();
  supa.listeners = [];
  supa.signInWithOAuth.mockReset().mockResolvedValue({ error: null });
  supa.signOut.mockReset().mockResolvedValue({ error: null });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: "u", supabaseId: "s", email: "a@b.c", createdAt: "2026-01-01" }) }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a reminder link's token and signing in or out", () => {
  it("is dropped when she starts signing in with Google, before the page leaves for Google", async () => {
    const { result } = await mount(null);
    setBoxToken("link-for-ama");
    supa.signInWithOAuth.mockImplementation(async () => {
      expect(getBoxToken()).toBeNull();
      return { error: null };
    });
    await act(() => result.current.signInWithGoogle());
    expect(supa.signInWithOAuth).toHaveBeenCalled();
    expect(getBoxToken()).toBeNull();
  });

  it("is dropped when she starts signing in with Facebook", async () => {
    const { result } = await mount(null);
    setBoxToken("link-for-ama");
    await act(() => result.current.signInWithFacebook());
    expect(getBoxToken()).toBeNull();
  });

  it("is dropped when she signs out", async () => {
    const { result } = await mount("ama");
    setBoxToken("link-for-ama");
    await act(() => result.current.signOut());
    expect(supa.signOut).toHaveBeenCalled();
    expect(getBoxToken()).toBeNull();
  });

  it("is dropped when the session ends some other way (signed out in another tab, or it expired)", async () => {
    await mount("ama");
    setBoxToken("link-for-ama");
    await emit("SIGNED_OUT", null);
    expect(getBoxToken()).toBeNull();
  });

  it("is dropped when someone signs in while the link page is open (here or in another tab)", async () => {
    await mount(null);
    setBoxToken("link-for-ama");
    await emit("SIGNED_IN", sessionFor("bola"));
    expect(getBoxToken()).toBeNull();
  });

  it("is dropped when a different person signs in over the one this tab knew", async () => {
    await mount("ama");
    setBoxToken("link-for-ama");
    await emit("SIGNED_IN", sessionFor("bola"));
    expect(getBoxToken()).toBeNull();
  });

  it("is kept when the same person's session is only confirmed again (the tab regains focus, a token refresh)", async () => {
    await mount("ama");
    setBoxToken("link-for-ama");
    await emit("SIGNED_IN", sessionFor("ama"));
    await emit("TOKEN_REFRESHED", sessionFor("ama"));
    expect(getBoxToken()).toBe("link-for-ama");
  });

  it("is kept for someone with no sign-in who simply opens the link", async () => {
    await mount(null);
    setBoxToken("link-for-ama");
    await emit("TOKEN_REFRESHED", null);
    expect(getBoxToken()).toBe("link-for-ama");
  });
});

/** NH-55 P2: a plan link's token (setup, count, turn back on) goes the same way as a box link's. */
describe("a plan link's token and signing in or out", () => {
  it("is dropped with the box link's when she starts signing in, and when she signs out", async () => {
    const { result } = await mount(null);
    setPlanToken("plan-for-ama");
    setBoxToken("link-for-ama");
    await act(() => result.current.signInWithGoogle());
    expect(getPlanToken()).toBeNull();
    expect(getBoxToken()).toBeNull();

    setPlanToken("plan-for-ama");
    await act(() => result.current.signOut());
    expect(getPlanToken()).toBeNull();
  });

  it("is dropped when a different person signs in, and when the session ends elsewhere", async () => {
    await mount("ama");
    setPlanToken("plan-for-ama");
    await emit("SIGNED_IN", sessionFor("bola"));
    expect(getPlanToken()).toBeNull();

    setPlanToken("plan-for-bola");
    await emit("SIGNED_OUT", null);
    expect(getPlanToken()).toBeNull();
  });

  it("is kept when the same person's session is only confirmed again", async () => {
    await mount("ama");
    setPlanToken("plan-for-ama");
    await emit("SIGNED_IN", sessionFor("ama"));
    expect(getPlanToken()).toBe("plan-for-ama");
  });
});
