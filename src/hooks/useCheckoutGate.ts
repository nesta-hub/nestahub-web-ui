import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCart, type CartItem } from "@/contexts/CartContext";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { evaluateCartCheck, type CartCheckOutcome, type PriceChange } from "@/lib/cartCheck";
import { focusWhenReady } from "@/lib/focusWhenReady";

/** How long the Checkout check may take before the shopper is let through without it (1.8). */
export const CART_CHECK_TIMEOUT_MS = 8000;

/** What the cart hands the checkout page through router state. */
export interface CheckoutCarry {
  /** Lines whose price changed, for the checkout's price notice (1.9). */
  priceChanges?: PriceChange[];
  /** How many unavailable lines the shopper removed on the way (1.4). */
  removedCount?: number;
}

interface PendingOrder {
  orderNumber: string;
  totalAmount: number;
  paymentOption: string | null;
}

interface Options {
  /** Signed in, look for an unfinished order with the same items first, as the cart pages do today (1.7). */
  pendingMatch: boolean;
  /** Runs just before going to /checkout (the cart drawer closes itself). */
  onLeave?: () => void;
}

type Phase = "idle" | "notice" | "dismissed";

const pendingMatchItems = (lines: CartItem[]) =>
  lines.map((i) => ({
    variantId: i.variantId,
    quantity: i.quantity,
    isAutoRenew: i.isAutoRenew ?? false,
    frequencyWeeks: i.isAutoRenew ? (i.frequencyWeeks ?? null) : null,
  }));

/**
 * The one Checkout flow for the cart page, the desktop cart and the cart drawer (NH-17, 1.1–1.9).
 *
 * 1. Check the cart against the server, for at most 8 seconds. "Checking…" shows meanwhile.
 * 2. If the check fails in any way, carry on exactly as today (1.8).
 * 3. Store today's prices and note which changed (1.9).
 * 4. If any line is unavailable, open the notice and stop (1.3, 1.6).
 * 5. Otherwise today's flow: signed in, the unfinished-order prompt may show; then /checkout (1.7).
 */
