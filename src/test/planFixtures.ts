/**
 * Plan fixtures for the NH-55 tests, shaped exactly as the plans contract says the api answers.
 *
 * One story, the design's: Adaeze paid order NST-20417 (2 large packs of Kisskids Diapers Size 3, 84 each, and
 * 2 Kisskids Baby Wipes multipacks, 240 each), delivered Thu 3 Dec. Today is Sun 6 Dec 2026. 8 diapers a day:
 * they run out Thu 24 Dec. Once a month on the 26th: a 1 small pack top-up on Mon 21 Dec, then a basket of 3 large
 * that covers her to Fri 29 Jan.
 */
import type {
  BasketItemView,
  CountView,
  OfferItem,
  PackLine,
  PackOption,
  PlanOffer,
  PlanPlanView,
  PlanSetupResult,
  PlanSetupView,
  PlanTabView,
  PreviewItem,
  SetupItem,
  TypicalFigure,
} from "@/lib/plans";

export const TODAY = "2026-12-06";

export const LARGE: PackOption = { variantId: "d3-large", packLabel: "Large pack", unitsPerPack: 84, planPriceKobo: 1_760_000, priceKobo: 1_850_000, available: true, main: true };
export const SMALL: PackOption = { variantId: "d3-small", packLabel: "Small pack", unitsPerPack: 40, planPriceKobo: 880_000, priceKobo: 930_000, available: true, main: false };
export const MULTI: PackOption = { variantId: "w-multi", packLabel: "Multipack", unitsPerPack: 240, planPriceKobo: 620_000, priceKobo: 650_000, available: true, main: true };
export const SINGLE: PackOption = { variantId: "w-single", packLabel: "Single pack", unitsPerPack: 80, planPriceKobo: 240_000, priceKobo: 250_000, available: true, main: false };

export const packLine = (pack: PackOption, quantity: number): PackLine => ({
  variantId: pack.variantId,
  packLabel: pack.packLabel,
  unitsPerPack: pack.unitsPerPack,
  quantity,
  planPriceKobo: pack.planPriceKobo,
  lineTotalKobo: quantity * pack.planPriceKobo,
});

const DIAPERS_INFO = { productId: "p-d", productName: "Diapers", brand: "Kisskids", kind: "diapers" as const, size: "Size 3", variantLabel: "Size 3 · 6–10 kg", imageUrl: "https://img/d.png" };
const WIPES_INFO = { productId: "p-w", productName: "Baby Wipes", brand: "Kisskids", kind: "wipes" as const, size: "Fragrance free", variantLabel: "Fragrance free", imageUrl: "https://img/w.png" };
const FORMULA_INFO = { productId: "p-f", productName: "NAN Optipro 1", brand: "Nestle", kind: "formula" as const, size: "Stage 1", variantLabel: "Stage 1 · 900 g tin", imageUrl: null };

export const setupItem = (over: Partial<SetupItem> = {}): SetupItem => ({
  ...DIAPERS_INFO,
  variantId: LARGE.variantId,
  subscriptionId: null,
  eligible: true,
  reason: null,
  preselected: true,
  bought: [packLine(LARGE, 2)],
  packs: [LARGE, SMALL],
  gramsPerScoop: null,
  stock: { anchorDate: "2026-12-03", anchorUnits: 168, from: "this_order", delivered: true },
  ...over,
});

export const DIAPERS_ITEM = setupItem();
export const WIPES_ITEM = setupItem({ ...WIPES_INFO, variantId: MULTI.variantId, bought: [packLine(MULTI, 2)], packs: [MULTI, SINGLE], stock: { anchorDate: "2026-12-03", anchorUnits: 480, from: "this_order", delivered: true } });
export const FORMULA_ITEM = setupItem({ ...FORMULA_INFO, variantId: "f-900", bought: [], packs: [], gramsPerScoop: 4.5, stock: { anchorDate: "2026-12-03", anchorUnits: 900, from: "this_order", delivered: true } });

const typical = (figure: TypicalFigure["figure"], value: number | null): TypicalFigure => ({ figure, value, source: "ops", mums: 3, threshold: 20 });

export const setupView = (over: Partial<PlanSetupView> = {}): PlanSetupView => ({
  today: TODAY,
  status: "ready",
  mode: "new",
  source: "order_page",
  viaLink: false,
  orderNumber: "NST-20417",
  customer: { firstName: "Adaeze", whatsappNumber: "2348012345678", phone: null, whatsappOptedOut: false },
  plan: null,
  items: [DIAPERS_ITEM, WIPES_ITEM],
  typical: {
    [DIAPERS_ITEM.variantId]: [typical("changes_per_day", 7)],
    [WIPES_ITEM.variantId]: [typical("changes_per_day", 7), typical("wipes_per_change", 3)],
    [FORMULA_ITEM.variantId]: [typical("bottles", 6), typical("scoops", 4)],
  },
  savedFigures: [],
  figureRanges: { changes_per_day: { min: 1, max: 20 }, wipes_per_change: { min: 1, max: 10 }, bottles: { min: 1, max: 10 }, scoops: { min: 1, max: 10 } },
  settings: { suggestedMonthlyDay: 26, bufferUnconfirmedDays: 3, bufferConfirmedDays: 2, shareWindowDays: 5, eveningHour: 19 },
  ...over,
});

const previewItem = (info: typeof DIAPERS_INFO | typeof WIPES_INFO, variantId: string, dailyUse: number, units: number, runOutDate: string, estimate = false): PreviewItem => ({
  ...info,
  variantId,
  subscriptionId: null,
  dailyUse,
  estimate,
  stock: { anchorDate: "2026-12-03", anchorUnits: units },
  runOutDate,
  maths: { dailyUse, stockAnchorDate: "2026-12-03", stockAnchorUnits: units, bufferDays: 3 },
});

