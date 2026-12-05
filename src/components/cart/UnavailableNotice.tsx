import { useEffect, useRef, type Ref, type RefObject } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { formatPrice } from "@/lib/api";
import { CloudinaryPresets } from "@/lib/cloudinary";
import { noticeName, type NoticeLine, type PriceChange } from "@/lib/cartCheck";
import { focusWhenReady } from "@/lib/focusWhenReady";
import { cn } from "@/lib/utils";

/**
 * The unavailable-items notice (NH-17, item 1), ported from the approved design (nestahub-design NH-15,
 * parts/UnavailableNotice.tsx). The words live in noticeCopy so the cart page, the cart drawer and the checkout
 * page say the same thing.
 */

export type NoticeContext = "cart" | "checkout";

interface CopyInput {
  context: NoticeContext;
  unavailable: NoticeLine[];
  /** Every line in the cart is unavailable (1.6). */
  all: boolean;
}

export function noticeCopy({ context, unavailable, all }: CopyInput) {
  const n = unavailable.length;
  // Neutral, about availability only: nothing here may sound as if we've stopped selling to the shopper.
  const title = all
    ? n === 1
      ? "The item in your cart is currently unavailable"
      : "The items in your cart are currently unavailable"
    : n === 1
      ? "1 item is currently unavailable"
      : `${n} items are currently unavailable`;

  const description = all
    ? `Remove ${n === 1 ? "it" : "them"} to continue shopping.`
    : context === "checkout"
      ? `${n === 1 ? "An item" : "Some items"} became unavailable while you were checking out, so ${n === 1 ? "it" : "they"} can't be ordered right now. Your delivery and contact details are kept.`
      : `${n === 1 ? "An item" : "Some items"} in your cart ${n === 1 ? "is" : "are"} currently unavailable, so ${n === 1 ? "it" : "they"} can't be ordered right now. Everything else is ready to go.`;

  const primary = all ? (context === "checkout" ? "Remove and go back to cart" : n === 1 ? "Remove item" : "Remove items") : context === "checkout" ? "Remove and continue" : "Remove and continue to checkout";
  const secondary = all ? null : context === "checkout" ? "Not now" : "Stay on cart";

  return { title, description, primary, secondary };
}

/** A line's photo, faded when the line is unavailable. */
export function LineThumb({ image, alt, faded = false, size = "md" }: { image?: string; alt: string; faded?: boolean; size?: "sm" | "md" }) {
  return (
    <div className={cn("flex-shrink-0 overflow-hidden bg-secondary/50", size === "md" ? "h-14 w-14 rounded-lg" : "h-10 w-10 rounded-xl")}>
      {image ? (
        <img src={CloudinaryPresets.cartItem(image)} alt={alt} className={cn("h-full w-full object-cover", faded && "opacity-60 grayscale")} />
      ) : (
        <div className={cn("h-full w-full bg-gradient-to-br from-secondary/80 to-secondary/30", faded && "opacity-60 grayscale")} />
      )}
    </div>
  );
}

