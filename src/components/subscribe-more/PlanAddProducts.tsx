import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { FOCUS_RING } from "@/components/subscription-tab/a11y";
import { useAuth } from "@/contexts/AuthContext";
import { kindTitle, plansApi, type PlanKind } from "@/lib/plans";
import { brandedName } from "@/lib/subscriptionBoxes";
import { cn } from "@/lib/utils";
import { CategoryChips } from "./CategoryChips";
import { PlanCatalogTile } from "./PlanCatalogTile";

const KINDS: readonly PlanKind[] = ["diapers", "wipes", "formula"];

function GridSkeleton() {
  return (
    <ul className="mt-4 grid grid-cols-2 gap-3 px-4 md:grid-cols-4" aria-label="Loading the products" role="status">
      {[0, 1, 2, 3].map((n) => (
        <li key={n} className="h-[260px] animate-pulse list-none rounded-3xl bg-[#E7E2DB]" />
      ))}
    </ul>
  );
}

/**
 * "Subscribe to more products" with plans on (spec §5.2; design `add-items`, `add-items-picked`): a shop-like grid of
 * what can go on a plan (`GET /plans/catalog`), with category chips; what is already on her plan is marked. She picks
 * one or more, then Continue goes to What we need to know and Your plan (`onContinue`).
 */
export function PlanAddProducts({ picked, onPick, onContinue }: { picked: string[]; onPick: (variantIds: string[]) => void; onContinue: () => void }) {
  const { user, session } = useAuth();
  const [kind, setKind] = useState<PlanKind | null>(null);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["plan-catalog", user?.id ?? "me"],
    queryFn: () => plansApi.catalog(session?.access_token ?? null),
    retry: false,
  });

  const items = useMemo(() => data?.items ?? [], [data]);
  // A chip for each kind there is something of, in the usual order.
  const chips = KINDS.filter((k) => items.some((i) => i.kind === k)).map((k) => ({ id: k, name: kindTitle(k) }));
  const shown = items.filter((i) => kind === null || i.kind === kind);
  const pickedItems = items.filter((i) => picked.includes(i.variantId));
  const toggle = (variantId: string) => onPick(picked.includes(variantId) ? picked.filter((p) => p !== variantId) : [...picked, variantId]);

  return (
    <div className="mx-auto w-full max-w-5xl pb-32">
      <header className="box-border flex h-16 items-center gap-3 pl-3 pr-5 pt-3">
        <Link
          to="/subscriptions"
          aria-label="Back"
          className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-shop-ink shadow-[0_8px_18px_-10px_rgba(51,38,28,0.35),0_1px_4px_rgba(51,38,28,0.06)]", FOCUS_RING)}
        >
          <ArrowLeft className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
        </Link>
        <h1 className="m-0 min-w-0 flex-1 text-[20px] font-bold leading-6 tracking-[-0.01em] text-shop-ink">Add to your plan</h1>
      </header>
      <p className="mt-1 pl-[72px] pr-5 text-[13.5px] text-shop-muted">We'll remind you before each one runs out.</p>

      <div className="mt-4">
        <CategoryChips categories={chips} value={kind} onChange={(id) => setKind(id as PlanKind | null)} />
      </div>

      {isLoading ? (
        <GridSkeleton />
      ) : error ? (
        <div className="mx-5 mt-6 rounded-[24px] bg-white p-6 text-center shadow-sm" role="alert">
          <p className="text-[15px] font-bold text-shop-ink">We could not load the list.</p>
          <button type="button" onClick={() => void refetch()} className={cn("mt-4 h-11 rounded-full bg-shop-cta px-6 text-[14px] font-bold text-shop-cream hover:bg-shop-cta-hover", FOCUS_RING)}>
            Try again
          </button>
        </div>
      ) : shown.length === 0 ? (
        <p className="mx-5 mt-6 rounded-[24px] bg-white p-6 text-center text-[15px] font-bold text-shop-muted shadow-sm">Nothing to show</p>
      ) : (
        <ul aria-label="Products for your plan" className="m-0 mt-4 grid grid-cols-2 gap-3 px-4 md:grid-cols-4">
          {shown.map((item) => (
            <PlanCatalogTile key={item.variantId} item={item} picked={picked.includes(item.variantId)} onToggle={() => toggle(item.variantId)} />
          ))}
        </ul>
      )}

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-shop-line bg-[rgba(251,249,246,0.96)] px-5 pb-5 pt-3 backdrop-blur-[14px]">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-3">
          <span className="min-w-0 flex-1 text-[14px]" aria-live="polite">
            <b>{pickedItems.length || "Nothing"}</b> {pickedItems.length === 1 ? "product" : pickedItems.length ? "products" : "picked yet"}
            {pickedItems.length > 0 && <span className="block truncate text-[12.5px] text-shop-muted">{pickedItems.map((i) => brandedName(i.brand, i.productName)).join(", ")}</span>}
          </span>
          <button
            type="button"
            disabled={pickedItems.length === 0}
            onClick={onContinue}
            className={cn("flex h-12 items-center justify-center rounded-[24px] bg-shop-cta px-7 text-[15px] font-bold text-shop-cream hover:bg-shop-cta-hover disabled:opacity-45", FOCUS_RING)}
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}
