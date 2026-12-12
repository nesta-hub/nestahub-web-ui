import { useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BottomSheet } from "./BottomSheet";

/**
 * NH-55 D10: every subscription sheet (Running low, How you buy, the item sheet...) is a modal dialog for the keyboard
 * and screen readers: named by its title, `aria-modal`, focus moves into it when it opens, Escape closes it and focus
 * goes back to the button that opened it.
 */

function Harness({ withInput = false }: { withInput?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Running low?
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Running low?" subtitle="Tap what's running low.">
        {withInput && <input aria-label="How many" />}
        <button type="button">Diapers</button>
      </BottomSheet>
    </>
  );
}

const closed = (name: string) => {
  const sheet = screen.queryByRole("dialog", { name });
  return !sheet || sheet.getAttribute("data-state") === "closed";
};

describe("BottomSheet (D10)", () => {
  it("opens as a modal dialog named by its title", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Running low?" }));

    const sheet = await screen.findByRole("dialog", { name: "Running low?" });
    expect(sheet).toHaveAttribute("aria-modal", "true");
    expect(sheet).toHaveAccessibleDescription("Tap what's running low.");
  });

  it("moves focus into the sheet when it opens, onto the sheet itself (no field is focused, so no keyboard pops up)", async () => {
    render(<Harness withInput />);
    const trigger = screen.getByRole("button", { name: "Running low?" });
    trigger.focus();
    fireEvent.click(trigger);

    const sheet = await screen.findByRole("dialog", { name: "Running low?" });
    await waitFor(() => expect(sheet).toContainElement(document.activeElement as HTMLElement));
    expect(document.activeElement).toBe(sheet);
  });

  it("Escape closes it and focus goes back to the button that opened it", async () => {
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Running low?" });
    trigger.focus();
    fireEvent.click(trigger);
    const sheet = await screen.findByRole("dialog", { name: "Running low?" });
    await waitFor(() => expect(document.activeElement).toBe(sheet));

    fireEvent.keyDown(sheet, { key: "Escape" });

    await waitFor(() => expect(closed("Running low?")).toBe(true));
    // The slide away ends (jsdom runs no CSS animations), and the sheet leaves the page.
    const animationName = getComputedStyle(sheet).animationName;
    act(() => {
      sheet.dispatchEvent(Object.assign(new Event("animationend"), { animationName }));
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });
});