/** The named list of unavailable lines (1.3): name, the variant when the product has several, and the quantity. */
export function UnavailableList({ lines, compact = false }: { lines: NoticeLine[]; compact?: boolean }) {
  return (
    <ul aria-label="Items currently unavailable" className="divide-y divide-border rounded-2xl border border-border bg-background">
      {lines.map((line) => (
        <li key={line.variantId} className={cn("flex items-center gap-3 px-3", compact ? "py-2" : "py-2.5")}>
          {!compact && <LineThumb image={line.image} alt={noticeName(line)} faded size="sm" />}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-foreground">{noticeName(line)}</span>
            <span className="block text-xs text-shop-muted">{[line.variantLabel, `Qty ${line.quantity}`].filter(Boolean).join(" · ")}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** "Prices changed" (1.9): each product with its old and new unit price. Never blocks. */
export function PriceChangeList({ lines }: { lines: PriceChange[] }) {
  return (
    <ul aria-label="Prices that changed" className="space-y-1.5">
      {lines.map((line) => (
        <li key={line.variantId} className="flex items-baseline justify-between gap-3 text-sm">
          <span className="min-w-0 text-foreground">
            {noticeName(line)}
            {line.variantLabel && <span className="text-muted-foreground"> · {line.variantLabel}</span>}
          </span>
          <span className="shrink-0 tabular-nums">
            <span className="text-muted-foreground line-through" aria-label={`was ${formatPrice(line.was)}`}>
              {formatPrice(line.was)}
            </span>{" "}
            <span aria-hidden="true">→</span> <span className="font-semibold text-foreground">{formatPrice(line.now)}</span>
            <span className="text-xs text-muted-foreground"> each</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function PriceSection({ lines }: { lines: PriceChange[] }) {
  if (lines.length === 0) return null;
  return (
    <section aria-labelledby="nh17-prices" className="rounded-2xl bg-amber-50 p-3.5">
      <h3 id="nh17-prices" className="text-sm font-semibold text-foreground">
        {lines.length === 1 ? "A price has also changed" : "Some prices have also changed"}
      </h3>
      <p className="mb-2 mt-0.5 text-xs text-muted-foreground">Your cart now uses today's price.</p>
      <PriceChangeList lines={lines} />
    </section>
  );
}

/** The secondary button's hover and press colours, readable in the notice (≥ 4.5:1) without changing the outline variant elsewhere. */
const SECONDARY_BUTTON = "border-border text-base hover:bg-secondary hover:text-foreground active:bg-secondary active:text-foreground";

interface NoticeProps extends CopyInput {
  open: boolean;
  priceChanges?: PriceChange[];
  onRemove: () => void;
  onDismiss: () => void;
  /** Where focus goes back to when the notice closes: the button that opened it (WCAG 2.4.3). */
  returnFocusRef?: RefObject<HTMLElement | null>;
}

/**
 * The unavailable-items notice on the cart page and the checkout page (1.3–1.6, 1.11).
 * Same pattern as ResumeOrderDrawer: a Dialog on desktop, a bottom Drawer on mobile.
 * It can always be dismissed: outside, Esc, a swipe or ✕. When every line is unavailable, Remove is its only
 * button (1.6, as changed by the user on 2026-12-05) and the page then keeps Checkout disabled.
 */
export function UnavailableNotice({ open, context, unavailable, all, priceChanges = [], onRemove, onDismiss, returnFocusRef }: NoticeProps) {
  const isMobile = useIsMobile();
  const copy = noticeCopy({ context, unavailable, all });

  const body = (
    <div className="space-y-4">
      <UnavailableList lines={unavailable} />
      {!all && <PriceSection lines={priceChanges} />}
    </div>
  );

  const buttons = (
    <div className="flex w-full flex-col gap-3">
      <Button variant="shop" className="h-12 w-full rounded-xl text-base" onClick={onRemove} autoFocus>
        {copy.primary}
      </Button>
      {copy.secondary && (
        <Button variant="outline" className={cn("h-12 w-full rounded-xl", SECONDARY_BUTTON)} onClick={onDismiss}>
          {copy.secondary}
        </Button>
      )}
    </div>
  );

  const onOpenChange = (next: boolean) => {
    if (!next) onDismiss();
  };

  // Whether the notice is open now, and whether it has been open since focus was last sent back.
  const openNow = useRef(open);
  openNow.current = open;
  const shown = useRef(false);
  useEffect(() => {
    if (open) shown.current = true;
  }, [open]);

  // The notice opens from code, not from a trigger, so the button that opened it (disabled while "Checking…")
  // is not where Radix would return focus. Send it back there explicitly, but only when the notice has really
  // closed: Radix also calls this when an inner focus scope unmounts while the notice is opening (the mobile
  // Drawer does, the first time it opens after "Placing your order…"), and then focus must stay in the notice.
  const onCloseAutoFocus = (e: Event) => {
    if (!returnFocusRef) return;
    e.preventDefault();
    if (openNow.current || !shown.current) return;
    shown.current = false;
    focusWhenReady(returnFocusRef);
  };

  if (!isMobile) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="max-w-md gap-0 rounded-3xl p-8"
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <DialogHeader className="mb-5">
            <DialogTitle className="text-lg font-bold text-foreground">{copy.title}</DialogTitle>
            <DialogDescription className="mt-2 text-sm text-shop-muted">{copy.description}</DialogDescription>
          </DialogHeader>
          {body}
          <div className="mt-6">{buttons}</div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[90vh]" onCloseAutoFocus={onCloseAutoFocus}>
        <DrawerHeader className="relative px-6 pb-2 pt-6 text-left">
          {/* With no second button, ✕ is the visible way to dismiss it, as on desktop. It closes the Drawer the
              way Esc and a swipe do, so onOpenChange dismisses the notice. */}
          {all && (
            <DrawerClose aria-label="Close" className={cn(CLOSE_BUTTON, "absolute right-4 top-4")}>
              <X className="h-4 w-4" aria-hidden="true" />
            </DrawerClose>
          )}
          <DrawerTitle className="text-lg font-bold text-foreground">{copy.title}</DrawerTitle>
          <DrawerDescription className="mt-2 text-sm text-shop-muted">{copy.description}</DrawerDescription>
        </DrawerHeader>
        <div className="overflow-y-auto px-6 py-2">{body}</div>
        <DrawerFooter className="px-6 pb-8 pt-4">{buttons}</DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}

/**
 * The same notice inside the cart drawer. The drawer is already a sheet, so the notice takes the place of its footer
 * instead of opening a second sheet on top. The lines above it are marked as unavailable.
 */
export function InlineUnavailableNotice({ unavailable, all, priceChanges = [], onRemove, onDismiss }: Omit<NoticeProps, "open" | "context">) {
  const copy = noticeCopy({ context: "cart", unavailable, all });
  return (
    <section role="alertdialog" aria-labelledby="nh17-inline-title" aria-describedby="nh17-inline-desc" className="relative space-y-3">
      {all && <CloseButton onClick={onDismiss} className="absolute -right-2 -top-2" />}
      <div className={cn(all && "pr-8")}>
        <h3 id="nh17-inline-title" className="text-base font-bold text-foreground">
          {copy.title}
        </h3>
        <p id="nh17-inline-desc" className="mt-1 text-sm text-shop-muted">
          {copy.description}
        </p>
      </div>
      <UnavailableList lines={unavailable} compact />
      {!all && <PriceSection lines={priceChanges} />}
      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <Button variant="shop" className="h-12 flex-1 rounded-xl text-base" onClick={onRemove} autoFocus>
          {copy.primary}
        </Button>
        {copy.secondary && (
          <Button variant="outline" className={cn("h-12 flex-1 rounded-xl", SECONDARY_BUTTON)} onClick={onDismiss}>
            {copy.secondary}
          </Button>
        )}
      </div>
    </section>
  );
}

/** The notice's ✕, where it has no second button to dismiss it with. */
const CLOSE_BUTTON = "flex h-8 w-8 items-center justify-center rounded-full text-shop-muted transition-colors hover:bg-secondary hover:text-foreground";
function CloseButton({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label="Close" className={cn(CLOSE_BUTTON, className)}>
      <X className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

/** "Remove all" (or "Remove item") when every line is unavailable; otherwise "Remove it / both / them". */
const removeLabel = (count: number, all: boolean) =>
  all ? (count === 1 ? "Remove item" : "Remove all") : `Remove ${count === 1 ? "it" : count === 2 ? "both" : "them"}`;

/** "Nothing in your cart can be ordered right now." under the disabled Checkout button. */
export const CHECKOUT_BLOCKED_ID = "nh17-checkout-blocked";
export function CheckoutBlockedReason({ className }: { className?: string }) {
  return (
    <p id={CHECKOUT_BLOCKED_ID} className={cn("text-center text-xs text-shop-muted", className)}>
      Nothing in your cart can be ordered right now.
    </p>
  );
}

/**
 * After the notice is dismissed (1.5): the lines stay marked, and this says so next to the Checkout button.
 * With every line unavailable, Checkout is disabled and this link is the way on.
 */
export function StillUnavailable({ count, onRemove, all = false, linkRef }: { count: number; onRemove: () => void; all?: boolean; linkRef?: Ref<HTMLButtonElement> }) {
  return (
    <div role="status" className="flex items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-foreground">
          {count === 1 ? "1 item in your cart is currently unavailable." : `${count} items in your cart are currently unavailable.`}
        </p>
        <button ref={linkRef} type="button" onClick={onRemove} className="mt-1 text-sm font-semibold text-shop-brown underline-offset-4 hover:underline">
          {removeLabel(count, all)}
        </button>
      </div>
    </div>
  );
}

/** The cart drawer after the notice is dismissed. With every line unavailable it also offers "Remove all". */
export function DrawerStillUnavailable({ count, onRemove, linkRef }: { count: number; onRemove?: () => void; linkRef?: Ref<HTMLButtonElement> }) {
  return (
    <div role="status" className="mb-3 rounded-xl bg-destructive/5 px-3 py-2 text-sm text-foreground">
      <p>{count === 1 ? "1 item is" : `${count} items are`} currently unavailable and not included in the total.</p>
      {onRemove && (
        <button ref={linkRef} type="button" onClick={onRemove} className="mt-1 text-sm font-semibold text-shop-brown underline-offset-4 hover:underline">
          {removeLabel(count, true)}
        </button>
      )}
    </div>
  );
}

/** Checkout, after the unavailable lines were removed: on the cart ("from-cart") or on this page ("checkout"). */
export function RemovedNote({ count, total, where }: { count: number; total: number; where: "cart" | "checkout" }) {
  return (
    <div role="status" className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
      <p className="text-foreground">
        <span className="font-semibold">{count === 1 ? "1 unavailable item removed." : `${count} unavailable items removed.`}</span>{" "}
        {where === "checkout" ? `Your total is now ${formatPrice(total)}. Your details are kept.` : `Your total is ${formatPrice(total)}.`}
      </p>
    </div>
  );
}

/** Checkout, arriving with changed prices (1.9). Dismissible, never blocks. */
export function CheckoutPriceNotice({ lines, onDismiss }: { lines: PriceChange[]; onDismiss: () => void }) {
  return (
    <section aria-labelledby="nh17-price-banner" className="relative rounded-2xl border border-amber-200 bg-amber-50 p-4 pr-10">
      <div className="flex items-start gap-2.5">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 id="nh17-price-banner" className="text-sm font-semibold text-foreground">
            {lines.length === 1 ? "A price has changed since you added it" : "Some prices have changed since you added them"}
          </h2>
          <p className="mb-2 mt-0.5 text-xs text-muted-foreground">Your total uses today's price. You can carry on as normal.</p>
          <PriceChangeList lines={lines} />
        </div>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-amber-100 hover:text-foreground"
        aria-label="Dismiss price changes"
      >
        <X className="h-4 w-4" />
      </button>
    </section>
  );
}

/** Checkout, after "Not now": above the button, why the order can't go through yet. */
export function CheckoutUnavailableNote({ count, onReview, linkRef }: { count: number; onReview: () => void; linkRef?: Ref<HTMLButtonElement> }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
      <div>
        <p className="text-foreground">
          {count === 1 ? "1 item is" : `${count} items are`} currently unavailable. Remove {count === 1 ? "it" : "them"} to place your order.
        </p>
        <button ref={linkRef} type="button" onClick={onReview} className="mt-1 font-semibold text-shop-brown underline-offset-4 hover:underline">
          Review items
        </button>
      </div>
    </div>
  );
}
