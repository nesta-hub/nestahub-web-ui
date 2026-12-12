import { Check, Plus } from "lucide-react";
import { CARD, PlanThumb } from "@/components/plans/kit";
import { FOCUS_RING } from "@/components/subscription-tab/a11y";
import type { PlanCatalogItem } from "@/lib/plans";
import { brandedName } from "@/lib/subscriptionBoxes";
import { cn } from "@/lib/utils";
import { formatKobo } from "@/utils/wallet";

/**
 * One product and size that can go on a plan (design `add-items`): its picture, name, size and main pack, the plan
 * price with the normal price struck through, then Add / Added. One already on her plan says so and can't be added.
 */
export function PlanCatalogTile({ item, picked, onToggle }: { item: PlanCatalogItem; picked: boolean; onToggle: () => void }) {
  const name = brandedName(item.brand, item.productName);
  return (
    <li className={cn(CARD, "flex list-none flex-col p-3")}>
      <PlanThumb url={item.imageUrl} className="aspect-square w-full rounded-[18px]" />
      <b className="mt-2.5 text-[14px] leading-[18px]">{name}</b>
      <span className="text-[12px] text-shop-muted">{[item.size, item.packLabel].filter(Boolean).join(" · ")}</span>
      <span className="mt-1 text-[13.5px]">
        <b>{formatKobo(item.planPriceKobo)}</b>{" "}
        {item.priceKobo > item.planPriceKobo && <span className="text-[12px] text-shop-muted line-through">{formatKobo(item.priceKobo)}</span>}
      </span>
      {item.onPlan ? (
        <span className="mt-2.5 flex h-10 items-center justify-center gap-1 rounded-full bg-[#E8EDE5] text-[13px] font-semibold text-[#34443A]">
          <Check className="h-4 w-4" aria-hidden="true" /> On your plan
        </span>
      ) : !item.available ? (
        <span className="mt-2.5 flex h-10 items-center justify-center rounded-full bg-[#EFEAE4] text-[13px] font-semibold text-shop-muted">Out of stock</span>
      ) : (
        <button
          type="button"
          aria-pressed={picked}
          aria-label={`${picked ? "Added" : "Add"}: ${name}${item.size ? ` ${item.size}` : ""}`}
          onClick={onToggle}
          className={cn(
            "mt-2.5 flex h-10 items-center justify-center gap-1 rounded-full border-2 text-[13.5px] font-semibold",
            FOCUS_RING,
            picked ? "border-shop-cta bg-shop-cta text-shop-cream" : "border-[#CFC5BA] bg-white",
          )}
        >
          {picked ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
          {picked ? "Added" : "Add"}
        </button>
      )}
    </li>
  );
}
