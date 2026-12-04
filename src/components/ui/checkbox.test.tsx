import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import resolveConfig from "tailwindcss/resolveConfig";
import tailwindConfig from "../../../tailwind.config";
import css from "../../index.css?raw";
import { rootVariables } from "@/test/colors";
import { Checkbox } from "./checkbox";
import { RadioGroup, RadioGroupItem } from "./radio-group";

describe("web Checkbox looks square (NH-2 item 5)", () => {
  it("uses Tailwind's fixed 4px corner, not the --radius based rounded-sm", () => {
    render(<Checkbox aria-label="Gift wrap" />);
    const box = screen.getByRole("checkbox", { name: "Gift wrap" });
    expect(box).toHaveClass("rounded", "h-4", "w-4");
    expect(box).not.toHaveClass("rounded-sm");
    expect(resolveConfig(tailwindConfig).theme.borderRadius.DEFAULT).toBe("0.25rem");
  });

  it("leaves radio buttons fully round", () => {
    render(
      <RadioGroup aria-label="Size">
        <RadioGroupItem value="s" aria-label="Small" />
      </RadioGroup>,
    );
    expect(screen.getByRole("radio", { name: "Small" })).toHaveClass("rounded-full");
  });

  it("leaves --radius and the other corner sizes unchanged", () => {
    expect(rootVariables(css).radius).toBe("0.75rem");
    expect(tailwindConfig.theme.extend.borderRadius).toEqual({
      lg: "var(--radius)",
      md: "calc(var(--radius) - 2px)",
      sm: "calc(var(--radius) - 4px)",
      xl: "calc(var(--radius) + 4px)",
      "2xl": "calc(var(--radius) + 8px)",
    });
  });

  it("toggles on click and exposes its state", () => {
    render(<Checkbox aria-label="Gift wrap" />);
    const box = screen.getByRole("checkbox", { name: "Gift wrap" });
    expect(box).toHaveAttribute("data-state", "unchecked");
    fireEvent.click(box);
    expect(box).toHaveAttribute("data-state", "checked");
    expect(box).toBeChecked();
    fireEvent.click(box);
    expect(box).toHaveAttribute("data-state", "unchecked");
  });

  it("does not toggle when disabled", () => {
    render(<Checkbox aria-label="Gift wrap" disabled />);
    const box = screen.getByRole("checkbox", { name: "Gift wrap" });
    fireEvent.click(box);
    expect(box).toHaveAttribute("data-state", "unchecked");
    expect(box).toHaveClass("disabled:opacity-50");
  });
});
