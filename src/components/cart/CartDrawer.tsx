import { Drawer, DrawerContent } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useCart } from "@/contexts/CartContext";
import { CartItemRow } from "./CartItemRow";
import { DrawerStillUnavailable, InlineUnavailableNotice } from "./UnavailableNotice";
import { formatPrice } from "@/lib/api";
import { futurePayments } from "@/lib/futurePayments";
import { useCheckoutGate } from "@/hooks/useCheckoutGate";
import { ShoppingBag, Loader2 } from "lucide-react";
import { metaPixel } from "@/lib/metaPixel";

export function CartDrawer() {
  const { items, itemCount, totalAmount, isCartOpen, closeCart } = useCart();
  // The drawer never looked for an unfinished order; with the check it still goes straight on to /checkout (1.7).
  const gate = useCheckoutGate({ pendingMatch: false, onLeave: closeCart });
  // With every line unavailable, Remove is the only way on: Esc, the overlay and a swipe don't close the drawer.
  const locked = gate.phase === 'notice' && gate.notice.all;

  const handleProceed = () => {
    metaPixel.initiateCheckout({
      num_items: items.reduce((sum, i) => sum + i.quantity, 0),
      value: totalAmount / 100,
      currency: 'NGN',
    });
    gate.start();
  };

  // Build upcoming renewals grouped by frequency
  const sortedRenewals = futurePayments(items);

  return (
    <Drawer open={isCartOpen} onOpenChange={(open) => !open && !locked && closeCart()} dismissible={!locked}>
      <DrawerContent className="h-[85vh] overflow-hidden">
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className="px-6 pt-2 pb-4 flex-shrink-0">
            <h2 className="text-lg font-bold text-foreground">
              Your Cart {itemCount > 0 && `(${itemCount} ${itemCount === 1 ? 'item' : 'items'})`}
            </h2>
          </div>

          {/* Scrollable Items */}
          {items.length > 0 ? (
            <>
              <div className="flex-1 min-h-0 px-6">
                <ScrollArea className="h-full">
                  <div className="space-y-3 pb-4 pr-2">
                    {items.map((item) => (
                      <CartItemRow
                        key={`${item.productId}-${item.typeId}-${item.sizeId || 'no-size'}`}
                        item={item}
                      />
                    ))}
                  </div>
                </ScrollArea>
              </div>

              {/* Footer: the unavailable-items notice takes its place rather than opening a second sheet */}
              <div className="px-6 py-4 border-t border-border flex-shrink-0">
                {gate.phase === 'notice' ? (
                  <InlineUnavailableNotice
                    unavailable={gate.notice.unavailable}
                    all={gate.notice.all}
                    priceChanges={gate.notice.priceChanges}
                    onRemove={gate.removeAndContinue}
                    onDismiss={gate.dismiss}
                  />
                ) : (
                  <>
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-muted-foreground">{sortedRenewals.length > 0 ? 'Total Today' : 'Total'}</span>
                      <span className="text-xl font-bold text-foreground">
                        {formatPrice(totalAmount)}
                      </span>
                    </div>

                    {gate.phase === 'dismissed' && gate.markedCount > 0 && (
                      <DrawerStillUnavailable count={gate.markedCount} />
                    )}

                    {/* Upcoming renewals */}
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
                      onClick={handleProceed}
                      disabled={gate.checking}
                      aria-busy={gate.checking}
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
                  </>
                )}
              </div>
            </>
          ) : (
            /* Empty State */
            <div className="flex-1 flex flex-col items-center justify-center px-6 py-12">
              <div className="w-16 h-16 rounded-full bg-secondary/50 flex items-center justify-center mb-4">
                <ShoppingBag className="w-8 h-8 text-muted-foreground" />
              </div>
              <p className="text-muted-foreground text-center">
                Your cart is empty
              </p>
              <p className="text-sm text-muted-foreground/70 text-center mt-1">
                Add some products to get started
              </p>
            </div>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
