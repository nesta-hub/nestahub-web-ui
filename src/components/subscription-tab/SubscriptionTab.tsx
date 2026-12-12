import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { SignInForm } from "@/components/auth/SignInForm";
import { CheckoutPaymentView } from "@/components/checkout/CheckoutPaymentView";
import { useAuth } from "@/contexts/AuthContext";
import { usePendingExtras } from "@/contexts/PendingExtrasContext";
import { PAY_BY_PASSED_MESSAGE, useSubscriptionTab } from "@/hooks/useSubscriptionTab";
import { storeClaimToken } from "@/lib/api";
import { BOX_CODES, BoxApiError, formatDay, subscriptionBoxesApi, type Box, type PayResult, type SubscribedItem } from "@/lib/subscriptionBoxes";
import { AddItemButton } from "./AddItemButton";
import { FOCUS_RING } from "./a11y";
import { EmptyTab, NothingDueCard } from "./EmptyTab";
import { ItemDrawer } from "./ItemDrawer";
import { ItemRow } from "./ItemRow";
import { MakeChangesDrawer } from "./MakeChangesDrawer";
import { NextOrderCard, PlanNextCard, SkippedCard, SkippedOrderCard } from "./NextOrderCard";
import { OrderCarousel } from "./OrderCarousel";
import { PlanHeaderLine, PlanStateCard, SizeSwitchedCard, SubscribeToMoreLink, TrackingBanner } from "./PlanStateCard";
import { EYEBROW_DARK } from "@/components/plans/kit";
import { ChangeBasketSheet } from "@/components/plan-setup/ChangeBasketSheet";
import { TopUpCard } from "@/components/plan-setup/PlanConfirmStep";
import { isPlanItem, PLAN_CODES, plansApi, type BasketView, type PackLineInput, type PlanItem, type PlanTabView, type RunningLowInput } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { SubscribedItemCard } from "./SubscribedItemCard";
import { PlanSwitchSheet } from "./PlanSwitchSheet";
import { ResumeDrawer } from "./ResumeDrawer";
import { RunningLowSheet } from "./RunningLowSheet";

/** Which link she came in by, when she came from a message. */
export type LinkAction = "pay" | "edit" | "open" | "resume" | "turn-on";

const LIVE = new Set(["scheduled", "asked", "paid"]);

function Skeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-label="Loading your subscription">
      <div className="h-[330px] rounded-[28px] bg-[#E7E2DB]" />
      <div className="h-24 rounded-3xl bg-[#E7E2DB]" />
    </div>
  );
}

/** "Subscribed items" on a plan (design gate, third round): her plan items, any legacy ones, then Subscribe to more. */
function PlanItems({ items, legacy, plan, onOpen }: { items: PlanItem[]; legacy: SubscribedItem[]; plan: PlanTabView; onOpen: (id: string) => void }) {
  return (
    <>
      <h3 className={cn(EYEBROW_DARK, "mb-3 mt-[26px]")}>Subscribed items</h3>
      <ul aria-label="Your plan items" className="m-0 flex list-none flex-col gap-3 p-0">
        {items.map((i) => (
          <SubscribedItemCard key={i.id} item={i} plan={plan} onOpen={() => onOpen(i.id)} />
        ))}
        {legacy.map((i) => (
          <ItemRow key={i.id} item={i} onOpen={() => onOpen(i.id)} />
        ))}
        <li className="list-none">
          <SubscribeToMoreLink />
        </li>
      </ul>
    </>
  );
}

/**
 * The Subscription tab: the order she is about to pay, then the items she subscribes to.
 * Used for a signed-in customer and, with `linkAction`, for someone who opened a link in a
 * message (the same screen, with the right drawer already open).
 */
