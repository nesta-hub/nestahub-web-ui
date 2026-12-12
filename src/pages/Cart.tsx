import { useNavigate } from "react-router-dom";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { useCart } from "@/contexts/CartContext";
import { CartItemRow } from "@/components/cart/CartItemRow";
import { DesktopCartView } from "@/components/cart/DesktopCartView";
import { ResumeOrderDrawer } from "@/components/cart/ResumeOrderDrawer";
import { CHECKOUT_BLOCKED_ID, CheckoutBlockedReason, StillUnavailable, UnavailableNotice } from "@/components/cart/UnavailableNotice";
import { useCheckoutGate } from "@/hooks/useCheckoutGate";
import { usePlansEnabled } from "@/hooks/useSubscribeEnabled";
import { AutoRenewNotice } from "@/components/cart/AutoRenewNotice";
import { formatPrice } from "@/lib/api";
import { futurePayments } from "@/lib/futurePayments";
import { metaPixel } from "@/lib/metaPixel";
import { useIsMobile } from "@/hooks/use-mobile";
import { ArrowLeft, ShoppingBag, Loader2 } from "lucide-react";

const Cart = () => {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { items, itemCount, totalAmount } = useCart();
  const gate = useCheckoutGate({ pendingMatch: true });

  const handleCheckout = () => {
    metaPixel.initiateCheckout({
      num_items: items.reduce((sum, i) => sum + i.quantity, 0),
      value: totalAmount / 100,
      currency: 'NGN',
    });
    gate.start();
  };

  // Plans on (NH-55 P5): no future payments, the cart has no auto-renew.
  const plansOn = usePlansEnabled();
  const sortedRenewals = futurePayments(items, plansOn);

  if (!isMobile) {
    return (
      <Layout>
        <DesktopCartView onBack={() => navigate(-1)} />
      </Layout>
    );
  }

  return (
    <Layout showNav={false}>
      <div className="min-h-[calc(100vh-4rem)] flex flex-col">
        {/* Header */}
        <div className="px-4 pt-4 pb-2 relative flex items-center justify-center min-h-[2.75rem]">
          <button
            onClick={() => navigate(-1)}
            className="w-9 h-9 rounded-full border border-border flex items-center justify-center hover:bg-secondary/50 transition-colors absolute left-4"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="text-lg font-bold text-foreground">
            Your Cart {itemCount > 0 && `(${itemCount} ${itemCount === 1 ? 'item' : 'items'})`}
          </h1>
        </div>

        {items.length > 0 ? (
          <>
            {/* Items */}
            <div className="flex-1 px-4">
              <AutoRenewNotice className="mb-2" />
              <div className="divide-y divide-border">
                {items.map((item) => (
                  <CartItemRow
                    key={`${item.productId}-${item.typeId}-${item.sizeId || 'no-size'}`}
                    item={item}
                  />
                ))}
              </div>
            </div>

            {/* Sticky Footer */}
            <div className="sticky bottom-0 bg-background border-t border-border px-4 py-4">
              {gate.phase === 'dismissed' && gate.markedCount > 0 && (
                <div className="mb-3">
                  <StillUnavailable count={gate.markedCount} onRemove={gate.removeUnavailable} all={gate.allMarked} linkRef={gate.removeLinkRef} />
                </div>
              )}
              <div className="flex items-center justify-between mb-3">
                <span className="text-muted-foreground">{sortedRenewals.length > 0 ? 'Total Today' : 'Total'}</span>
                <span className="text-xl font-bold text-foreground">
                  {formatPrice(totalAmount)}
                </span>
              </div>
              {gate.markedCount > 0 && (
                <p className="-mt-2 mb-3 text-right text-xs text-shop-muted">Unavailable items are not included.</p>
              )}

              {sortedRenewals.length > 0 && (
                <div className="bg-primary/5 rounded-lg p-3 mb-4">
                  <div className="mb-2">
                    <span className="text-xs font-medium text-foreground">Future payments</span>
                  </div>
                  <div className="space-y-1">
                    {sortedRenewals.map(({ key, label, amount }) => (
                      <div key={key} className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">{label}</span>
                        <span className="font-medium text-foreground">{formatPrice(amount)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <Button
                variant="shop"
                className="w-full h-12 rounded-xl text-base"
                ref={gate.triggerRef}
                onClick={handleCheckout}
                disabled={gate.checking || gate.allMarked}
                aria-busy={gate.checking}
                aria-describedby={gate.allMarked ? CHECKOUT_BLOCKED_ID : undefined}
              >
                {gate.checking ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
                    Checking…
                  </>
                ) : (
                  'Checkout'
                )}
              </Button>
              {gate.allMarked && <CheckoutBlockedReason className="mt-2" />}
            </div>
          </>
        ) : (
          /* Empty State */
          <div className="flex-1 flex flex-col items-center justify-center px-6 py-12">
            <div className="w-16 h-16 rounded-full bg-secondary/50 flex items-center justify-center mb-4">
              <ShoppingBag className="w-8 h-8 text-muted-foreground" />
            </div>
            <p className="text-muted-foreground text-center">Your cart is empty</p>
            <p className="text-sm text-muted-foreground/70 text-center mt-1">
              Add some products to get started
            </p>
          </div>
        )}
      </div>
      <UnavailableNotice
        open={gate.phase === 'notice'}
        context="cart"
        returnFocusRef={gate.focusTarget}
        unavailable={gate.notice.unavailable}
        all={gate.notice.all}
        priceChanges={gate.notice.priceChanges}
        onRemove={gate.removeAndContinue}
        onDismiss={gate.dismiss}
      />
      {gate.resume.pendingOrder && (
        <ResumeOrderDrawer
          open={gate.resume.open}
          onOpenChange={gate.resume.setOpen}
          existingOrderNumber={gate.resume.pendingOrder.orderNumber}
          existingTotalAmount={gate.resume.pendingOrder.totalAmount}
          paymentOption={gate.resume.pendingOrder.paymentOption}
          onResume={gate.resume.onResume}
          onCancelAndNew={gate.resume.onCancelAndNew}
          isCancelling={gate.resume.isCancelling}
        />
      )}
    </Layout>
  );
};

export default Cart;
