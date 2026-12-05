import { render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { CartProvider, useCart, type CartItem } from "@/contexts/CartContext";
import { CartItemRow } from "./CartItemRow";

const item = (over: Partial<CartItem> = {}): CartItem => ({
  variantId: "v1", productId: "p1", productName: "Kisskids Diapers", brand: "Kisskids", slug: "kisskids", typeId: "_default", typeName: "", quantity: 1, unitPrice: 500_000, ...over,
});
const show = (over: Partial<CartItem>) =>
  render(
    <CartProvider>
      <CartItemRow item={item(over)} />
    </CartProvider>,
  );

describe("what the cart row says about how it is bought", () => {
  it("one-time", () => {
    show({});
    expect(screen.getByText("One-time")).toBeInTheDocument();
  });

  it("an old-style subscription line says its weeks, exactly as before", () => {
    show({ isAutoRenew: true, frequencyWeeks: 3 });
    expect(screen.getByText("Every 3 weeks")).toBeInTheDocument();
  });

  it("a weekly choice from the new card says so, and the first day she picked", () => {
    show({ isAutoRenew: true, frequencyWeeks: 3, renewalFrequency: { kind: "weeks", every: 3 }, firstRenewalDate: "2026-12-01" });
    expect(screen.getByText("Every 3 weeks, from Tue 1 Dec")).toBeInTheDocument();
  });

  it("a monthly choice says what she chose, not 'every 4 weeks'", () => {
    show({ isAutoRenew: true, frequencyWeeks: 4, renewalFrequency: { kind: "month_date", day: 25 } });
    expect(screen.getByText("On the 25th of every month")).toBeInTheDocument();
    expect(screen.queryByText(/Every 4 weeks/)).not.toBeInTheDocument();
  });

  it("a one-time choice made on the new card is one-time", () => {
    show({ isAutoRenew: false, renewalFrequency: null });
    expect(screen.getByText("One-time")).toBeInTheDocument();
  });
});

// NH-17: what the Checkout check leaves on a line (1.5, 1.9). Its marks live in the cart, in memory only.
function Marked({ over, marks }: { over: Partial<CartItem>; marks: { unavailableIds: string[]; priceChanges: Record<string, { was: number; now: number }> } }) {
  const { markCheck, totalAmount } = useCart();
  useEffect(() => markCheck(marks), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <CartItemRow item={item(over)} />
      <p data-testid="total">{totalAmount}</p>
    </>
  );
}
const showMarked = (over: Partial<CartItem>, marks: Parameters<typeof Marked>[0]["marks"]) => {
  localStorage.setItem("nesta_cart_items", JSON.stringify([item(over)]));
  return render(
    <CartProvider>
      <Marked over={over} marks={marks} />
    </CartProvider>,
  );
};

describe("after the Checkout check", () => {
  beforeEach(() => localStorage.clear());

  it("an unavailable line is marked, keeps its trash button, loses its stepper and leaves the total", () => {
    showMarked({ quantity: 2 }, { unavailableIds: ["v1"], priceChanges: {} });

    expect(screen.getByText("Currently unavailable")).toBeInTheDocument();
    expect(screen.getByText("Qty 2")).toBeInTheDocument();
    expect(screen.getByLabelText("Was ₦10,000")).toBeInTheDocument();
    // The quantity stepper's two buttons are gone: only the trash button is left.
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Remove item"]);
    expect(screen.getByTestId("total")).toHaveTextContent("0");
  });

  it("a line whose price changed shows the new price, the old one struck through, and a tag", () => {
    showMarked({ quantity: 2, unitPrice: 415_000 }, { unavailableIds: [], priceChanges: { v1: { was: 380_000, now: 415_000 } } });

    expect(screen.getByText("Price updated")).toBeInTheDocument();
    expect(screen.getByText("₦8,300")).toBeInTheDocument();
    expect(screen.getByText("₦7,600")).toHaveClass("line-through");
    expect(screen.getByTestId("total")).toHaveTextContent("830000");
  });

  it("the tags sit on their own last row, under the price and quantity", () => {
    showMarked({}, { unavailableIds: ["v1"], priceChanges: {} });

    const tagRow = screen.getByText("Currently unavailable").parentElement!;
    const details = tagRow.parentElement!;
    expect(details.lastElementChild).toBe(tagRow);
  });

  it("an unmarked line is as it always was", () => {
    showMarked({}, { unavailableIds: [], priceChanges: {} });

    expect(screen.queryByText("Currently unavailable")).not.toBeInTheDocument();
    expect(screen.queryByText("Price updated")).not.toBeInTheDocument();
    expect(screen.getByTestId("total")).toHaveTextContent("500000");
  });
});
