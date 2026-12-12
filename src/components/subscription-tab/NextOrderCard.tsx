import { ArrowRight, CalendarDays, Check, MapPin, Minus, Plus, TriangleAlert } from "lucide-react";
import { PlanThumb } from "@/components/plans/kit";
import { formatPrice } from "@/lib/api";
import { LEFT_LABEL, dayMonth, packsText, type PlanItem, type PlanTabView } from "@/lib/plans";
import { brandedName, describePlace, formatDay, type Box } from "@/lib/subscriptionBoxes";
import { cn } from "@/lib/utils";
import { FOCUS_RING, TALL_TARGET } from "./a11y";
import { METHOD_LABEL } from "./deliveryMethods";
import { itemTitle, kindsOf } from "./planItemText";
import { Thumb } from "./Thumb";

interface Props {
  box: Box;
  /** Called "NEXT ORDER" when true, "LATER ORDER" otherwise. */
  first: boolean;
  busy: boolean;
  onPay: () => void;
  onMakeChanges: () => void;
  onSkip: () => void;
  /** Start shopping for extra items to add to this order. */
  onAddExtras: () => void;
  onChangeLocation: () => void;
  /** Take a one-time extra out of this order. */
  onRemoveExtra?: (lineId: string) => void;
  /** The tab has stopped checking for the payment she made (it checks for 10 minutes): leave a refresh to her. */
  confirmPollStopped?: boolean;
}

const chip = "inline-block rounded-full bg-white/70 px-[9px] py-[3px] text-[9.5px] font-bold leading-3 tracking-[0.14em] text-[#46564A]";
/** The four buttons under the total: two by two, each 48px tall. */
const option = cn(
  "flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-3xl bg-white/[0.72] px-2.5 text-[14px] font-semibold leading-[18px] text-shop-ink disabled:opacity-50",
  FOCUS_RING,
);

/** The pictures of what is in the box, overlapping. */
function Pictures({ box }: { box: Box }) {
  const shown = box.items.slice(0, 3);
  return (
    <span className="flex items-center">
      {shown.map((line, i) => (
        <span key={line.id} className={cn("h-10 w-10 shrink-0 overflow-hidden rounded-full bg-[#EFEAE4] ring-2 ring-[#EEF1EB]", i > 0 && "-ml-2.5")}>
          <Thumb src={line.imageUrl} />
        </span>
      ))}
    </span>
  );
}

/**
 * What is in the box, one item each: "Kisskids Baby Wipes ×1", with its size or type under it. Something she added just
 * for this order says "(extra)" and, while the order can still change, has a red minus to take it out; an item on its
 * first delivery says "(new)".
 */
