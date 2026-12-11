import type { ReactNode } from "react";
import { ArrowLeft, Lock } from "lucide-react";
import { FOCUS_RING } from "@/components/subscription-tab/a11y";
import { cn } from "@/lib/utils";

/**
 * The top of each setup step (design gate 2026-12-08): the round back button and the 3-step bar on one row, with
 * "Step 1 of 3" right-aligned under the bar. From a personal link, step 1 says no sign-in is needed (AC 2).
 */
export function StepHeader({ step, total, onBack, backLabel = "Back", viaLink }: { step: number; total: number; onBack: () => void; backLabel?: string; viaLink?: boolean }) {
  return (
    <header className="px-3 pt-3">
      <div className="flex h-14 items-center gap-3 pr-2">
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel}
          className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-shop-ink shadow-[0_8px_18px_-10px_rgba(51,38,28,0.35),0_1px_4px_rgba(51,38,28,0.06)]", FOCUS_RING)}
        >
          <ArrowLeft className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
        </button>
        <div className="flex flex-1 gap-1.5" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => i + 1).map((i) => (
            <span key={i} data-done={i <= step || undefined} className={cn("h-1.5 flex-1 rounded-full", i <= step ? "bg-shop-ink" : "bg-[#E2DBD3]")} />
          ))}
        </div>
      </div>
      <p className="-mt-3 mr-2 text-right text-[12px] font-semibold text-shop-muted">
        Step {step} of {total}
      </p>
      {viaLink && step === 1 && (
        <p className="mx-2 mt-3 flex items-center gap-1.5 text-[12.5px] leading-[17px] text-shop-muted">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Your personal link. No sign-in needed.
        </p>
      )}
    </header>
  );
}

/** The step's title. */
export const StepTitle = ({ children }: { children: ReactNode }) => <h2 className="text-[24px] font-bold leading-[30px] tracking-[-0.02em]">{children}</h2>;

/** The action bar pinned to the bottom of the page (the setup page's sticky bar), with a hint above its button. */
export function StickyBar({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-10 border-t border-shop-line bg-[rgba(251,249,246,0.96)] px-5 pb-5 pt-3 backdrop-blur-[14px]">
      <div className="mx-auto w-full max-w-lg">
        {hint && <p className="mb-2 text-center text-[12.5px] leading-[17px] text-shop-muted">{hint}</p>}
        {children}
      </div>
    </div>
  );
}

/** The bar's big button. */
export function BarButton({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn("flex h-14 w-full items-center justify-center rounded-[28px] bg-shop-cta text-[15px] font-bold text-shop-cream hover:bg-shop-cta-hover disabled:cursor-not-allowed disabled:opacity-45", FOCUS_RING)}
    >
      {children}
    </button>
  );
}
