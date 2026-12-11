/**
 * Plans ("Never run out"): the API client and the shapes it returns (NH-55 P2).
 *
 * Mirrors notes/plans-api-contract.md and api src/app/subscription-plans/plan-view.ts: change one, change the
 * others. Money is kobo. Days are Lagos calendar days ("2026-12-21"); moments are ISO strings. Every view that
 * drives maths on the page carries the server's `today`, so the page never uses the device's clock for them.
 *
 * Three ways in: a sign-in (Authorization: Bearer), a reminder's box link (x-box-token), or a plan link from an
 * email or ops (x-plan-token). A plan link's token is kept for the visit only, like a box link's.
 */

import { getBoxToken, getPlanToken, type SubscribedItem } from './subscriptionBoxes';

// The plan link's token is kept beside the box link's, in subscriptionBoxes.ts.
export { clearPlanToken, getPlanToken, setPlanToken } from './subscriptionBoxes';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

// ---- the shapes ------------------------------------------------------------------------

export type Ymd = string;
export type Iso = string;
export type PlanKind = 'diapers' | 'wipes' | 'formula';
export type BuyerType = 'monthly' | 'runout';
export type PlanState = 'setup' | 'tracking' | 'active' | 'fixed' | 'paused' | 'stopped' | 'stopped_staff' | 'setup_cancelled';
export type UsageSource = 'counted' | 'answered' | 'typical' | 'corrected' | 'fixed';
export type UsageMode = 'usage' | 'fixed';
export type FigureKey = 'changes_per_day' | 'wipes_per_change' | 'bottles' | 'scoops';
export type FigureMode = 'answer' | 'track';
export type LeftAnswer = 'out' | 'few' | 'week' | 'two_weeks';
export type LinePurpose = 'cycle' | 'topup' | 'bridge';

/** One pack of a plan item's group (same product, same plan size). */
export interface PackOption {
  variantId: string;
  packLabel: string;
  unitsPerPack: number;
  planPriceKobo: number;
  priceKobo: number;
  available: boolean;
  main: boolean;
}

/** A quantity of one pack, as chosen or suggested. */
export interface PackLine {
  variantId: string;
  packLabel: string;
  unitsPerPack: number;
  quantity: number;
  planPriceKobo: number;
  lineTotalKobo: number;
}
export interface PackLineInput {
  variantId: string;
  quantity: number;
}

/** Product facts every plan screen shows. */
export interface PlanProductInfo {
  productId: string;
  productName: string;
  brand: string | null;
  kind: PlanKind;
  /** "Size 3", "Stage 1", "Fragrance free". */
  size: string | null;
  /** "Size 3 · 6–10 kg". */
  variantLabel: string | null;
  imageUrl: string | null;
}

export type FigureRanges = Record<FigureKey, { min: number; max: number }>;

/** The figure ranges (AC 6). The server sends the same table with setup and count. */
export const FIGURE_RANGES: FigureRanges = {
  changes_per_day: { min: 1, max: 20 },
  wipes_per_change: { min: 1, max: 10 },
  bottles: { min: 1, max: 10 },
  scoops: { min: 1, max: 10 },
};

/** A typical figure (AC 16). `value` null: none yet, the stepper starts empty. */
export interface TypicalFigure {
  figure: FigureKey;
  value: number | null;
  source: 'ops' | 'average';
  mums: number;
  threshold: number;
}

/** One figure as stored. */
export interface FigureView {
  figure: FigureKey;
  variantId: string | null;
  subscriptionId: string | null;
  mode: FigureMode;
  value: number | null;
  source: 'answered' | 'typical' | 'tracked' | null;
  status: 'pending' | 'complete' | 'missing';
  day1: { value: number; at: Iso; day: Ymd } | null;
  day2: { value: number; at: Iso; day: Ymd } | null;
  rule: 'single' | 'mean' | 'higher' | null;
}

/** One answer from step 2: a number now, or "Not sure?" (tracked over 2 evenings). */
export interface FigureAnswer {
  figure: FigureKey;
  /** Null for changes_per_day (shared by diapers and wipes); the wipes or formula item's variant otherwise. */
  variantId: string | null;
  mode: FigureMode;
  value?: number;
}

// ---- the order page offer (§4) ----

