import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { Choice, CARD, PlanThumb } from "@/components/plans/kit";
import { FOCUS_RING } from "@/components/subscription-tab/a11y";
import { brandedName } from "@/lib/subscriptionBoxes";
import { captionFor, ordinal, type BuyerType, type SetupItem } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { DAYS, type DayChoice } from "./days";
import { BarButton, StepTitle, StickyBar } from "./StepHeader";

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn("flex h-11 items-center gap-1.5 rounded-full border-2 px-4 text-[14px] font-semibold", FOCUS_RING, on ? "border-shop-ink bg-shop-ink text-shop-cream" : "border-shop-line bg-white text-shop-ink")}
    >
      {children}
    </button>
  );
}

/** 1–31 as a grid of tappable days: nothing to type (design gate 2026-12-08). 29–31 become the last day in shorter months. */
export function DayGrid({ value, onChange }: { value: number | null; onChange: (day: number) => void }) {
  return (
    <div className="mt-3 rounded-[22px] bg-white p-3 shadow-[0_8px_20px_-12px_rgba(51,38,28,0.3)]">
      <div role="radiogroup" aria-label="Day of the month" className="grid grid-cols-7 gap-1.5">
        {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
          <button
            key={d}
            type="button"
            role="radio"
            aria-checked={value === d}
            aria-label={`${ordinal(d)} of the month`}
            onClick={() => onChange(d)}
            className={cn(
              "flex aspect-square items-center justify-center rounded-full text-[14px] font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-shop-ink",
              value === d ? "bg-shop-ink text-shop-cream" : "text-shop-ink hover:bg-[#EFEAE4]",
            )}
          >
            {d}
          </button>
        ))}
      </div>
      {value !== null && value >= 29 && <p className="mt-2 px-1 text-[12.5px] text-shop-muted">Shorter months: the last day.</p>}
    </div>
  );
}

/**
 * The day chips (AC 4): 25th, 26th · suggested, 28th, Last day of the month, Other day → the 1–31 grid. Shared by
 * setup step 1 and the tab's "How you buy" sheet.
 */
export function DayChips({ labelledBy, day, otherDay, onDay, suggestedDay, gridRef }: { labelledBy: string; day: DayChoice; otherDay: number | null; onDay: (day: DayChoice, otherDay: number | null) => void; suggestedDay: number; gridRef?: RefObject<HTMLDivElement> }) {
  return (
    <>
      <div role="radiogroup" aria-labelledby={labelledBy} className="flex flex-wrap gap-2">
        {DAYS.map((d) => (
          <Chip key={d.key} on={day === d.key} onClick={() => onDay(d.key, d.key === "other" ? otherDay : null)}>
            {d.key === "other" && day === "other" && otherDay ? ordinal(otherDay) : d.label}
            {d.day === suggestedDay && d.key !== "last" && <span className={cn("text-[11px] font-medium", day === d.key ? "text-shop-cream/80" : "text-shop-muted")}>· suggested</span>}
          </Chip>
        ))}
      </div>
      {day === "other" && (
        <div ref={gridRef} className="scroll-mb-36">
          <DayGrid value={otherDay} onChange={(n) => onDay("other", n)} />
        </div>
      )}
    </>
  );
}

interface Props {
  items: SetupItem[];
  picked: string[];
  onPick: (variantIds: string[]) => void;
  buyer: BuyerType | null;
  onBuyer: (buyer: BuyerType) => void;
  day: DayChoice;
  otherDay: number | null;
  onDay: (day: DayChoice, otherDay: number | null) => void;
  /** The day marked "suggested" (settings; the 26th). */
  suggestedDay: number;
  onContinue: () => void;
}

const NOT_ELIGIBLE: Record<NonNullable<SetupItem["reason"]>, string> = {
  already_on_plan: "Already on your plan",
  no_pack_data: "Can't go on a plan yet",
  not_subscribable: "Can't go on a plan",
};

