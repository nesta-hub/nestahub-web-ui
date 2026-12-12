import { Link } from "react-router-dom";
import { AlertCircle, Plus, RefreshCw, Timer } from "lucide-react";
import { CARD, CHIP, EYEBROW_DARK, EstimatePill, PlanThumb, SAGE } from "@/components/plans/kit";
import { plusDays } from "@/lib/planMaths";
import { hourText, kindName, kindTitle, monthlyDayText, packsText, type PlanItem, type PlanTabView } from "@/lib/plans";
import { brandedName, formatDay } from "@/lib/subscriptionBoxes";
import { cn } from "@/lib/utils";
import { formatKobo } from "@/utils/wallet";
import { FOCUS_RING } from "./a11y";

/**
 * The plan's part of the Subscription tab (NH-55 P2): the line under the title, and the card at the top for the
 * states of a plan being set up: tracking (the 2-day count), setup not finished, and no plan at all (revision 3).
 * The other states (active, paused, fixed schedule, split, size switched…) come with the next phase.
 */

/**
 * How she buys, once for the whole plan (v3.5, AC 37): a line under the page title, "Once a month · 26th · Change".
 * Change opens the "How you buy" sheet; it is offered only where the plan can switch (active or counting), so a
 * fixed schedule has none.
 */
export function PlanHeaderLine({ plan, onChange }: { plan: PlanTabView; onChange?: () => void }) {
  const fixed = plan.screen === "fixed";
  const text = fixed ? "Fixed schedule" : plan.buyerType === "monthly" ? `Once a month${plan.monthlyDay ? ` · ${monthlyDayText(plan.monthlyDay)}` : ""}` : "When it runs out";
  return (
    <p className="mt-1 flex items-center gap-2 text-[14px] text-shop-muted">
      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{text}</span>
      {!fixed && onChange && (
        <button type="button" onClick={onChange} className={cn("rounded-full px-1 font-semibold text-shop-brown underline underline-offset-2", FOCUS_RING)}>
          Change
        </button>
      )}
    </p>
  );
}

/** "Count tonight, 7pm (1 of 2)": while she is counting, dates are estimates (AC 7, 10). */
export function TrackingBanner({ plan }: { plan: PlanTabView }) {
  const t = plan.tracking;
  if (!t) return null;
  const when = t.nextEvening === plan.today ? "tonight" : t.nextEvening === plusDays(plan.today, 1) ? "tomorrow" : formatDay(t.nextEvening);
  return (
    <div role="status" className="mb-4 flex items-start gap-3 rounded-[18px] bg-[#F6EFE3] p-3.5 text-[13px] leading-[19px] text-[#5A4632]">
      <Timer className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>
        <b className="block text-[14px] text-shop-ink">
          Count {when}, {hourText(t.hour)} ({t.eveningNumber} of 2)
        </b>
        {t.channel === "email" ? "We'll email you a link to answer." : "We'll ask on WhatsApp."} Dates are estimates until then.
      </span>
    </div>
  );
}

