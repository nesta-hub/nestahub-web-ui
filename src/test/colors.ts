/**
 * Colour helpers for the NH-2 token and contrast tests. They turn the values the Tailwind config and
 * `index.css` hold (`hsl(25 20% 42%)`, `hsl(25,20%,42%)`, `#33261C`, `hsl(var(--border))`) into RGB, and
 * compute WCAG 2.x contrast ratios. admin-ui has the same file.
 */

export type Rgb = [number, number, number];

/** The custom properties declared in the first `:root { … }` block of a stylesheet (light theme). */
export function rootVariables(css: string): Record<string, string> {
  const block = css.replace(/\/\*[\s\S]*?\*\//g, "").match(/:root\s*{([^}]*)}/);
  if (!block) throw new Error("no :root block");
  const vars: Record<string, string> = {};
  for (const [, name, value] of block[1].matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) vars[name] = value.trim();
  return vars;
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255)) as Rgb;
}

/** Resolves a colour value to RGB, substituting `var(--x)` from `vars`. Alpha is not supported. */
export function toRgb(value: string, vars: Record<string, string> = {}): Rgb {
  const v = value.replace(/var\(--([\w-]+)\)/g, (_, name: string) => {
    if (!(name in vars)) throw new Error(`unknown variable --${name}`);
    return vars[name];
  }).trim();

  const hex = v.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) as Rgb;

  const hsl = v.match(/^hsl\(\s*([\d.]+)[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*\)$/);
  if (hsl) return hslToRgb(Number(hsl[1]), Number(hsl[2]), Number(hsl[3]));

  throw new Error(`cannot parse colour ${value}`);
}

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The colours both apps must resolve `nesta-*` and `shop-*` classes to (NH-2 criterion 12). */
export const SHARED_COLOURS: Record<string, Record<string, Rgb>> = {
  nesta: {
    cream: toRgb("hsl(35 40% 95%)"),
    white: toRgb("hsl(30 30% 98%)"),
    sage: toRgb("hsl(100 12% 39%)"),
    tan: toRgb("hsl(28 18% 56%)"),
    brown: toRgb("hsl(25 25% 25%)"),
  },
  shop: {
    ink: toRgb("#33261C"),
    brown: toRgb("#795A3E"),
    "brown-dark": toRgb("#654A32"),
    muted: toRgb("#6B5F55"),
    line: toRgb("#E2DBD3"),
    "line-soft": toRgb("#DCD4CA"),
    cream: toRgb("#FBF9F6"),
    surface: toRgb("#EFE9E5"),
    page: toRgb("#F5F3F0"),
    cta: toRgb("hsl(25 20% 42%)"),
    "cta-hover": toRgb("hsl(25 20% 38%)"),
  },
};
