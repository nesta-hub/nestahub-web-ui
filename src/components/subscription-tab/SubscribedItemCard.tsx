import { ChevronRight } from "lucide-react";
import { CARD, EstimatePill, PlanThumb } from "@/components/plans/kit";
import { packsText, type PlanItem, type PlanTabView } from "@/lib/plans";
import { brandedName } from "@/lib/subscriptionBoxes";
import { cn } from "@/lib/utils";
import { formatKobo } from "@/utils/wallet";
import { FOCUS_RING } from "./a11y";
import { itemPacks, itemWhen } from "./planItemText";

/**
 * One plan item under "Subscribed items" (design gate 2026-12-08, third round): its name and size, then only what she
 * scans for, what comes for how much and when. Usage, its source, how long it lasts and the reminder are one tap
 * away, in the item sheet (AC 37 is met by the card and its sheet together). Replaces `ItemRow` for plan items.
 */
export function SubscribedItemCard({ item, plan, onOpen }: { item: PlanItem; plan: PlanTabView; onOpen: () => void }) {
  const p = item.plan;
  const name = brandedName(item.brand, item.productName);
  const { lines, priceKobo } = itemPacks(item);
  const when = itemWhen(item, plan);
  const packs = lines.some((l) => l.quantity > 0) ? packsText(lines) : null;
  return (
    <li className={cn(CARD, "list-none")}>
      {/* Named by what it shows, starting with the item's name (WCAG 2.5.3): no aria-label that would drop the rest. */}
      <button type="button" onClick={onOpen} className={cn("w-full rounded-3xl p-4 text-left", FOCUS_RING)}>
        <span className="flex items-center gap-3">
          <PlanThumb url={item.imageUrl} className="h-11 w-11 rounded-[14px]" />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold leading-5">{name}</span>
            <span className="block text-[12.5px] text-shop-muted">{p.size ?? item.variantLabel}</span>
          </span>
          {p.estimate && <EstimatePill />}
          <ChevronRight className="h-[18px] w-[18px] shrink-0 text-[#9A8F85]" aria-hidden="true" />
        </span>
        {(packs || when) && (
          <span className="mt-3 flex items-end justify-between gap-3 border-t border-[#EEE8E1] pt-3">
            <span className="min-w-0">
              {packs && <b className="block text-[15px] leading-5">{packs}</b>}
              {when && <span className="block text-[13px] text-shop-muted">{when}</span>}
            </span>
            {packs && priceKobo !== null && <b className="shrink-0 text-[16px] leading-5">{formatKobo(priceKobo)}</b>}
          </span>
        )}
      </button>
    </li>
  );
}