/** The next basket or delivery while she is counting: the dates use the typical figure (estimate). */
function TrackingCard({ plan, items }: { plan: PlanTabView; items: PlanItem[] }) {
  const next = plan.next;
  const bySubscription = new Map(items.map((i) => [i.id, i]));
  if (next?.kind === "basket") {
    return (
      <section id="plan" className={cn(SAGE, "p-5")} aria-label="Next basket">
        <span aria-hidden="true" className="absolute -right-12 -top-16 h-[200px] w-[200px] rounded-full bg-[#E6EBE3]" />
        <div className="relative">
          <span className={CHIP}>NEXT BASKET</span>
          <h2 className="mt-2 text-[32px] font-bold leading-[38px] tracking-[-0.025em] text-shop-ink">{formatDay(next.date)}</h2>
          <p className="mt-1 text-[14px] text-[#34443A]">
            Covers you to <b className="text-shop-ink">{formatDay(next.coversTo)}</b>
            {next.estimate && " · estimate"}
          </p>
          {(next.items.length > 0 || next.extras.length > 0) && (
            <ul className="mt-3 space-y-1.5 rounded-[18px] bg-white/[0.72] px-3 py-2.5 text-[13px] font-semibold" aria-label="In this basket">
              {next.items.map((line) => {
                const item = bySubscription.get(line.subscriptionId);
                return (
                  <li key={line.subscriptionId} className="flex items-center gap-2.5">
                    <PlanThumb url={item?.imageUrl} className="h-7 w-7 rounded-full" />
                    <span className="min-w-0 flex-1">
                      {item ? kindTitle(item.plan.kind) : ""} · {packsText(line.lines)}
                    </span>
                  </li>
                );
              })}
              {next.extras.map((extra) => (
                <li key={extra.lineId} className="flex items-center gap-2.5">
                  <PlanThumb url={null} className="h-7 w-7 rounded-full" />
                  <span className="min-w-0 flex-1">{extra.productName} · extra</span>
                </li>
              ))}
            </ul>
          )}
          {next.reminderDate && (
            <p role="status" className="mt-3 text-[13px] text-[#34443A]">
              <b className="font-semibold text-shop-ink">Reminder {formatDay(next.reminderDate)}.</b> Nothing to pay now.
            </p>
          )}
        </div>
      </section>
    );
  }
  if (next?.kind === "deliveries" && next.deliveries.length > 0) {
    const first = next.deliveries[0];
    const kinds = [...new Set(items.filter((i) => first.subscriptionIds.includes(i.id)).map((i) => i.plan.kind))];
    const what = kinds.length ? kinds.map((k, n) => (n === 0 ? kindTitle(k) : kindName(k))).join(" & ") : "Your items";
    return (
      <section id="plan" className={cn(SAGE, "p-5")} aria-label="Next delivery">
        <span aria-hidden="true" className="absolute -right-12 -top-16 h-[200px] w-[200px] rounded-full bg-[#E6EBE3]" />
        <div className="relative">
          <span className={CHIP}>NEXT DELIVERY</span>
          <h2 className="mt-2 text-[32px] font-bold leading-[38px] tracking-[-0.025em] text-shop-ink">{formatDay(first.date)}</h2>
          <p className="mt-1 text-[14px] text-[#34443A]">{what}, before you run out · estimate</p>
          {first.reminderDate && (
            <p role="status" className="mt-3 text-[13px] text-[#34443A]">
              <b className="font-semibold text-shop-ink">Reminder {formatDay(first.reminderDate)}.</b> Nothing to pay now.
            </p>
          )}
        </div>
      </section>
    );
  }
  if (next?.kind === "enough") {
    return (
      <section id="plan" className={cn(SAGE, "p-5")} aria-label="Next basket">
        <div className="relative">
          <span className={CHIP}>NEXT BASKET</span>
          <h2 className="mt-2 text-[22px] font-bold leading-7 tracking-[-0.02em] text-shop-ink">Enough until {formatDay(next.until)}</h2>
          <p className="mt-1 text-[14px] text-[#34443A]">Your next basket is for {formatDay(next.nextMonthlyDate)}. Estimate.</p>
        </div>
      </section>
    );
  }
  return null;
}

/** One plan item while she is counting (design ItemCard): name and size, what comes for how much, and when. */
export function PlanItemCard({ item }: { item: PlanItem }) {
  const p = item.plan;
  const lines = p.next?.lines ?? p.basket?.lines ?? [];
  const price = p.next?.totalKobo ?? p.basket?.priceKobo ?? null;
  const when = p.next?.date ? `Delivery ${formatDay(p.next.date)}` : p.enoughUntil ? `Enough until ${formatDay(p.enoughUntil)}` : p.runOutDate ? `Runs out ${formatDay(p.runOutDate)}` : null;
  return (
    <li className={cn(CARD, "list-none p-4")}>
      <span className="flex items-center gap-3">
        <PlanThumb url={item.imageUrl} className="h-11 w-11 rounded-[14px]" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold leading-5">{brandedName(item.brand, item.productName)}</span>
          <span className="block text-[12.5px] text-shop-muted">{p.size ?? item.variantLabel}</span>
        </span>
        {p.estimate && <EstimatePill />}
      </span>
      {(lines.length > 0 || when) && (
        <span className="mt-3 flex items-end justify-between gap-3 border-t border-[#EEE8E1] pt-3">
          <span className="min-w-0">
            {lines.length > 0 && <b className="block text-[15px] leading-5">{packsText(lines)}</b>}
            {when && <span className="block text-[13px] text-shop-muted">{when}</span>}
          </span>
          {price !== null && lines.length > 0 && <b className="shrink-0 text-[16px] leading-5">{formatKobo(price)}</b>}
        </span>
      )}
    </li>
  );
}

/** The dashed "+ Subscribe to more products" at the end of her items. */
export function SubscribeToMoreLink() {
  return (
    <Link to="/subscriptions/add" className={cn("flex h-14 w-full items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-shop-line-soft text-[14px] font-semibold text-shop-ink", FOCUS_RING)}>
      <Plus className="h-4 w-4" aria-hidden="true" />
      Subscribe to more products
    </Link>
  );
}

