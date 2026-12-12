import { useState } from "react";
import { Bell, Check, Undo2 } from "lucide-react";
import { CARD, EYEBROW, EstimatePill, PlanThumb } from "@/components/plans/kit";
import { FOCUS_RING } from "@/components/subscription-tab/a11y";
import { daysBetween } from "@/lib/planMaths";
import {
  dayMonth,
  kindName,
  kindTitle,
  ordinal,
  packsText,
  type BasketView,
  type PackLineInput,
  type PlanPlanView,
  type PlanProductInfo,
  type PreviewItem,
  type SetupMode,
  type TopUpView,
} from "@/lib/plans";
import { formatDay } from "@/lib/subscriptionBoxes";
import { looksLikeNigerianMobile } from "@/lib/whatsappNumber";
import { cn } from "@/lib/utils";
import { formatKobo } from "@/utils/wallet";
import { ChangeBasketSheet } from "./ChangeBasketSheet";
import { BarButton, StepTitle, StickyBar } from "./StepHeader";

/** "26th", or "last day of the month" for 31. */
const dayWords = (monthlyDay: number | null) => (monthlyDay === 31 ? "last day of the month" : monthlyDay ? ordinal(monthlyDay) : "monthly day");

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "diapers & wipes". */
const kindsText = (items: readonly Pick<PlanProductInfo, "kind">[]) => [...new Set(items.map((i) => kindName(i.kind)))].join(" & ");

// ---------------------------------------------------------------- When it runs out: one date per item

function DateRow({ item, label, date, sub }: { item: PreviewItem; label: string; date: string; sub: string }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <PlanThumb url={item.imageUrl} className="h-10 w-10 rounded-[12px]" />
      <span className="min-w-0 flex-1 leading-5">
        <span className="flex items-center gap-2 text-[13px] text-shop-muted">
          {label} {item.estimate && <EstimatePill />}
        </span>
        <b className="block text-[17px] tracking-[-0.01em]">{date}</b>
        <span className="block text-[12.5px] text-shop-muted">{sub}</span>
      </span>
    </li>
  );
}

/** Each item's run-out (AC 7, 18) and its reminder and delivery; deliveries within the share window are one (AC 19). */
function RunoutRows({ plan }: { plan: PlanPlanView }) {
  return (
    <ul aria-label="When each one runs out" className={cn(CARD, "divide-y divide-[#EEE8E1] px-4")}>
      {plan.items.map((item, n) => {
        const delivery = plan.deliveries.find((d) => d.variantIds.includes(item.variantId));
        const sharedWith = delivery ? plan.items.slice(0, n).find((earlier) => delivery.variantIds.includes(earlier.variantId)) : undefined;
        const label = item.runOutDate ? (item.kind === "formula" ? "Your tin lasts to" : `${kindTitle(item.kind)} last to`) : `${kindTitle(item.kind)}: first delivery`;
        const date = item.runOutDate ?? delivery?.date;
        const sub = item.estimate
          ? "Exact dates after your count"
          : sharedWith
            ? `Same delivery as ${kindName(sharedWith.kind)}`
            : delivery
              ? `Pay link ${formatDay(delivery.reminderDate)} · delivery ${formatDay(delivery.date)}`
              : "";
        return <DateRow key={item.variantId} item={item} label={label} date={date ? formatDay(date) : "Soon"} sub={sub} />;
      })}
    </ul>
  );
}

// ---------------------------------------------------------------- Once a month: the top-up (AC 22, 22a, 22b)

