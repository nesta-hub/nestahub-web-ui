import { useEffect, useState, type ReactNode } from "react";
import { Info, PauseCircle, PlayCircle, RefreshCw, Timer, Truck } from "lucide-react";
import { Choice, PlanThumb } from "@/components/plans/kit";
import { FIGURE_COPY, inRange } from "@/components/plan-setup/figures";
import { lagosToday } from "@/lib/lagosDay";
import {
  FIGURE_RANGES,
  SOURCE_LABEL,
  STOP_REASONS,
  dayMonth,
  kindName,
  kindsWords,
  packsText,
  usageText,
  type FigureKey,
  type FigureView,
  type PlanItem,
  type PlanTabView,
  type StopReason,
  type UsageInput,
} from "@/lib/plans";
import { brandedName, formatDay } from "@/lib/subscriptionBoxes";
import { cn } from "@/lib/utils";
import { formatKobo } from "@/utils/wallet";
import { BigButton, BottomSheet, MenuRow, TextButton } from "./BottomSheet";
import { FOCUS_RING } from "./a11y";
import { itemPacks } from "./planItemText";

type View = "menu" | "usage" | "pause" | "stop";

/** The figures she can type for an item (contract §7): diapers changes a day; wipes per change; formula bottles and scoops. */
const FIGURES: Record<PlanItem["plan"]["kind"], FigureKey[]> = {
  diapers: ["changes_per_day"],
  wipes: ["wipes_per_change"],
  formula: ["bottles", "scoops"],
};

/** The plan's part of the item sheet: what the tab does with it. */
export interface PlanItemActions {
  plan: PlanTabView;
  /** Her plan items (the stop sheet says which stay on). */
  items: PlanItem[];
  /** Change basket (AC 21): opens the basket sheet for the whole basket. Absent when there is no basket to change. */
  onBasket?: () => void;
  /** Typed usage (`PATCH /plans/items/:id/usage`, not capped: D4). */
  onUsage: (input: UsageInput) => Promise<boolean>;
  /** Pause or stop, each with an optional one-tap reason (AC 33). */
  onPause: (reason?: StopReason) => Promise<boolean>;
  onStop: (reason?: StopReason) => Promise<boolean>;
}

interface Props extends PlanItemActions {
  item: PlanItem;
  open: boolean;
  busy: boolean;
  onClose: () => void;
  /** A paused item: the existing resume (contract §7, assumption 19). */
  onResume: () => Promise<boolean>;
}

/** A row that only tells (the size, a fixed schedule's next delivery): the menu row's look, without a tap. */
function InfoRow({ icon, label, sub, detail }: { icon: ReactNode; label: string; sub?: string; detail?: string }) {
  return (
    <div className="flex min-h-[60px] w-full items-center gap-3 border-b border-[#EEE8E1] py-2.5 text-shop-ink">
      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EFEAE4] text-shop-brown">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold leading-5">{label}</span>
        {sub && <span className="mt-0.5 block text-[12.5px] leading-[17px] text-shop-muted">{sub}</span>}
      </span>
      {detail && <span className="max-w-[45%] text-right text-[13px] font-semibold leading-[18px] text-[#6B5F55]">{detail}</span>}
    </div>
  );
}

/** "Your count: 7 on Sun 6 Dec, 9 on Mon 7 Dec." for a figure she tracked. */
function countLine(figures: readonly FigureView[]): string | null {
  const counted = figures.find((f) => f.source === "tracked" && f.day1);
  if (!counted?.day1) return null;
  const days = [counted.day1, counted.day2].filter((d): d is NonNullable<typeof d> => !!d).map((d) => `${d.value} on ${formatDay(d.day)}`);
  return `Your count: ${days.join(", ")}.`;
}

/** The optional one-tap reason (AC 33): tap again to clear it. */
function Reasons({ id, question, value, onChange }: { id: string; question: string; value: StopReason | null; onChange: (reason: StopReason | null) => void }) {
  return (
    <>
      <p className="mb-2 mt-4 text-[10.5px] font-semibold uppercase leading-[14px] tracking-[0.16em] text-[#6B5F55]" id={id}>
        {question}
      </p>
      <div role="radiogroup" aria-labelledby={id} className="flex flex-col gap-2">
        {STOP_REASONS.map((r) => (
          <Choice key={r.code} selected={value === r.code} onClick={() => onChange(value === r.code ? null : r.code)} title={r.label} />
        ))}
      </div>
    </>
  );
}

/**
 * One plan item (design `item`, AC 35/37): Basket, Usage, Size and Pause, then Stop. Typed usage replans her plan and
 * is not capped (D4). Pause and stop use the existing routes, with an optional reason (AC 33).
 */
