import { Trash2, RefreshCw } from "lucide-react";
import { describeFrequency } from "@/lib/renewalFrequency";
import { formatDay } from "@/lib/subscriptionBoxes";
import { CartItem, useCart } from "@/contexts/CartContext";
import { QuantityControl } from "./QuantityControl";
import { formatPrice } from "@/lib/api";
import { CloudinaryPresets } from "@/lib/cloudinary";
import { cn } from "@/lib/utils";
import { usePlansEnabled } from "@/hooks/useSubscribeEnabled";

interface CartItemRowProps {
  item: CartItem;
}

/**
 * One cart line. After the Checkout check (NH-17) it can also be:
 * - unavailable (1.5): faded, no quantity control, out of the total, and a "Currently unavailable" tag;
 * - price updated (1.9): the current price with the old one struck through, and a "Price updated" tag.
 * Both tags sit on their own last row, under the price and quantity.
 */
export function CartItemRow({ item }: CartItemRowProps) {
  const { removeFromCart, updateQuantity, unavailableIds, priceChanges } = useCart();
  // Plans on (NH-55 P5, AC 9): no auto-renew in the cart, so no "One-time" / "Every N weeks" label either.
  const plansOn = usePlansEnabled();
  const unavailable = unavailableIds.has(item.variantId);
  const priceChange = unavailable ? undefined : priceChanges[item.variantId];
  const priceChanged = !!priceChange && priceChange.was !== priceChange.now;

  const handleRemove = () => {
    removeFromCart(item.variantId);
  };

  const handleQuantityChange = (qty: number) => {
    updateQuantity(item.variantId, qty);
  };

  // Build display - prioritize API attributes, show "Default" for simple products
  const variantParts = item.attributes && item.attributes.length > 0
    ? item.attributes.map(attr => attr.displayValue || attr.value)
    : item.attributes // If attributes array exists (even if empty), it's a new API product
      ? ['Default'] // Show "Default" for simple products with no attributes
      : [item.typeName, item.sizeName].filter(Boolean); // Legacy fallback
  const variantLabel = variantParts.join(' · ');

  // Calculate display price - use subscription price if subscribed (never with plans on: always the normal price)
  const displayUnitPrice = !plansOn && item.isAutoRenew && item.subscriptionPrice
    ? item.subscriptionPrice
    : item.unitPrice;

  return (
    <div className="flex gap-3 py-3" data-unavailable={unavailable || undefined}>
      {/* Product Image */}
      <div className="w-14 h-14 rounded-lg bg-secondary/50 overflow-hidden flex-shrink-0">
        {item.image ? (
          <img
            src={CloudinaryPresets.cartItem(item.image)}
            alt={item.productName}
            className={cn("w-full h-full object-cover", unavailable && "opacity-60 grayscale")}
          />
        ) : (
          <div className={cn("w-full h-full bg-gradient-to-br from-secondary/80 to-secondary/30", unavailable && "opacity-60 grayscale")} />
        )}
      </div>

      {/* Product Details */}
      <div className="flex-1 min-w-0">
        <h4 className={cn("font-medium text-sm leading-tight truncate", unavailable ? "text-shop-muted" : "text-foreground")}>
          {item.brand} {item.productName}
        </h4>
        {variantLabel && (
          <p className="text-xs text-muted-foreground mt-0.5 truncate">
            {variantLabel}
          </p>
        )}

        {/* Purchase type badge */}
        {plansOn ? null : item.isAutoRenew ? (
          <span className="text-xs font-medium mt-1 inline-flex items-center gap-1 text-primary">
            <RefreshCw className="w-3 h-3" />
            {/* The new Subscribe card stores her actual choice (monthly on the 25th, ...); an old-style line has only weeks. */}
            {item.renewalFrequency ? describeFrequency(item.renewalFrequency) : `Every ${item.frequencyWeeks} weeks`}
            {item.renewalFrequency && item.firstRenewalDate ? `, from ${formatDay(item.firstRenewalDate)}` : ""}
          </span>
        ) : (
          <span className="text-xs font-medium mt-1 inline-flex items-center gap-1 text-primary">
            One-time
          </span>
        )}

        {/* Price, Quantity & Remove */}
        <div className="flex items-center justify-between mt-2">
          <p className="flex flex-wrap items-baseline gap-x-1.5 text-sm font-semibold text-foreground">
            {unavailable ? (
              <span
                className="text-shop-muted line-through"
                aria-label={`Was ${formatPrice(displayUnitPrice * item.quantity)}`}
              >
                {formatPrice(displayUnitPrice * item.quantity)}
              </span>
            ) : (
              <>
                {formatPrice(displayUnitPrice * item.quantity)}
                {priceChanged && (
                  <span className="text-xs font-normal text-shop-muted line-through">
                    {formatPrice(priceChange.was * item.quantity)}
                  </span>
                )}
              </>
            )}
          </p>
          <div className="flex items-center gap-2">
            {unavailable ? (
              <span className="text-xs text-shop-muted">Qty {item.quantity}</span>
            ) : (
              <QuantityControl size="sm" value={item.quantity} onChange={handleQuantityChange} />
            )}
            <button
              onClick={handleRemove}
              className={cn(
                "w-7 h-7 rounded-full flex items-center justify-center",
                "text-muted-foreground hover:text-destructive",
                "hover:bg-destructive/10 transition-colors"
              )}
              aria-label="Remove item"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {unavailable && (
          <p className="mt-2">
            <span className="inline-flex items-center rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-red-700">
              Currently unavailable
            </span>
          </p>
        )}
        {priceChanged && (
          <p className="mt-2">
            <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
              Price updated
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
