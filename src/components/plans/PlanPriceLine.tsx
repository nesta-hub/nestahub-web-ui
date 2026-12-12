import { RefreshCw } from "lucide-react";
import { formatPrice } from "@/lib/api";
import { cn } from "@/lib/utils";

/**
 * The product page's one line about plans (v3.3, AC 9 and 9a; spec §5.2; design `product`): "Never run out: set up a
 * plan after your order. Plan price ₦X." No input: subscribing happens after a paid order. The price is the selected
 * pack's plan price (`subscriptionPrice ?? price`, contract §12), so it follows the pack she picks. Nothing for a pack
 * that can't go on a plan (design `product-not-subscribable`).
 */
export function PlanPriceLine({ variant, className }: { variant: { isSubscribable?: boolean; price: number; subscriptionPrice?: number | null } | null | undefined; className?: string }) {
  if (!variant?.isSubscribable) return null;
  const planPrice = variant.subscriptionPrice ?? variant.price;
  return (
    <p className={cn("flex items-start gap-2.5 rounded-[18px] bg-[#E8EDE5] px-4 py-3 text-[13.5px] leading-5 text-[#34443A]", className)}>
      <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-[#46564A]" aria-hidden="true" />
      <span>
        <b className="font-semibold text-shop-ink">Never run out:</b> set up a plan after your order. Plan price {formatPrice(planPrice)}.
      </span>
    </p>
  );
}
