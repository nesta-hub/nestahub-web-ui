import { useEffect, useState } from "react";
import { Info } from "lucide-react";
import { useCart } from "@/contexts/CartContext";
import { cn } from "@/lib/utils";

/**
 * "Auto-renew is now a plan" (NH-55 P5, AC 41a; design `cart-migrated`): shown once, the first time she opens a cart
 * whose lines were on auto-renew when plans came on. Those lines are now normal items at the normal price; she can set
 * up a plan after she pays. Once shown it is not shown again (it stays on the cart she is looking at).
 */
export function AutoRenewNotice({ className }: { className?: string }) {
  const { autoRenewNotice, seeAutoRenewNotice } = useCart();
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (autoRenewNotice === null) return;
    setCount(autoRenewNotice);
    seeAutoRenewNotice();
  }, [autoRenewNotice, seeAutoRenewNotice]);

  if (!count) return null;
  return (
    <div role="status" className={cn("flex gap-2.5 rounded-[18px] border border-[#E7D6B8] bg-[#FBF3E4] p-4 text-[13.5px] leading-5 text-[#5A4632]", className)}>
      <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>
        <b className="block font-semibold text-shop-ink">Auto-renew is now a plan</b>
        {count === 1 ? "This item is at the normal price." : `These ${count} items are at the normal price.`} Set up a plan after you pay.
      </span>
    </div>
  );
}
