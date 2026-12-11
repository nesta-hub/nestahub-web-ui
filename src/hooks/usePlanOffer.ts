import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { usePlansStatus } from "@/hooks/useSubscribeEnabled";
import { plansApi, type PlanOffer } from "@/lib/plans";

/** The offer to show (variant A), `'loading'` while the answer is on its way, or null for today's screen (variant B). */
export type PlanOfferState = PlanOffer | "loading" | null;

/**
 * Should the order-placed screen carry the "Never run out" card (AC 1)? The server decides, cap included: after 2
 * orders that showed it without a plan, never again (revision 3). Asking records that this order showed it, once.
 *
 * Null (today's screen) whenever plans are off or not known yet, the order is not a shop order (`enabled`), there is
 * no sign-in, or anything goes wrong: this sits on an order confirmation and must never get in its way.
 */
export function usePlanOffer(orderNumber: string | null | undefined, enabled: boolean): PlanOfferState {
  const plans = usePlansStatus();
  const { session } = useAuth();
  const accessToken = session?.access_token ?? null;
  const asking = plans === "on" && enabled && !!orderNumber && !!accessToken;

  const { data, isLoading } = useQuery({
    queryKey: ["plan-offer", orderNumber],
    queryFn: () => plansApi.offer(accessToken, orderNumber as string),
    enabled: asking,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  if (!asking) return null;
  if (isLoading) return "loading";
  return data?.show ? data : null;
}
