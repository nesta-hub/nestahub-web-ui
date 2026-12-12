import { useEffect, useState } from "react";
import { Choice } from "@/components/plans/kit";
import { andList, kindName, LEFT_LABEL, packCountWords, payByWords, type LeftAnswer, type PackCount, type PlanItem, type PlanTabView, type ResumeInput, type ResumeResult } from "@/lib/plans";
import { brandedName, formatDay, type SubscribedItem } from "@/lib/subscriptionBoxes";
import { shortFrequency } from "@/lib/renewalFrequency";
import { formatKobo } from "@/utils/wallet";
import { FOCUS_RING } from "./a11y";
import { BigButton, BottomSheet } from "./BottomSheet";
import { kindsOf } from "./planItemText";

/** Turning a paused plan back on (NH-55): what the tab gives the sheet. */
export interface PlanResume {
  plan: PlanTabView;
  /** Her plan items (the paused ones are asked about). */
  items: PlanItem[];
  /** `POST /plans/resume`. Resolves with what was planned, or null when it was refused (the tab says why). */
  onTurnOn: (input: ResumeInput) => Promise<ResumeResult | null>;
  /** Pay the delivery it planned, with the box's own Pay now. */
  onPay: (boxId: string, totalKobo: number | null) => void;
}

/** "How much is left?" (v3.5, AC 34 amended): the four taps and their ranges. */
const LEFT_OPTIONS: ReadonlyArray<{ key: LeftAnswer; sub: string }> = [
  { key: "out", sub: "We'll send the earliest delivery to pay for now." },
  { key: "few", sub: "2–4 days" },
  { key: "week", sub: "5–9 days" },
  { key: "two_weeks", sub: "About 14 days" },
];

/** "8", or "108 g" for formula (counted in grams). */
const perDay = (item: PlanItem) => `${Math.round(item.plan.dailyUse ?? 0)}${item.plan.kind === "formula" ? " g" : ""}`;

/**
 * "2 large packs of diapers and 2 multipacks of wipes." (design `resume-done`): the packs in the delivery it planned.
 * The api adds them up by pack label, so a pack is named with its kind when only one of her items comes in it.
 */
function packsSentence(packs: readonly PackCount[], items: readonly PlanItem[]): string | null {
  const words = packs
    .filter((p) => p.quantity > 0)
    .map((p) => {
      const kinds = [...new Set(items.filter((i) => i.plan.packs.some((k) => k.packLabel === p.label)).map((i) => kindName(i.plan.kind)))];
      const text = packCountWords(p);
      return kinds.length === 1 && !text.toLowerCase().includes(kinds[0]) ? `${text} of ${kinds[0]}` : text;
    });
  return words.length ? `${andList(words)}.` : null;
}

/** What turning back on planned, in her words (design `resume-done`). */
function planned(result: ResumeResult, left: LeftAnswer, items: PlanItem[], today: string): { title: string; body: string } {
  const { delivery } = result;
  const title = `${delivery.earliest ? "Earliest delivery" : "Next delivery"}: ${formatDay(delivery.date)}`;
  const parts: string[] = [];
  // When she still has some, say when the first item runs out: that's what the date is planned from.
  const first = [...result.items].sort((a, b) => a.runOutDate.localeCompare(b.runOutDate))[0];
  const firstItem = first ? items.find((i) => i.id === first.subscriptionId) : undefined;
  if (left !== "out" && first && firstItem) parts.push(`Your ${kindName(firstItem.plan.kind)} run out about ${formatDay(first.runOutDate)}.`);
  if (result.payLink === "now" && delivery.payBy) parts.push(`Pay by ${payByWords(delivery.payBy, today)} to keep ${formatDay(delivery.date)}.`);
  else if (result.reminderDate) parts.push(`We'll remind you on ${formatDay(result.reminderDate)} to pay.`);
  const packs = packsSentence(result.packs, items);
  if (packs) parts.push(packs);
  return { title, body: parts.join(" ") };
}

/**
 * Turn back on (v3.5, AC 34 amended; design `resume`, `resume-left`, `resume-done`): first "Still about {n} a day?"
 * (Yes, or Count again: a 1-evening recount, her usage unchanged meanwhile), then one tap "How much is left?", then
 * what that planned. "Out or almost out" is picked to start with, as a missing answer means (AC 34).
 */
