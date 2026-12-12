import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Check, Plus } from "lucide-react";
import { PlanThumb } from "@/components/plans/kit";
import { PackStepper } from "@/components/plan-setup/ChangeBasketSheet";
import { useSettled } from "@/hooks/useSettled";
import { runningLowReach } from "@/lib/planMaths";
import { payByWords, type PackLine, type PlanItem, type RunningLowInput, type RunningLowItem, type RunningLowPreview } from "@/lib/plans";
import { brandedName, formatDay } from "@/lib/subscriptionBoxes";
import { cn } from "@/lib/utils";
import { formatKobo } from "@/utils/wallet";
import { FOCUS_RING } from "./a11y";
import { BigButton, BottomSheet } from "./BottomSheet";
import { itemTitle } from "./planItemText";

/** Packs per item: subscription id → pack variantId → how many. */
type Draft = Record<string, Record<string, number>>;

const quantitiesOf = (lines: readonly PackLine[]): Record<string, number> => Object.fromEntries(lines.map((l) => [l.variantId, l.quantity]));

const same = (a: Record<string, number>, b: Record<string, number>) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => (a[k] ?? 0) === (b[k] ?? 0));

/** What the packs have to reach, in words: "your basket on Sat 26 Dec". */
function targetText(target: RunningLowItem["target"]): string {
  const day = formatDay(target.date);
  if (target.kind === "paid_topup") return `your paid top-up on ${day}`;
  if (target.kind === "basket") return `your basket on ${day}`;
  return `your next delivery on ${day}`;
}

interface Props {
  open: boolean;
  onClose: () => void;
  /** Her plan items that can be topped up now (active, with a daily use). */
  items: PlanItem[];
  /** `POST /plans/running-low/preview`: the suggestion and what it reaches. Writes nothing. */
  preview: (input: RunningLowInput) => Promise<RunningLowPreview>;
  /** `POST /plans/running-low`, then the box's own Pay now. */
  onPay: (input: RunningLowInput) => Promise<boolean>;
  busy: boolean;
}

/**
 * "Running low?" on the tab (v3.5, AC 27; design `running-low`, `running-low-paid`, `running-low-both`): the same as
 * the WhatsApp reply. Nothing is pre-selected (design round 6); each item she taps adds its own top-up, suggested by
 * the server from about 2 days left, with a stepper per pack. Every item she picks shares one earliest delivery and
 * one delivery fee. A planned top-up that isn't paid is replaced; a paid one is never changed, and the new delivery
 * only bridges to it (v3.6 #3).
 *
 * The page works out "Gets you to about…" as she taps (lib/planMaths, the engine's formula); the server's preview
 * replaces it once it answers, as the authority (contract §10).
 */