export function PlanItemSheet({ item, plan, items, open, busy, onClose, onBasket, onUsage, onPause, onResume, onStop }: Props) {
  const p = item.plan;
  const figures = FIGURES[p.kind];
  const [view, setView] = useState<View>("menu");
  const [values, setValues] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<StopReason | null>(null);

  const startValues = () =>
    Object.fromEntries(
      figures.map((f) => {
        const saved = p.figures.find((v) => v.figure === f)?.value;
        const fallback = f === "changes_per_day" && p.dailyUse ? Math.round(p.dailyUse) : null;
        return [f, String(saved ?? fallback ?? "")];
      }),
    );
  useEffect(() => {
    if (!open) return;
    setView("menu");
    setValues(startValues());
    setReason(null);
  }, [open, item.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const name = brandedName(item.brand, item.productName);
  const word = kindName(p.kind);
  const paused = item.status === "paused";
  const fixed = p.usageMode === "fixed";
  const finish = async (work: Promise<boolean>) => {
    if (await work) onClose();
  };
  const go = (next: View) => {
    setReason(null);
    setView(next);
  };

  const header = (
    <div className="mb-1 flex items-center gap-3">
      <PlanThumb url={item.imageUrl} className="h-[52px] w-[52px] rounded-2xl" />
      <span className="min-w-0 flex-1">
        <b className="block text-[15px] leading-[19px]">{name}</b>
        <span className="text-[12.5px] text-shop-muted">{p.size ?? item.variantLabel}</span>
      </span>
    </div>
  );

  // ---- the menu rows
  const basket = p.basket;
  const { lines, priceKobo } = itemPacks(item);
  const packs = lines.some((l) => l.quantity > 0) ? `${packsText(lines)}${priceKobo !== null ? ` · ${formatKobo(priceKobo)}` : ""}` : undefined;
  const basketSub = basket
    ? basket.shortDays > 0
      ? `Runs out ${formatDay(basket.coversTo)} · ${basket.shortDays} ${basket.shortDays === 1 ? "day" : "days"} short of ${dayMonth(basket.maths.nextMonthlyDate)}`
      : `Covers you to ${formatDay(basket.coversTo)}`
    : undefined;
  const enough = p.enoughUntil ?? basket?.enoughUntil ?? null;
  const source = p.usageSource ? `${SOURCE_LABEL[p.usageSource]}${p.usageSourceAt ? ` ${formatDay(lagosToday(new Date(p.usageSourceAt)))}` : ""}` : undefined;
  const check = p.kind === "formula" ? `We'll check the feed every ${plan.settings.feedCheckWeeks} weeks` : p.kind === "diapers" ? `We'll check the fit every ${plan.settings.sizeCheckWeeks} weeks` : undefined;
  const others = items.filter((i) => i.id !== item.id && i.status === "active");

  // ---- typed usage
  const valid = figures.every((f) => inRange(values[f] ?? "", f, FIGURE_RANGES));
  const changed = figures.some((f) => (values[f] ?? "") !== (startValues()[f] ?? ""));
  const one = figures.length === 1 ? figures[0] : null;
  const saveLabel = one === "changes_per_day" && valid ? `Save · about ${values[one]} a day` : one === "wipes_per_change" && valid ? `Save · ${values[one]} per change` : "Save";

  return (
    <BottomSheet open={open} onClose={onClose} title={name} header={header}>
      {view === "menu" && (
        <div className="border-t border-[#EEE8E1]">
          {fixed ? (
            <InfoRow icon={<Truck className="h-4 w-4" />} label="Next delivery" detail={packs} sub={item.nextDue ? `${item.frequencyLabel}, next ${formatDay(item.nextDue)}` : item.frequencyLabel} />
          ) : basket && basket.lines.some((l) => l.quantity > 0) ? (
            onBasket ? (
              <MenuRow icon={<RefreshCw className="h-4 w-4" />} label="Basket" sub={basketSub} detail={packs} onClick={onBasket} />
            ) : (
              <InfoRow icon={<RefreshCw className="h-4 w-4" />} label="Basket" sub={basketSub} detail={packs} />
            )
          ) : enough ? (
            <InfoRow icon={<RefreshCw className="h-4 w-4" />} label="Basket" sub={`Enough until ${formatDay(enough)}`} detail="None this month" />
          ) : p.next ? (
            <InfoRow
              icon={<Truck className="h-4 w-4" />}
              label="Next delivery"
              detail={packs}
              sub={[`Delivery ${formatDay(p.next.date)}`, p.runOutDate && `runs out ${formatDay(p.runOutDate)}`, p.next.reminderDate && `reminder ${formatDay(p.next.reminderDate)}`].filter(Boolean).join(" · ")}
            />
          ) : null}
          {!fixed && p.dailyUse !== null && (
            <MenuRow icon={<Timer className="h-4 w-4" />} label="Usage" sub={source} detail={usageText(p.kind, p.dailyUse)} onClick={() => go("usage")} />
          )}
          <InfoRow icon={<Info className="h-4 w-4" />} label="Size" sub={check} detail={p.size ?? item.variantLabel ?? undefined} />
          {paused ? (
            <MenuRow icon={<PlayCircle className="h-4 w-4" />} label="Resume" sub="Paused" onClick={() => void finish(onResume())} />
          ) : (
            <MenuRow icon={<PauseCircle className="h-4 w-4" />} label="Pause" sub="No reminders until you turn it back on" onClick={() => go("pause")} />
          )}
          <button type="button" onClick={() => go("stop")} className={cn("mt-1 flex h-12 w-full items-center justify-center rounded-full text-[14px] font-semibold text-[#9A4A3A]", FOCUS_RING)}>
            Stop this item
          </button>
        </div>
      )}

      {view === "usage" && (
        <div>
          <p className="mt-3 text-[17px] font-bold leading-[23px]">{p.kind === "diapers" ? "How many a day?" : p.kind === "wipes" ? "How many wipes per change?" : "Bottles and scoops"}</p>
          <p className="text-[12.5px] text-shop-muted">
            {name}
            {p.size ? ` ${p.size}` : ""}
          </p>
          {p.dailyUse !== null && (
            <div className="mt-3 rounded-[18px] bg-shop-page p-3.5 text-[13px] leading-[19px]">
              <b className="block text-[14px]">
                {usageText(p.kind, p.dailyUse)}
                {p.usageSource ? ` · ${SOURCE_LABEL[p.usageSource]}` : ""}
              </b>
              {countLine(p.figures) && <span className="text-shop-muted">{countLine(p.figures)}</span>}
            </div>
          )}
          {figures.map((f) => {
            const { min, max } = FIGURE_RANGES[f];
            const id = `usage-${f}`;
            const value = values[f] ?? "";
            const bad = value.trim() !== "" && !inRange(value, f, FIGURE_RANGES);
            return (
              <div key={f} className="mt-4">
                <label htmlFor={id} className="block text-[13px] font-semibold">
                  {one ? `Type a new number (${min}–${max})` : `${FIGURE_COPY[f].label.replace("?", "")} (${min}–${max})`}
                </label>
                <input
                  id={id}
                  inputMode="numeric"
                  value={value}
                  aria-invalid={bad}
                  onChange={(e) => setValues((v) => ({ ...v, [f]: e.target.value.replace(/[^0-9]/g, "") }))}
                  className="mt-1.5 h-12 w-24 rounded-2xl border-2 border-shop-line bg-white text-center text-[18px] font-bold focus:outline-none focus:ring-2 focus:ring-shop-ink"
                />
                {bad && (
                  <p role="alert" className="mt-1 text-[12.5px] font-semibold text-[#9A4A3A]">
                    {min} to {max}, please.
                  </p>
                )}
              </div>
            );
          })}
          <p className="mt-3 text-[12.5px] leading-[17px] text-shop-muted">Your plan is worked out again from this number.</p>
          <div className="mt-4">
            <BigButton busy={busy} disabled={!valid || !changed} onClick={() => void finish(onUsage({ figures: figures.map((f) => ({ figure: f, value: Number(values[f]) })) }))}>
              {saveLabel}
            </BigButton>
          </div>
          <TextButton onClick={() => go("menu")}>Never mind</TextButton>
        </div>
      )}

      {view === "pause" && (
        <div>
          <p className="mt-3 text-[17px] font-bold leading-[23px]">Pause your {word}?</p>
          <p className="mt-1.5 text-[13.5px] leading-5 text-[#5A4E44]">No reminders for {word} until you turn it back on. Nothing is cancelled.</p>
          <Reasons id="pause-why" question="Why are you pausing? (optional)" value={reason} onChange={setReason} />
          <div className="mt-4">
            <BigButton busy={busy} onClick={() => void finish(onPause(reason ?? undefined))}>
              Pause {word}
            </BigButton>
          </div>
          <TextButton onClick={() => go("menu")}>Keep it</TextButton>
        </div>
      )}

      {view === "stop" && (
        <div>
          <p className="mt-3 text-[17px] font-bold leading-[23px]">Stop your {word} plan?</p>
          <p className="mt-1.5 text-[13.5px] leading-5 text-[#5A4E44]">
            No more reminders for this item.{" "}
            {others.length > 0 ? `Your ${kindsWords(others.map((o) => o.plan.kind))} ${others.length === 1 && others[0].plan.kind === "formula" ? "stays" : "stay"} on.` : "This stops your plan."}
          </p>
          <Reasons id="stop-why" question="Why are you stopping? (optional)" value={reason} onChange={setReason} />
          <div className="mt-4">
            <BigButton tone="danger" busy={busy} onClick={() => void finish(onStop(reason ?? undefined))}>
              Stop {word}
            </BigButton>
          </div>
          <TextButton onClick={() => go("menu")}>Keep it</TextButton>
        </div>
      )}
    </BottomSheet>
  );
}
