import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { resetSubscribeEnabled } from "@/hooks/useSubscribeEnabled";
import { PLAN_CODES, PlanApiError } from "@/lib/plans";
import { BOX_CODES, BoxApiError, subscriptionBoxesApi, type MyBoxes } from "@/lib/subscriptionBoxes";

/** What to say when Pay now or "Payment made" comes after the order's pay-by time. */
export const PAY_BY_PASSED_MESSAGE = "The time to pay for this order has passed. We will send you a new reminder.";

/** Words to show for an answer the page can do nothing more about. */
function friendlyMessage(error: unknown): string {
  if (error instanceof BoxApiError) {
    if (error.code === BOX_CODES.totalChanged) return "The price has changed. Please check the new total.";
    if (error.code === BOX_CODES.payByPassed) return PAY_BY_PASSED_MESSAGE;
    if (error.code === BOX_CODES.signInRequired) return "Please sign in to do this.";
    if (error.code === BOX_CODES.paymentStarted || error.code === BOX_CODES.notEditable) return "This order can no longer be changed.";
    return error.message;
  }
  // Plans (NH-55): the plan's own refusals.
  if (error instanceof PlanApiError) {
    // A plan link, or a box link, used for something only she can do signed in.
    if (error.code === PLAN_CODES.signInRequired || error.code === BOX_CODES.signInRequired) return "Please sign in to do this.";
    if (error.code === PLAN_CODES.stateConflict) return "Your plan changed meanwhile. Please try again.";
    if (error.code === PLAN_CODES.topUpPaid) return "That top-up is already paid, so it can't change.";
    if (error.code === PLAN_CODES.undoExpired) return "It's too late to undo that now.";
    if (error.code === PLAN_CODES.noTopUp) return "There's no top-up to decide on now.";
    if (error.code === PLAN_CODES.basketEmpty) return "Add at least one pack.";
    // A basket whose order she has started paying can no longer change (an existing box code, on a plan route).
    if (error.code === BOX_CODES.paymentStarted) return "This order can no longer be changed.";
    return error.message;
  }
  return "Something went wrong. Please try again.";
}

/** While she waits for us to confirm a payment she says she made, the tab checks back this often… */
export const CONFIRM_POLL_MS = 10_000;
/** …for this long at most. After that it stops, says we will confirm it, and leaves a refresh to her. */
export const CONFIRM_POLL_LIMIT_MS = 10 * 60_000;

/** A box is waiting on us to confirm a payment she says she made: check back until it is (for a while). */
export function hasPaymentInProgress(data: MyBoxes | undefined): boolean {
  return !!data?.boxes.some((b) => b.order?.status === "payment_made");
}

/**
 * The Subscription tab's data, and every change she can make to it.
 *
 * Each action runs, then re-reads the whole tab, so what she sees is always what the server
 * holds. A refusal becomes a plain message and a fresh read (the page she was looking at
 * has probably gone out of date); it never leaves her on a stale screen.
 */
export function useSubscriptionTab() {
  const { session, user } = useAuth();
  const accessToken = session?.access_token ?? null;
  const queryClient = useQueryClient();
  const key = ["subscription-tab", user?.id ?? "link"] as const;
  // Polling for a payment we are confirming has run its course (10 minutes on this page).
  const [confirmPollStopped, setConfirmPollStopped] = useState(false);

  const query = useQuery({
    queryKey: key,
    queryFn: () => subscriptionBoxesApi.mine(accessToken),
    staleTime: 15_000,
    retry: false,
    refetchInterval: (q) => (hasPaymentInProgress(q.state.data) && !confirmPollStopped ? CONFIRM_POLL_MS : false),
  });

  // The 10 minutes start when the page first sees a payment being confirmed, and start again once none is.
  const paymentInProgress = hasPaymentInProgress(query.data);
  useEffect(() => {
    if (!paymentInProgress) {
      setConfirmPollStopped(false);
      return;
    }
    const timer = setTimeout(() => setConfirmPollStopped(true), CONFIRM_POLL_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [paymentInProgress]);

  // The switch was turned off while she was looking: go back to the old page.
  const switchedOff = query.error instanceof BoxApiError && query.error.status === 404;
  useEffect(() => {
    if (switchedOff) resetSubscribeEnabled();
  }, [switchedOff]);

  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: key }), [queryClient, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Run a change. Resolves true if it worked. `quiet` skips the error toast for callers that
   * show the error themselves (a form that keeps its own message).
   */
  const act = useCallback(
    async <T,>(change: () => Promise<T>, options: { quiet?: boolean } = {}): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> => {
      try {
        const value = await change();
        await refresh();
        return { ok: true, value };
      } catch (error) {
        if (!options.quiet) toast.error(friendlyMessage(error));
        await refresh();
        return { ok: false, error };
      }
    },
    [refresh],
  );

  return { ...query, accessToken, refresh, act, switchedOff, confirmPollStopped: paymentInProgress && confirmPollStopped };
}
