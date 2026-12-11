import { Bell } from "lucide-react";
import { Link } from "react-router-dom";
import { SAGE } from "@/components/plans/kit";
import { FOCUS_RING } from "@/components/subscription-tab/a11y";
import { plusDays } from "@/lib/planMaths";
import { hourText, kindName, type PlanSetupResult, type Ymd } from "@/lib/plans";
import { formatDay } from "@/lib/subscriptionBoxes";
import { cn } from "@/lib/utils";

/** "Tonight", "Tomorrow", or the day. */
function eveningWord(day: Ymd, today: Ymd): string {
  if (day === today) return "Tonight";
  if (day === plusDays(today, 1)) return "Tomorrow";
  return formatDay(day);
}

/** What happens next, in order: the steps under "Your plan is set up". */
function doneSteps(result: PlanSetupResult): [string, string][] {
  const { plan, tracking } = result;
  if (tracking) {
    const hour = hourText(tracking.hour);
    return [
      [`${eveningWord(tracking.firstEvening, plan.today)}, ${hour}`, tracking.channel === "email" ? "Count link by email" : "Reply with today's count"],
      [`${eveningWord(tracking.secondEvening, plan.today)}, ${hour}`, "Once more, then your reminder dates"],
    ];
  }
  if (plan.buyerType === "monthly" && plan.basket) {
    const topUp = plan.topUp?.status === "added" ? plan.topUp : null;
    return [
      ...(topUp ? ([[topUp.payLinkNow || !topUp.reminderDate ? "Today" : formatDay(topUp.reminderDate), "Reminder for your top-up"]] as [string, string][]) : []),
      ...(plan.basket.reminderDate ? ([[formatDay(plan.basket.reminderDate), "Reminder for your basket"]] as [string, string][]) : []),
      [formatDay(plan.basket.date), "Basket arrives"],
    ];
  }
  const first = plan.deliveries[0];
  if (!first) return [];
  const kinds = plan.items.filter((i) => first.variantIds.includes(i.variantId)).map((i) => kindName(i.kind));
  return [
    [formatDay(first.reminderDate), `Reminder, before your ${[...new Set(kinds)].join(" & ") || "items"} run out`],
    [formatDay(first.date), "Delivery"],
  ];
}

/**
 * The end of setup: "Your plan is set up" (or "Added to your plan"), what comes next, and her plan. While she is
 * counting, the next thing is the 2-day count; otherwise the first reminder (the reminder is the hook).
 */
export function SetupDone({ result, added }: { result: PlanSetupResult; added: boolean }) {
  const steps = doneSteps(result);
  return (
    <div className="px-5 pb-10 pt-8">
      <section className={cn(SAGE, "p-6")} role="status">
        <span aria-hidden="true" className="absolute -right-12 -top-16 h-[200px] w-[200px] rounded-full bg-[#E6EBE3]" />
        <div className="relative">
          <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-shop-ink">
            <Bell className="h-5 w-5" strokeWidth={2.4} />
          </span>
          <h2 className="mt-3 text-[24px] font-bold leading-[30px] tracking-[-0.02em]">{added ? "Added to your plan" : "Your plan is set up"}</h2>
          <p className="mt-1 text-[14px] leading-[21px] text-[#34443A]">
            {result.tracking ? "Next, your 2-day count. Then we'll remind you before you run out." : "We'll remind you before you run out. Each reminder has a one-tap pay link."}
          </p>
        </div>
      </section>
      {steps.length > 0 && (
        <ol aria-label="What happens next" className="relative ml-2 mt-6 border-l-2 border-[#E2DBD3] pl-5">
          {steps.map(([when, what]) => (
            <li key={`${when}-${what}`} className="relative pb-4 last:pb-0">
              <span aria-hidden="true" className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-shop-page bg-shop-ink" />
              <b className="block text-[14px] leading-5">{when}</b>
              <span className="text-[13.5px] text-shop-muted">{what}</span>
            </li>
          ))}
        </ol>
      )}
      <Link to="/subscriptions" className={cn("mt-7 flex h-14 w-full items-center justify-center rounded-[28px] bg-shop-cta text-[15px] font-bold text-shop-cream hover:bg-shop-cta-hover", FOCUS_RING)}>
        See my plan
      </Link>
    </div>
  );
}