export interface OfferItem extends PlanProductInfo {
  variantId: string;
  quantity: number;
  packLabel: string | null;
}

export interface PlanOffer {
  /** True: the "Never run out" card (variant A). False: today's screen (variant B). The server applies the 2-order cap. */
  show: boolean;
  reason: 'offer' | 'cap_reached' | 'nothing_eligible' | 'all_on_plan' | 'not_shop_order' | 'order_not_paid';
  orderNumber: string;
  hasPlan: boolean;
  kinds: PlanKind[];
  items: OfferItem[];
  setupPath: string;
  viewsBefore: number;
}

// ---- setup (§5) ----

export type SetupMode = 'new' | 'add' | 'restart' | 'fixed_count';

export interface SetupItem extends PlanProductInfo {
  variantId: string;
  subscriptionId: string | null;
  eligible: boolean;
  reason: 'already_on_plan' | 'no_pack_data' | 'not_subscribable' | null;
  preselected: boolean;
  bought: PackLine[];
  packs: PackOption[];
  gramsPerScoop: number | null;
  stock: { anchorDate: Ymd | null; anchorUnits: number; from: 'this_order' | 'latest_order' | 'none'; delivered: boolean };
}

export interface PlanSetupView {
  today: Ymd;
  status: 'ready' | 'nothing';
  mode: SetupMode;
  source: 'order_page' | 'email' | 'ops_link' | 'tab' | 'migration' | 'add_items';
  viaLink: boolean;
  orderNumber: string | null;
  customer: { firstName: string; whatsappNumber: string | null; phone: string | null; whatsappOptedOut: boolean };
  plan: { id: string; state: PlanState; buyerType: BuyerType | null; monthlyDay: number | null; noWhatsapp: boolean } | null;
  items: SetupItem[];
  /** Keyed by each item's variantId: the typical figures that item can need. */
  typical: Record<string, TypicalFigure[]>;
  savedFigures: FigureView[];
  figureRanges: FigureRanges;
  settings: { suggestedMonthlyDay: number; bufferUnconfirmedDays: number; bufferConfirmedDays: number; shareWindowDays: number; eveningHour: number };
}

export interface PlanSetupInput {
  orderNumber?: string;
  variantIds: string[];
  buyerType: BuyerType;
  monthlyDay?: number;
  figures: FigureAnswer[];
  topUp?: 'add' | 'declined';
  basketOverrides?: Record<string, PackLineInput[]>;
  remindTopUp?: boolean;
  whatsappNumber?: string;
  noWhatsapp?: boolean;
}

/** Adding items to a live plan (setup mode `add`): no buyer type or day, they are the plan's. */
export type AddItemsInput = Omit<PlanSetupInput, 'buyerType' | 'monthlyDay'>;

export interface ItemMaths {
  dailyUse: number;
  stockAnchorDate: Ymd | null;
  stockAnchorUnits: number;
  bufferDays: number;
}

export interface BasketMaths {
  dailyUse: number;
  deliveryDate: Ymd;
  leftoverAtDelivery: number;
  nextMonthlyDate: Ymd;
  packs: PackOption[];
}

export interface PreviewItem extends PlanProductInfo {
  variantId: string;
  subscriptionId: string | null;
  dailyUse: number;
  estimate: boolean;
  stock: { anchorDate: Ymd | null; anchorUnits: number };
  runOutDate: Ymd | null;
  maths: ItemMaths;
}

export interface PreviewDelivery {
  date: Ymd;
  reminderDate: Ymd;
  late: boolean;
  variantIds: string[];
  lines: PackLine[];
  totalKobo: number;
}

export interface TopUpView {
  status: 'proposed' | 'added' | 'paid' | 'declined';
  deliveryDate: Ymd;
  reminderDate: Ymd | null;
  payLinkNow: boolean;
  lastsTo: Ymd;
  items: Array<{ variantId: string; subscriptionId: string | null; runOutDate: Ymd; lines: PackLine[] }>;
  totalKobo: number;
  boxId: string | null;
}

export interface BasketItemView {
  variantId: string;
  subscriptionId: string | null;
  lines: PackLine[];
  suggested: PackLine[];
  overridden: boolean;
  unitsTotal: number;
  priceKobo: number;
  coversTo: Ymd;
  shortDays: number;
  enoughUntil: Ymd | null;
  topupReminderDate: Ymd | null;
  changed: { reason: 'usage' | 'size' | 'stage' | 'stock'; priceDiffKobo: number } | null;
  maths: BasketMaths;
}

