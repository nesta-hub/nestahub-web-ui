import { describe, expect, it } from "vitest";
import tailwindConfig from "../../tailwind.config";

const sources = import.meta.glob(["/src/main.tsx", "/src/index.css", "/index.html"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

describe("Inter is self-hosted (NH-2 item 2)", () => {
  it.each(["400", "500", "600", "700"])("main.tsx loads Inter weight %s", (weight) => {
    expect(sources["/src/main.tsx"]).toContain(`import "@fontsource/inter/${weight}.css";`);
  });

  it("keeps system-ui as the fallback while Inter loads or if it fails", () => {
    expect(tailwindConfig.theme.extend.fontFamily.sans.slice(0, 2)).toEqual(["Inter", "system-ui"]);
    expect(sources["/src/index.css"]).toMatch(/font-family:\s*"Inter",\s*system-ui/);
  });

  it("does not load Inter from Google", () => {
    expect(sources["/index.html"]).not.toMatch(/fonts\.googleapis\.com\/css2\?[^"]*family=Inter/);
  });
});

describe("Playfair Display still loads for display headings (NH-2 criterion 10)", () => {
  it("index.html still requests Playfair Display and Caveat from Google Fonts", () => {
    expect(sources["/index.html"]).toMatch(/fonts\.googleapis\.com\/css2\?[^"]*family=Caveat[^"]*family=Playfair\+Display/);
  });

  it("the serif font stack is still Playfair Display", () => {
    expect(tailwindConfig.theme.extend.fontFamily.serif[0]).toBe("'Playfair Display'");
  });
});
