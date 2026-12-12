import { kindName, kindTitle, kindsWords, type PackLine, type PlanItem, type PlanKind, type PlanTabView } from "@/lib/plans";
import { formatDay } from "@/lib/subscriptionBoxes";

/**
 * What the plan tab says about an item (NH-55 P3), shared by its card, the top card and the sheets.
 */

/** Her usual packs of an item when nothing is planned for it (paused, fixed): her quantity of her main pack. */
function usualLines(item: PlanItem): PackLine[] {
  const p = item.plan;
  const pack = p.packs.find((pk) => pk.variantId === item.variantId) ?? p.packs.find((pk) => pk.main);
  if (!pack) return [];
  return [{ variantId: pack.variantId, packLabel: pack.packLabel, unitsPerPack: pack.unitsPerPack, quantity: item.quantity, planPriceKobo: item.unitPriceKobo, lineTotalKobo: item.quantity * item.unitPriceKobo }];
}

/** What comes and what it costs: the next delivery's packs, else the next basket's, else her usual packs. */
export function itemPacks(item: PlanItem): { lines: PackLine[]; priceKobo: number | null } {
  const p = item.plan;
  if (p.usageMode !== "fixed" && p.next) return { lines: p.next.lines, priceKobo: p.next.totalKobo };
  if (p.usageMode !== "fixed" && p.basket && p.basket.lines.some((l) => l.quantity > 0)) return { lines: p.basket.lines, priceKobo: p.basket.priceKobo };
  const lines = usualLines(item);
  return { lines, priceKobo: lines.length ? item.quantity * item.unitPriceKobo : null };
}

/** The item is waiting for her to turn it back on: paused by her, or the whole plan paused (AC 34). */
export const isPaused = (item: PlanItem, plan: PlanTabView): boolean => item.status === "paused" || plan.screen === "paused";

/** When it comes: "Delivery Mon 21 Dec", "Delivery Mon 21 Dec (kept)" (AC 25a), "Enough until …" (D6), or "Paused". */
export function itemWhen(item: PlanItem, plan: PlanTabView): string | null {
  const p = item.plan;
  if (isPaused(item, plan)) return "Paused";
  if (p.usageMode === "fixed") return item.nextDue ? `Delivery ${formatDay(item.nextDue)}` : null;
  if (p.next) {
    const delivery = plan.next?.kind === "deliveries" ? plan.next.deliveries.find((d) => d.subscriptionIds.includes(item.id)) : undefined;
    return `Delivery ${formatDay(p.next.date)}${delivery?.cause === "kept_split" ? " (kept)" : ""}`;
  }
  if (p.enoughUntil) return `Enough until ${formatDay(p.enoughUntil)}`;
  if (p.basket?.enoughUntil) return `Enough until ${formatDay(p.basket.enoughUntil)}`;
  if (p.runOutDate) return `Runs out ${formatDay(p.runOutDate)}`;
  return null;
}

/** "Diapers & wipes" for the items with these ids, in her items' order; "Your items" when none are known. */
export function kindsOf(ids: readonly string[], items: readonly PlanItem[], capital = true): string {
  const kinds: PlanKind[] = items.filter((i) => ids.includes(i.id)).map((i) => i.plan.kind);
  const words = kindsWords(kinds);
  if (!words) return capital ? "Your items" : "your items";
  return capital ? words[0].toUpperCase() + words.slice(1) : words;
}

/** "Diapers", "Wipes", "Formula": an item's kind as a title. */
export const itemTitle = (item: PlanItem): string => kindTitle(item.plan.kind);

/** "diapers": an item's kind in a sentence. */
export const itemWord = (item: PlanItem): string => kindName(item.plan.kind);