export function TopUpCard({
  topUp,
  items,
  choice,
  onChoice,
  monthlyDay,
  fromOrder,
  busy,
}: {
  topUp: TopUpView;
  items: ReadonlyArray<Pick<PreviewItem, "variantId" | "imageUrl" | "kind">>;
  choice: "add" | "declined" | null;
  onChoice: (choice: "add" | "declined" | null) => void;
  monthlyDay: number | null;
  fromOrder: boolean;
  /** On the tab the choice is saved at once: the buttons wait for it. */
  busy?: boolean;
}) {
  const rows = topUp.items.map((t) => ({ t, item: items.find((i) => i.variantId === t.variantId) }));
  const firstOut = [...topUp.items].sort((a, b) => a.runOutDate.localeCompare(b.runOutDate))[0];
  const packs = topUp.items.map((t) => packsText(t.lines)).join(", ");

  // After a choice the card folds into one line, with Undo (design gate 2026-12-08).
  if (choice) {
    return (
      <p role="status" className="flex items-center gap-2 rounded-[16px] bg-[#E8EDE5] px-4 py-3 text-[13.5px] text-[#34443A]">
        <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          {choice === "add" ? (
            <>
              <b className="text-shop-ink">Top-up added:</b> {packs}, {formatDay(topUp.deliveryDate)}
            </>
          ) : (
            <>
              <b className="text-shop-ink">No top-up.</b> You'll manage to the {dayWords(monthlyDay)}.
            </>
          )}
        </span>
        <button type="button" onClick={() => onChoice(null)} className={cn("flex shrink-0 items-center gap-1 font-semibold text-shop-brown underline underline-offset-2", FOCUS_RING)}>
          <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          Undo
        </button>
      </p>
    );
  }

  const before = firstOut ? daysBetween(firstOut.runOutDate, topUp.lastsTo) : 0;
  return (
    <section aria-label="Top-up" className={cn(CARD, "p-4")}>
      {firstOut && (
        <p className="text-[14px] leading-5">
          Your {fromOrder ? "just-purchased " : ""}
          {kindsText(rows.flatMap((r) => (r.item ? [r.item] : [])))} run out <b>{formatDay(firstOut.runOutDate)}</b>, {plural(before, "day")} before the {dayWords(monthlyDay)}.
        </p>
      )}
      {rows.map(({ t, item }) => (
        <div key={t.variantId} className="mt-3 flex items-center gap-3 rounded-[16px] bg-shop-page p-3">
          <PlanThumb url={item?.imageUrl} className="h-10 w-10 rounded-[12px]" />
          <span className="min-w-0 flex-1 text-[13.5px] leading-[19px]">
            <b className="block">Top-up: {packsText(t.lines)}</b>
            <span className="text-shop-muted">
              {formatDay(topUp.deliveryDate)} · gets you to the {dayWords(monthlyDay)}
            </span>
          </span>
          <b className="text-[14px]">{formatKobo(t.lines.reduce((sum, l) => sum + l.lineTotalKobo, 0))}</b>
        </div>
      ))}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" disabled={busy} onClick={() => onChoice("add")} className={cn("flex h-12 items-center justify-center rounded-full border-2 border-shop-ink bg-shop-ink text-[14px] font-semibold text-shop-cream disabled:opacity-50", FOCUS_RING)}>
          Add top-up
        </button>
        <button type="button" disabled={busy} onClick={() => onChoice("declined")} className={cn("flex h-12 items-center justify-center rounded-full border-2 border-[#CFC5BA] bg-white text-[14px] font-semibold disabled:opacity-50", FOCUS_RING)}>
          I'll manage
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- Once a month: the basket (AC 7, 20, 21, 22d)

export function BasketCard({ plan, basket, remind, onChange, added }: { plan: PlanPlanView; basket: BasketView; remind: boolean; onChange: () => void; added?: boolean }) {
  const byVariant = new Map(plan.items.map((i) => [i.variantId, i]));
  const shortItems = basket.items.filter((i) => i.shortDays > 0);
  const short = shortItems.length > 0;
  const runsOut = [...shortItems].sort((a, b) => a.coversTo.localeCompare(b.coversTo))[0]?.coversTo;
  const usageItem = plan.items.find((i) => i.kind !== "formula");
  const usage = usageItem ? ` · for ${plan.estimate ? "about " : ""}${Math.round(usageItem.dailyUse)} ${kindName(usageItem.kind)} a day` : "";
  return (
    <section aria-label="Your proposed monthly basket" className={cn(CARD, "p-4")}>
      <div className="flex items-start justify-between gap-3">
        <span className={EYEBROW}>{added ? "Joins your monthly basket" : "Your proposed basket"}</span>
        {plan.estimate && <EstimatePill />}
      </div>
      <h3 className="mt-1.5 text-[24px] font-bold leading-[30px] tracking-[-0.02em]">Monthly basket for {dayMonth(basket.date)}</h3>
      <p className={cn("text-[14px]", short ? "font-semibold text-[#9A4A3A]" : "text-shop-muted")}>
        {short && runsOut && plan.nextMonthlyDate ? `Runs out ${formatDay(runsOut)}, before ${dayMonth(plan.nextMonthlyDate)}` : `Lasts till ${formatDay(basket.coversTo)}`}
        {usage}
      </p>
      <ul className="mt-2 divide-y divide-[#EEE8E1]">
        {basket.items.map((line) => {
          const item = byVariant.get(line.variantId);
          const packs = line.lines.some((l) => l.quantity > 0) ? packsText(line.lines) : line.enoughUntil ? `enough until ${formatDay(line.enoughUntil)}` : "nothing this month";
          return (
            <li key={line.variantId} className="flex items-center gap-3 py-2.5 text-[13.5px]">
              <PlanThumb url={item?.imageUrl} className="h-8 w-8 rounded-[10px]" />
              <span className="min-w-0 flex-1 font-semibold">
                {item ? kindTitle(item.kind) : ""} · {packs}
              </span>
              <b>{formatKobo(line.priceKobo)}</b>
            </li>
          );
        })}
      </ul>
      {remind && short && <p className="mt-1 text-[12.5px] font-semibold text-[#7A3A2D]">Top-up reminder on</p>}
      <div className="mt-2 flex items-center justify-between border-t border-[#EEE8E1] pt-3">
        <span className="text-[15px] font-bold">{formatKobo(basket.totalKobo)}</span>
        <button type="button" onClick={onChange} className={cn("h-10 rounded-full border-2 border-[#CFC5BA] bg-white px-4 text-[13.5px] font-semibold", FOCUS_RING)}>
          Change
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- the count's channel (AC 8)

export function WhatsAppBlock({ number, onNumber, noWhatsapp, onNoWhatsapp, eveningWords }: { number: string; onNumber: (n: string) => void; noWhatsapp: boolean; onNoWhatsapp: (no: boolean) => void; eveningWords: string }) {
  const bad = !noWhatsapp && number.trim() !== "" && !looksLikeNigerianMobile(number);
  return (
    <section aria-label="Your 2-day count" className={cn(CARD, "p-4")}>
      {!noWhatsapp ? (
        <>
          <label htmlFor="plan-wa" className="block text-[14px] font-bold">
            WhatsApp for your count
          </label>
          <input
            id="plan-wa"
            value={number}
            onChange={(e) => onNumber(e.target.value)}
            inputMode="tel"
            autoComplete="tel"
            aria-invalid={bad || undefined}
            aria-describedby="plan-wa-note"
            className={cn("mt-2 h-12 w-full rounded-2xl border-2 bg-white px-4 text-[15px] font-semibold focus:outline-none focus:ring-2 focus:ring-shop-ink", bad ? "border-[#9A4A3A]" : "border-shop-line")}
          />
          <p id="plan-wa-note" className={cn("mt-1.5 text-[12px]", bad ? "font-semibold text-[#9A4A3A]" : "text-shop-muted")}>
            {bad ? "Enter a Nigerian mobile number, like 0801 234 5678." : "Starting means you agree to 2 count messages."}
          </p>
        </>
      ) : (
        <p className="text-[14px] leading-5">
          <b>We'll email your count link</b> at {eveningWords}.
        </p>
      )}
      <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-[13.5px] font-semibold">
        <input type="checkbox" checked={noWhatsapp} onChange={() => onNoWhatsapp(!noWhatsapp)} className="h-5 w-5 accent-[#33261C]" />
        I don't use WhatsApp
      </label>
    </section>
  );
}

// ---------------------------------------------------------------- the step

interface Props {
  mode: SetupMode;
  monthly: boolean;
  monthlyDay: number | null;
  fromOrder: boolean;
  plan: PlanPlanView | undefined;
  loading: boolean;
  /** Why the plan could not be worked out, or null. */
  previewProblem: string | null;
  onRetry: () => void;
  topUp: "add" | "declined" | null;
  onTopUp: (choice: "add" | "declined" | null) => void;
  remindTopUp: boolean;
  onBasket: (overrides: Record<string, PackLineInput[]>, remind: boolean) => void;
  /** Any figure is being tracked: the count needs a channel. */
  tracked: boolean;
  whatsapp: string;
  onWhatsapp: (n: string) => void;
  noWhatsapp: boolean;
  onNoWhatsapp: (no: boolean) => void;
  /** "7pm, tonight and tomorrow". */
  eveningWords: string;
  busy: boolean;
  problem: string | null;
  onStart: () => void;
}

/**
 * Step 3, "Your plan" (AC 7, 8, 9, 22–22d): only the essentials. When it runs out: each item's run-out and delivery.
 * Once a month: the top-up if what she has won't reach her day, and the monthly basket with how long it lasts.
 * Tracked figures use the typical one and say "Estimate". Then her WhatsApp for the count, and Start. Nothing is
 * charged.
 */
export function PlanConfirmStep(props: Props) {
  const { mode, monthly, monthlyDay, plan, tracked, topUp, busy } = props;
  const [sheetOpen, setSheetOpen] = useState(false);
  const added = mode === "add";
  // No basket this month (D6): the earliest day any item's stock lasts to.
  const enoughUntil = (plan?.items ?? []).map((i) => i.enoughUntil).filter((d): d is string => !!d).sort()[0] ?? null;
  const topUpOffer = monthly && plan?.topUp && plan.topUp.status === "proposed" && !plan.estimate ? plan.topUp : null;
  const needTopUpChoice = !!topUpOffer && topUp === null;
  const needNumber = tracked && !props.noWhatsapp && !looksLikeNigerianMobile(props.whatsapp);
  const products = Object.fromEntries((plan?.items ?? []).map((i) => [i.variantId, i]));

  const reminder = !plan
    ? ""
    : added && plan.firstReminderDate
      ? `Reminder ${formatDay(plan.firstReminderDate)}, with a one-tap pay link.`
      : monthly
        ? plan.firstReminderDate
          ? `Reminder ${formatDay(plan.firstReminderDate)}, then before the ${dayWords(monthlyDay)} each month.`
          : `A reminder before the ${dayWords(monthlyDay)} each month.`
        : "A reminder a few days before each one runs out.";

  return (
    <>
      <div className="flex flex-col gap-3 px-5 pt-5">
        <StepTitle>Your plan</StepTitle>
        {props.previewProblem ? (
          <div className="rounded-[24px] bg-white p-6 text-center shadow-sm" role="alert">
            <p className="text-[15px] font-bold">{props.previewProblem}</p>
            <button type="button" onClick={props.onRetry} className={cn("mx-auto mt-4 h-11 rounded-full bg-shop-cta px-6 text-[14px] font-bold text-shop-cream hover:bg-shop-cta-hover", FOCUS_RING)}>
              Try again
            </button>
          </div>
        ) : !plan ? (
          <div className="animate-pulse space-y-3" role="status" aria-label="Working out your plan">
            <div className="h-28 rounded-3xl bg-[#E7E2DB]" />
            <div className="h-40 rounded-3xl bg-[#E7E2DB]" />
          </div>
        ) : (
          <>
            {topUpOffer && <TopUpCard topUp={topUpOffer} items={plan.items} choice={topUp} onChoice={props.onTopUp} monthlyDay={monthlyDay} fromOrder={props.fromOrder} />}
            {monthly && plan.basket && <BasketCard plan={plan} basket={plan.basket} remind={props.remindTopUp} onChange={() => setSheetOpen(true)} added={added} />}
            {monthly && !plan.basket && plan.firstMonthlyDate && (
              <section aria-label="Your proposed monthly basket" className={cn(CARD, "p-4")}>
                <span className={EYEBROW}>Your proposed basket</span>
                <h3 className="mt-1.5 text-[24px] font-bold leading-[30px] tracking-[-0.02em]">
                  {enoughUntil ? `Enough until ${dayMonth(enoughUntil)}` : `Enough for ${dayMonth(plan.firstMonthlyDate)}`}
                </h3>
                <p className="text-[14px] text-shop-muted">You have enough this month. Your first basket comes the month after.</p>
              </section>
            )}
            {!monthly && <RunoutRows plan={plan} />}
            {tracked && <WhatsAppBlock number={props.whatsapp} onNumber={props.onWhatsapp} noWhatsapp={props.noWhatsapp} onNoWhatsapp={props.onNoWhatsapp} eveningWords={props.eveningWords} />}
            <p className="flex items-center gap-2 px-1 text-[12.5px] text-shop-muted">
              <Bell className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {reminder} Nothing to pay today.
            </p>
          </>
        )}
        {props.problem && (
          <p role="alert" className="text-center text-[13.5px] font-semibold text-[#9A4A3A]">
            {props.problem}
          </p>
        )}
      </div>
      <StickyBar hint={needTopUpChoice ? "Add the top-up, or choose I'll manage." : needNumber && plan ? "Add your WhatsApp number, or tick I don't use WhatsApp." : undefined}>
        <BarButton disabled={!plan || props.loading || needTopUpChoice || needNumber || busy} onClick={props.onStart}>
          {busy ? "One moment…" : added ? "Add to my plan" : "Start my plan"}
        </BarButton>
      </StickyBar>
      {plan?.basket && <ChangeBasketSheet open={sheetOpen} onClose={() => setSheetOpen(false)} basket={plan.basket} products={products} remind={props.remindTopUp} onSave={(o, r) => { props.onBasket(o, r); setSheetOpen(false); }} />}
    </>
  );
}