export function RunningLowSheet({ open, onClose, items, preview, onPay, busy }: Props) {
  const [picked, setPicked] = useState<string[]>([]);
  // Only what she changed; an item she hasn't touched is the server's suggestion.
  const [edited, setEdited] = useState<Draft>({});
  // Each time it opens, nothing is picked.
  useEffect(() => {
    if (!open) return;
    setPicked([]);
    setEdited({});
  }, [open]);

  const input = useMemo<RunningLowInput>(
    () => ({
      items: picked.map((id) =>
        edited[id] ? { subscriptionId: id, lines: Object.entries(edited[id]).map(([variantId, quantity]) => ({ variantId, quantity })) } : { subscriptionId: id },
      ),
    }),
    [picked, edited],
  );
  const settled = useSettled(input, 300);
  const { data: shown, isError } = useQuery({
    queryKey: ["plan-running-low-preview", settled],
    queryFn: () => preview(settled),
    enabled: open && settled.items.length > 0,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 30_000,
  });

  const lines = picked.flatMap((id) => {
    const item = items.find((i) => i.id === id);
    if (!item) return [];
    const server = shown?.items.find((p) => p.subscriptionId === id) ?? null;
    if (!server) return [{ item, server: null, quantities: {}, units: 0, priceKobo: 0, reaches: null, short: false }];
    // The packs the server last answered about: its suggestion, or her packs as she last sent them.
    const asked = quantitiesOf(server.lines);
    const quantities = edited[id] ?? asked;
    const units = server.packs.reduce((t, p) => t + (quantities[p.variantId] ?? 0) * p.unitsPerPack, 0);
    const priceKobo = server.packs.reduce((t, p) => t + (quantities[p.variantId] ?? 0) * p.planPriceKobo, 0);
    // The server's word when it was asked about these packs; the page's own maths meanwhile.
    const current = same(quantities, asked);
    const local = runningLowReach(shown!.today, server.assumedUnitsLeft, units, server.dailyUse, server.target.date);
    return [{ item, server, quantities, units, priceKobo, reaches: current ? server.reachesDate : local.reaches, short: current ? server.short : local.short }];
  });

  const withPacks = lines.filter((l) => l.units > 0);
  const subtotal = withPacks.reduce((t, l) => t + l.priceKobo, 0);
  const fee = shown?.deliveryFeeKobo ?? null;
  const ready = withPacks.length > 0 && !!shown;

  const pay = async () => {
    // What she sees is what is sent: every picked item with packs, with its packs (an item left at 0 is left out).
    const body: RunningLowInput = {
      items: withPacks.map((l) => ({ subscriptionId: l.item.id, lines: Object.entries(l.quantities).map(([variantId, quantity]) => ({ variantId, quantity })) })),
    };
    await onPay(body);
  };

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const step = (id: string, variantId: string, qty: number, from: Record<string, number>) => setEdited((d) => ({ ...d, [id]: { ...from, ...d[id], [variantId]: qty } }));
  // Two items of the same kind are told apart by name.
  const chipLabel = (item: PlanItem) => (items.filter((i) => i.plan.kind === item.plan.kind).length > 1 ? brandedName(item.brand, item.productName) : itemTitle(item));

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Running low?"
      subtitle="Tap what's running low. We'll send it as soon as we can."
      footer={
        <>
          <BigButton busy={busy} disabled={!ready} onClick={() => void pay()}>
            {ready ? `Pay now · ${formatKobo(subtotal + (fee ?? 0))}` : "Choose an item"}
          </BigButton>
          {ready && shown && (
            <p className="mt-2 text-center text-[12px] leading-4 text-shop-muted">
              Earliest delivery {formatDay(shown.earliest.date)} if you pay by {payByWords(shown.earliest.payBy, shown.today)}.{fee !== null && ` Includes the ${formatKobo(fee)} delivery fee.`}
            </p>
          )}
        </>
      }
    >
      <div className="flex flex-wrap gap-2" role="group" aria-label="What's running low">
        {items.map((item) => {
          const on = picked.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(item.id)}
              className={cn("flex h-11 items-center gap-1.5 rounded-full border-2 px-4 text-[14px] font-semibold", FOCUS_RING, on ? "border-shop-cta bg-shop-cta text-shop-cream" : "border-[#CFC5BA] bg-white")}
            >
              {on ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
              {chipLabel(item)}
            </button>
          );
        })}
      </div>
      {picked.length === 0 && <p className="mt-3 text-[13px] text-shop-muted">We'll suggest a top-up for each item you choose.</p>}
      {lines.map(({ item, server, quantities, units, reaches, short }) => {
        const name = brandedName(item.brand, item.productName);
        // Plans ignore stock (NH-55 round 1b): every pack of the item is offered.
        const packs = server ? server.packs : [];
        return (
          <section key={item.id} aria-label={`${name} top-up`} className="mt-3 rounded-[18px] bg-white p-3.5 shadow-[0_8px_20px_-12px_rgba(51,38,28,0.3)]">
            <div className="flex items-center gap-2.5">
              <PlanThumb url={item.imageUrl} className="h-9 w-9 rounded-[12px]" />
              <span className="min-w-0 flex-1">
                <b className="block text-[14px] leading-5">{name}</b>
                <span className="text-[12px] text-shop-muted">{item.plan.size ? `${item.plan.size} · ` : ""}assuming about 2 days left</span>
              </span>
            </div>
            {!server ? (
              <p className="mt-2 text-[13px] text-shop-muted">{isError ? "We could not work this out. Please try again." : "Working it out…"}</p>
            ) : (
              <>
                {server.paidTopUp && <p className="mt-2 rounded-[12px] bg-[#E8EDE5] px-3 py-2 text-[12.5px] text-[#34443A]">Your paid top-up still comes {formatDay(server.paidTopUp.date)}. This bridges the gap.</p>}
                <div className="mt-1 divide-y divide-[#EEE8E1]">
                  {packs.map((pack) => (
                    <PackStepper
                      key={pack.variantId}
                      label={`${pack.packLabel} (${pack.unitsPerPack})`}
                      sub={formatKobo(pack.planPriceKobo)}
                      value={quantities[pack.variantId] ?? 0}
                      onChange={(qty) => step(item.id, pack.variantId, qty, quantities)}
                    />
                  ))}
                </div>
                <p role="status" aria-live="polite" className={cn("mt-2 rounded-[12px] px-3 py-2 text-[13px] font-semibold", units > 0 && short ? "bg-[#F6E4DF] text-[#7A3A2D]" : "bg-[#E8EDE5] text-[#34443A]")}>
                  {units === 0 || !reaches ? "Add at least one pack." : `Gets you to about ${formatDay(reaches)}, ${short ? "before" : "past"} ${targetText(server.target)}.`}
                </p>
                {server.replacesUnpaidTopUp && <p className="mt-2 text-[12px] text-shop-muted">Replaces your unpaid {formatDay(server.replacesUnpaidTopUp.date)} top-up.</p>}
              </>
            )}
          </section>
        );
      })}
    </BottomSheet>
  );
}