function PlanResumeSheet({ open, onClose, busy, plan, items, onTurnOn, onPay }: PlanResume & { open: boolean; onClose: () => void; busy: boolean }) {
  const [step, setStep] = useState<"usage" | "left" | "done">("usage");
  const [usage, setUsage] = useState<ResumeInput["usage"]>("same");
  const [left, setLeft] = useState<LeftAnswer>("out");
  const [result, setResult] = useState<ResumeResult | null>(null);
  // What she is asked about is fixed when the sheet opens: once she turns it back on, the tab reads itself again.
  const [shown, setShown] = useState<{ asked: PlanItem | null; paused: PlanItem[] }>({ asked: null, paused: [] });
  useEffect(() => {
    if (!open) return;
    const paused = items.filter((i) => i.status === "paused" || plan.screen === "paused");
    const counted = paused.filter((i) => i.plan.usageMode === "usage" && i.plan.dailyUse !== null);
    const asked = counted.find((i) => i.plan.kind === "diapers") ?? counted[0] ?? null;
    setShown({ asked, paused });
    setStep(asked ? "usage" : "left");
    setUsage("same");
    setLeft("out");
    setResult(null);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const { asked, paused } = shown;
  const turnOn = async () => {
    const done = await onTurnOn({ usage, left });
    if (!done) return;
    setResult(done);
    setStep("done");
  };

  if (step === "done" && result) {
    const { title, body } = planned(result, left, paused, plan.today);
    const buyer = plan.buyerType === "monthly" ? "Once a month" : "When it runs out";
    const pay = result.payLink === "now" && result.delivery.boxId;
    return (
      <BottomSheet
        open={open}
        onClose={onClose}
        title="Your plan is back on"
        subtitle={result.usage.recount ? `${buyer} · we'll ask for a new count` : asked ? `${buyer} · about ${perDay(asked)} ${kindName(asked.plan.kind)} a day` : buyer}
        footer={
          pay ? (
            <BigButton busy={busy} onClick={() => onPay(result.delivery.boxId as string, result.totalKobo)}>
              {result.totalKobo === null ? "Pay now" : `Pay now · ${formatKobo(result.totalKobo)}`}
            </BigButton>
          ) : (
            <BigButton onClick={onClose}>Done</BigButton>
          )
        }
      >
        <div role="status" className="rounded-[18px] bg-[#E8EDE5] p-4 text-[13.5px] leading-[19px] text-[#34443A]">
          <b className="block text-[16px] text-shop-ink">{title}</b>
          {body}
        </div>
        {pay && <p className="mt-3 text-[12.5px] leading-[17px] text-shop-muted">Not needed after all? Just don't pay. It stays a reminder, and we'll plan from your next reply.</p>}
      </BottomSheet>
    );
  }

  if (step === "left" || !asked) {
    return (
      <BottomSheet
        open={open}
        onClose={onClose}
        title="How much is left?"
        subtitle={`${kindsOf(paused.map((i) => i.id), paused)} · so your next delivery comes at the right time`}
        footer={
          <BigButton busy={busy} onClick={() => void turnOn()}>
            Turn my plan back on
          </BigButton>
        }
      >
        <div role="radiogroup" aria-label="How much is left?" className="flex flex-col gap-2">
          {LEFT_OPTIONS.map((o) => (
            <Choice key={o.key} selected={left === o.key} onClick={() => setLeft(o.key)} title={LEFT_LABEL[o.key]} sub={o.sub} />
          ))}
        </div>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={`Still about ${perDay(asked)} a day?`} subtitle={`${brandedName(asked.brand, asked.productName)}${asked.plan.size ? ` ${asked.plan.size}` : ""} · before we turn your plan back on`}>
      <div className="flex flex-col gap-2 pb-2">
        <BigButton
          onClick={() => {
            setUsage("same");
            setStep("left");
          }}
        >
          Yes, about {perDay(asked)}
        </BigButton>
        <button
          type="button"
          onClick={() => {
            setUsage("count");
            setStep("left");
          }}
          className={`flex h-14 w-full items-center justify-center rounded-[28px] border-2 border-[#CFC5BA] bg-white text-[15px] font-bold text-shop-ink ${FOCUS_RING}`}
        >
          Count again
        </button>
        <p className="mt-1 text-center text-[12.5px] leading-[17px] text-shop-muted">Next, one tap: how much you have left.</p>
      </div>
    </BottomSheet>
  );
}

/**
 * From the "we paused it" message: the paused items, each with a button to turn it back on. With a paused plan
 * (`plan`, NH-55 AC 34), turning back on is the plan's: usage, how much is left, then what that planned.
 */
export function ResumeDrawer({
  items,
  open,
  busy,
  onClose,
  onResume,
  plan,
}: {
  items: SubscribedItem[];
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onResume: (id: string) => Promise<boolean>;
  plan?: PlanResume;
}) {
  if (plan) return <PlanResumeSheet open={open} onClose={onClose} busy={busy} {...plan} />;
  return (
    <BottomSheet open={open} onClose={onClose} title="Turn back on" subtitle="These are paused. Turn on the ones you want.">
      {items.length === 0 ? (
        <p className="py-4 text-[14px] text-[#5A4E44]">Everything is on. Nothing is paused.</p>
      ) : (
        items.map((item) => (
          <div key={item.id} className="flex items-center gap-3 border-b border-[#EEE8E1] py-3">
            <span className="h-[46px] w-[46px] shrink-0 overflow-hidden rounded-[14px] bg-[#EFEAE4]">{item.imageUrl && <img src={item.imageUrl} alt="" className="h-full w-full object-cover" />}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold leading-[18px]">{brandedName(item.brand, item.productName)}</span>
              <span className="block text-[12px] leading-4 text-[#6B5F55]">{shortFrequency(item.frequency)}</span>
            </span>
            <button
              type="button"
              aria-label={`Turn on ${item.productName}`}
              disabled={busy}
              onClick={() => onResume(item.id)}
              className="h-10 rounded-[20px] bg-shop-cta hover:bg-shop-cta-hover px-4 text-[13px] font-bold text-shop-cream disabled:opacity-50"
            >
              Turn on
            </button>
          </div>
        ))
      )}
    </BottomSheet>
  );
}
