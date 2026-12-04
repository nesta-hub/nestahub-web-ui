import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import resolveConfig from "tailwindcss/resolveConfig";
import tailwindConfig from "../../../tailwind.config";
import css from "../../index.css?raw";
import { contrast, rootVariables, toRgb } from "@/test/colors";
import { Button, buttonVariants } from "./button";
import buttonSource from "./button.tsx?raw";

const colors = resolveConfig(tailwindConfig).theme.colors as unknown as Record<string, Record<string, string>>;
const vars = rootVariables(css);
const label = toRgb("hsl(var(--primary-foreground))", vars);

// The shop variant as it was before NH-2; it must not change (criterion 4).
const SHOP = "bg-[hsl(25,20%,42%)] text-primary-foreground hover:bg-[hsl(25,20%,38%)]";
const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
const DISABLED = "disabled:pointer-events-none disabled:opacity-50";

describe("web Button colours (NH-2 item 1)", () => {
  it("uses the CTA colour for the default variant", () => {
    const classes = buttonVariants().split(" ");
    expect(classes).toEqual(expect.arrayContaining(["bg-shop-cta", "text-primary-foreground", "hover:bg-shop-cta-hover"]));
    expect(classes).not.toContain("bg-primary");
    render(<Button>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" })).toHaveClass("bg-shop-cta");
  });

  it("leaves the shop variant unchanged", () => {
    expect(buttonSource).toContain(`shop: "${SHOP}",`);
    expect(buttonVariants({ variant: "shop" })).toContain(SHOP);
  });

  it("meets WCAG AA (4.5:1) for the default label at rest, on hover and on focus", () => {
    // Focus adds a ring around the button; the background stays the rest colour.
    expect(contrast(label, toRgb(colors.shop.cta, vars))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(label, toRgb(colors.shop["cta-hover"], vars))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["default", "shop"] as const)("keeps the focus ring and disabled styles on the %s variant", (variant) => {
    const classes = buttonVariants({ variant });
    expect(classes).toContain(FOCUS_RING);
    expect(classes).toContain(DISABLED);
  });

  it("does not respond to clicks when disabled", () => {
    let clicks = 0;
    render(
      <Button disabled onClick={() => clicks++}>
        Save
      </Button>,
    );
    screen.getByRole("button", { name: "Save" }).click();
    expect(clicks).toBe(0);
  });
});

const sources = import.meta.glob("/src/**/*.tsx", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("no Button repeats the old primary colour (NH-2 criterion 3)", () => {
  it("looks at the shop's code", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(100);
  });

  it("has no <Button> whose className sets bg-primary, which would override the variant", () => {
    const offenders = Object.entries(sources)
      .filter(([path]) => !/\.test\.tsx$/.test(path))
      .flatMap(([path, source]) =>
        (source.match(/<Button\b(?:=>|[^>])*>/g) ?? []).filter((tag) => /bg-primary\b/.test(tag)).map(() => path),
      );
    expect(offenders).toEqual([]);
  });
});
