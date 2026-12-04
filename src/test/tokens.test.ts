import { describe, expect, it } from "vitest";
import resolveConfig from "tailwindcss/resolveConfig";
import tailwindConfig from "../../tailwind.config";
import css from "../index.css?raw";
import { SHARED_COLOURS, rootVariables, toRgb } from "./colors";

const colors = resolveConfig(tailwindConfig).theme.colors as unknown as Record<string, Record<string, string>>;
const vars = rootVariables(css);

describe("colour token names shared with admin-ui (NH-2 item 3)", () => {
  for (const [group, shades] of Object.entries(SHARED_COLOURS)) {
    for (const [shade, rgb] of Object.entries(shades)) {
      it(`${group}-${shade} resolves to the same colour as in admin-ui`, () => {
        expect(colors[group]?.[shade], `${group}-${shade} is missing`).toBeDefined();
        expect(toRgb(colors[group][shade], vars)).toEqual(rgb);
      });
    }
  }

  it("defines no other nesta-* or shop-* colours", () => {
    expect(Object.keys(colors.nesta).sort()).toEqual(Object.keys(SHARED_COLOURS.nesta).sort());
    expect(Object.keys(colors.shop).sort()).toEqual(Object.keys(SHARED_COLOURS.shop).sort());
  });
});
