import { describe, expect, it } from 'vitest';
import type { BasketMaths, PackOption } from './plans';
import { basketOutcome, basketTotals, coversTo, daysBetween, daysShort, leftover, plusDays, runOutDate, runningLowReach } from './planMaths';

/**
 * The spec's numbers (nh54 §2.2 and §2.4, product spec v3.4's worked example): the same table the api's engine
 * specs use, so the page and the server agree.
 *
 * Adaeze: 8 diapers a day; 2 large packs (168) delivered Thu 3 Dec; her day is the 26th. Packs: large 84 at
 * ₦17,600, small 40 at ₦8,800 (plan prices).
 */
const LARGE: PackOption = { variantId: 'L', packLabel: 'Large pack', unitsPerPack: 84, planPriceKobo: 1_760_000, priceKobo: 1_850_000, available: true, main: true };
const SMALL: PackOption = { variantId: 'S', packLabel: 'Small pack', unitsPerPack: 40, planPriceKobo: 880_000, priceKobo: 930_000, available: true, main: false };
const BASKET: BasketMaths = { dailyUse: 8, deliveryDate: '2026-12-26', leftoverAtDelivery: 24, nextMonthlyDate: '2027-01-26', packs: [LARGE, SMALL] };

describe('days', () => {
  it.each([
    ['2026-12-03', 21, '2026-12-24'],
    ['2026-12-26', 34, '2027-01-29'],
    ['2027-02-27', 2, '2027-03-01'],
    ['2026-12-21', -3, '2026-12-18'],
  ])('%s plus %i days is %s', (from, days, to) => {
    expect(plusDays(from, days)).toBe(to);
    expect(daysBetween(from, to)).toBe(days);
  });
});

describe('the clock: leftover and run-out (AC 18)', () => {
  it.each([
    // anchor, units, d, run-out
    ['2026-12-03', 168, 8, '2026-12-24'], // spec §2.2: 168 ÷ 8 = 21 days
    ['2026-12-03', 1800, 108, '2026-12-19'], // formula grams: 16.7 → 16 days
    ['2026-12-03', 480, 18.4, '2026-12-29'], // wipes: 2 per change × 8 × 1.15 = 18.4 a day
    ['2026-12-03', 0, 8, '2026-12-03'], // nothing at home
  ])('%s with %i at %f a day runs out %s', (anchor, units, d, out) => {
    expect(runOutDate(anchor, units, d)).toBe(out);
  });

  it.each([
    ['2026-12-21', 24], // before the top-up arrives
    ['2026-12-03', 168], // the anchor day itself
    ['2026-12-01', 168], // a day before the anchor: the clock does not run backwards
    ['2026-12-30', 0], // never below zero
  ])('leftover on %s is %i', (on, left) => {
    expect(leftover('2026-12-03', 168, 8, on)).toBe(left);
  });

  it('the worked example: a 1 small top-up on 21 Dec leaves about 24 on the 26th', () => {
    const atTopUp = leftover('2026-12-03', 168, 8, '2026-12-21') + SMALL.unitsPerPack;
    expect(leftover('2026-12-21', atTopUp, 8, '2026-12-26')).toBe(24);
  });
});

describe('the monthly basket (AC 20, 21, 22d)', () => {
  it.each([
    // large, small, units, price (kobo), lasts till, days short of 26 Jan
    [3, 0, 252, 5_280_000, '2027-01-29', 0], // the suggestion: 248 needed → 3 large, covers her to 29 Jan
    [2, 2, 248, 5_280_000, '2027-01-29', 0], // the tie it beat (more packs)
    [2, 0, 168, 3_520_000, '2027-01-19', 7], // cut below need: runs out 19 Jan, 7 days short
    [1, 1, 124, 2_640_000, '2027-01-13', 13],
    [0, 0, 0, 0, '2026-12-29', 28], // only the leftover
  ])('%i large + %i small: %i units, %i kobo, lasts till %s, %i days short', (large, small, units, price, lastsTo, short) => {
    const outcome = basketOutcome(BASKET, { L: large, S: small });
    expect(outcome.units).toBe(units);
    expect(outcome.priceKobo).toBe(price);
    expect(outcome.packs).toBe(large + small);
    expect(outcome.coversTo).toBe(lastsTo);
    expect(outcome.shortDays).toBe(short);
  });

  it('counts only the packs it is given, and a pack with no quantity as none', () => {
    expect(basketTotals([LARGE, SMALL], { L: 1 })).toEqual({ units: 84, priceKobo: 1_760_000, packs: 1 });
  });

  it('covers-to counts from the delivery day, not the monthly day (§2.4, R1-2: QA\'s numbers)', () => {
    // Bisi after Running low: 9 × Large (756) delivered 22 Dec for her 26th, 21 a day, nothing left: 22 Dec + 36 = 27 Jan.
    expect(coversTo('2026-12-22', 756, 0, 21)).toBe('2027-01-27');
    const maths: BasketMaths = { dailyUse: 21, deliveryDate: '2026-12-26', leftoverAtDelivery: 0, nextMonthlyDate: '2027-01-26', packs: [LARGE] };
    // The basket's own delivery day wins over a monthly day in the maths: 27 Jan, not 31 Jan.
    expect(basketOutcome(maths, { L: 9 }, '2026-12-22').coversTo).toBe('2027-01-27');
    expect(basketOutcome(maths, { L: 9 }).coversTo).toBe('2027-01-31');
  });

  it('a basket on another day than the maths\' carries the leftover to its own day (§2.4, R1-2 fix round 2)', () => {
    // 24 left on her 26th at 8 a day is 56 on the 22nd: 22 Dec + floor((252 + 56) ÷ 8) = 38 days = 29 Jan, as from the 26th.
    const maths: BasketMaths = { dailyUse: 8, deliveryDate: '2026-12-26', leftoverAtDelivery: 24, nextMonthlyDate: '2027-01-26', packs: [LARGE] };
    expect(basketOutcome(maths, { L: 3 }, '2026-12-22').coversTo).toBe('2027-01-29');
    // Delivered 2 days after the maths' day: 24 − 16 = 8 left, 28 Dec + floor(260 ÷ 8) = 32 days = 29 Jan.
    expect(basketOutcome(maths, { L: 3 }, '2026-12-28').coversTo).toBe('2027-01-29');
    // Delivered after she has run out: nothing left that day, never a negative leftover.
    expect(basketOutcome(maths, { L: 3 }, '2027-01-02').coversTo).toBe(coversTo('2027-01-02', 252, 0, 8));
  });

  it('covers-to rounds down a fraction of a day, and days short is never negative', () => {
    expect(coversTo('2026-12-26', 252, 24, 8)).toBe('2027-01-29'); // 276 ÷ 8 = 34.5 → 34
    expect(daysShort('2027-01-29', '2027-01-26')).toBe(0);
    expect(daysShort('2027-01-19', '2027-01-26')).toBe(7);
  });
});

describe('running low: what some packs get her to', () => {
  it.each([
    // today, assumed left (2 days), units, target, reaches, short
    ['2026-12-07', 16, 168, '2026-12-26', '2026-12-30', false],
    ['2026-12-07', 16, 40, '2026-12-26', '2026-12-14', true],
    ['2026-12-07', 16, 104, '2026-12-21', '2026-12-22', false], // the bridge to a paid top-up (8 × 13)
  ])('from %s with %i left plus %i, aiming for %s: reaches %s (short: %s)', (today, left, units, target, reaches, short) => {
    expect(runningLowReach(today, left, units, 8, target)).toEqual({ reaches, short });
  });
});
