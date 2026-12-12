/**
 * The plan numbers the page works out as she changes something, so a stepper answers at once (plans contract §10).
 *
 * These mirror the api's engine (src/app/subscription-plans/engine: stock.ts, monthly.ts) and are tested against
 * the same table. The server's preview stays the authority: delivery days, pay-by and reminders depend on the
 * delivery calendar and always come from it. Dates are Lagos "YYYY-MM-DD" days, counted in UTC so the viewer's
 * time zone never moves them.
 */
import type { BasketMaths, PackOption, Ymd } from './plans';

const DAY_MS = 86_400_000;

/** Floating point leaves 2.9999999 where the maths says 3: round down only what is really below (as the engine). */
const floorSafe = (value: number): number => Math.floor(value + 1e-9);

const toUtc = (ymd: Ymd): number => {
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

const fromUtc = (ms: number): Ymd => new Date(ms).toISOString().slice(0, 10);

/** `ymd` plus `days` (negative to go back). */
export function plusDays(ymd: Ymd, days: number): Ymd {
  return fromUtc(toUtc(ymd) + days * DAY_MS);
}

/** Whole days from `from` to `to`, negative if it is earlier. */
export function daysBetween(from: Ymd, to: Ymd): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

/** What is left on `on`: max(0, units − d × days since the anchor). A day before the anchor gives the anchor's units. */
export function leftover(anchorDate: Ymd, anchorUnits: number, dailyUse: number, on: Ymd): number {
  const days = Math.max(0, daysBetween(anchorDate, on));
  return Math.max(0, anchorUnits - dailyUse * days);
}

/** The day it runs out: the anchor plus floor(units ÷ d) days. 168 on 3 Dec at 8 a day: 24 Dec. */
export function runOutDate(anchorDate: Ymd, anchorUnits: number, dailyUse: number): Ymd {
  return plusDays(anchorDate, floorSafe(Math.max(0, anchorUnits) / dailyUse));
}

/** Units and plan price of some packs: Σ qty × unitsPerPack and Σ qty × planPriceKobo. */
export function basketTotals(packs: readonly PackOption[], quantities: Readonly<Record<string, number>>): { units: number; priceKobo: number; packs: number } {
  return packs.reduce(
    (sum, pack) => {
      const qty = quantities[pack.variantId] ?? 0;
      return { units: sum.units + qty * pack.unitsPerPack, priceKobo: sum.priceKobo + qty * pack.planPriceKobo, packs: sum.packs + qty };
    },
    { units: 0, priceKobo: 0, packs: 0 },
  );
}

/** "Lasts till" / "covers you to": the delivery day + floor((basket units + leftover that day) ÷ d). */
export function coversTo(deliveryDate: Ymd, units: number, leftoverAtDelivery: number, dailyUse: number): Ymd {
  return plusDays(deliveryDate, floorSafe((units + leftoverAtDelivery) / dailyUse));
}

/** How many days before her next monthly day the basket runs out: max(0, days from covers-to to M2). */
export function daysShort(coversToDate: Ymd, nextMonthlyDate: Ymd): number {
  return Math.max(0, daysBetween(coversToDate, nextMonthlyDate));
}

/**
 * An edited basket, as the Change sheet shows it: units, price, lasts till, and days short of the next monthly day.
 * Lasts till counts from the day the basket is delivered (§2.4), `deliveryDate`: the basket's own day when it is
 * delivered before her monthly day (a Running low resize keeps it on 22 Dec for her 26th), never the monthly day.
 */
export function basketOutcome(maths: BasketMaths, quantities: Readonly<Record<string, number>>, deliveryDate: Ymd = maths.deliveryDate) {
  const totals = basketTotals(maths.packs, quantities);
  // The leftover is the maths' own day's; on another day it is the same stock line, d a day more (earlier) or less
  // (later). Nothing left on the maths' day counts as nothing left on the basket's day too.
  const gap = daysBetween(deliveryDate, maths.deliveryDate);
  const left = maths.leftoverAtDelivery > 0 ? Math.max(0, maths.leftoverAtDelivery + maths.dailyUse * gap) : 0;
  const lastsTo = coversTo(deliveryDate, totals.units, left, maths.dailyUse);
  return { ...totals, coversTo: lastsTo, shortDays: daysShort(lastsTo, maths.nextMonthlyDate) };
}

/** Running low: what some packs get her to from today (`today + floor((left + units) ÷ d)`), and if that is short of `target`. */
export function runningLowReach(today: Ymd, assumedUnitsLeft: number, units: number, dailyUse: number, target: Ymd): { reaches: Ymd; short: boolean } {
  const reaches = plusDays(today, floorSafe((assumedUnitsLeft + units) / dailyUse));
  return { reaches, short: reaches < target };
}
