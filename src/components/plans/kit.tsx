import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { FOCUS_RING } from "@/components/subscription-tab/a11y";
import { Thumb } from "@/components/subscription-tab/Thumb";

/**
 * The pieces every plan screen shares (NH-55), as the approved design draws them (nestahub-design NH-53 `kit.tsx`,
 * which was itself built from the Subscription tab's styles).
 */

/** The white card an item sits in (the tab's ItemRow). */
export const CARD = "rounded-3xl bg-white shadow-[0_12px_28px_-12px_rgba(51,38,28,0.22),0_2px_8px_rgba(51,38,28,0.05)]";
/** The sage card (the tab's NextOrderCard). */
export const SAGE = "relative overflow-hidden rounded-[28px] bg-[#DDE3DA] shadow-[0_10px_24px_-14px_rgba(51,38,28,0.4)]";
/** The white-on-sage chip at the top of a card ("NEXT BASKET"). */
export const CHIP = "inline-block rounded-full bg-white/70 px-[9px] py-[3px] text-[9.5px] font-bold leading-3 tracking-[0.14em] text-[#46564A]";
/**
 * The small uppercase label over a group: "YOUR PROPOSED BASKET", "RENEWAL FREQUENCY". Shared by the plan screens and
 * the legacy Subscribe card (moved here from `subscribe-card/choice`, so that folder can go in the P5 cleanup).
 */
export const EYEBROW = "text-[10.5px] font-semibold uppercase leading-[14px] tracking-[0.16em] text-shop-muted";
/** The small caps label (the same as `EYEBROW`, in the tab's darker brown). */
export const EYEBROW_DARK = "text-[10.5px] font-semibold uppercase leading-[14px] tracking-[0.16em] text-[#6B5F55]";

/** A product picture on its plain tile; the tile alone when there is no picture. */
export function PlanThumb({ url, className }: { url: string | null | undefined; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("block shrink-0 overflow-hidden bg-[#EFEAE4]", className ?? "h-14 w-14 rounded-[18px]")}>
      <Thumb src={url} />
    </span>
  );
}

/** A small pill ("Estimate"). */
export function Pill({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "sage" | "amber" | "red" }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center whitespace-nowrap rounded-[14px] px-3 text-[12px] font-semibold",
        tone === "plain" && "border border-shop-line bg-shop-page text-shop-ink",
        tone === "sage" && "bg-[#E8EDE5] text-[#34443A]",
        tone === "amber" && "bg-[#F6EBD9] text-[#7A5418]",
        tone === "red" && "bg-[#F6E4DF] text-[#9A4A3A]",
      )}
    >
      {children}
    </span>
  );
}

/** Dates worked out from a typical figure while hers is being counted (AC 7). */
export const EstimatePill = () => <Pill tone="amber">Estimate</Pill>;

/** A one-tap choice drawn as a big rounded option (buyer type). */
export function Choice({ selected, onClick, title, sub }: { selected: boolean; onClick: () => void; title: ReactNode; sub?: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        "relative flex w-full items-start gap-3 rounded-[22px] border-2 bg-white p-4 text-left transition-colors",
        FOCUS_RING,
        selected ? "border-shop-ink" : "border-transparent shadow-[0_8px_20px_-12px_rgba(51,38,28,0.3),0_1px_4px_rgba(51,38,28,0.05)]",
      )}
    >
      <span aria-hidden="true" className={cn("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2", selected ? "border-shop-ink" : "border-[#C9BFB4]")}>
        {selected && <span className="h-2.5 w-2.5 rounded-full bg-shop-ink" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold leading-5">{title}</span>
        {sub && <span className="mt-1 block text-[13px] leading-[18px] text-shop-muted">{sub}</span>}
      </span>
    </button>
  );
}
