import { useEffect, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { Check, Minus, Plus } from "lucide-react";
import { PlanThumb } from "@/components/plans/kit";
import { BigButton, BottomSheet, TextButton } from "@/components/subscription-tab/BottomSheet";
import { FOCUS_RING } from "@/components/subscription-tab/a11y";
import { basketOutcome } from "@/lib/planMaths";
import { dayMonth, type BasketItemView, type BasketView, type PackLine, type PackLineInput, type PlanProductInfo } from "@/lib/plans";
import { brandedName, formatDay } from "@/lib/subscriptionBoxes";
import { cn } from "@/lib/utils";
import { formatKobo } from "@/utils/wallet";

/** Packs per item: item variantId → pack variantId → how many. */
type Draft = Record<string, Record<string, number>>;

const quantitiesOf = (lines: readonly PackLine[]): Record<string, number> => Object.fromEntries(lines.map((l) => [l.variantId, l.quantity]));

const same = (a: Record<string, number>, b: Record<string, number>) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => (a[k] ?? 0) === (b[k] ?? 0));
};

/** The packs she changed from our suggestion, as the setup sends them (AC 21). Items left as suggested are not sent. */
function overridesFrom(basket: BasketView, draft: Draft): Record<string, PackLineInput[]> {
  return Object.fromEntries(
    basket.items
      .filter((item) => !same(draft[item.variantId] ?? {}, quantitiesOf(item.suggested)))
      .map((item) => [item.variantId, Object.entries(draft[item.variantId] ?? {}).map(([variantId, quantity]) => ({ variantId, quantity }))]),
  );
}