/** When it runs out, everything answered: diapers out Thu 24 Dec, wipes Tue 29 Dec; one delivery Mon 21 Dec. */
export const runoutPreview = (over: Partial<PlanPlanView> = {}): PlanPlanView => ({
  today: TODAY,
  buyerType: "runout",
  monthlyDay: null,
  firstMonthlyDate: null,
  nextMonthlyDate: null,
  estimate: false,
  items: [previewItem(DIAPERS_INFO, LARGE.variantId, 8, 168, "2026-12-24"), previewItem(WIPES_INFO, MULTI.variantId, 18.4, 480, "2026-12-29")],
  deliveries: [{ date: "2026-12-21", reminderDate: "2026-12-18", late: false, variantIds: [LARGE.variantId, MULTI.variantId], lines: [packLine(LARGE, 2), packLine(MULTI, 2)], totalKobo: 4_760_000 }],
  topUp: null,
  basket: null,
  deliveryFeeKobo: 150_000,
  firstReminderDate: "2026-12-18",
  ...over,
});

export const basketItem = (pack: [PackOption, PackOption], lines: PackLine[], over: Partial<BasketItemView> = {}): BasketItemView => ({
  variantId: pack[0].variantId,
  subscriptionId: null,
  lines,
  suggested: lines,
  overridden: false,
  unitsTotal: lines.reduce((t, l) => t + l.quantity * l.unitsPerPack, 0),
  priceKobo: lines.reduce((t, l) => t + l.lineTotalKobo, 0),
  coversTo: "2027-01-29",
  shortDays: 0,
  enoughUntil: null,
  topupReminderDate: null,
  changed: null,
  maths: { dailyUse: 8, deliveryDate: "2026-12-26", leftoverAtDelivery: 24, nextMonthlyDate: "2027-01-26", packs: [...pack] },
  ...over,
});

/** Once a month on the 26th, everything answered: the top-up proposal and the basket of 3 large (spec v3.4). */
export const monthlyPreview = (over: Partial<PlanPlanView> = {}): PlanPlanView => {
  const diapers = basketItem([LARGE, SMALL], [packLine(LARGE, 3), packLine(SMALL, 0)]);
  const wipes = basketItem([MULTI, SINGLE], [packLine(MULTI, 2), packLine(SINGLE, 2)], {
    coversTo: "2027-02-01",
    maths: { dailyUse: 18.4, deliveryDate: "2026-12-26", leftoverAtDelivery: 57, nextMonthlyDate: "2027-01-26", packs: [MULTI, SINGLE] },
  });
  return {
    ...runoutPreview(),
    buyerType: "monthly",
    monthlyDay: 26,
    firstMonthlyDate: "2026-12-26",
    nextMonthlyDate: "2027-01-26",
    deliveries: [],
    topUp: {
      status: "proposed",
      deliveryDate: "2026-12-21",
      reminderDate: "2026-12-18",
      payLinkNow: false,
      lastsTo: "2026-12-26",
      items: [{ variantId: LARGE.variantId, subscriptionId: null, runOutDate: "2026-12-24", lines: [packLine(SMALL, 1)] }],
      totalKobo: 880_000,
      boxId: null,
    },
    basket: { date: "2026-12-26", reminderDate: "2026-12-23", payBy: "2026-12-23T15:00:00.000Z", items: [diapers, wipes], totalKobo: diapers.priceKobo + wipes.priceKobo, coversTo: "2027-01-29", boxId: null },
    firstReminderDate: "2026-12-23",
    ...over,
  };
};

export const setupResult = (over: Partial<PlanSetupResult> = {}): PlanSetupResult => ({ planId: "plan-1", state: "active", tracking: null, plan: monthlyPreview({ topUp: { ...monthlyPreview().topUp!, status: "added" } }), ...over });

export const offerItem = (over: Partial<OfferItem> = {}): OfferItem => ({ ...DIAPERS_INFO, variantId: LARGE.variantId, quantity: 2, packLabel: "Large pack", ...over });

export const offer = (over: Partial<PlanOffer> = {}): PlanOffer => ({
  show: true,
  reason: "offer",
  orderNumber: "NST-20417",
  hasPlan: false,
  kinds: ["diapers", "wipes"],
  items: [offerItem(), offerItem({ ...WIPES_INFO, variantId: MULTI.variantId, packLabel: "Multipack" })],
  setupPath: "/subscriptions/setup/NST-20417",
  viewsBefore: 0,
  ...over,
});

export const tabPlan = (over: Partial<PlanTabView> = {}): PlanTabView => ({
  today: TODAY,
  id: null,
  state: null,
  screen: "empty",
  buyerType: null,
  monthlyDay: null,
  firstMonthlyDate: null,
  nextMonthlyDate: null,
  noWhatsapp: false,
  tracking: null,
  setupCancelled: null,
  paused: null,
  sizeSwitches: [],
  next: null,
  empty: { fromLastOrder: [offerItem(), offerItem({ ...WIPES_INFO, variantId: MULTI.variantId, packLabel: "Multipack" })], orderNumber: "NST-20417" },
  settings: { sizeCheckWeeks: 8, feedCheckWeeks: 6, bufferUnconfirmedDays: 3, bufferConfirmedDays: 2 },
  ...over,
});

export const countView = (over: Partial<CountView> = {}): CountView => ({
  today: TODAY,
  status: "open",
  evening: 1,
  eveningDay: TODAY,
  nextEvening: TODAY,
  figures: [{ figure: "changes_per_day", variantId: null, item: DIAPERS_INFO, min: 1, max: 20, typical: 7, saved: null }],
  result: null,
  ...over,
});
