import type { FigureAnswer, FigureKey, FigureMode, FigureRanges, FigureView, PlanSetupView, SetupItem } from "@/lib/plans";

/**
 * What step 2 asks, and how her answers become the setup's `figures` (AC 5, 6).
 *
 * diapers → changes a day; wipes → wipes per change, and changes a day unless diapers are picked too (asked once,
 * under the diapers); formula → bottles a day and scoops per bottle, for each tin. The api checks the same rule.
 */

/** One question on step 2: a figure, for one item. changes_per_day has no variant: diapers and wipes share it. */
export interface FigureSlot {
  key: string;
  figure: FigureKey;
  variantId: string | null;
  /** The item it is asked under (its typical figure and size). */
  item: SetupItem;
}

/** One item's card on step 2: its questions, and whether its changes a day come from the diapers. */
export interface FigureGroup {
  item: SetupItem;
  slots: FigureSlot[];
  changesFromDiapers: boolean;
}

/** Her answer to one question as she gives it: Answer now (a number typed or stepped) or Not sure? (tracked). */
export interface SlotAnswer {
  mode: FigureMode | null;
  value: string;
}

export const slotKey = (figure: FigureKey, variantId: string | null): string => `${figure}:${variantId ?? ""}`;

const slot = (figure: FigureKey, item: SetupItem, shared = false): FigureSlot => {
  const variantId = shared ? null : item.variantId;
  return { key: slotKey(figure, variantId), figure, variantId, item };
};

/** The questions her picked items need, item by item, each asked once. */
export function figureGroups(picked: readonly SetupItem[]): FigureGroup[] {
  let changesAsked = false;
  const hasDiapers = picked.some((i) => i.kind === "diapers");
  return picked.map((item) => {
    if (item.kind === "formula") return { item, slots: [slot("bottles", item), slot("scoops", item)], changesFromDiapers: false };
    const slots: FigureSlot[] = [];
    // Changes a day: asked under the first diapers, or under the first wipes when there are no diapers.
    const asksChanges = !changesAsked && (item.kind === "diapers" || !hasDiapers);
    if (asksChanges) {
      slots.push(slot("changes_per_day", item, true));
      changesAsked = true;
    }
    if (item.kind === "wipes") slots.push(slot("wipes_per_change", item));
    return { item, slots, changesFromDiapers: item.kind === "wipes" && hasDiapers };
  });
}

/** The words for each question (design gate 2026-12-08: the reason sits behind "Why?"). */
export const FIGURE_COPY: Record<FigureKey, { label: string; why: string; unit: string; trackWhat: string }> = {
  changes_per_day: { label: "How many diaper changes a day?", why: "It tells us how long a pack lasts.", unit: "changes", trackWhat: "how many diapers you use" },
  wipes_per_change: { label: "How many wipes per change?", why: "With changes a day, it tells us how fast wipes go.", unit: "wipes", trackWhat: "how many wipes you use for a change" },
  bottles: { label: "How many bottles a day?", why: "With scoops per bottle, it tells us how long a tin lasts.", unit: "bottles", trackWhat: "how many bottles your baby has" },
  scoops: { label: "How many scoops per bottle?", why: "It's on the tin's feeding table.", unit: "scoops", trackWhat: "how many scoops go in each bottle" },
};

/** The typical figure for a question, from the item it is asked under (AC 16). Null: none yet. */
export function typicalFor(view: Pick<PlanSetupView, "typical">, s: FigureSlot): number | null {
  return view.typical[s.item.variantId]?.find((t) => t.figure === s.figure)?.value ?? null;
}

/** The one-line hint under a question: the typical figure for her size or stage ("Size 3 babies: about 7"). */
export function typicalText(s: FigureSlot, typical: number | null): string | null {
  if (typical === null) return null;
  const size = s.item.size;
  if (s.figure === "changes_per_day") return s.item.kind === "diapers" && size ? `${size} babies: about ${typical}` : `Most babies: about ${typical}`;
  if (s.figure === "wipes_per_change") return `Most mums: about ${typical}`;
  return size ? `${size}: about ${typical}` : `Most babies: about ${typical}`;
}

/** A whole number in the figure's range (AC 6). */
export function inRange(value: string, figure: FigureKey, ranges: FigureRanges): boolean {
  const n = Number(value);
  const { min, max } = ranges[figure];
  return value.trim() !== "" && Number.isInteger(n) && n >= min && n <= max;
}

/** Answered: Not sure?, or a number in range. */
export function slotDone(s: FigureSlot, answer: SlotAnswer | undefined, ranges: FigureRanges): boolean {
  if (!answer?.mode) return false;
  return answer.mode === "track" || inRange(answer.value, s.figure, ranges);
}

/** Her answers as the api takes them. Only the questions her picked items need. */
export function toFigureAnswers(slots: readonly FigureSlot[], answers: Readonly<Record<string, SlotAnswer>>): FigureAnswer[] {
  return slots.flatMap((s): FigureAnswer[] => {
    const a = answers[s.key];
    if (a?.mode === "track") return [{ figure: s.figure, variantId: s.variantId, mode: "track" }];
    if (a?.mode === "answer") return [{ figure: s.figure, variantId: s.variantId, mode: "answer", value: Number(a.value) }];
    return [];
  });
}

/** Answers kept from before (restart, fixed schedule: AC 13), as step 2 starts with them. Only figures with a number. */
export function keptAnswers(saved: readonly FigureView[]): Record<string, SlotAnswer> {
  return Object.fromEntries(saved.filter((f) => f.value !== null).map((f) => [slotKey(f.figure, f.figure === "changes_per_day" ? null : f.variantId), { mode: "answer", value: String(f.value) } as SlotAnswer]));
}
