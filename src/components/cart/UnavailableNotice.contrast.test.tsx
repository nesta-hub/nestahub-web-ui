import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import resolveConfig from "tailwindcss/resolveConfig";
import tailwindConfig from "../../../tailwind.config";
import css from "../../index.css?raw";
import { contrast, rootVariables, toRgb, type Rgb } from "@/test/colors";
import type { NoticeLine } from "@/lib/cartCheck";
import { CheckoutUnavailableNote, StillUnavailable, UnavailableNotice } from "./UnavailableNotice";

/**
 * NH-17 fix round 1, D1 and D3: the notice's text is readable (WCAG 1.4.3, at least 4.5:1), measured on the real
 * tokens from the Tailwind config and index.css, and the components use exactly those classes.
 */

const colors = resolveConfig(tailwindConfig).theme.colors as unknown as Record<string, string | Record<string, string>>;
const vars = rootVariables(css);
/** A Tailwind colour by its class name: "background", "destructive", "muted-foreground", "shop-brown", "red-700". */
const token = (name: string): Rgb => {
  const dash = name.indexOf("-");
  const value = dash < 0 ? colors[name] : (colors[name.slice(0, dash)] as Record<string, string>)[name.slice(dash + 1)];
  const resolved = typeof value === "string" ? value : value?.DEFAULT;
  if (!resolved) throw new Error(`no colour ${name}`);
  return toRgb(resolved, vars);
};
/** `fg` at `alpha` over `bg`, as `bg-destructive/10` paints. */
const over = (fg: Rgb, bg: Rgb, alpha: number): Rgb => fg.map((c, i) => Math.round(c * alpha + bg[i] * (1 - alpha))) as Rgb;

const page = token("background");
const card = token("card");

describe("measured contrast", () => {
  it.each([
    ["page", page],
    ["card", card],
  ])("the 'Currently unavailable' tag (red-700 on destructive/10) on the %s", (_, base) => {
    expect(contrast(token("red-700"), over(token("destructive"), base, 0.1))).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ["page", page],
    ["card", card],
  ])("the 'Remove both' and 'Review items' links (shop-brown on destructive/5) on the %s", (_, base) => {
    expect(contrast(token("shop-brown"), over(token("destructive"), base, 0.05))).toBeGreaterThanOrEqual(4.5);
  });

  it("the notice description (shop-muted on the Dialog and Drawer background)", () => {
    expect(contrast(token("shop-muted"), page)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ["page", page],
    ["card", card],
  ])("N2: marked lines, the notice's list sub-line and the total's note (shop-muted) on the %s", (_, base) => {
    expect(contrast(token("shop-muted"), base)).toBeGreaterThanOrEqual(4.5);
  });

  it("the secondary button on hover and press (foreground on secondary)", () => {
    expect(contrast(token("foreground"), token("secondary"))).toBeGreaterThanOrEqual(4.5);
  });

  it("and what they replace did fail, so the fix is needed", () => {
    expect(contrast(token("destructive"), over(token("destructive"), page, 0.1))).toBeLessThan(4.5);
    expect(contrast(token("primary"), over(token("destructive"), page, 0.05))).toBeLessThan(4.5);
    expect(contrast(token("muted-foreground"), page)).toBeLessThan(4.5);
    expect(contrast(token("accent-foreground"), token("secondary"))).toBeLessThan(4.5);
    // N2: muted text on the page, and the desktop cart summary's muted/70.
    expect(contrast(over(token("muted-foreground"), card, 0.7), card)).toBeLessThan(4.5);
  });
});

describe("the components use those colours", () => {
  const oil: NoticeLine = { variantId: "v-oil", brand: "Kings", productName: "Vegetable Oil", variantLabel: "3L", quantity: 1 };

  it("the notice description and the secondary button", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
    render(<UnavailableNotice open context="cart" unavailable={[oil]} all={false} onRemove={() => {}} onDismiss={() => {}} />);

    expect(screen.getByText(/currently unavailable, so it can't be ordered right now/)).toHaveClass("text-shop-muted");
    expect(screen.getByText("3L · Qty 1")).toHaveClass("text-shop-muted");
    const stay = screen.getByRole("button", { name: "Stay on cart" });
    expect(stay).toHaveClass("hover:text-foreground", "active:text-foreground", "hover:bg-secondary");
    expect(stay).not.toHaveClass("hover:text-accent-foreground");
  });

  it("the 'Remove both' and 'Review items' links", () => {
    render(
      <>
        <StillUnavailable count={2} onRemove={() => {}} />
        <CheckoutUnavailableNote count={2} onReview={() => {}} />
      </>,
    );

    expect(screen.getByRole("button", { name: "Remove both" })).toHaveClass("text-shop-brown");
    expect(screen.getByRole("button", { name: "Review items" })).toHaveClass("text-shop-brown");
  });
});