/**
 * Step 1 (AC 1, 3, 4): her items, every eligible one ticked, then how she likes to stock up. Nothing is chosen for
 * her: Continue waits until she picks Once a month or When it runs out (and, for Once a month, a day).
 */
export function BuyerTypeStep({ items, picked, onPick, buyer, onBuyer, day, otherDay, onDay, suggestedDay, onContinue }: Props) {
  const dayRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  // Picking Once a month, or Other day, glides the new choices fully into view (design gate 2026-12-08).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const target = day === "other" ? gridRef.current : dayRef.current;
    if (buyer === "monthly") target?.scrollIntoView?.({ behavior: "smooth", block: "end" });
  }, [buyer, day]);

  const pickedItems = items.filter((i) => picked.includes(i.variantId));
  const dayOk = day !== "other" || otherDay !== null;
  const ready = picked.length > 0 && buyer !== null && (buyer === "runout" || dayOk);
  const hint = !buyer ? "Choose how you like to buy." : buyer === "monthly" && !dayOk ? "Pick a day." : undefined;

  return (
    <>
      <div className="px-5 pt-5">
        <StepTitle>{captionFor(pickedItems.map((i) => i.kind))}</StepTitle>

        <ul className="mt-5 flex flex-col gap-2.5" aria-label="Items for your plan">
          {items.map((item) => {
            const on = picked.includes(item.variantId);
            const id = `pick-${item.variantId}`;
            return (
              <li key={item.variantId} className={cn(CARD, "flex items-center gap-3 p-3", !item.eligible && "opacity-60")}>
                <PlanThumb url={item.imageUrl} className="h-11 w-11 rounded-[14px]" />
                <label htmlFor={id} className={cn("min-w-0 flex-1", item.eligible && "cursor-pointer")}>
                  <span className="block text-[14.5px] font-semibold leading-5">{brandedName(item.brand, item.productName)}</span>
                  <span className="block text-[12.5px] leading-[17px] text-shop-muted">{item.eligible ? (item.size ?? item.variantLabel) : NOT_ELIGIBLE[item.reason ?? "not_subscribable"]}</span>
                </label>
                <input
                  id={id}
                  type="checkbox"
                  checked={on}
                  disabled={!item.eligible}
                  onChange={() => onPick(on ? picked.filter((p) => p !== item.variantId) : [...picked, item.variantId])}
                  className="h-6 w-6 shrink-0 cursor-pointer rounded-md accent-[#33261C] disabled:cursor-not-allowed"
                />
              </li>
            );
          })}
        </ul>
        {picked.length === 0 && (
          <p role="status" className="mt-2 text-[12.5px] text-[#9A4A3A]">
            Pick at least one.
          </p>
        )}

        <h3 className="mb-3 mt-7 text-[17px] font-bold" id="buyer-q">
          How would you like to stock up?
        </h3>
        <div role="radiogroup" aria-labelledby="buyer-q" className="flex flex-col gap-2.5">
          <Choice selected={buyer === "monthly"} onClick={() => onBuyer("monthly")} title="Once a month" sub="Get enough at once to last the whole month" />
          <Choice selected={buyer === "runout"} onClick={() => onBuyer("runout")} title="When it runs out" sub="Restock each item as it's about to finish" />
        </div>

        {buyer === "monthly" && (
          <div className="mt-6 scroll-mb-36" ref={dayRef}>
            <h3 className="mb-3 text-[17px] font-bold" id="day-q">
              Which day?
            </h3>
            <DayChips labelledBy="day-q" day={day} otherDay={otherDay} onDay={onDay} suggestedDay={suggestedDay} gridRef={gridRef} />
          </div>
        )}
      </div>
      <StickyBar hint={hint}>
        <BarButton disabled={!ready} onClick={onContinue}>
          Continue
        </BarButton>
      </StickyBar>
    </>
  );
}