export function useCheckoutGate({ pendingMatch, onLeave }: Options) {
  const navigate = useNavigate();
  const { items, applyCurrentPrices, markCheck, clearMarks, removeItems, unavailableIds } = useCart();
  const { user, session } = useAuth();
  const [checking, setChecking] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [found, setFound] = useState<Pick<CartCheckOutcome, "unavailable" | "priceChanges">>({ unavailable: [], priceChanges: [] });
  const [pendingOrder, setPendingOrder] = useState<PendingOrder | null>(null);
  const [showResume, setShowResume] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const carry = useRef<CheckoutCarry>({});
  /** The Checkout button. Focus returns to it when the notice is dismissed (WCAG 2.4.3). */
  const triggerRef = useRef<HTMLButtonElement>(null);
  /** The "Remove all" link, where focus goes when every line is unavailable and Checkout is disabled. */
  const removeLinkRef = useRef<HTMLButtonElement>(null);
  const previousPhase = useRef<Phase>("idle");

  const markedCount = items.filter((i) => unavailableIds.has(i.variantId)).length;
  /** Every line is marked unavailable: nothing can be ordered, so Checkout is disabled until they are removed. */
  const allMarked = items.length > 0 && markedCount === items.length;
  /** Where focus goes when the notice is dismissed: Checkout, or "Remove all" when Checkout is disabled. */
  const focusTarget = allMarked ? removeLinkRef : triggerRef;

  // The cart drawer's notice replaces the button in place, so nothing else brings focus back to it.
  useEffect(() => {
    if (previousPhase.current === "notice" && phase === "dismissed") focusWhenReady(focusTarget);
    previousPhase.current = phase;
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps -- runs on the phase change only

  const goToCheckout = () => {
    onLeave?.();
    clearMarks();
    if (Object.keys(carry.current).length > 0) navigate("/checkout", { state: carry.current });
    else navigate("/checkout");
  };

  /** Step 5: exactly what Checkout did before the check. */
  const proceed = async (lines: CartItem[]) => {
    if (!pendingMatch || !user || !session) {
      goToCheckout();
      return;
    }
    setChecking(true);
    try {
      const result = await api.checkPendingMatch(pendingMatchItems(lines), session.access_token);
      if (result.match) {
        setPendingOrder({ orderNumber: result.orderNumber, totalAmount: result.totalAmount, paymentOption: result.paymentOption });
        setShowResume(true);
      } else {
        goToCheckout();
      }
    } catch (error) {
      console.error("[Cart] Failed to check pending orders:", error);
      goToCheckout();
    } finally {
      setChecking(false);
    }
  };

  const start = async () => {
    if (checking || items.length === 0) return;
    carry.current = {};
    setChecking(true);

    let outcome: CartCheckOutcome | null = null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CART_CHECK_TIMEOUT_MS);
    try {
      const { lines } = await api.checkCart(items, controller.signal);
      outcome = evaluateCartCheck(items, lines);
    } catch (error) {
      // Fail open: the api still refuses an order with an unavailable item (1.10).
      console.warn("[Cart] Cart check failed; continuing to checkout:", error);
    } finally {
      clearTimeout(timer);
    }

    if (!outcome) {
      setChecking(false);
      await proceed(items);
      return;
    }

    applyCurrentPrices(outcome.currentPrices);
    markCheck({
      unavailableIds: outcome.unavailable.map((l) => l.variantId),
      priceChanges: Object.fromEntries(outcome.priceChanges.map((c) => [c.variantId, { was: c.was, now: c.now }])),
    });
    setFound({ unavailable: outcome.unavailable, priceChanges: outcome.priceChanges });

    if (outcome.unavailable.length > 0) {
      setChecking(false);
      setPhase("notice");
      return;
    }

    if (outcome.priceChanges.length > 0) carry.current = { priceChanges: outcome.priceChanges };
    const prices = outcome.currentPrices;
    setChecking(false);
    await proceed(items.map((i) => (prices[i.variantId] ? { ...i, ...prices[i.variantId] } : i)));
  };

  const unavailable = found.unavailable.filter((l) => items.some((i) => i.variantId === l.variantId));
  const all = items.length > 0 && items.every((i) => unavailable.some((l) => l.variantId === i.variantId));

  /** "Remove and continue to checkout" (1.4), or "Remove items" when nothing else is left (1.6). */
  const removeAndContinue = async () => {
    const ids = unavailable.map((l) => l.variantId);
    const wasAll = all;
    removeItems(ids);
    setPhase("idle");
    if (wasAll) {
      // The cart shows its usual empty state, with no Checkout button.
      clearMarks();
      return;
    }
    carry.current = {
      removedCount: ids.length,
      ...(found.priceChanges.length > 0 ? { priceChanges: found.priceChanges } : {}),
    };
    await proceed(items.filter((i) => !ids.includes(i.variantId)));
  };

  /** "Stay on cart" (1.5): the lines stay marked. */
  const dismiss = () => setPhase("dismissed");

  /** The "Remove both" link after "Stay on cart". */
  const removeUnavailable = () => {
    removeItems(items.filter((i) => unavailableIds.has(i.variantId)).map((i) => i.variantId));
    clearMarks();
    setPhase("idle");
  };

  const onResume = () => {
    setShowResume(false);
    if (pendingOrder!.paymentOption === "pay-on-delivery") {
      // Pay on delivery: she wants a new order with the same items.
      goToCheckout();
    } else {
      // Pay now: resume payment for the existing order.
      onLeave?.();
      clearMarks();
      navigate("/checkout", {
        state: { resumeOrderNumber: pendingOrder!.orderNumber, resumeAmount: pendingOrder!.totalAmount },
      });
    }
  };

  const onCancelAndNew = async () => {
    setIsCancelling(true);
    await api.cancelOrder(pendingOrder!.orderNumber, session!.access_token);
    setIsCancelling(false);
    setShowResume(false);
    goToCheckout();
  };

  return {
    triggerRef,
    removeLinkRef,
    focusTarget,
    allMarked,
    checking,
    phase,
    notice: { unavailable, all, priceChanges: found.priceChanges },
    /** Unavailable lines still marked in the cart. */
    markedCount,
    start,
    removeAndContinue,
    dismiss,
    removeUnavailable,
    resume: {
      pendingOrder,
      open: showResume,
      setOpen: setShowResume,
      onResume,
      onCancelAndNew,
      isCancelling,
    },
  };
}

export type CheckoutGate = ReturnType<typeof useCheckoutGate>;