export interface BasketView {
  date: Ymd;
  reminderDate: Ymd | null;
  payBy: Iso | null;
  items: BasketItemView[];
  totalKobo: number;
  coversTo: Ymd;
  boxId: string | null;
}

/** What a plan would look like (setup step 3), or looks like once committed. */
export interface PlanPlanView {
  today: Ymd;
  buyerType: BuyerType;
  monthlyDay: number | null;
  firstMonthlyDate: Ymd | null;
  nextMonthlyDate: Ymd | null;
  estimate: boolean;
  items: PreviewItem[];
  deliveries: PreviewDelivery[];
  topUp: TopUpView | null;
  basket: BasketView | null;
  deliveryFeeKobo: number | null;
  firstReminderDate: Ymd | null;
}

export interface PlanSetupResult {
  planId: string;
  state: 'tracking' | 'active';
  tracking: { firstEvening: Ymd; secondEvening: Ymd; hour: number; channel: 'whatsapp' | 'email' } | null;
  plan: PlanPlanView;
}

// ---- the tab (§6) ----

export interface SizeSwitchView {
  subscriptionId: string;
  fromSize: string;
  toSize: string;
  switchedAt: Iso;
  undoUntil: Iso;
}

export interface PlanDelivery {
  date: Ymd;
  boxId: string | null;
  subscriptionIds: string[];
  reminderDate: Ymd | null;
  payBy: Iso | null;
  late: boolean;
  totalKobo: number | null;
  canPay: boolean;
  cause: 'kept_split' | 'moved_not_yet' | 'moved_running_low' | null;
  movedAnswer: LeftAnswer | null;
}

export type PlanNext =
  | {
      kind: 'basket';
      date: Ymd;
      boxId: string | null;
      coversTo: Ymd;
      estimate: boolean;
      reminderDate: Ymd | null;
      payBy: Iso | null;
      items: Array<{ subscriptionId: string; lines: PackLine[]; priceKobo: number }>;
      extras: Array<{ lineId: string; variantId: string; productName: string; quantity: number; lineTotalKobo: number }>;
      totalKobo: number;
      deliveryFeeKobo: number | null;
      topUp: TopUpView | null;
      canAddExtras: boolean;
    }
  | { kind: 'enough'; until: Ymd; nextMonthlyDate: Ymd }
  | { kind: 'deliveries'; deliveries: PlanDelivery[]; split: boolean };

export type PlanScreen = 'empty' | 'unfinished' | 'tracking' | 'fixed' | 'paused' | 'active';

export interface PlanTabView {
  today: Ymd;
  id: string | null;
  state: PlanState | null;
  screen: PlanScreen;
  buyerType: BuyerType | null;
  monthlyDay: number | null;
  firstMonthlyDate: Ymd | null;
  nextMonthlyDate: Ymd | null;
  noWhatsapp: boolean;
  tracking: { eveningNumber: 1 | 2; nextEvening: Ymd; hour: number; channel: 'whatsapp' | 'email'; figures: FigureView[] } | null;
  setupCancelled: { at: Iso; answersKept: true } | null;
  paused: { at: Iso; bySystem: boolean; silentCycles: number } | null;
  sizeSwitches: SizeSwitchView[];
  next: PlanNext | null;
  empty: { fromLastOrder: OfferItem[]; orderNumber: string | null } | null;
  settings: { sizeCheckWeeks: number; feedCheckWeeks: number; bufferUnconfirmedDays: number; bufferConfirmedDays: number };
}

/** A plan item's own block on the tab's item (`ItemView.plan`). Null for a legacy item. */
export interface PlanItemView extends PlanProductInfo {
  usageMode: UsageMode;
  dailyUse: number | null;
  usageSource: UsageSource | null;
  usageSourceAt: Iso | null;
  usageConfirmed: boolean;
  estimate: boolean;
  figures: FigureView[];
  stock: { anchorDate: Ymd; anchorUnits: number } | null;
  runOutDate: Ymd | null;
  next: { date: Ymd; boxId: string | null; purpose: LinePurpose; lines: PackLine[]; totalKobo: number; reminderDate: Ymd | null } | null;
  basket: BasketItemView | null;
  enoughUntil: Ymd | null;
  topUp: TopUpView | null;
  packs: PackOption[];
  sizeSwitch: SizeSwitchView | null;
  lastCorrection: { reason: string; answer: LeftAnswer | null; at: Iso } | null;
  maths: ItemMaths;
}

