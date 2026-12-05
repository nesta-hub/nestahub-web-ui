import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NoticeLine } from "@/lib/cartCheck";
import { noticeCopy, UnavailableNotice } from "./UnavailableNotice";

// NH-17: the unavailable-items notice, with the approved design's words (nestahub-design NH-15, noticeCopy).

const oil: NoticeLine = { variantId: "v-oil", brand: "Kings", productName: "Vegetable Oil", variantLabel: "3L", quantity: 1 };
const pasta: NoticeLine = { variantId: "v-pasta", brand: "Honeywell", productName: "Spaghetti", variantLabel: null, quantity: 4 };

describe("noticeCopy", () => {
  it.each([
    [
      "cart, some items",
      { context: "cart" as const, unavailable: [oil, pasta], all: false },
      {
        title: "2 items are currently unavailable",
        description: "Some items in your cart are currently unavailable, so they can't be ordered right now. Everything else is ready to go.",
        primary: "Remove and continue to checkout",
        secondary: "Stay on cart",
      },
    ],
    [
      "cart, one item",
      { context: "cart" as const, unavailable: [oil], all: false },
      {
        title: "1 item is currently unavailable",
        description: "An item in your cart is currently unavailable, so it can't be ordered right now. Everything else is ready to go.",
        primary: "Remove and continue to checkout",
        secondary: "Stay on cart",
      },
    ],
    [
      "checkout, some items",
      { context: "checkout" as const, unavailable: [oil, pasta], all: false },
      {
        title: "2 items are currently unavailable",
        description: "Some items became unavailable while you were checking out, so they can't be ordered right now. Your delivery and contact details are kept.",
        primary: "Remove and continue",
        secondary: "Not now",
      },
    ],
    [
      "cart, every item",
      { context: "cart" as const, unavailable: [oil, pasta], all: true },
      { title: "The items in your cart are currently unavailable", description: "Remove them to continue shopping.", primary: "Remove items", secondary: null },
    ],
    [
      "cart, the only item",
      { context: "cart" as const, unavailable: [oil], all: true },
      { title: "The item in your cart is currently unavailable", description: "Remove it to continue shopping.", primary: "Remove item", secondary: null },
    ],
    [
      "checkout, every item",
      { context: "checkout" as const, unavailable: [oil, pasta], all: true },
      { title: "The items in your cart are currently unavailable", description: "Remove them to continue shopping.", primary: "Remove and go back to cart", secondary: null },
    ],
  ])("%s", (_, input, expected) => {
    expect(noticeCopy(input)).toEqual(expected);
  });
});

describe("UnavailableNotice (desktop Dialog)", () => {
  const onRemove = vi.fn();
  const onDismiss = vi.fn();
  beforeEach(() => {
    onRemove.mockClear();
    onDismiss.mockClear();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
  });

  it("names every line, with the variant only when the product has several (1.3)", () => {
    render(<UnavailableNotice open context="cart" unavailable={[oil, pasta]} all={false} onRemove={onRemove} onDismiss={onDismiss} />);

    const list = screen.getByRole("list", { name: "Items currently unavailable" });
    const [first, second] = within(list).getAllByRole("listitem");
    expect(first).toHaveTextContent("Kings Vegetable Oil3L · Qty 1");
    expect(second).toHaveTextContent("Honeywell SpaghettiQty 4");
  });

  it("can be dismissed when some lines are still available (1.5)", () => {
    render(<UnavailableNotice open context="cart" unavailable={[oil]} all={false} onRemove={onRemove} onDismiss={onDismiss} />);

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onDismiss).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Stay on cart" }));
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  // Change round 3 (user, 2026-12-05): 1.6 now lets the notice be dismissed; Remove stays its only button.
  it.each([
    ["Esc", (dialog: HTMLElement) => fireEvent.keyDown(dialog, { key: "Escape" })],
    ["✕", (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole("button", { name: "Close" }))],
  ])("with every line unavailable, Remove is the only button and %s dismisses it (1.6)", (_, dismiss) => {
    render(<UnavailableNotice open context="cart" unavailable={[oil, pasta]} all onRemove={onRemove} onDismiss={onDismiss} />);

    const dialog = screen.getByRole("dialog");
    expect(dialog.className).not.toContain("[&>button]:hidden");
    expect(within(dialog).queryByRole("button", { name: "Stay on cart" })).not.toBeInTheDocument();
    dismiss(dialog);
    expect(onDismiss).toHaveBeenCalledTimes(1);

    fireEvent.click(within(dialog).getByRole("button", { name: "Remove items" }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it("on mobile, with every line unavailable, the Drawer has a ✕ that dismisses it (1.6)", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    render(<UnavailableNotice open context="cart" unavailable={[oil]} all onRemove={onRemove} onDismiss={onDismiss} />);

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("shows changed prices with the notice, old and new (1.9)", () => {
    render(
      <UnavailableNotice
        open
        context="cart"
        unavailable={[oil]}
        all={false}
        priceChanges={[{ variantId: "v-milk", brand: "Peak", productName: "Full Cream Milk Powder", variantLabel: "400g tin", quantity: 2, was: 380_000, now: 415_000 }]}
        onRemove={onRemove}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByText("A price has also changed")).toBeInTheDocument();
    expect(screen.getByLabelText("was ₦3,800")).toBeInTheDocument();
    expect(screen.getByText("₦4,150")).toBeInTheDocument();
  });
});
