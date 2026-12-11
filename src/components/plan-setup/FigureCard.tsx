import type { ReactNode } from "react";
import { Check, HelpCircle, MessageCircle, Minus, Plus } from "lucide-react";
import { FOCUS_RING } from "@/components/subscription-tab/a11y";
import { hourText, type FigureKey } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { FIGURE_COPY, type SlotAnswer } from "./figures";

/**
 * A number between `min` and `max`: minus, the number (she can type it), plus. Empty, the buttons start on `start`
 * (the typical figure). Anything outside the range says "{min} to {max}, please." (AC 6).
 */
export function Stepper({ id, label, value, onChange, min, max, start, unit }: { id: string; label: string; value: string; onChange: (value: string) => void; min: number; max: number; start: number | null; unit: string }) {
  const n = Number(value);
  const bad = value !== "" && !(Number.isInteger(n) && n >= min && n <= max);
  // Empty, the first tap lands on the typical number; after that, one at a time within the range.
  const step = (d: number) => onChange(String(value === "" ? (start ?? min) : Math.min(max, Math.max(min, n + d))));
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button type="button" aria-label={`Fewer ${unit}`} onClick={() => step(-1)} className={cn("flex h-12 w-12 items-center justify-center rounded-full border border-shop-line bg-white", FOCUS_RING)}>
        <Minus className="h-4 w-4" aria-hidden="true" />
      </button>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, "").slice(0, 2))}
        aria-invalid={bad || undefined}
        aria-describedby={`${id}-err`}
        className={cn("h-12 w-20 rounded-2xl border-2 bg-white text-center text-[18px] font-bold focus:outline-none focus:ring-2 focus:ring-shop-ink", bad ? "border-[#9A4A3A]" : "border-shop-ink")}
      />
      <button type="button" aria-label={`More ${unit}`} onClick={() => step(1)} className={cn("flex h-12 w-12 items-center justify-center rounded-full border border-shop-line bg-white", FOCUS_RING)}>
        <Plus className="h-4 w-4" aria-hidden="true" />
      </button>
      <span className="ml-1 text-[13px] text-shop-muted">{unit}</span>
      <p id={`${id}-err`} role={bad ? "alert" : undefined} className={cn("basis-full", bad ? "text-[12.5px] font-semibold text-[#9A4A3A]" : "sr-only")}>
        {bad ? `${min} to ${max}, please.` : ""}
      </p>
    </div>
  );
}

/** Answer now / Not sure?: two separate, obviously tappable cards (design gate 2026-12-08). */
function ModeCard({ on, onClick, icon, title }: { on: boolean; onClick: () => void; icon: ReactNode; title: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        "flex min-h-[56px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[18px] border-2 px-2 text-[14px] font-bold transition-colors",
        FOCUS_RING,
        on ? "border-shop-ink bg-shop-ink text-shop-cream" : "border-[#CFC5BA] bg-white text-shop-ink shadow-[0_4px_12px_-8px_rgba(51,38,28,0.35)] hover:border-shop-ink",
      )}
    >
      {on ? <Check className="h-4 w-4 shrink-0" strokeWidth={3} aria-hidden="true" /> : icon}
      {title}
    </button>
  );
}

interface Props {
  id: string;
  figure: FigureKey;
  answer: SlotAnswer | undefined;
  onChange: (answer: SlotAnswer) => void;
  /** The typical figure (AC 16), or null when there is none yet. */
  typical: number | null;
  /** "Size 3 babies: about 7". */
  hint: string | null;
  min: number;
  max: number;
  whyOpen: boolean;
  onWhy: () => void;
  /** Settings' evening hour (19): when the 2 evening questions come. */
  eveningHour: number;
}

/**
 * One question on step 2 (AC 5, 6): the question with a "Why?", a one-line hint, then Answer now (a stepper that
 * starts on the typical number) or Not sure? (she keeps count for 2 days and we ask her in the evening).
 */
export function FigureCard({ id, figure, answer, onChange, typical, hint, min, max, whyOpen, onWhy, eveningHour }: Props) {
  const copy = FIGURE_COPY[figure];
  const mode = answer?.mode ?? null;
  const value = answer?.value ?? "";
  return (
    <div className="border-t border-[#EEE8E1] pt-4 first:border-0 first:pt-0">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 text-[16px] font-bold leading-[22px]" id={`${id}-label`}>
          {copy.label}
        </p>
        <button type="button" onClick={onWhy} aria-expanded={whyOpen} className={cn("flex h-8 shrink-0 items-center gap-1 rounded-full px-2 text-[12.5px] font-semibold text-shop-brown", FOCUS_RING)}>
          <HelpCircle className="h-4 w-4" aria-hidden="true" />
          Why?
        </button>
      </div>
      <p className="mt-0.5 text-[13px] text-shop-muted">{whyOpen || !hint ? copy.why : hint}</p>

      <div role="radiogroup" aria-labelledby={`${id}-label`} className="mt-3 grid grid-cols-2 gap-2.5">
        <ModeCard on={mode === "answer"} onClick={() => onChange({ mode: "answer", value: value || (typical === null ? "" : String(typical)) })} icon={<Check className="h-4 w-4" aria-hidden="true" />} title="Answer now" />
        <ModeCard on={mode === "track"} onClick={() => onChange({ mode: "track", value })} icon={<HelpCircle className="h-4 w-4" aria-hidden="true" />} title="Not sure?" />
      </div>

      {mode === "answer" && <Stepper id={id} label={copy.label} value={value} onChange={(v) => onChange({ mode: "answer", value: v })} min={min} max={max} start={typical} unit={copy.unit} />}
      {mode === "track" && (
        <p className="mt-3 flex items-start gap-2.5 rounded-[14px] bg-[#F6EFE3] px-3 py-3 text-[13px] leading-[19px] text-[#5A4632]">
          <MessageCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <b className="block text-shop-ink">No problem. Keep count for the next 2 days.</b>
            Today and tomorrow, note {copy.trackWhat}. At {hourText(eveningHour)} each evening we'll message you on WhatsApp to ask. Just reply with the number.
          </span>
        </p>
      )}
    </div>
  );
}