/** A tab item with its plan block (a plan item, not a legacy one). */
export type PlanItem = SubscribedItem & { plan: PlanItemView };

export const isPlanItem = (item: SubscribedItem): item is PlanItem => !!item.plan;

// ---- web count (§8) ----

export interface CountFigure {
  figure: FigureKey;
  variantId: string | null;
  item: PlanProductInfo;
  min: number;
  max: number;
  typical: number | null;
  saved: number | null;
}

export interface CountResult {
  items: Array<{
    subscriptionId: string;
    kind: PlanKind;
    dailyUse: number;
    runOutDate: Ymd | null;
    deliveryDate: Ymd | null;
    reminderDate: Ymd | null;
    basket: { date: Ymd; coversTo: Ymd } | null;
  }>;
  topUp: TopUpView | null;
}

export interface CountView {
  today: Ymd;
  /** open: an evening is due and not answered; waiting: the first evening is a later day; done: all in; closed: cancelled or moved on. */
  status: 'open' | 'waiting' | 'done' | 'closed';
  evening: 1 | 2 | null;
  eveningDay: Ymd | null;
  nextEvening: Ymd | null;
  figures: CountFigure[];
  result: CountResult | null;
}

export interface CountInput {
  answers: Array<{ figure: FigureKey; variantId: string | null; value: number }>;
}

// ---- errors ----------------------------------------------------------------------------

/** An answer from the API that was not a success. `code` is the machine-readable reason, when there is one. */
export class PlanApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly body?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'PlanApiError';
  }
}

/** The codes the plan screens act on (contract §13). */
export const PLAN_CODES = {
  linkInvalid: 'PLAN_LINK_INVALID',
  signInRequired: 'PLAN_SIGN_IN_REQUIRED',
  linkOtherAccount: 'PLAN_LINK_OTHER_ACCOUNT',
  figureOutOfRange: 'PLAN_FIGURE_OUT_OF_RANGE',
  figuresMissing: 'PLAN_FIGURES_MISSING',
  monthlyDayRequired: 'PLAN_MONTHLY_DAY_REQUIRED',
  topUpChoiceRequired: 'PLAN_TOPUP_CHOICE_REQUIRED',
  whatsappRequired: 'PLAN_WHATSAPP_REQUIRED',
  whatsappInvalid: 'PLAN_WHATSAPP_INVALID',
  basketInvalid: 'PLAN_BASKET_INVALID',
  basketEmpty: 'PLAN_BASKET_EMPTY',
  stateConflict: 'PLAN_STATE_CONFLICT',
  itemNotEligible: 'PLAN_ITEM_NOT_ELIGIBLE',
  orderNotEligible: 'PLAN_ORDER_NOT_ELIGIBLE',
  planRequired: 'PLAN_REQUIRED',
  countClosed: 'PLAN_COUNT_CLOSED',
  countNotDue: 'PLAN_COUNT_NOT_DUE',
} as const;

// ---- the calls -------------------------------------------------------------------------

type Json = Record<string, unknown> | unknown[];

