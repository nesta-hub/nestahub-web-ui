import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Choice } from "@/components/plans/kit";
import { DayChips } from "@/components/plan-setup/BuyerTypeStep";
import { dayChoiceFor, monthlyDayOf, type DayChoice } from "@/components/plan-setup/days";
import { kindName, kindsWords, kindTitle, monthlyDayText, packsText, type BuyerType, type PlanChangeInput, type PlanItem, type PlanPlanView, type PlanTabView } from "@/lib/plans";
import { formatDay } from "@/lib/subscriptionBoxes";
import { BigButton, BottomSheet } from "./BottomSheet";

/** "the 26th", or "the last day of the month" for 31. */
const theDay = (day: number) => `the ${monthlyDayText(day).replace("Last", "last")}`;

/** "Every item, replanned" (design `plan-switch`): what the server's preview says the whole plan becomes. */
function Replanned({ preview, from }: { preview: PlanPlanView; from: BuyerType | null }) {
  const lines: string[] = [];
  if (preview.buyerType === "runout") {
    for (const item of preview.items) if (item.runOutDate) lines.push(`${kindTitle(item.kind)} run out about ${formatDay(item.runOutDate)}.`);
    const many = preview.deliveries.length > 1;
    const kindsIn = (variantIds: string[]) => kindsWords(preview.items.filter((i) => variantIds.includes(i.variantId)).map((i) => i.kind));
    preview.deliveries.forEach((d, n) => {
      const head = many ? `${kindsIn(d.variantIds)}: delivery` : "One delivery";
      const tail = from === "monthly" && n === preview.deliveries.length - 1 ? " No monthly basket and no top-up." : "";
      lines.push(`${head[0].toUpperCase()}${head.slice(1)} on ${formatDay(d.date)}, reminder ${formatDay(d.reminderDate)}.${tail}`);
    });
  } else {
    const basket = preview.basket;
    const day = preview.monthlyDay ? theDay(preview.monthlyDay) : "your day";
    if (basket) {
      const kindOf = (variantId: string) => preview.items.find((i) => i.variantId === variantId)?.kind;
      const contents = basket.items
        .filter((b) => b.lines.some((l) => l.quantity > 0))
        .map((b) => {
          const kind = kindOf(b.variantId);
          return `${packsText(b.lines)}${kind ? ` of ${kindName(kind)}` : ""}`;
        })
        .join(" and ");
      lines.push(`One basket on ${day} (${formatDay(basket.date)}): ${contents}, covering you to ${formatDay(basket.coversTo)}.`);
    } else {
      lines.push(`No basket needed on ${day}: you have enough for now.`);
    }
    const topUp = preview.topUp;
    if (topUp && topUp.status === "proposed") {
      const first = [...topUp.items].sort((a, b) => a.runOutDate.localeCompare(b.runOutDate))[0];
      const kind = first ? preview.items.find((i) => i.variantId === first.variantId)?.kind : undefined;
      lines.push(
        `A top-up of ${topUp.items.map((t) => packsText(t.lines)).join(", ")} on ${formatDay(topUp.deliveryDate)}${first && kind ? `, because your ${kindName(kind)} run out ${formatDay(first.runOutDate)}` : ""}.`,
      );
    }
  }
  if (preview.estimate) lines.push("Dates are estimates until your count.");
  return (
    <ul className="mt-1 list-disc space-y-0.5 pl-4">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

interface Props {
  open: boolean;
  onClose: () => void;
  plan: PlanTabView;
  items: PlanItem[];
  /** `POST /plans/me/preview`: every item replanned, nothing written. */
  preview: (input: PlanChangeInput) => Promise<PlanPlanView>;
  /** `PATCH /plans/me`. Resolves true once saved (the tab reads itself again). */
  onSave: (input: PlanChangeInput) => Promise<boolean>;
  busy: boolean;
}

/**
 * "How you buy" (v3.5, AC 4 and 37 amended): one choice for the whole plan, opened from Change on the plan line.
 * Switching replans every item; the sheet shows what that means (the server's preview) before she saves. Paid boxes
 * are never changed. Switching to Once a month with a top-up proposed adds it, as the sheet lists it as part of the
 * switch (contract §7).
 */
export function PlanSwitchSheet({ open, onClose, plan, items, preview, onSave, busy }: Props) {
  const current = plan.buyerType ?? "monthly";
  // Her own day, or the one settings suggest (the api's plan block, 26 by default).
  const startDay = () => dayChoiceFor(plan.monthlyDay ?? plan.suggestedMonthlyDay);
  const [buyer, setBuyer] = useState<BuyerType>(current);
  const [day, setDay] = useState<DayChoice>(startDay().day);
  const [otherDay, setOtherDay] = useState<number | null>(startDay().otherDay);
  // Each time it opens, it starts from the plan as it is.
  useEffect(() => {
    if (!open) return;
    setBuyer(current);
    setDay(startDay().day);
    setOtherDay(startDay().otherDay);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const monthlyDay = buyer === "monthly" ? monthlyDayOf(day, otherDay) : null;
  const complete = buyer === "runout" || monthlyDay !== null;
  const changed = complete && (buyer !== current || (buyer === "monthly" && monthlyDay !== plan.monthlyDay));
  const input: PlanChangeInput = buyer === "monthly" ? { buyerType: "monthly", monthlyDay: monthlyDay ?? undefined } : { buyerType: "runout" };

  const { data: replanned, isFetching, isError } = useQuery({
    queryKey: ["plan-change-preview", plan.id, input.buyerType, input.monthlyDay ?? null],
    queryFn: () => preview(input),
    enabled: open && changed,
    retry: false,
    staleTime: 30_000,
  });

  const save = async () => {
    // A top-up the preview proposes is part of the switch (contract §7): said out loud rather than left to the default.
    const topUp = buyer === "monthly" && replanned?.topUp?.status === "proposed" ? { topUp: "add" as const } : {};
    if (await onSave({ ...input, ...topUp })) onClose();
  };

  const kinds = kindsWords(items.map((i) => i.plan.kind));
  const label = buyer !== current ? `Switch my plan to ${buyer === "runout" ? "When it runs out" : "Once a month"}` : monthlyDay ? `Move my basket to ${theDay(monthlyDay)}` : "Done";

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="How you buy"
      subtitle={`One choice for your whole plan${kinds ? `: ${kinds}` : ""}.`}
      footer={changed ? <BigButton busy={busy} disabled={!replanned} onClick={() => void save()}>{label}</BigButton> : <BigButton disabled={!complete} onClick={onClose}>Done</BigButton>}
    >
      <div role="radiogroup" aria-label="How you buy" className="flex flex-col gap-2">
        <Choice selected={buyer === "monthly"} onClick={() => setBuyer("monthly")} title="Once a month" sub="One basket on your day" />
        <Choice selected={buyer === "runout"} onClick={() => setBuyer("runout")} title="When it runs out" sub="Just before each item finishes" />
      </div>
      {buyer === "monthly" && (
        <div className="mt-4">
          <p className="mb-2 text-[15px] font-bold" id="switch-day-q">
            Monthly day
          </p>
          <DayChips
            labelledBy="switch-day-q"
            day={day}
            otherDay={otherDay}
            onDay={(d, other) => {
              setDay(d);
              setOtherDay(other);
            }}
            suggestedDay={plan.suggestedMonthlyDay}
          />
          <p className="mt-2 text-[12.5px] text-shop-muted">The day your basket arrives.</p>
        </div>
      )}
      {changed && (
        <div role="status" aria-live="polite" className="mt-3 rounded-[18px] bg-[#E8EDE5] p-3.5 text-[13px] leading-[19px] text-[#34443A]">
          <b className="block text-[14px] text-shop-ink">Every item, replanned</b>
          {replanned ? <Replanned preview={replanned} from={plan.buyerType} /> : isError ? <p>We could not work this out. Please try again.</p> : isFetching ? <p>Working it out…</p> : null}
        </div>
      )}
    </BottomSheet>
  );
}
