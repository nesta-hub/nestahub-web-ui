import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { Box, SubscribedItem } from "@/lib/subscriptionBoxes";
import { AddItemButton } from "./AddItemButton";
import { BigButton, MenuRow, TextButton } from "./BottomSheet";
import { ItemRow } from "./ItemRow";
import { NextOrderCard, SkippedCard } from "./NextOrderCard";
import { OrderCarousel } from "./OrderCarousel";

/**
 * NH-55 P0, accessibility on the subscription screens: the main buttons show a focus ring for the keyboard, and the main
 * controls take a tap at least 44px tall. jsdom draws nothing, so these check the classes that do it (Tailwind's h-11 and
 * after:h-11 are 44px; h-12 and h-14 are taller).
 */

const focusRing = ["focus-visible:outline-none", "focus-visible:ring-2", "focus-visible:ring-shop-ink"];
/** At least 44px tall: drawn that tall, or with the invisible 44px layer that takes the tap. */
const tallEnough = (el: HTMLElement) => /(^|\s)(h-11|h-12|h-14|h-\[52px\]|h-\[60px\]|min-h-\[60px\]|after:h-11)(\s|$)/.test(el.className);

const line = (over = {}) => ({
  id: "l1", subscriptionId: "s1", variantId: "v1", productName: "Kisskids Diapers", brand: "Kisskids", variantLabel: "Size 3",
  imageUrl: null, quantity: 2, unitPriceKobo: 450_000, lineTotalKobo: 900_000, dueDate: "2026-11-25", kind: "subscription" as const, ...over,
});
const extra = line({ id: "x1", subscriptionId: null, variantId: "v9", productName: "Nappy cream", variantLabel: null, kind: "one_time" as const });
const box = (over: Partial<Box> = {}): Box => ({
  id: "b1", status: "scheduled", deliveryDate: "2026-11-24", confirmBy: "2026-11-23T15:00:00.000Z", late: false, version: 1, editable: true,
  delivery: { type: "community", zoneName: "Gbagada", address: "12 Soluyi Road", lat: 6.55, lng: 3.38, pickupStationId: null, pickupStationName: null },
  needsDelivery: false, items: [line(), extra], subtotalKobo: 1_830_000, deliveryFeeKobo: 50_000, totalKobo: 1_880_000, order: null, canPay: true, canUndoSkip: true, openDays: [],
  ...over,
});
const item: SubscribedItem = {
  id: "s1", status: "active", variantId: "v1", productId: "p1", productName: "Kisskids Diapers", brand: "Kisskids", slug: "kisskids-diapers",
  variantLabel: "Size 3", imageUrl: null, quantity: 2, unitPriceKobo: 450_000, regularPriceKobo: 500_000, subscriptionPriceKobo: 450_000, recommendedFrequencyWeeks: 4,
  frequency: { kind: "weeks", every: 4 }, frequencyLabel: "Every 4 weeks", nextDue: "2026-11-25", boxId: "b1", problem: null, enrolSource: null,
};
const props = { first: true, busy: false, onPay: vi.fn(), onMakeChanges: vi.fn(), onSkip: vi.fn(), onAddExtras: vi.fn(), onChangeLocation: vi.fn(), onRemoveExtra: vi.fn() };

describe("the order card", () => {
  it("every button has a keyboard focus ring and a target at least 44px tall", () => {
    render(<NextOrderCard box={box()} {...props} />);
    const buttons = within(screen.getByRole("region", { name: "Next order" })).getAllByRole("button");
    // the place, the extra's minus, Pay now, Make changes, Skip, Add extra items
    expect(buttons).toHaveLength(6);
    for (const b of buttons) {
      expect(b).toHaveClass(...focusRing);
      expect(tallEnough(b)).toBe(true);
    }
  });

  it("the extra's minus is 44px square, and still looks as it did (a 20px red circle in the same place)", () => {
    render(<NextOrderCard box={box()} {...props} />);
    const minus = screen.getByRole("button", { name: "Remove Nappy cream (extra)" });
    expect(minus).toHaveClass("h-11", "w-11", "-my-3", "-mr-3");
    expect(minus.firstElementChild).toHaveClass("h-5", "w-5", "bg-[#D14343]");
  });

  it("the place keeps its look, with a 44px tap target over it", () => {
    render(<NextOrderCard box={box()} {...props} />);
    const place = screen.getByRole("button", { name: /12 Soluyi Road/ });
    expect(place).toHaveClass("relative", "after:absolute", "after:h-11", "text-[14px]", "leading-5");
  });

  it("Add a delivery address has a focus ring", () => {
    render(<NextOrderCard box={box({ needsDelivery: true })} {...props} />);
    expect(screen.getByRole("button", { name: "Add a delivery address" })).toHaveClass(...focusRing);
  });

  it("Undo on a skipped order has a focus ring and is 44px tall", () => {
    render(<SkippedCard box={box({ status: "skipped" })} nextOrder={null} busy={false} onUndo={vi.fn()} />);
    const undo = screen.getByRole("button", { name: "Undo" });
    expect(undo).toHaveClass("h-11", ...focusRing);
  });
});

describe("the tab's other controls", () => {
  it("an item row and Subscribe to something else have focus rings", () => {
    render(
      <MemoryRouter>
        <ul>
          <ItemRow item={item} onOpen={vi.fn()} />
        </ul>
        <AddItemButton label="Subscribe to something else" />
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Manage Kisskids Diapers" })).toHaveClass(...focusRing);
    const add = screen.getByRole("link", { name: "Subscribe to something else" });
    expect(add).toHaveClass("h-[52px]", ...focusRing);
  });

  it("the carousel's dots have focus rings and a 44px tap target", () => {
    render(
      <OrderCarousel>
        <div>one</div>
        <div>two</div>
      </OrderCarousel>,
    );
    for (const dot of screen.getAllByRole("button", { name: /Show order/ })) {
      expect(dot).toHaveClass(...focusRing, "after:h-11");
    }
  });

  it("the drawers' big button, text button and menu rows have focus rings and are tall enough", () => {
    render(
      <>
        <BigButton onClick={vi.fn()}>Save</BigButton>
        <BigButton onClick={vi.fn()} tone="danger">
          Stop
        </BigButton>
        <TextButton onClick={vi.fn()}>Never mind</TextButton>
        <MenuRow icon={null} label="Change the day" onClick={vi.fn()} />
      </>,
    );
    for (const name of ["Save", "Stop", "Never mind"]) {
      const b = screen.getByRole("button", { name });
      expect(b).toHaveClass(...focusRing);
      expect(tallEnough(b)).toBe(true);
    }
    const row = screen.getByRole("button", { name: "Change the day" });
    expect(row).toHaveClass("focus-visible:ring-2", "focus-visible:ring-inset");
    expect(tallEnough(row)).toBe(true);
  });
});
