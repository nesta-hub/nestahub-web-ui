import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanApiError, andList, captionFor, clearPlanToken, dayMonth, getPlanToken, hourText, monthlyDayText, ordinal, packCountWords, packsText, plansApi, setPlanToken, type PlanKind } from './plans';

describe('captionFor: the card is tagged by what she bought (AC 1)', () => {
  it.each<[PlanKind[], string]>([
    [['diapers'], 'Never run out of diapers'],
    [['wipes'], 'Never run out of wipes'],
    [['formula'], 'Never run out of formula'],
    [['diapers', 'wipes'], 'Never run out of diapers & wipes'],
    [['diapers', 'diapers'], 'Never run out of diapers'],
    [['diapers', 'wipes', 'formula'], 'Never run out of baby essentials'],
    [[], 'Never run out'],
  ])('%j → %s', (kinds, caption) => {
    expect(captionFor(kinds)).toBe(caption);
  });
});

describe('words', () => {
  it.each([
    [1, '1st'],
    [2, '2nd'],
    [3, '3rd'],
    [11, '11th'],
    [12, '12th'],
    [13, '13th'],
    [21, '21st'],
    [22, '22nd'],
    [26, '26th'],
    [31, '31st'],
  ])('ordinal(%i) is %s', (n, text) => expect(ordinal(n)).toBe(text));

  it('the monthly day 31 is the last day of the month (AC 4); any other is its ordinal', () => {
    expect(monthlyDayText(31)).toBe('Last day of the month');
    expect(monthlyDayText(26)).toBe('26th');
  });

  it('hours, days and packs', () => {
    expect(hourText(19)).toBe('7pm');
    expect(hourText(9)).toBe('9am');
    expect(hourText(12)).toBe('12pm');
    expect(dayMonth('2026-12-26')).toBe('26 Dec');
    expect(packsText([{ quantity: 3, packLabel: 'Large pack' }, { quantity: 0, packLabel: 'Small pack' }, { quantity: 1, packLabel: 'Single pack' }])).toBe('3 × Large pack + 1 × Single pack');
  });
});

describe('plansApi', () => {
  const fetchMock = vi.fn();
  const answer = (body: unknown, status = 200) =>
    fetchMock.mockResolvedValue({ ok: status < 400, status, text: async () => JSON.stringify(body), json: async () => body });

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends her sign-in, and the plan link token kept for the visit', async () => {
    setPlanToken('plan-tok');
    answer({ show: false });
    await plansApi.offer('tok', 'NST-20417');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/plans\/offer\?orderNumber=NST-20417$/);
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(init.headers['x-plan-token']).toBe('plan-tok');
  });

  it('asks for setup by order, by token or with nothing (the tab)', async () => {
    answer({});
    await plansApi.setup('tok', { orderNumber: 'NST-1' });
    await plansApi.setup(null, { token: 'abc' });
    await plansApi.setup('tok', {});
    expect(fetchMock.mock.calls.map(([url]) => String(url).replace(/^.*\/plans/, ''))).toEqual(['/setup?orderNumber=NST-1', '/setup?token=abc', '/setup']);
  });

  it('posts the setup as JSON', async () => {
    answer({ planId: 'p' });
    await plansApi.commit('tok', { variantIds: ['v'], buyerType: 'runout', figures: [] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/plans\/setup$/);
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({ variantIds: ['v'], buyerType: 'runout', figures: [] });
  });

  it('the usage check-in (R1-5): reads with the link token, and answers with a POST carrying the plan token', async () => {
    setPlanToken('checkin-tok');
    answer({ status: 'open' });
    await plansApi.checkin.get(null, 'checkin-tok');
    await plansApi.checkin.answer(null, { answer: 'changed', bottles: 5, scoops: 4 });
    const [[getUrl, getInit], [postUrl, postInit]] = fetchMock.mock.calls;
    expect(getUrl).toMatch(/\/plans\/checkin\?token=checkin-tok$/);
    expect(getInit.method).toBe('GET');
    expect(getInit.headers['x-plan-token']).toBe('checkin-tok');
    expect(postUrl).toMatch(/\/plans\/checkin$/);
    expect(postInit.method).toBe('POST');
    expect(postInit.headers['x-plan-token']).toBe('checkin-tok');
    expect(JSON.parse(postInit.body)).toEqual({ answer: 'changed', bottles: 5, scoops: 4 });
  });

  it('a refusal becomes a PlanApiError with its code and body', async () => {
    answer({ statusCode: 400, message: 'Out of range', code: 'PLAN_FIGURE_OUT_OF_RANGE', figure: 'changes_per_day', min: 1, max: 20 }, 400);
    const error = await plansApi.preview('tok', { variantIds: ['v'], buyerType: 'runout', figures: [] }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PlanApiError);
    expect(error).toMatchObject({ status: 400, code: 'PLAN_FIGURE_OUT_OF_RANGE', message: 'Out of range', body: { min: 1, max: 20 } });
  });

  it('the plan token is kept in this tab only, and can be cleared', () => {
    setPlanToken('t');
    expect(getPlanToken()).toBe('t');
    expect(sessionStorage.getItem('nesta_plan_token')).toBe('t');
    clearPlanToken();
    expect(getPlanToken()).toBeNull();
  });
});

describe('packs in a sentence (the resume and count results)', () => {
  it.each([
    [{ label: 'Large pack', quantity: 2 }, '2 large packs'],
    [{ label: 'Small pack', quantity: 1 }, '1 small pack'],
    [{ label: 'Multipack', quantity: 2 }, '2 multipacks'],
    [{ label: '900 g tin', quantity: 2 }, '2 900 g tins'],
    [{ label: '80 wipes', quantity: 3 }, '3 80 wipes'],
    [{ label: 'NAN tin', quantity: 1 }, '1 NAN tin'],
  ])('%o reads "%s"', (pack, words) => {
    expect(packCountWords(pack)).toBe(words);
  });

  it('joins with commas and a last "and"', () => {
    expect(andList([])).toBe('');
    expect(andList(['a'])).toBe('a');
    expect(andList(['a', 'b'])).toBe('a and b');
    expect(andList(['a', 'b', 'c'])).toBe('a, b and c');
  });
});