/** No plan (none yet, stopped, or setup never started): the idea, what she bought last that can go on one, and the way in. */
function EmptyPlan({ plan }: { plan: PlanTabView }) {
  const fromLastOrder = plan.empty?.fromLastOrder ?? [];
  const orderNumber = plan.empty?.orderNumber ?? null;
  const fromOrder = fromLastOrder.length > 0 && !!orderNumber;
  return (
    <>
      <section id="plan" className={cn(SAGE, "px-5 pb-5 pt-[22px]")} aria-label="Never run out">
        <span aria-hidden="true" className="absolute -right-12 -top-16 h-[220px] w-[220px] rounded-full bg-[#E6EBE3]" />
        <div className="relative">
          <h2 className="max-w-[280px] text-[26px] font-bold leading-[31px] tracking-[-0.02em] text-shop-ink">Never run out</h2>
          <p className="mt-2 max-w-[340px] text-[14px] leading-[21px] text-[#34443A]">Tell us how you like to buy and what your baby uses. We remind you just before you run out, and you simply pay.</p>
        </div>
      </section>
      {fromOrder && (
        <>
          <h3 className={cn(EYEBROW_DARK, "mb-3 mt-[26px]")}>From your last order</h3>
          <ul className="flex flex-col gap-3" aria-label="From your last order">
            {fromLastOrder.map((item) => (
              <li key={item.variantId} className={cn(CARD, "flex items-center gap-3.5 p-3.5")}>
                <PlanThumb url={item.imageUrl} />
                <span className="min-w-0 flex-1">
                  <b className="block text-[14.5px] font-semibold leading-5">{brandedName(item.brand, item.productName)}</b>
                  <span className="text-[12.5px] text-shop-muted">{item.variantLabel ?? item.size}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <Link
        to={fromOrder ? `/subscriptions/setup/${encodeURIComponent(orderNumber as string)}` : "/subscriptions/add"}
        className={cn("mt-4 flex h-14 items-center justify-center rounded-[28px] bg-shop-cta text-[15px] font-bold text-shop-cream hover:bg-shop-cta-hover", FOCUS_RING)}
      >
        {fromOrder ? "Set up a plan" : "Choose products"}
      </Link>
    </>
  );
}

/** Setup cancelled after no reply (AC 13): her answers are kept; she picks up where she left off. */
function UnfinishedPlan() {
  return (
    <section id="plan" className={cn(SAGE, "bg-[#F1E6D6] p-5")} aria-label="Setup not finished">
      <div className="relative">
        <span className={cn(CHIP, "text-[#7A5418]")}>SETUP NOT FINISHED</span>
        <h2 className="mt-2 text-[22px] font-bold leading-7 tracking-[-0.02em] text-shop-ink">We didn't get your counts</h2>
        <p className="mt-1 text-[14px] text-[#5A4632]">So your plan didn't start. Your answers are saved.</p>
        <Link to="/subscriptions/setup" className={cn("mt-4 flex h-12 items-center justify-center rounded-[24px] bg-shop-cta text-[14px] font-bold text-shop-cream hover:bg-shop-cta-hover", FOCUS_RING)}>
          Finish setting up
        </Link>
      </div>
    </section>
  );
}

/** Reading her plan (design `loading`). */
function LoadingPlan() {
  return (
    <div className="animate-pulse space-y-4" role="status" aria-label="Loading your plan">
      <div className="h-[260px] rounded-[28px] bg-[#E7E2DB]" />
      <div className="h-32 rounded-3xl bg-[#E7E2DB]" />
      <div className="h-32 rounded-3xl bg-[#E7E2DB]" />
    </div>
  );
}

/** Her plan could not be read (design `error`): say so, and try again. */
function PlanError({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="rounded-[24px] bg-white p-6 text-center shadow-sm" role="alert">
      <AlertCircle className="mx-auto h-6 w-6 text-[#9A4A3A]" aria-hidden="true" />
      <p className="mt-2 text-[15px] font-bold text-shop-ink">We could not load your plan.</p>
      <button type="button" onClick={onRetry} className={cn("mt-4 h-11 rounded-full bg-shop-cta px-6 text-[14px] font-bold text-shop-cream hover:bg-shop-cta-hover", FOCUS_RING)}>
        Try again
      </button>
    </div>
  );
}

type Variant = "empty" | "unfinished" | "tracking" | "loading" | "error";

/** The plan's card at the top of the tab, by state. */
export function PlanStateCard({ variant, plan, items = [], onRetry }: { variant: Variant; plan?: PlanTabView; items?: PlanItem[]; onRetry?: () => void }) {
  if (variant === "loading") return <LoadingPlan />;
  if (variant === "error" || !plan) return <PlanError onRetry={onRetry} />;
  if (variant === "empty") return <EmptyPlan plan={plan} />;
  if (variant === "unfinished") return <UnfinishedPlan />;
  return <TrackingCard plan={plan} items={items} />;
}
