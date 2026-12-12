import { Link } from "react-router-dom";
import { AlertCircle, Info, Plus, RefreshCw, Timer, Undo2 } from "lucide-react";
import { CARD, CHIP, EYEBROW_DARK, PlanThumb, SAGE } from "@/components/plans/kit";
import { plusDays } from "@/lib/planMaths";
import { hourText, kindTitle, kindsWords, monthlyDayText, type PlanItem, type PlanTabView, type SizeSwitchView } from "@/lib/plans";
import { brandedName, formatDay } from "@/lib/subscriptionBoxes";
import { cn } from "@/lib/utils";
import { FOCUS_RING } from "./a11y";

/**
 * The plan's part of the Subscription tab (NH-55): the line under the title, the count banner, and the card at the
 * top for the states that are not a next basket or delivery (that one is `PlanNextCard`): setup not finished, no
 * plan at all or stopped (revision 3), a fixed schedule, paused, loading and a failed read.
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

/**
 * Size switched by an order (AC 31, spec §2.9; design `size-switched`): she bought another size of a plan product, so
 * the item follows it. Undo puts it back, for 14 days (`POST /plans/items/:id/size-undo`).
 */
export function SizeSwitchedCard({ change, items, busy, onUndo }: { change: SizeSwitchView; items: PlanItem[]; busy: boolean; onUndo: () => void }) {
  const item = items.find((i) => i.id === change.subscriptionId);
  const what = item ? kindTitle(item.plan.kind) : "Your item";
  return (
    <div role="status" className="mb-4 flex items-center gap-3 rounded-[18px] border border-shop-line bg-white p-3.5 text-[13px] leading-[18px]">
      <Info className="h-4 w-4 shrink-0 text-shop-brown" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <b className="block text-[14px]">
          {what} moved to {change.toSize}
        </b>
        You bought {change.toSize}, so your plan follows.
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={onUndo}
        aria-label={`Undo: back to ${change.fromSize}`}
        className={cn("flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-shop-line px-3.5 text-[13px] font-semibold disabled:opacity-50", FOCUS_RING)}
      >
        <Undo2 className="h-4 w-4" aria-hidden="true" />
        Undo
      </button>
    </div>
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

/**
 * Moved over at release on a Fixed schedule (AC 39, 40): her old dates and packs carry on until she answers two
 * questions, which turns it into a usage plan (setup mode fixed_count: `/subscriptions/setup` with no order).
 * A plan with nothing she can count (soap only, Q3) keeps its dates with no questions offered.
 */
function FixedPlan({ items, canCount = true }: { items: PlanItem[]; canCount?: boolean }) {
  const kinds = [...new Set(items.map((i) => i.plan.kind))];
  const last = kinds.length === 1 && kinds[0] === "formula" ? "lasts" : "last";
  const soonest = [...items].filter((i) => i.nextDue).sort((a, b) => (a.nextDue as string).localeCompare(b.nextDue as string))[0];
  const schedule = soonest ? `${soonest.frequencyLabel.charAt(0).toLowerCase()}${soonest.frequencyLabel.slice(1)}, next ${formatDay(soonest.nextDue as string)}.` : null;
  if (!canCount)
    return (
      <section id="plan" className={cn(SAGE, "p-5")} aria-label="Fixed schedule">
        <div className="relative">
          <span className={CHIP}>FIXED SCHEDULE</span>
          {schedule && <p className="mt-2 text-[14px] leading-5 text-[#34443A]">{schedule.charAt(0).toUpperCase() + schedule.slice(1)}</p>}
        </div>
      </section>
    );
  const until = schedule ? `Until then: ${schedule}` : null;
  return (
    <section id="plan" className={cn(SAGE, "p-5")} aria-label="Fixed schedule">
      <div className="relative">
        <span className={CHIP}>FIXED SCHEDULE</span>
        <h2 className="mt-2 text-[22px] font-bold leading-7 tracking-[-0.02em] text-shop-ink">Make your dates fit your baby</h2>
        <p className="mt-1 text-[14px] leading-5 text-[#34443A]">
          Two quick questions about your baby help us{" "}
          <b className="text-shop-ink">
            estimate properly how long your {kindsWords(kinds)} {last}
          </b>
          .
        </p>
        <Link to="/subscriptions/setup" className={cn("mt-4 flex h-12 items-center justify-center rounded-[24px] bg-shop-cta text-[14px] font-bold text-shop-cream hover:bg-shop-cta-hover", FOCUS_RING)}>
          Answer 2 quick questions
        </Link>
        {until && <p className="mt-2 text-center text-[12.5px] text-[#34443A]">{until}</p>}
      </div>
    </section>
  );
}

/**
 * Paused (AC 34; design `paused`): after 2 silent cycles the plan waits for her. Nothing was cancelled. Turn back on
 * opens the resume sheet ("Still about {n} a day?", then "How much is left?").
 */
function PausedPlan({ plan, onResume }: { plan: PlanTabView; onResume?: () => void }) {
  const bySystem = plan.paused?.bySystem ?? true;
  return (
    <section id="plan" className={cn(SAGE, "p-5")} aria-label="Plan paused">
      <div className="relative">
        <span className={CHIP}>PAUSED</span>
        <h2 className="mt-2 text-[22px] font-bold leading-7 tracking-[-0.02em] text-shop-ink">Your plan is paused</h2>
        <p className="mt-1 text-[14px] text-[#34443A]">{bySystem ? "No reply to your last 2 reminders. Nothing was cancelled." : "No reminders until you turn it back on."}</p>
        <button type="button" onClick={onResume} className={cn("mt-4 flex h-12 w-full items-center justify-center rounded-[24px] bg-shop-cta text-[14px] font-bold text-shop-cream hover:bg-shop-cta-hover", FOCUS_RING)}>
          Turn back on
        </button>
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

/** A stopped plan is shown as no plan (contract §6.1): she can set one up again. */
type Variant = "empty" | "stopped" | "unfinished" | "fixed" | "paused" | "loading" | "error";

/**
 * The plan's card at the top of the tab, by state. An active or counting plan's card is the next basket or delivery
 * (`PlanNextCard`), which also says "Enough until" (D6) and when a basket is below what she needs (AC 22d).
 */
export function PlanStateCard({ variant, plan, items = [], onRetry, onResume }: { variant: Variant; plan?: PlanTabView; items?: PlanItem[]; onRetry?: () => void; onResume?: () => void }) {
  if (variant === "loading") return <LoadingPlan />;
  if (variant === "error" || !plan) return <PlanError onRetry={onRetry} />;
  if (variant === "empty" || variant === "stopped") return <EmptyPlan plan={plan} />;
  if (variant === "fixed") return <FixedPlan items={items} canCount={plan.canCount} />;
  if (variant === "paused") return <PausedPlan plan={plan} onResume={onResume} />;
  return <UnfinishedPlan />;
}
