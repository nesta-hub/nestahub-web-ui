import { describe, expect, it } from "vitest";
import { SORTS, sortProducts } from "./listingHelpers";
import { product } from "./testFixtures";

/**
 * NH-14 item 2 (D4): the desktop sort's default option is now called "Most popular". It keeps
 * the order the shop returns, which is most bought first for a category or group. The other
 * sorts are unchanged.
 */

const list = [product("b", "Banana bib", 300_000), product("a", "Apple cup", 150_000), product("c", "Cherry bowl", 450_000)];
const names = (sorted: typeof list) => sorted.map((p) => p.name);

describe("the sort options", () => {
  it("are Most popular (the default value), then price both ways, then name", () => {
    expect(SORTS).toEqual([
      { value: "featured", label: "Most popular" },
      { value: "low", label: "Price: low to high" },
      { value: "high", label: "Price: high to low" },
      { value: "az", label: "Name: A to Z" },
    ]);
  });
});

describe("sortProducts", () => {
  it("keeps the shop's order under Most popular", () => {
    expect(names(sortProducts(list, "featured"))).toEqual(["Banana bib", "Apple cup", "Cherry bowl"]);
  });

  it("still sorts by price, low to high and high to low", () => {
    expect(names(sortProducts(list, "low"))).toEqual(["Apple cup", "Banana bib", "Cherry bowl"]);
    expect(names(sortProducts(list, "high"))).toEqual(["Cherry bowl", "Banana bib", "Apple cup"]);
  });

  it("still sorts by name", () => {
    expect(names(sortProducts(list, "az"))).toEqual(["Apple cup", "Banana bib", "Cherry bowl"]);
  });

  it("never changes the list it was given", () => {
    sortProducts(list, "az");
    expect(names(list)).toEqual(["Banana bib", "Apple cup", "Cherry bowl"]);
  });
});