/** A pack's quantity: minus, the number, plus. */
function PackStepper({ label, sub, value, onChange }: { label: string; sub: string; value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      <span className="min-w-0 flex-1">
        <b className="block text-[14px] leading-5">{label}</b>
        <span className="text-[12.5px] text-shop-muted">{sub}</span>
      </span>
      <button type="button" aria-label={`One less ${label}`} disabled={value === 0} onClick={() => onChange(value - 1)} className={cn("flex h-10 w-10 items-center justify-center rounded-full border border-shop-line bg-white disabled:opacity-40", FOCUS_RING)}>
        <Minus className="h-4 w-4" aria-hidden="true" />
      </button>
      <span className="w-6 text-center text-[16px] font-bold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button type="button" aria-label={`One more ${label}`} disabled={value >= 20} onClick={() => onChange(value + 1)} className={cn("flex h-10 w-10 items-center justify-center rounded-full border border-shop-line bg-white disabled:opacity-40", FOCUS_RING)}>
        <Plus className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

/** The draft, a moment after she stops tapping: what the server is asked about. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

const linesOf = (quantities: Record<string, number> | undefined): PackLineInput[] => Object.entries(quantities ?? {}).map(([variantId, quantity]) => ({ variantId, quantity }));

interface Props {
  open: boolean;
  onClose: () => void;
  basket: BasketView;
  /** Product facts for each basket item, by its variantId. */
  products: Record<string, PlanProductInfo>;
  remind: boolean;
  /** `short`: the items (by variantId) that would run out before her next monthly day. */
  onSave: (overrides: Record<string, PackLineInput[]>, remind: boolean, short: string[]) => void;
  /**
   * The tab (NH-55 P3): the server's word on an edited item (`POST /plans/items/:id/basket/preview`). The page's own
   * maths answers at once; the server's answer replaces it once it comes, as the authority (contract §10).
   */
  preview?: (item: BasketItemView, lines: PackLineInput[]) => Promise<BasketItemView>;
  busy?: boolean;
}

/**
 * "Change" on the proposed basket (AC 21, 22d): every product's packs, each with how long it lasts now worked out on
 * the page as she taps (lib/planMaths, the engine's formula). Below what she needs, it says how many days short of
 * her next monthly day, and offers "Remind me for a top-up".
 */
export function ChangeBasketSheet({ open, onClose, basket, products, remind, onSave, preview, busy }: Props) {
  const fromBasket = (): Draft => Object.fromEntries(basket.items.map((item) => [item.variantId, quantitiesOf(item.lines)]));
  const [draft, setDraft] = useState<Draft>(fromBasket);
  const [remindDraft, setRemindDraft] = useState(remind);
  // Each time it opens, it starts from the basket as it is now.
  useEffect(() => {
    if (!open) return;
    setDraft(fromBasket());
    setRemindDraft(remind);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const settled = useSettled(draft, 300);
  const previews = useQueries({
    queries: basket.items.map((item) => {
      const lines = linesOf(settled[item.variantId]);
      return {
        queryKey: ["plan-basket-preview", item.subscriptionId, lines],
        queryFn: () => preview!(item, lines),
        enabled: open && !!preview && !!item.subscriptionId && !same(settled[item.variantId] ?? {}, quantitiesOf(item.lines)),
        retry: false,
        staleTime: 30_000,
      };
    }),
  });

  const outcomes = basket.items.map((item, n) => {
    const local = basketOutcome(item.maths, draft[item.variantId] ?? {});
    const server = previews[n]?.data;
    const current = server && same(settled[item.variantId] ?? {}, draft[item.variantId] ?? {});
    return { item, outcome: current ? { ...local, coversTo: server.coversTo, shortDays: server.shortDays } : local };
  });
  const total = outcomes.reduce((sum, o) => sum + o.outcome.priceKobo, 0);
  const short = outcomes.some((o) => o.outcome.shortDays > 0);
  const overrides = overridesFrom(basket, draft);
  // An item cut to nothing is refused by the api (PLAN_BASKET_EMPTY): to skip a month she uses the reminder.
  const emptied = Object.values(overrides).some((lines) => lines.every((l) => l.quantity === 0));

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={`Your basket for ${dayMonth(basket.date)}`}
      subtitle="Change any product"
      footer={
        <>
          {emptied && <p className="mb-2 text-center text-[12.5px] font-semibold text-[#9A4A3A]">Keep at least one pack of each product.</p>}
          <BigButton
            disabled={emptied}
            busy={busy}
            onClick={() =>
              onSave(
                overrides,
                short && remindDraft,
                outcomes.filter((o) => o.outcome.shortDays > 0).map((o) => o.item.variantId),
              )
            }
          >
            Save · {formatKobo(total)}
          </BigButton>
          <TextButton
            onClick={() => {
              setDraft(Object.fromEntries(basket.items.map((item) => [item.variantId, quantitiesOf(item.suggested)])));
              setRemindDraft(false);
            }}
          >
            Back to our suggestion
          </TextButton>
        </>
      }
    >
      {outcomes.map(({ item, outcome }, n) => {
        const product = products[item.variantId];
        const name = product ? brandedName(product.brand, product.productName) : "";
        const packs = item.maths.packs.filter((p) => p.available || (draft[item.variantId]?.[p.variantId] ?? 0) > 0);
        return (
          <section key={item.variantId} aria-label={name} className={cn("pb-3", n > 0 && "border-t border-[#EEE8E1] pt-3")}>
            <div className="flex items-center gap-2.5 pb-1">
              <PlanThumb url={product?.imageUrl} className="h-8 w-8 rounded-[10px]" />
              <b className="text-[14.5px]">
                {name}
                {product?.size ? ` ${product.size}` : ""}
              </b>
            </div>
            {packs.map((pack) => (
              <PackStepper
                key={pack.variantId}
                label={`${pack.packLabel} (${pack.unitsPerPack})`}
                sub={formatKobo(pack.planPriceKobo)}
                value={draft[item.variantId]?.[pack.variantId] ?? 0}
                onChange={(qty) => setDraft((d) => ({ ...d, [item.variantId]: { ...d[item.variantId], [pack.variantId]: qty } }))}
              />
            ))}
            <p
              role="status"
              aria-live="polite"
              className={cn("mt-1 rounded-[12px] px-3 py-2 text-[13px] font-semibold", outcome.shortDays > 0 ? "bg-[#F6E4DF] text-[#7A3A2D]" : "bg-[#E8EDE5] text-[#34443A]")}
            >
              {outcome.shortDays > 0
                ? `Runs out ${formatDay(outcome.coversTo)} · ${outcome.shortDays} ${outcome.shortDays === 1 ? "day" : "days"} short of ${dayMonth(item.maths.nextMonthlyDate)}`
                : `Lasts till ${formatDay(outcome.coversTo)}`}
            </p>
          </section>
        );
      })}
      {short && (
        <button
          type="button"
          aria-pressed={remindDraft}
          onClick={() => setRemindDraft((r) => !r)}
          className={cn("mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-full border-2 text-[14px] font-semibold", FOCUS_RING, remindDraft ? "border-shop-ink bg-shop-ink text-shop-cream" : "border-[#CFC5BA] bg-white")}
        >
          {remindDraft && <Check className="h-4 w-4" aria-hidden="true" />}
          Remind me for a top-up
        </button>
      )}
    </BottomSheet>
  );
}