export function SubscriptionTab({
  linkAction,
  onPayScreen,
  plans: plansOn = false,
}: {
  linkAction?: LinkAction;
  /** The pay screen opened or closed: the page hides its bottom navigation meanwhile. */
  onPayScreen?: (open: boolean) => void;
  /** Plans are on for her (`config.plans`): loading and a failed read look like the plan's (design NH-53). */
  plans?: boolean;
}) {
  const navigate = useNavigate();
  const pending = usePendingExtras();
  const { session, walletBalance, signOut } = useAuth();
  const tab = useSubscriptionTab();
  const { data, isLoading, error, accessToken, act, refresh } = tab;

  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState<PayResult | null>(null);
  const payScreenOpen = paying !== null;
  useEffect(() => {
    onPayScreen?.(payScreenOpen);
  }, [payScreenOpen, onPayScreen]);
  useEffect(() => () => onPayScreen?.(false), [onPayScreen]);
  const [changes, setChanges] = useState<{ boxId: string; startOn: "menu" | "location" } | null>(null);
  const [itemId, setItemId] = useState<string | null>(null);
  // Turn back on: today's list of paused items, or a paused plan's own flow (AC 34).
  const [resume, setResume] = useState<"items" | "plan" | null>(null);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [basketOpen, setBasketOpen] = useState(false);
  const [lowOpen, setLowOpen] = useState(false);
  const [linkHandled, setLinkHandled] = useState(false);

  const boxes = useMemo(() => (data?.boxes ?? []).filter((b) => LIVE.has(b.status) || b.status === "skipped"), [data]);
  // The orders shown as full cards: one waiting for her (the soonest, or the one a message was about), then any paid
  // ones on their way. A later one waits its turn: it shows once this one is paid, skipped or gone.
  const orderCards = useMemo(() => {
    const waiting = boxes.filter((b) => b.status === "scheduled" || b.status === "asked");
    const shown = waiting.find((b) => b.id === data?.linkBoxId) ?? waiting[0];
    return [...(shown ? [shown] : []), ...boxes.filter((b) => b.status === "paid")];
  }, [boxes, data?.linkBoxId]);
  const firstOpenId = orderCards.find((b) => b.status !== "paid")?.id;
  const paused = useMemo(() => (data?.items ?? []).filter((i) => i.status === "paused"), [data]);

  // A link from a message opens the drawer it was about, once.
  useEffect(() => {
    if (!data || !linkAction || linkHandled) return;
    setLinkHandled(true);
    if (linkAction === "edit") {
      const target = data.boxes.find((b) => b.id === data.linkBoxId && b.editable) ?? data.boxes.find((b) => b.editable);
      if (target) setChanges({ boxId: target.id, startOn: "menu" });
    } else if ((linkAction === "resume" || linkAction === "turn-on") && data.plan?.screen === "paused") {
      // The plan's resume link (`/subscriptions/turn-on/:token`), or a box link, on a paused plan.
      setResume("plan");
    } else if (linkAction === "resume" && data.items.some((i) => i.status === "paused")) {
      setResume("items");
    }
  }, [data, linkAction, linkHandled]);

  const run = async <T,>(work: () => Promise<T>): Promise<boolean> => {
    setBusy(true);
    try {
      return (await act(work)).ok;
    } finally {
      setBusy(false);
    }
  };

  /** Pay a box with the existing pay: a plan's box, or the one Running low? or Turn back on just made. */
  const pay = async (box: Pick<Box, "id" | "totalKobo">) => {
    setBusy(true);
    try {
      const result = await act(() => subscriptionBoxesApi.pay(accessToken, box.id, box.totalKobo ?? undefined), { quiet: true });
      if ("value" in result) {
        // Someone who opened a link has no sign-in: the key for this one order is what lets the pay screen act on it.
        if (result.value.claimToken) storeClaimToken(result.value.orderNumber, result.value.claimToken);
        setPaying(result.value);
        return;
      }
      const err = result.error;
      if (err instanceof BoxApiError && err.code === BOX_CODES.totalChanged) toast.error("The price has changed. Please check the new total, then tap Pay now.");
      else if (err instanceof BoxApiError && err.code === BOX_CODES.payByPassed) toast.error(PAY_BY_PASSED_MESSAGE);
      // Where it goes is changed on the box's own sheet. Through a turn-back-on link the tab has no boxes to open (and
      // changing where it goes needs sign-in), so the answer is said instead.
      else if (err instanceof BoxApiError && (err.code === BOX_CODES.needsDelivery || err.code === BOX_CODES.deliveryChanged) && !data?.boxes.some((b) => b.id === box.id)) toast.error(err.message);
      else if (err instanceof BoxApiError && err.code === BOX_CODES.needsDelivery) setChanges({ boxId: box.id, startOn: "location" });
      else if (err instanceof BoxApiError && err.code === BOX_CODES.deliveryChanged) {
        toast.error(err.message);
        setChanges({ boxId: box.id, startOn: "location" });
      } else toast.error(err instanceof BoxApiError ? err.message : "We could not start your payment. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  // The pay screen is the one every shop order uses: bank details, "Payment Made", wallet and gift card for someone signed in.
  if (paying) {
    return (
      <CheckoutPaymentView
        orderId={paying.orderNumber}
        totalAmount={paying.totalKobo}
        token={session?.access_token ?? ""}
        walletBalance={session ? (walletBalance ?? 0) : 0}
        hideGiftCardRedeem={!session}
        onPaymentConfirmed={() => {
          setPaying(null);
          toast.success("Payment made. We are confirming it.");
          void refresh();
        }}
        onBack={() => {
          setPaying(null);
          void refresh();
        }}
      />
    );
  }

  // A link that no longer works (it expired, or was opened on another device) falls back to signing in.
  if (error instanceof BoxApiError && error.status === 401) {
    return (
      <SignInForm
        title="Sign in to see your subscription"
        description="This link has expired or cannot be used here."
        containerClassName="flex flex-col items-center justify-center px-6 py-16"
      />
    );
  }
  // She is signed in as someone else: say so, and let her choose. A plan's "turn back on" link says it with its own code.
  if (error instanceof BoxApiError && (error.code === BOX_CODES.linkOtherAccount || error.code === PLAN_CODES.linkOtherAccount)) {
    return (
      <div className="mx-auto max-w-xl px-6 py-16 text-center">
        <h1 className="text-[20px] font-bold text-shop-ink">This link is for another account</h1>
        <p className="mt-2 text-[14px] leading-5 text-[#5A4E44]">It was sent to a different account from the one you are signed in to. Sign out, then open it again.</p>
        <button type="button" onClick={() => void signOut()} className={`mt-5 h-12 rounded-full bg-shop-cta hover:bg-shop-cta-hover px-8 text-[14px] font-bold text-shop-cream ${FOCUS_RING}`}>
          Sign out
        </button>
      </div>
    );
  }

  // Soonest due first; paused items (nothing due) after them, in the order they came.
  const itemsSoonestFirst = [...(data?.items ?? [])].sort((a, b) => {
    const due = (i: typeof a) => (i.status === "active" && i.nextDue ? i.nextDue : "9999-12-31");
    return due(a).localeCompare(due(b));
  });
  const changesBox = changes ? (data?.boxes.find((b) => b.id === changes.boxId) ?? null) : null;
  const item = itemId ? (data?.items.find((i) => i.id === itemId) ?? null) : null;
  const nextDueOverall = (data?.items ?? [])
    .filter((i) => i.status === "active" && i.nextDue)
    .map((i) => i.nextDue as string)
    .sort()[0] ?? null;
  /** What is due on that day, for the card shown when no order is waiting. */
  const dueThen = (data?.items ?? []).filter((i) => i.status === "active" && i.nextDue === nextDueOverall);
  const nextOrderDate = (boxes.find((b) => b.status !== "skipped")?.deliveryDate ?? nextDueOverall) || null;
  // Nothing is waiting after an order she skipped: it stays as the page's one card, showing the day the next one is due.
  const nothingAfterSkip = !boxes.some((b) => b.status !== "skipped");
  const empty = !data || (data.items.length === 0 && boxes.length === 0);
  // Plans on (NH-55): the plan's own page for a plan being counted, active or on a fixed schedule; its card alone when
  // setup is not finished; the Never run out page with no plan at all; a paused plan's card with Turn back on.
  // Legacy items still show as today's rows under her plan items.
  const plan = data?.plan;
  const planItems = (data?.items ?? []).filter(isPlanItem);
  const legacyItems = itemsSoonestFirst.filter((i) => !isPlanItem(i));
  // Buyer type and day switch for the whole plan (AC 37), only while it is active or counting (the api's rule).
  const canSwitch = !!plan && (plan.screen === "active" || plan.screen === "tracking");
  // Her next monthly basket as the Change sheet edits it (AC 21, 22d): each item's basket, keyed by its plan item.
  const next = plan?.next;
  const basketItems = planItems.flatMap((i) => (i.plan.basket ? [{ ...i.plan.basket, subscriptionId: i.plan.basket.subscriptionId ?? i.id }] : []));
  const basketView: BasketView | null =
    canSwitch && next?.kind === "basket" && basketItems.length > 0
      ? { date: next.date, reminderDate: next.reminderDate, payBy: next.payBy, items: basketItems, totalKobo: next.totalKobo, coversTo: next.coversTo, boxId: next.boxId }
      : null;
  // A top-up proposed after her count waits for her answer here (AC 22a, contract assumption 21); none while an estimate.
  const proposedTopUp = canSwitch && next?.kind === "basket" && !next.estimate && next.topUp?.status === "proposed" ? next.topUp : null;
  // Running low? (AC 27): her items that can be topped up now, from the plan's next card (active or counting).
  const lowItems = planItems.filter((i) => i.status === "active" && i.plan.usageMode === "usage" && i.plan.dailyUse !== null);
  const planCard = !plan
    ? null
    : plan.screen === "empty" && empty
      ? "empty"
      : plan.screen === "unfinished"
        ? "unfinished"
        : plan.screen === "tracking" || ((plan.screen === "active" || plan.screen === "fixed" || plan.screen === "paused") && planItems.length > 0)
          ? plan.screen
          : null;

  const orderCard = (box: Box) => (
    <NextOrderCard
      key={box.id}
      box={box}
      first={box.id === firstOpenId}
      busy={busy}
      onPay={() => void pay(box)}
      onMakeChanges={() => setChanges({ boxId: box.id, startOn: "menu" })}
      onSkip={() => void run(() => subscriptionBoxesApi.skip(accessToken, box.id))}
      onAddExtras={() => addExtras(box)}
      onChangeLocation={() => setChanges({ boxId: box.id, startOn: "location" })}
      onRemoveExtra={(lineId) => void run(() => subscriptionBoxesApi.removeExtra(accessToken, box.id, lineId))}
      confirmPollStopped={tab.confirmPollStopped}
    />
  );

  /** "Add top-up" or "I'll manage" (AC 22a, 22b): one answer for the whole proposal. */
  const decideTopUp = async (decision: "add" | "declined") => {
    if (await run(() => plansApi.topUp(accessToken, decision))) toast.success(decision === "add" ? "Top-up added." : "No top-up. Nothing else changes.");
  };

  /**
   * Save the Change sheet (AC 21, 22d): each item whose packs or top-up reminder changed, one PUT each; an item put
   * back to our suggestion goes back to it (`lines: null`). Then the tab reads itself again.
   */
  const saveBasket = async (overrides: Record<string, PackLineInput[]>, remind: boolean, short: string[]) => {
    if (!basketView) return;
    const sameLines = (a: readonly PackLineInput[], b: readonly PackLineInput[]) => {
      const qty = (lines: readonly PackLineInput[], id: string) => lines.find((l) => l.variantId === id)?.quantity ?? 0;
      return [...a, ...b].every((l) => qty(a, l.variantId) === qty(b, l.variantId));
    };
    const saves = basketView.items.flatMap((b) => {
      const lines = overrides[b.variantId];
      const remindTopUp = remind && short.includes(b.variantId);
      if (lines) return sameLines(lines, b.lines) && remindTopUp === !!b.topupReminderDate ? [] : [{ id: b.subscriptionId as string, input: { lines, remindTopUp } }];
      return b.overridden ? [{ id: b.subscriptionId as string, input: { lines: null } }] : [];
    });
    const saved =
      saves.length === 0 ||
      (await run(async () => {
        for (const save of saves) await plansApi.setBasket(accessToken, save.id, save.input);
      }));
    if (saved) setBasketOpen(false);
  };

  /**
   * Running low? (AC 27): make the earliest delivery for what she picked, then pay it with the box's own Pay now
   * (contract §7). The sheet closes once the delivery is made.
   */
  const runningLow = async (input: RunningLowInput) => {
    setBusy(true);
    const made = await act(() => plansApi.runningLow(accessToken, input)).finally(() => setBusy(false));
    if (!made.ok) return false;
    setLowOpen(false);
    await pay({ id: made.value.boxId, totalKobo: made.value.totalKobo });
    return true;
  };

  /** Start shopping for this order: what she picks in the shop goes to it, not to her cart. */
  const addExtras = (box: Box) => {
    pending.start(box.id);
    navigate("/shop");
  };

  return (
    <div className="mx-auto w-full max-w-xl pb-28 md:pb-16">
      {/* A page title like Gifting and Contact have: no header bar, no menu button, no cart. */}
      <div className="px-5 pb-2 pt-6">
        <h1 className="font-display text-2xl font-bold leading-tight tracking-[-0.01em] text-foreground">{!isLoading && !error && empty && planCard !== "unfinished" ? "Subscriptions" : "Subscription"}</h1>
        {!isLoading && !error && plan?.buyerType && plan.screen !== "empty" && plan.screen !== "unfinished" && <PlanHeaderLine plan={plan} onChange={canSwitch ? () => setSwitchOpen(true) : undefined} />}
      </div>

      <div className="px-5 pt-4">
        {/* Size switched by an order, with Undo (AC 31), above the plan's card on her plan page. */}
        {!isLoading &&
          !error &&
          plan &&
          (planCard === "active" || planCard === "tracking" || planCard === "fixed" || planCard === "paused") &&
          plan.sizeSwitches.map((change) => (
            <SizeSwitchedCard key={change.subscriptionId} change={change} items={planItems} busy={busy} onUndo={() => void run(() => plansApi.sizeUndo(accessToken, change.subscriptionId))} />
          ))}
        {isLoading ? (
          plansOn ? <PlanStateCard variant="loading" /> : <Skeleton />
        ) : error && plansOn ? (
          <PlanStateCard variant="error" onRetry={() => void tab.refetch()} />
        ) : error ? (
          <div className="rounded-[24px] bg-white p-6 text-center shadow-sm">
            <p className="text-[15px] font-bold text-shop-ink">We could not load your subscription.</p>
            <button type="button" onClick={() => void tab.refetch()} className={`mt-4 h-11 rounded-full bg-shop-cta hover:bg-shop-cta-hover px-6 text-[14px] font-bold text-shop-cream ${FOCUS_RING}`}>
              Try again
            </button>
          </div>
        ) : plan && planCard === "empty" ? (
          <PlanStateCard variant={plan.state === "stopped" || plan.state === "stopped_staff" ? "stopped" : "empty"} plan={plan} />
        ) : plan && planCard === "fixed" ? (
          <>
            <PlanStateCard variant="fixed" plan={plan} items={planItems} />
            {/* Her fixed-schedule orders are today's boxes: the card to pay or change one stays as it is. */}
            {orderCards.length > 0 && <div className="mt-4 space-y-4">{orderCards.length === 1 ? orderCard(orderCards[0]) : <OrderCarousel>{orderCards.map(orderCard)}</OrderCarousel>}</div>}
            <PlanItems items={planItems} legacy={legacyItems} plan={plan} onOpen={setItemId} />
          </>
        ) : plan && planCard === "paused" ? (
          <>
            <PlanStateCard variant="paused" plan={plan} onResume={() => setResume("plan")} />
            <PlanItems items={planItems} legacy={legacyItems} plan={plan} onOpen={setItemId} />
          </>
        ) : plan && planCard === "unfinished" && empty ? (
          <PlanStateCard variant="unfinished" plan={plan} />
        ) : plan && (planCard === "tracking" || planCard === "active") ? (
          <>
            {planCard === "tracking" && <TrackingBanner plan={plan} />}
            <PlanNextCard
              plan={plan}
              items={planItems}
              boxes={data?.boxes ?? []}
              busy={busy}
              onPay={(boxId) => {
                const box = data?.boxes.find((b) => b.id === boxId);
                if (box) void pay(box);
              }}
              onAddExtras={(boxId) => {
                const box = data?.boxes.find((b) => b.id === boxId);
                if (box) addExtras(box);
              }}
              onRemoveExtra={(boxId, lineId) => void run(() => subscriptionBoxesApi.removeExtra(accessToken, boxId, lineId))}
              onRunningLow={lowItems.length > 0 ? () => setLowOpen(true) : undefined}
              onRemindTopUp={(i) => void run(() => plansApi.setBasket(accessToken, i.id, { lines: (i.plan.basket?.lines ?? []).map(({ variantId, quantity }) => ({ variantId, quantity })), remindTopUp: true }))}
              confirmPollStopped={tab.confirmPollStopped}
            />
            {proposedTopUp && (
              <div className="mt-4">
                <TopUpCard
                  topUp={proposedTopUp}
                  items={planItems.map((i) => ({ variantId: i.variantId, imageUrl: i.imageUrl, kind: i.plan.kind }))}
                  choice={null}
                  onChoice={(decision) => decision && void decideTopUp(decision)}
                  monthlyDay={plan.monthlyDay}
                  fromOrder={false}
                  busy={busy}
                />
              </div>
            )}
            <PlanItems items={planItems} legacy={legacyItems} plan={plan} onOpen={setItemId} />
          </>
        ) : empty ? (
          <EmptyTab />
        ) : (
          <>
            {plan && planCard === "unfinished" && (
              <div className="mb-4">
                <PlanStateCard variant="unfinished" plan={plan} />
              </div>
            )}
            <div className="space-y-4">
              {boxes.length === 0 && <NothingDueCard nextDue={nextDueOverall} dueThen={dueThen} />}
              {nothingAfterSkip &&
                boxes.map((box) => (
                  <SkippedOrderCard
                    key={box.id}
                    box={box}
                    nextOrder={nextOrderDate}
                    busy={busy}
                    onUndo={() => void run(() => subscriptionBoxesApi.undoSkip(accessToken, box.id))}
                    onChangeLocation={() => undefined}
                  />
                ))}
              {orderCards.length === 1 && orderCard(orderCards[0])}
              {orderCards.length > 1 && <OrderCarousel>{orderCards.map(orderCard)}</OrderCarousel>}
              {!nothingAfterSkip &&
                boxes
                  .filter((box) => box.status === "skipped")
                  .map((box) => (
                    <SkippedCard key={box.id} box={box} nextOrder={nextOrderDate} busy={busy} onUndo={() => void run(() => subscriptionBoxesApi.undoSkip(accessToken, box.id))} />
                  ))}
            </div>

            <h3 className="mb-3 mt-[26px] text-[10.5px] font-semibold uppercase leading-[14px] tracking-[0.16em] text-[#6B5F55]">Your subscribed items</h3>
            <ul aria-label="Your subscribed items" className="m-0 flex list-none flex-col gap-3 p-0">
              <li className="list-none">
                <AddItemButton label="Subscribe to something else" />
              </li>
              {itemsSoonestFirst.map((i) => (
                <ItemRow key={i.id} item={i} onOpen={() => setItemId(i.id)} />
              ))}
            </ul>
          </>
        )}
      </div>

      <MakeChangesDrawer
        box={changesBox}
        open={!!changesBox}
        startOn={changes?.startOn}
        busy={busy}
        onClose={() => setChanges(null)}
        onLeaveOut={(subscriptionId) => run(() => subscriptionBoxesApi.leaveOut(accessToken, changesBox!.id, subscriptionId))}
        onRemoveExtra={(lineId) => run(() => subscriptionBoxesApi.removeExtra(accessToken, changesBox!.id, lineId))}
        onMoveDay={(date) => run(() => subscriptionBoxesApi.moveDay(accessToken, changesBox!.id, date))}
        onChangeLocation={(location) => run(() => subscriptionBoxesApi.changeLocation(accessToken, changesBox!.id, location))}
        loadDeliveryOptions={(lat, lng) => subscriptionBoxesApi.deliveryOptions(accessToken, changesBox!.id, lat, lng)}
        lastAddress={data?.lastAddress ?? null}
      />

      <ItemDrawer
        item={item}
        open={!!item}
        busy={busy}
        onClose={() => setItemId(null)}
        onQuantity={(quantity) => run(() => subscriptionBoxesApi.setQuantity(accessToken, item!.id, quantity))}
        onVariant={(variantId) => run(() => subscriptionBoxesApi.setVariant(accessToken, item!.id, variantId))}
        onFrequency={async (frequency) => {
          const changed = await act(() => subscriptionBoxesApi.setFrequency(accessToken, item!.id, frequency));
          if ("value" in changed && changed.value.nextDue) toast.success(`Saved. Next one: ${formatDay(changed.value.nextDue)}.`);
          return changed.ok;
        }}
        onPreviewFrequency={async (frequency) => (await subscriptionBoxesApi.previewFrequency(accessToken, item!.id, frequency)).nextDue}
        onPause={() => run(() => subscriptionBoxesApi.pause(accessToken, item!.id))}
        onResume={() => run(() => subscriptionBoxesApi.resume(accessToken, item!.id))}
        onStop={() => run(() => subscriptionBoxesApi.stop(accessToken, item!.id))}
        plan={
          plan && planCard && item && isPlanItem(item)
            ? {
                plan,
                items: planItems,
                onBasket:
                  basketView && item.plan.basket
                    ? () => {
                        setItemId(null);
                        setBasketOpen(true);
                      }
                    : undefined,
                onUsage: (input) => run(() => plansApi.setUsage(accessToken, item.id, input)),
                onPause: (reason) => run(() => subscriptionBoxesApi.pause(accessToken, item.id, reason)),
                onStop: (reason) => run(() => subscriptionBoxesApi.stop(accessToken, item.id, reason)),
              }
            : undefined
        }
      />

      {basketView && (
        <ChangeBasketSheet
          open={basketOpen}
          onClose={() => setBasketOpen(false)}
          basket={basketView}
          products={Object.fromEntries(planItems.flatMap((i) => (i.plan.basket ? [[i.plan.basket.variantId, i.plan]] : [])))}
          remind={basketView.items.some((b) => !!b.topupReminderDate)}
          preview={(b, lines) => plansApi.previewBasket(accessToken, b.subscriptionId as string, { lines })}
          onSave={(overrides, remind, short) => void saveBasket(overrides, remind, short)}
          busy={busy}
        />
      )}

      {plan && canSwitch && (
        <PlanSwitchSheet
          open={switchOpen}
          onClose={() => setSwitchOpen(false)}
          plan={plan}
          items={planItems}
          busy={busy}
          preview={(input) => plansApi.previewChange(accessToken, input)}
          onSave={(input) => run(() => plansApi.change(accessToken, input))}
        />
      )}

      {plan && lowItems.length > 0 && (
        <RunningLowSheet
          open={lowOpen}
          onClose={() => setLowOpen(false)}
          items={lowItems}
          preview={(input) => plansApi.previewRunningLow(accessToken, input)}
          onPay={runningLow}
          busy={busy}
        />
      )}

      <ResumeDrawer
        items={paused}
        open={resume !== null}
        busy={busy}
        onClose={() => setResume(null)}
        onResume={(id) => run(() => subscriptionBoxesApi.resume(accessToken, id))}
        plan={
          plan && resume === "plan"
            ? {
                plan,
                items: planItems,
                onTurnOn: async (input) => {
                  setBusy(true);
                  try {
                    const done = await act(() => plansApi.resume(accessToken, input));
                    if (!done.ok) return null;
                    // The box it made, as it stands now: its total is what Pay now shows and pays. A turn-back-on link
                    // (no sign-in) may read that one box, as the tab it opened has none.
                    const boxId = done.value.delivery.boxId;
                    const box = boxId ? await subscriptionBoxesApi.one(accessToken, boxId).catch(() => null) : null;
                    return box && box.totalKobo !== null ? { ...done.value, totalKobo: box.totalKobo } : done.value;
                  } finally {
                    setBusy(false);
                  }
                },
                onPay: (boxId, totalKobo) => {
                  setResume(null);
                  void pay({ id: boxId, totalKobo });
                },
              }
            : undefined
        }
      />
    </div>
  );
}