function Lines({ box, busy, onRemoveExtra }: { box: Box; busy?: boolean; onRemoveExtra?: (lineId: string) => void }) {
  return (
    <span className="flex flex-col gap-1.5">
      {box.items.map((l) => {
        const removable = l.kind === "one_time" && box.editable && !!onRemoveExtra;
        return (
          <span key={l.id} className="flex items-start gap-2">
            <span className="block min-w-0 flex-1">
              <span className="block">
                {`${brandedName(l.brand, l.productName)} ×${l.quantity}`}
                {l.kind === "one_time" ? " (extra)" : l.firstTime ? " (new)" : ""}
              </span>
              {l.variantLabel && <span className="block text-[12px] font-medium leading-4 text-[#46564A]">{l.variantLabel}</span>}
            </span>
            {removable && (
              <button
                type="button"
                aria-label={`Remove ${l.productName} (extra)`}
                disabled={busy}
                onClick={() => onRemoveExtra(l.id)}
                className={cn("-my-3 -mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-40", FOCUS_RING)}
              >
                <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded-full bg-[#D14343] text-white">
                  <Minus className="h-3 w-3" strokeWidth={3} />
                </span>
              </button>
            )}
          </span>
        );
      })}
    </span>
  );
}

/** How it reaches her, then where: "Community Delivery: 12 Ifako St", "Pick-up: Yaba station". */
function Place({ box }: { box: Box }) {
  const { type, address, pickupStationName } = box.delivery;
  if (!type) return <>{describePlace(box.delivery)}</>;
  const where = type === "pickup" ? (pickupStationName ?? "your station") : (address ?? "Your saved address");
  return (
    <>
      <span className="font-semibold text-shop-ink">{METHOD_LABEL[type]}:</span> {where}
    </>
  );
}

/** The card's top: the chip, the day, where it goes, and what is in it. Shared by an order she can pay and one she skipped. */
function CardTop({
  chip: chipText,
  date,
  box,
  onChangeLocation,
  busy,
  onRemoveExtra,
}: {
  chip: string;
  date: string;
  box: Box;
  onChangeLocation: () => void;
  busy?: boolean;
  onRemoveExtra?: (lineId: string) => void;
}) {
  return (
    <>
      <span className={chip}>{chipText}</span>
      <h2 className="mt-2 text-[32px] font-bold leading-[38px] tracking-[-0.025em] text-shop-ink">{date}</h2>

      <button
        type="button"
        onClick={onChangeLocation}
        disabled={!box.editable}
        className={cn("mt-1.5 flex items-start gap-1.5 rounded-md text-left text-[14px] leading-5 text-[#34443A] disabled:cursor-default", TALL_TARGET, FOCUS_RING)}
      >
        <MapPin className="mt-[3px] h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className={cn("line-clamp-2 min-w-0", box.needsDelivery && "font-semibold underline underline-offset-2")}>
          <Place box={box} />
        </span>
      </button>

      <div className="mt-3.5 flex items-center gap-3 rounded-[18px] bg-white/[0.72] px-3 py-2.5">
        <Pictures box={box} />
        <span className="min-w-0 flex-1 text-[13px] font-semibold leading-[18px] text-shop-ink"><Lines box={box} busy={busy} onRemoveExtra={onRemoveExtra} /></span>
      </div>
    </>
  );
}

/**
 * One order she can pay: the day, where it goes, what is in it, what it costs, and what she
 * can do. Once she has said she paid, or it is paid, the buttons give way to a plain status.
 */
export function NextOrderCard({ box, first, busy, onPay, onMakeChanges, onSkip, onAddExtras, onChangeLocation, onRemoveExtra, confirmPollStopped }: Props) {
  const confirming = box.order?.status === "payment_made";
  const paid = box.status === "paid" || box.status === "delivered";
  const fee = box.deliveryFeeKobo;

  return (
    <section
      aria-label={first ? "Next order" : `Order on ${formatDay(box.deliveryDate)}`}
      className="relative overflow-hidden rounded-[28px] bg-[#DDE3DA] p-5 shadow-[0_10px_24px_-14px_rgba(51,38,28,0.4)]"
    >
      <span aria-hidden="true" className="absolute -right-12 -top-16 h-[200px] w-[200px] rounded-full bg-[#E6EBE3]" />
      <div className="relative">
        <CardTop chip={paid ? "PAID" : first ? "NEXT ORDER" : "LATER ORDER"} date={formatDay(box.deliveryDate)} box={box} onChangeLocation={onChangeLocation} busy={busy} onRemoveExtra={onRemoveExtra} />

        {box.needsDelivery ? (
          <div className="mt-3.5">
            <p className="text-[13px] leading-[18px] text-[#34443A]">Tell us where to deliver, then you can pay.</p>
            <button type="button" onClick={onChangeLocation} className={cn("mt-3 flex h-14 w-full items-center justify-center rounded-[28px] bg-shop-cta hover:bg-shop-cta-hover text-[15px] font-bold text-shop-cream", FOCUS_RING)}>
              Add a delivery address
            </button>
          </div>
        ) : (
          <>
            <div className="mt-3.5 flex items-end justify-between gap-3">
              <span>
                <span className="block text-[12px] font-semibold leading-4 text-[#46564A]">Total</span>
                <span className="block text-[28px] font-bold leading-8 tracking-[-0.02em] tabular-nums text-shop-ink">
                  {box.totalKobo === null ? "—" : formatPrice(box.totalKobo)}
                </span>
              </span>
              <span className="text-right text-[13px] leading-[19px] tabular-nums text-[#34443A]">
                <span className="block">Items {formatPrice(box.subtotalKobo)}</span>
                <span className="block">Delivery {fee === null ? "—" : fee === 0 ? "Free" : formatPrice(fee)}</span>
              </span>
            </div>
          </>
        )}

        {confirming && (
          <p role="status" className="mt-4 rounded-[18px] bg-white/[0.72] px-4 py-3 text-[13px] leading-[18px] text-[#34443A]">
            <b className="font-semibold text-shop-ink">Payment made.</b>{" "}
            {confirmPollStopped ? "We will confirm it shortly. You can refresh this page later to see it." : "We are confirming it. This usually takes a few minutes."}
          </p>
        )}
        {paid && (
          <p role="status" className="mt-4 flex items-center gap-2.5 rounded-[18px] bg-white/[0.72] px-4 py-3 text-[13px] leading-[18px] text-[#34443A]">
            <span aria-hidden="true" data-testid="paid-check" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2F8F4E] text-white">
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
            <span>
              <b className="font-semibold text-shop-ink">{box.status === "delivered" ? "Delivered." : "Paid."}</b> {box.status === "delivered" ? "Thank you." : `It is coming ${formatDay(box.deliveryDate)}.`}
            </span>
          </p>
        )}

        {box.editable && !box.needsDelivery && (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onPay}
              disabled={busy || !box.canPay}
              className={cn("flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-3xl bg-shop-ink px-2.5 text-[14px] font-bold leading-[18px] text-shop-cream disabled:opacity-60", FOCUS_RING)}
            >
              <span>{box.order ? "Continue to pay" : "Pay now"}</span>
              {!box.order && <ArrowRight className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />}
            </button>
            <button type="button" onClick={onMakeChanges} disabled={busy} className={option}>
              Make changes
            </button>
            <button type="button" onClick={onSkip} disabled={busy} className={option}>
              Skip
            </button>
            <button type="button" onClick={onAddExtras} disabled={busy} className={option}>
              Add extra items
            </button>
          </div>
        )}
        {box.editable && box.needsDelivery && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" onClick={onMakeChanges} disabled={busy} className={option}>
              Make changes
            </button>
            <button type="button" onClick={onSkip} disabled={busy} className={option}>
              Skip
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * An order she skipped. When nothing else is coming up, it stays on the page as the next-order card, now showing the
 * day her next order is due, with a line saying what happened and a way to take it back.
 */
export function SkippedOrderCard({ box, nextOrder, busy, onUndo, onChangeLocation }: { box: Box; nextOrder: string | null; busy: boolean; onUndo: () => void; onChangeLocation: () => void }) {
  return (
    <section
      aria-label="Skipped order"
      className="relative overflow-hidden rounded-[28px] bg-[#DDE3DA] p-5 shadow-[0_10px_24px_-14px_rgba(51,38,28,0.4)]"
    >
      <span aria-hidden="true" className="absolute -right-12 -top-16 h-[200px] w-[200px] rounded-full bg-[#E6EBE3]" />
      <div className="relative">
        <CardTop chip={nextOrder ? "NEXT ORDER" : "SKIPPED"} date={formatDay(nextOrder ?? box.deliveryDate)} box={{ ...box, editable: false }} onChangeLocation={onChangeLocation} />
        <div className="mt-3.5 flex items-center justify-between gap-2 rounded-[18px] bg-white/[0.72] py-1.5 pl-3.5 pr-1.5">
          <p className="text-[13px] leading-[18px] text-[#34443A]">
            <b className="font-semibold text-shop-ink">You skipped {formatDay(box.deliveryDate)}.</b>
            {nextOrder ? ` Your next order is ${formatDay(nextOrder)}.` : ""}
          </p>
          {box.canUndoSkip && (
            <button type="button" onClick={onUndo} disabled={busy} className={cn("h-11 shrink-0 rounded-full px-2.5 text-[13px] font-semibold text-shop-brown underline underline-offset-[3px] disabled:opacity-50", FOCUS_RING)}>
              Undo
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

/** A skipped order when another order is already waiting below it: just the line and the way back. */
export function SkippedCard({ box, nextOrder, busy, onUndo }: { box: Box; nextOrder: string | null; busy: boolean; onUndo: () => void }) {
  return (
    <section aria-label="Skipped order" className="flex items-center justify-between gap-2 rounded-[22px] bg-[#DDE3DA] py-2.5 pl-4 pr-2 shadow-[0_10px_24px_-14px_rgba(51,38,28,0.4)]">
      <p className="text-[13px] leading-[18px] text-[#34443A]">
        <b className="font-semibold text-shop-ink">You skipped {formatDay(box.deliveryDate)}.</b>
        {nextOrder ? ` Your next order is ${formatDay(nextOrder)}.` : ""}
      </p>
      {box.canUndoSkip && (
        <button type="button" onClick={onUndo} disabled={busy} className={cn("h-11 shrink-0 rounded-full px-2.5 text-[13px] font-semibold text-shop-brown underline underline-offset-[3px] disabled:opacity-50", FOCUS_RING)}>
          Undo
        </button>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- the plan's next basket or delivery (NH-55 P3)

interface PlanNextProps {
  /** A plan being counted or active, with something next. */
  plan: PlanTabView;
  items: PlanItem[];
  /** Her live boxes, to show what is paid and offer Pay now on one that is asking. */
  boxes: Box[];
  busy: boolean;
  onPay: (boxId: string, totalKobo: number | null) => void;
  /** "Add to this basket": the shop, adding one-time extras to this box (PendingExtrasBar, unchanged). */
  onAddExtras: (boxId: string) => void;
  onRemoveExtra: (boxId: string, lineId: string) => void;
  /** "Running low?" (AC 27). Hidden until the tab wires its sheet. */
  onRunningLow?: () => void;
  /** "Remind me for a top-up" on a basket cut below what she needs (AC 22d). */
  onRemindTopUp: (item: PlanItem) => void;
  confirmPollStopped?: boolean;
}

const SAGE_CARD = "relative overflow-hidden rounded-[28px] bg-[#DDE3DA] p-5 shadow-[0_10px_24px_-14px_rgba(51,38,28,0.4)]";
const WHITE_ROW = "mt-3 flex items-center gap-3 rounded-[18px] bg-white/[0.72] px-3 py-2.5 text-[13px] leading-[18px]";
const PAY_BUTTON = cn("mt-4 flex h-12 w-full items-center justify-center rounded-[24px] bg-shop-cta text-[14px] font-bold text-shop-cream hover:bg-shop-cta-hover disabled:opacity-60", FOCUS_RING);

/** "Running low?" (v3.5, AC 27): the same as the WhatsApp reply. Nothing when the tab offers no sheet for it. */
function RunningLowButton({ onClick, compact }: { onClick?: () => void; compact?: boolean }) {
  if (!onClick) return null;
  return (
    <button type="button" onClick={onClick} className={cn(compact ? "" : "mt-3", "flex h-11 w-full items-center justify-center gap-1.5 rounded-[22px] bg-white/[0.72] text-[13.5px] font-semibold text-shop-ink", FOCUS_RING)}>
      <TriangleAlert className="h-4 w-4 text-[#9A4A3A]" aria-hidden="true" />
      Running low?
    </button>
  );
}

/**
 * Where the order stands: being confirmed, paid, ready to pay (the box asks: Pay now), or nothing to pay yet (the
 * reminder's day).
 */
function PlanPayState({ box, label, totalKobo, reminderDate, busy, onPay, confirmPollStopped }: { box: Box | undefined; label: string; totalKobo: number | null; reminderDate: string | null; busy: boolean; onPay: () => void; confirmPollStopped?: boolean }) {
  if (box?.order?.status === "payment_made") {
    return (
      <p role="status" className="mt-3 rounded-[18px] bg-white/[0.72] px-4 py-3 text-[13px] leading-[18px] text-[#34443A]">
        <b className="font-semibold text-shop-ink">Payment made.</b>{" "}
        {confirmPollStopped ? "We will confirm it shortly. You can refresh this page later to see it." : "We are confirming it. This usually takes a few minutes."}
      </p>
    );
  }
  if (box && (box.status === "paid" || box.status === "delivered")) {
    return (
      <p role="status" className="mt-3 flex items-center gap-2.5 rounded-[18px] bg-white/[0.72] px-4 py-3 text-[13px] leading-[18px] text-[#34443A]">
        <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2F8F4E] text-white">
          <Check className="h-3 w-3" strokeWidth={3} />
        </span>
        <span>
          <b className="font-semibold text-shop-ink">Paid.</b> It is coming {formatDay(box.deliveryDate)}.
        </span>
      </p>
    );
  }
  if (box?.canPay) {
    const total = box.totalKobo ?? totalKobo;
    return (
      <button type="button" onClick={onPay} disabled={busy} className={PAY_BUTTON}>
        {box.order ? "Continue to pay" : `${label}${total === null ? "" : ` · ${formatPrice(total)}`}`}
      </button>
    );
  }
  if (!reminderDate) return null;
  return (
    <p role="status" className="mt-3 text-[13px] text-[#34443A]">
      <b className="font-semibold text-shop-ink">Reminder {formatDay(reminderDate)}.</b> Nothing to pay now.
    </p>
  );
}

/**
 * The plan's top card (design `TopCard`), the order card's plan form. Once a month: NEXT BASKET, the day, how long it
 * covers her, what is in it (with her one-time extras), the top-up, then Add to this basket and Running low?. When it
 * runs out: NEXT DELIVERY and its items; after a split (AC 25a) the kept delivery first and the moved one under it.
 */
export function PlanNextCard({ plan, items, boxes, busy, onPay, onAddExtras, onRemoveExtra, onRunningLow, onRemindTopUp, confirmPollStopped }: PlanNextProps) {
  const next = plan.next;
  const byId = new Map(items.map((i) => [i.id, i]));
  const boxOf = (id: string | null) => (id ? boxes.find((b) => b.id === id) : undefined);

  if (next?.kind === "enough") {
    return (
      <section id="plan" className={SAGE_CARD} aria-label="Next basket">
        <div className="relative">
          <span className={chip}>NEXT BASKET</span>
          <h2 className="mt-2 text-[22px] font-bold leading-7 tracking-[-0.02em] text-shop-ink">Enough until {formatDay(next.until)}</h2>
          <p className="mt-1 text-[14px] text-[#34443A]">
            Your next basket is for {formatDay(next.nextMonthlyDate)}.{plan.screen === "tracking" ? " Estimate." : ""}
          </p>
          <RunningLowButton onClick={onRunningLow} />
        </div>
      </section>
    );
  }

  if (next?.kind === "deliveries" && next.deliveries.length > 0) {
    const [first, ...later] = next.deliveries;
    const box = boxOf(first.boxId);
    const what = kindsOf(first.subscriptionIds, items);
    const estimate = first.subscriptionIds.some((id) => byId.get(id)?.plan.estimate);
    const line =
      first.cause === "kept_split"
        ? `Kept, so your ${kindsOf(first.subscriptionIds, items, false)} don't run out.`
        : first.cause === "moved_running_low"
          ? "The earliest delivery, as you're running low."
          : `${what}, before you run out${estimate ? " · estimate" : "."}`;
    return (
      <section id="plan" className={SAGE_CARD} aria-label={next.split ? "Next deliveries" : "Next delivery"}>
        <span aria-hidden="true" className="absolute -right-12 -top-16 h-[200px] w-[200px] rounded-full bg-[#E6EBE3]" />
        <div className="relative">
          <span className={chip}>{next.split ? `NEXT · ${kindsOf(first.subscriptionIds, items).toUpperCase()}` : "NEXT DELIVERY"}</span>
          <h2 className="mt-2 text-[32px] font-bold leading-[38px] tracking-[-0.025em] text-shop-ink">{formatDay(first.date)}</h2>
          <p className="mt-1 text-[14px] text-[#34443A]">{line}</p>
          {first.late && <p className="mt-1 text-[13px] font-semibold text-[#9A4A3A]">Our first delivery day after it runs out, so it may be late.</p>}
          {later.map((d) => (
            <div key={`${d.date}-${d.subscriptionIds.join()}`} className={WHITE_ROW}>
              <CalendarDays className="h-4 w-4 shrink-0 text-shop-brown" aria-hidden="true" />
              <span>
                <b className="font-semibold">
                  {kindsOf(d.subscriptionIds, items)}: {formatDay(d.date)}
                </b>
                {d.cause === "moved_not_yet" && d.movedAnswer && <span className="text-[#46564A]"> · moved after your “{LEFT_LABEL[d.movedAnswer]}”</span>}
              </span>
            </div>
          ))}
          <PlanPayState
            box={box}
            label={next.split ? `Pay for ${kindsOf(first.subscriptionIds, items, false)}` : "Pay now"}
            totalKobo={first.totalKobo}
            reminderDate={first.reminderDate}
            busy={busy}
            onPay={() => first.boxId && onPay(first.boxId, box?.totalKobo ?? first.totalKobo)}
            confirmPollStopped={confirmPollStopped}
          />
          <RunningLowButton onClick={onRunningLow} />
        </div>
      </section>
    );
  }

  if (next?.kind !== "basket") return null;
  const box = boxOf(next.boxId);
  const topUp = next.topUp && (next.topUp.status === "added" || next.topUp.status === "paid") ? next.topUp : null;
  const topUpBox = boxOf(topUp?.boxId ?? null);
  const removable = !!box?.editable;
  const short = items.filter((i) => i.plan.basket && i.plan.basket.shortDays > 0);
  return (
    <section id="plan" className={SAGE_CARD} aria-label="Next basket">
      <span aria-hidden="true" className="absolute -right-12 -top-16 h-[200px] w-[200px] rounded-full bg-[#E6EBE3]" />
      <div className="relative">
        <span className={chip}>NEXT BASKET</span>
        <h2 className="mt-2 text-[32px] font-bold leading-[38px] tracking-[-0.025em] text-shop-ink">{formatDay(next.date)}</h2>
        <p className="mt-1 text-[14px] text-[#34443A]">
          Covers you to <b className="text-shop-ink">{formatDay(next.coversTo)}</b>
          {next.estimate && " · estimate"}
        </p>
        {(next.items.length > 0 || next.extras.length > 0) && (
          <ul className="mt-3 space-y-1.5 rounded-[18px] bg-white/[0.72] px-3 py-2.5 text-[13px] font-semibold" aria-label="In this basket">
            {next.items.map((line) => {
              const item = byId.get(line.subscriptionId);
              return (
                <li key={line.subscriptionId} className="flex items-center gap-2.5">
                  <PlanThumb url={item?.imageUrl} className="h-7 w-7 rounded-full" />
                  <span className="min-w-0 flex-1">
                    {item ? itemTitle(item) : ""} · {packsText(line.lines)}
                  </span>
                </li>
              );
            })}
            {next.extras.map((extra) => (
              <li key={extra.lineId} className="flex items-center gap-2.5">
                <PlanThumb url={box?.items.find((l) => l.id === extra.lineId)?.imageUrl} className="h-7 w-7 rounded-full" />
                <span className="min-w-0 flex-1">{extra.productName} · extra</span>
                {removable && next.boxId && (
                  <button
                    type="button"
                    aria-label={`Remove ${extra.productName} (extra)`}
                    disabled={busy}
                    onClick={() => onRemoveExtra(next.boxId as string, extra.lineId)}
                    className={cn("-my-2 flex h-9 w-9 items-center justify-center rounded-full text-[#9A4A3A] disabled:opacity-40", FOCUS_RING)}
                  >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {short.map((item) => {
          const b = item.plan.basket!;
          return (
            <div key={item.id} role="status" className="mt-3 rounded-[18px] bg-[#F6E4DF] px-3 py-2.5 text-[13px] leading-[18px] text-[#7A3A2D]">
              <b className="block font-semibold">
                {itemTitle(item)} run out {formatDay(b.coversTo)} · {b.shortDays} {b.shortDays === 1 ? "day" : "days"} short of {dayMonth(b.maths.nextMonthlyDate)}
              </b>
              {b.topupReminderDate ? (
                <span>Top-up reminder {formatDay(b.topupReminderDate)}.</span>
              ) : (
                <button type="button" disabled={busy} onClick={() => onRemindTopUp(item)} className={cn("mt-1 font-semibold underline underline-offset-2 disabled:opacity-50", FOCUS_RING)}>
                  Remind me for a top-up
                </button>
              )}
            </div>
          );
        })}
        {topUp && !next.estimate && (
          <div className={WHITE_ROW}>
            <CalendarDays className="h-4 w-4 shrink-0 text-shop-brown" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <b className="font-semibold">Top-up {formatDay(topUp.deliveryDate)}</b>
              <span className="text-[#46564A]">
                {" · "}
                {topUp.items.map((t) => packsText(t.lines)).join(", ")}
                {" · "}
                {topUp.status === "paid" ? "paid" : topUp.reminderDate && !topUp.payLinkNow ? `reminder ${formatDay(topUp.reminderDate)}` : "pay link sent"}
              </span>
            </span>
            {topUpBox?.canPay && topUp.status !== "paid" && (
              <button type="button" disabled={busy} onClick={() => onPay(topUpBox.id, topUpBox.totalKobo ?? topUp.totalKobo)} className={cn("h-9 shrink-0 rounded-full bg-shop-cta px-3.5 text-[13px] font-bold text-shop-cream hover:bg-shop-cta-hover disabled:opacity-50", FOCUS_RING)}>
                Pay
              </button>
            )}
          </div>
        )}
        <PlanPayState box={box} label="Pay now" totalKobo={next.totalKobo} reminderDate={next.reminderDate} busy={busy} onPay={() => next.boxId && onPay(next.boxId, box?.totalKobo ?? next.totalKobo)} confirmPollStopped={confirmPollStopped} />
        {next.canAddExtras && next.boxId ? (
          <div className={cn("mt-3 grid gap-2", onRunningLow ? "grid-cols-2" : "grid-cols-1")}>
            <button type="button" disabled={busy} onClick={() => onAddExtras(next.boxId as string)} className={cn("flex h-11 items-center justify-center gap-1.5 rounded-[22px] bg-white/[0.72] text-[13.5px] font-semibold text-shop-ink disabled:opacity-50", FOCUS_RING)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add to this basket
            </button>
            <RunningLowButton onClick={onRunningLow} compact />
          </div>
        ) : (
          <RunningLowButton onClick={onRunningLow} />
        )}
      </div>
    </section>
  );
}