async function planFetch<T>(path: string, accessToken: string | null | undefined, init: { method?: string; body?: Json } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const box = getBoxToken();
  if (box) headers['x-box-token'] = box;
  const plan = getPlanToken();
  if (plan) headers['x-plan-token'] = plan;
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(`${API_BASE_URL}/plans${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const message = Array.isArray(body.message) ? body.message.join(', ') : typeof body.message === 'string' ? body.message : 'Something went wrong';
    throw new PlanApiError(message, response.status, typeof body.code === 'string' ? body.code : undefined, body);
  }
  const text = await response.text();
  return (text ? JSON.parse(text) : {}) as T;
}

/** Where setup is opened from: an order (order page), a link's token, or nothing (the tab). */
export interface SetupSource {
  orderNumber?: string;
  token?: string;
  variantIds?: string[];
}

function setupQuery({ orderNumber, token, variantIds }: SetupSource): string {
  const params = new URLSearchParams();
  if (orderNumber) params.set('orderNumber', orderNumber);
  if (token) params.set('token', token);
  if (variantIds?.length) params.set('variantIds', variantIds.join(','));
  const query = params.toString();
  return query ? `?${query}` : '';
}

export const plansApi = {
  /** The order page's "Never run out" card: shown or not, and for what. Recording the view is the server's job. */
  offer: (accessToken: string | null | undefined, orderNumber: string) => planFetch<PlanOffer>(`/offer?orderNumber=${encodeURIComponent(orderNumber)}`, accessToken),

  setup: (accessToken: string | null | undefined, source: SetupSource) => planFetch<PlanSetupView>(`/setup${setupQuery(source)}`, accessToken),

  /** What the plan would look like. Writes nothing. */
  preview: (accessToken: string | null | undefined, input: PlanSetupInput) =>
    planFetch<PlanPlanView>('/setup/preview', accessToken, { method: 'POST', body: input as unknown as Json }),

  commit: (accessToken: string | null | undefined, input: PlanSetupInput) =>
    planFetch<PlanSetupResult>('/setup', accessToken, { method: 'POST', body: input as unknown as Json }),

  /** Setup mode `add` (she already has a live plan): the same steps without the first, saved through add-items. */
  previewAddItems: (accessToken: string | null | undefined, input: AddItemsInput) =>
    planFetch<PlanPlanView>('/add-items/preview', accessToken, { method: 'POST', body: input as unknown as Json }),

  addItems: (accessToken: string | null | undefined, input: AddItemsInput) =>
    planFetch<PlanSetupResult>('/add-items', accessToken, { method: 'POST', body: input as unknown as Json }),

  count: (accessToken: string | null | undefined, token?: string) =>
    planFetch<CountView>(token ? `/count?token=${encodeURIComponent(token)}` : '/count', accessToken),

  saveCount: (accessToken: string | null | undefined, input: CountInput) =>
    planFetch<CountView>('/count', accessToken, { method: 'POST', body: input as unknown as Json }),
};

// ---- words the plan screens share ------------------------------------------------------

const KIND_NAME: Record<PlanKind, string> = { diapers: 'diapers', wipes: 'wipes', formula: 'formula' };

/** "diapers", "wipes", "formula". */
export const kindName = (kind: PlanKind): string => KIND_NAME[kind];

/** "Diapers", "Wipes", "Formula". */
export const kindTitle = (kind: PlanKind): string => KIND_NAME[kind][0].toUpperCase() + KIND_NAME[kind].slice(1);

/**
 * The card's caption, tagged by what she bought (design gate, 2026-12-08): one kind names it, two are joined with
 * "&", three or more become "baby essentials".
 */
export function captionFor(kinds: readonly PlanKind[]): string {
  const names = [...new Set(kinds)].map(kindName);
  if (names.length === 0) return 'Never run out';
  if (names.length === 1) return `Never run out of ${names[0]}`;
  if (names.length === 2) return `Never run out of ${names[0]} & ${names[1]}`;
  return 'Never run out of baby essentials';
}

/** "1st", "2nd", "23rd", "26th". */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  if (n % 10 === 1) return `${n}st`;
  if (n % 10 === 2) return `${n}nd`;
  if (n % 10 === 3) return `${n}rd`;
  return `${n}th`;
}

/** Her monthly day in words: "26th", or "Last day of the month" for 31 (in shorter months, 29–31 are the last day). */
export function monthlyDayText(day: number): string {
  return day === 31 ? 'Last day of the month' : ordinal(day);
}

/** "7pm" for 19, "12pm" for 12. */
export function hourText(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}${hour < 12 ? 'am' : 'pm'}`;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "26 Dec" for "2026-12-26" (no weekday: the basket heading). */
export function dayMonth(ymd: Ymd): string {
  const [, m, d] = ymd.split('-').map(Number);
  return `${d} ${MONTH_NAMES[m - 1]}`;
}

/** "3 × Large pack + 1 × Small pack" for the packs of one item. Packs with none are left out. */
export function packsText(lines: readonly Pick<PackLine, 'quantity' | 'packLabel'>[]): string {
  return lines
    .filter((l) => l.quantity > 0)
    .map((l) => `${l.quantity} × ${l.packLabel}`)
    .join(' + ');
}
