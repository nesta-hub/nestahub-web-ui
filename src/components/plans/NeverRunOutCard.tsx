import { Bell, Check } from "lucide-react";
import { Link } from "react-router-dom";
import { FOCUS_RING } from "@/components/subscription-tab/a11y";
import { Thumb } from "@/components/subscription-tab/Thumb";
import { captionFor, kindName, kindTitle, type PlanOffer } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { formatKobo } from "@/utils/wallet";

/** The pitch: the reminder is the hook; the one-tap pay link in it comes second. Nothing is charged automatically. */
export const PITCH = "We'll remind you before you run out. Then pay in one tap, no reordering.";

/**
 * "Never run out of …" (AC 1, design gate fifth round): variant A of the order-placed screen, where the card is the
 * screen's only action. "Yes, I'd love that" opens the setup with her eligible items picked; "Not now" goes to the
 * shop home. At most 2 pictures, then "+N".
 */
export function NeverRunOutCard({ offer }: { offer: PlanOffer }) {
  const shown = offer.items.slice(0, 2);
  const more = offer.items.length - shown.length;
  const kinds = [...new Set(shown.map((i) => i.kind))];
  return (
    <section aria-label="Never run out" className="rounded-[24px] bg-white p-5 text-left shadow-[0_12px_28px_-14px_rgba(51,38,28,0.28),0_2px_8px_rgba(51,38,28,0.05)]">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#DDE3DA] text-[#46564A]">
          <Bell className="h-[18px] w-[18px] origin-top motion-safe:animate-wiggle" strokeWidth={2.2} />
        </span>
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold text-shop-brown">Before you go</p>
          <h2 className="text-[19px] font-bold leading-6 tracking-[-0.01em]">{captionFor(offer.kinds.length ? offer.kinds : offer.items.map((i) => i.kind))}</h2>
        </div>
      </div>
      <p className="mt-2.5 text-[14px] leading-[21px] text-shop-muted">{PITCH}</p>
      <div className="mt-3.5 flex items-center gap-3 rounded-[16px] bg-shop-page px-3 py-2.5">
        <span aria-hidden="true" className="flex shrink-0 items-center">
          {shown.map((item, n) => (
            <span key={item.variantId} className={cn("h-9 w-9 overflow-hidden rounded-full bg-[#EFEAE4] shadow-[0_0_0_2px_#F5F3F0]", n > 0 && "-ml-2")}>
              <Thumb src={item.imageUrl} />
            </span>
          ))}
          {more > 0 && <span className="-ml-2 flex h-9 w-9 items-center justify-center rounded-full bg-white text-[12px] font-bold shadow-[0_0_0_2px_#F5F3F0]">+{more}</span>}
        </span>
        <span className="min-w-0 text-[13px] leading-[18px]">
          <span className="block text-shop-muted">From this order</span>
          <b className="block truncate font-semibold">
            {kinds.map((k, n) => (n === 0 ? kindTitle(k) : kindName(k))).join(" & ")}
            {more > 0 ? ` +${more} more` : ""}
          </b>
        </span>
      </div>
      <Link
        to={offer.setupPath}
        className={cn("mt-4 flex h-[52px] items-center justify-center rounded-[26px] bg-shop-cta text-[15px] font-bold text-shop-cream hover:bg-shop-cta-hover", FOCUS_RING)}
      >
        Yes, I'd love that
      </Link>
      <Link to="/shop" className={cn("mt-1 flex h-11 w-full items-center justify-center rounded-full text-[14px] font-semibold text-shop-muted hover:text-shop-ink", FOCUS_RING)}>
        Not now
      </Link>
    </section>
  );
}

/**
 * The order-placed screen with the plan card (variant A): the order's heading, ID and delivery, the note about the
 * payment, then the card as the only action. No "What happens next", no View Order Status, no Return to Shop.
 *
 * `offer` null: the answer is still on its way. The card's place is held, so the screen does not jump from today's
 * buttons to the card once it arrives.
 */
export function PlanOfferOrderPlaced({
  orderId,
  heading = "Order placed",
  deliverySummary,
  message,
  offer,
  overlay = true,
}: {
  orderId: string;
  heading?: string;
  deliverySummary?: string | null;
  message: string;
  offer: PlanOffer | null;
  /** On a phone the success screens cover the page; on desktop they are the page. */
  overlay?: boolean;
}) {
  return (
    <div className={cn("flex flex-col bg-shop-page text-shop-ink", overlay ? "fixed inset-0 z-50" : "min-h-screen")}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-lg px-6 pb-6 pt-10">
          <div className="flex flex-col items-center text-center">
            <span aria-hidden="true" className="flex h-16 w-16 items-center justify-center rounded-full bg-[#DDE3DA] text-[#46564A]">
              <Check className="h-[30px] w-[30px]" strokeWidth={2.2} />
            </span>
            <h1 className="mt-3.5 max-w-[22ch] text-[28px] font-extrabold leading-[34px] tracking-[-0.02em]">{heading}</h1>
            <p className="mt-1.5 text-[15px] leading-[22px] text-shop-muted">
              Order ID <b className="font-extrabold text-shop-ink">{orderId}</b>
              {offer && <> · {formatKobo(offer.orderTotalKobo)}</>}
            </p>
            {deliverySummary && (
              <p className="mt-0.5 text-[13.5px] leading-5 text-shop-muted" data-testid="delivery-summary">
                Delivery: {deliverySummary}
              </p>
            )}
            <p className="mx-auto mt-4 max-w-[320px] text-[13.5px] leading-[21px] text-shop-muted">{message}</p>
          </div>
          <div className="mt-9">
            {offer ? (
              <NeverRunOutCard offer={offer} />
            ) : (
              <div role="status" aria-label="Loading" className="h-[300px] animate-pulse rounded-[24px] bg-[#E7E2DB]" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
