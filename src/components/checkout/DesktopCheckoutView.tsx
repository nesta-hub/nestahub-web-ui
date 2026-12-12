import { type ReactNode, type Ref, useState, useRef, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { metaPixel } from "@/lib/metaPixel";
import { ArrowLeft, ShieldCheck, Clock, Package, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { formatPrice, DeliveryQuoteStaleError } from "@/lib/api";
import type { PickupStation } from "@/lib/api";
import { useDeliveryOptions } from "@/hooks/useDeliveryOptions";
import { describeOrderDelivery, type OrderDeliveryFacts, type OrderDeliveryFields } from "@/lib/delivery-choice";
import {
  CheckoutDeliverySection,
  CheckoutPickupSection,
  CheckoutAddressSection,
  CheckoutPaymentOptionSection,
  DeliveryOptionsSection,
  ContactForm,
  type PaymentOption,
} from "@/components/checkout";
import { SignInForm } from "@/components/auth/SignInForm";
import { DesktopCheckoutPaymentView } from "./DesktopCheckoutPaymentView";
import { DesktopCheckoutSuccessView } from "./DesktopCheckoutSuccessView";
import { SubscribeOffer } from "@/components/subscribe-offer/SubscribeOffer";
import { usePlansEnabled } from "@/hooks/useSubscribeEnabled";
import { usePlanOffer } from "@/hooks/usePlanOffer";
import {
  PaymentCheckingView,
  PaymentOutcomeView,
} from "@/components/gifting/PaymentOutcomeView";
import { useOrderConfirmationPoll } from "@/hooks/useOrderConfirmationPoll";
import { resolveOutcomeCopy, type CtaAction } from "@/lib/giftOutcomeCopy";

type DeliveryMethod = "pickup" | "address";

/**
 * A placed order's screen (payment, or the order-placed screen), kept in this history entry's state (D4).
 *
 * The cart is emptied as soon as the order exists, so a view that mounts again (a reload, a dev-server refresh,
 * Back from the next page) and only had its own state to go on saw an empty cart and sent her to the shop, taking
 * the "Never run out" card with it. The history entry survives all of those, as the phone's `?order=` URL does.
 */
interface PlacedOrder {
  orderNumber: string;
  totalAmount: number;
  deliverySummary: string | null;
  screen: "payment" | "success";
  deliveryMethod: DeliveryMethod | null;
  paymentOption: PaymentOption | null;
  awaitingConfirmation: boolean;
  paidInFull: boolean;
}

function placedOrderIn(state: unknown): PlacedOrder | null {
  return (state as { placedOrder?: PlacedOrder } | null)?.placedOrder ?? null;
}

export interface CheckoutProceedParams {
  fullName: string;
  phoneNumber: string;
  deliveryMethod: "pickup" | "address";
  paymentOption: PaymentOption | null;
  pickupStationId: string | null;
  deliveryAddress: string | null;
  /** The signed quote, the option chosen and the coordinates it was issued for. Null for pickup. */
  deliveryFields: OrderDeliveryFields | null;
}

interface DesktopCheckoutViewProps {
  productsTotal: number;
  orderSummary: ReactNode;
  onProceed: (params: CheckoutProceedParams) => Promise<{ orderNumber: string; totalAmount: number } & OrderDeliveryFacts>;
  onOrderCreated?: () => void;
  successMessage: string;
  returnToPath: string;
  enableResumeFlow?: boolean;
  enableEmptyCartRedirect?: boolean;
  /** Offer to subscribe to what was just bought (shop orders only). */
  offerSubscription?: boolean;
  /** Notes above the delivery card, given the total they may quote (NH-17: items removed, prices changed). */
  banners?: (grandTotal: number) => ReactNode;
  /** Shown above the button instead of the error text (NH-17: items still unavailable). */
  placeNote?: ReactNode;
  /** Return true when the error was handled (and shown) by the page, so no error text is shown. */
  onOrderError?: (err: unknown) => boolean;
  /** Return true to stop the order from being sent (the page shows why instead). */
  onBeforeProceed?: () => boolean;
  /** A dialog the page owns, rendered with the form so the details stay as they are. */
  notice?: ReactNode;
  /** The Proceed to Payment button, so the page's notice can return focus to it. */
  proceedRef?: Ref<HTMLButtonElement>;
  /** Keeps Proceed to Payment disabled (NH-17: every line unavailable). */
  proceedDisabled?: boolean;
}

export function DesktopCheckoutView({
  productsTotal,
  orderSummary,
  onProceed,
  onOrderCreated,
  successMessage,
  returnToPath,
  enableResumeFlow,
  enableEmptyCartRedirect,
  offerSubscription,
  banners,
  placeNote,
  onOrderError,
  onBeforeProceed,
  notice,
  proceedRef,
  proceedDisabled,
}: DesktopCheckoutViewProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, session, walletBalance } = useAuth();
  // The order this history entry already placed, if any: its screen comes back as it was (D4).
  const [placed] = useState(() => placedOrderIn(location.state));

  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod | null>(placed?.deliveryMethod ?? null);
  const [pickupStation, setPickupStation] = useState<PickupStation | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [addressLat, setAddressLat] = useState<number | null>(null);
  const [addressLng, setAddressLng] = useState<number | null>(null);
  const [paymentOption, setPaymentOption] = useState<PaymentOption | null>(placed?.paymentOption ?? null);
  // Set when the wallet and/or a gift card covered the whole order (nothing left to verify).
  const [paidInFull, setPaidInFull] = useState(placed?.paidInFull ?? false);

  // What delivery costs at the chosen address, and when, as the server works it out
  const delivery = useDeliveryOptions(
    session?.access_token,
    addressLat != null && addressLng != null ? { lat: addressLat, lng: addressLng } : null,
  );

  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");

  const [showPayment, setShowPayment] = useState(placed?.screen === "payment");
  const [showSuccess, setShowSuccess] = useState(placed?.screen === "success");
  // Only a bank transfer has a payment to confirm — see Checkout.tsx.
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(placed?.awaitingConfirmation ?? false);
  const [orderNumber, setOrderNumber] = useState<string | null>(placed?.orderNumber ?? null);
  const [serverTotalAmount, setServerTotalAmount] = useState<number | null>(placed?.totalAmount ?? null);
  // How and when the order is being delivered, as the server stored it
  const [deliverySummary, setDeliverySummary] = useState<string | null>(placed?.deliverySummary ?? null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const contactRef = useRef<HTMLDivElement>(null);

  // The latest location, for the async order handler: what the page carried in its state is kept alongside.
  const locationRef = useRef(location);
  useEffect(() => {
    locationRef.current = location;
  });

  /**
   * Remember (or forget, with null) the placed order's screen in this history entry. Called in the same handler
   * that changes the screen, before the cart is emptied, so there is never a moment when a fresh view would find
   * neither the cart nor the order.
   */
  const keepPlacedOrder = (next: PlacedOrder | null) => {
    const { pathname, search, hash, state } = locationRef.current;
    navigate({ pathname, search, hash }, { replace: true, state: { ...((state as object | null) ?? {}), placedOrder: next } });
  };

  useEffect(() => {
    if (user) {
      if (user.name && !fullName) setFullName(user.name);
      if (user.phone && !phoneNumber) setPhoneNumber(user.phone);
    }
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!enableResumeFlow || placed) return;
    const state = location.state as { resumeOrderNumber?: string; resumeAmount?: number } | null;
    if (state?.resumeOrderNumber) {
      setOrderNumber(state.resumeOrderNumber);
      setServerTotalAmount(state.resumeAmount ?? null);
      setShowPayment(true);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!enableEmptyCartRedirect) return;
    if (productsTotal === 0 && !showPayment && !showSuccess) {
      navigate("/catalogue");
    }
  }, [productsTotal, showPayment, showSuccess, navigate, enableEmptyCartRedirect]);

  const deliveryFee = deliveryMethod === "address" ? (delivery.selected?.feeKobo ?? 0) : 0;

  const grandTotal = productsTotal + deliveryFee;

  const isPickup = deliveryMethod === "pickup";
  const hasDeliveryDetails = isPickup ? !!pickupStation : !!address && !!delivery.selected;
  const hasPaymentOption = isPickup || !!paymentOption;
  const showContactForm = hasDeliveryDetails && hasPaymentOption;
  const isContactValid = fullName.trim().length >= 2 && phoneNumber.trim().length >= 10;
  const canProceed = !!deliveryMethod && isContactValid && hasDeliveryDetails && hasPaymentOption;

  useEffect(() => {
    if (showContactForm && contactRef.current) {
      setTimeout(() => contactRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 150);
    }
  }, [showContactForm]);

  const handleMethodChange = () => {
    setDeliveryMethod(null);
    setPickupStation(null);
    setAddress(null);
    setAddressLat(null);
    setAddressLng(null);
    setPaymentOption(null);
  };

  const handleAddressChange = () => {
    setAddress(null);
    setAddressLat(null);
    setAddressLng(null);
  };

  const handleProceedToPayment = async () => {
    if (!session?.access_token) return;
    if (onBeforeProceed?.()) return;
    metaPixel.customEvent('ProceedToPayment', { delivery_method: deliveryMethod, is_gift_bundle: returnToPath === '/gifting/bundles' });
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const result = await onProceed({
        fullName: fullName.trim(),
        phoneNumber: phoneNumber.trim(),
        deliveryMethod: deliveryMethod!,
        paymentOption,
        pickupStationId: deliveryMethod === "pickup" ? (pickupStation?.id ?? null) : null,
        deliveryAddress: deliveryMethod === "address" ? address : null,
        deliveryFields: deliveryMethod === "address" ? delivery.orderFields : null,
      });
      const summary = describeOrderDelivery(result);
      setOrderNumber(result.orderNumber);
      setServerTotalAmount(result.totalAmount);
      setDeliverySummary(summary);
      const payOnDelivery = paymentOption === "pay-on-delivery";
      keepPlacedOrder({
        orderNumber: result.orderNumber,
        totalAmount: result.totalAmount,
        deliverySummary: summary,
        screen: payOnDelivery ? "success" : "payment",
        deliveryMethod,
        paymentOption,
        awaitingConfirmation: false,
        paidInFull: false,
      });
      if (payOnDelivery) {
        metaPixel.purchase({ value: result.totalAmount / 100, currency: 'NGN', order_id: result.orderNumber });
        setShowSuccess(true);
      } else {
        setShowPayment(true);
      }
      onOrderCreated?.();
    } catch (err) {
      if (onOrderError?.(err)) return;
      if (err instanceof DeliveryQuoteStaleError) {
        // What they were shown is no longer true: show what is, and let them choose again.
        delivery.applyStale(err);
      }
      setSubmitError(err instanceof Error ? err.message : "Failed to place order. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // §1: poll for up to 30s after "Payment Made", then release the buyer.
  const { state: pollState, status: orderStatus } = useOrderConfirmationPoll(
    awaitingConfirmation ? orderNumber : null,
    session?.access_token,
  );

  // Plans on (NH-55): the order-placed screen asks whether to carry the "Never run out" card, once the order is placed
  // and any payment check is over. Plans off: the screen and its Subscribe offer are exactly as before.
  const plansOn = usePlansEnabled();
  const planOffer = usePlanOffer(orderNumber, showSuccess && !!offerSubscription && !(awaitingConfirmation && pollState === "waiting"));

  /** The placed order as it is now, moved to the order-placed screen. */
  const placedOrderSuccess = (paid: Pick<PlacedOrder, "awaitingConfirmation" | "paidInFull">): PlacedOrder | null =>
    orderNumber
      ? {
          orderNumber,
          totalAmount: serverTotalAmount ?? grandTotal,
          deliverySummary,
          screen: "success",
          deliveryMethod,
          paymentOption,
          ...paid,
        }
      : null;

  const handlePaymentConfirmedInternal = () => {
    keepPlacedOrder(placedOrderSuccess({ awaitingConfirmation: true, paidInFull: false }));
    setShowPayment(false);
    setAwaitingConfirmation(true);
    setShowSuccess(true);
  };

  // DesktopCheckoutPaymentView has already told the server (markPaymentMade) by the time this
  // runs, so the order is settled: there is no transfer left to verify.
  const handleGiftCardFullCoverage = () => {
    keepPlacedOrder(placedOrderSuccess({ awaitingConfirmation: false, paidInFull: true }));
    setPaidInFull(true);
    setShowPayment(false);
    setShowSuccess(true);
  };

  if (showPayment && orderNumber) {
    return (
      <DesktopCheckoutPaymentView
        orderId={orderNumber}
        totalAmount={serverTotalAmount ?? grandTotal}
        token={session?.access_token ?? ""}
        walletBalance={walletBalance ?? 0}
        onPaymentConfirmed={handlePaymentConfirmedInternal}
        onGiftCardFullCoverage={handleGiftCardFullCoverage}
        onBack={() => {
          keepPlacedOrder(null);
          setShowPayment(false);
        }}
        title="Complete payment"
        backLabel="Back to checkout"
      />
    );
  }

  // Bank transfer: the 30-second window and its two outcomes (§1b/§1c).
  if (showSuccess && orderNumber && awaitingConfirmation) {
    if (pollState === "waiting") {
      return <PaymentCheckingView variant="desktop" />;
    }

    const copy = resolveOutcomeCopy({
      authState: "user",
      deliveryMethod: "link", // unused for a regular order
      confirmed: pollState === "confirmed",
      orderKind: "other",
      buyerEmail: orderStatus?.buyerEmail ?? user?.email,
    });

    const handleOutcomeAction = (action: CtaAction) => {
      switch (action) {
        case "order-history":
          navigate("/orders");
          break;
        case "gifting":
          navigate("/gifting");
          break;
        case "shop":
          navigate("/catalogue");
          break;
      }
    };

    return (
      <PaymentOutcomeView
        copy={copy}
        orderNumber={orderNumber}
        giftCards={[]}
        onAction={handleOutcomeAction}
        variant="desktop"
        afterContent={offerSubscription && !plansOn ? <SubscribeOffer orderNumber={orderNumber} /> : null}
        planOffer={planOffer}
      />
    );
  }

  if (showSuccess && orderNumber) {
    const isPayOnDelivery = paymentOption === "pay-on-delivery";
    // Pay on delivery and "covered in full" are both settled already: nothing to verify.
    const isSettled = isPayOnDelivery || paidInFull;
    const resolvedMessage = paidInFull
      ? "Your order is confirmed! We'll send an email shortly with the details."
      : isPayOnDelivery
        ? "Your order has been placed! We'll prepare it and get it to you. Pay when it arrives."
        : successMessage;
    const resolvedSteps = isSettled
      ? [
          { icon: Package, label: isPickup ? "Order being prepared" : "Order being packed", active: true },
          { icon: Truck, label: isPickup ? "Ready for pickup" : "Out for delivery", active: false },
        ]
      : [
          { icon: Clock, label: "Payment verifying", active: true },
          { icon: Package, label: isPickup ? "Order being prepared" : "Order being packed", active: false },
          { icon: Truck, label: isPickup ? "Ready for pickup" : "Out for delivery", active: false },
        ];
    return (
      <DesktopCheckoutSuccessView
        orderId={orderNumber}
        message={resolvedMessage}
        onViewOrder={() => navigate("/orders")}
        onReturnToShop={() => navigate(returnToPath)}
        steps={resolvedSteps}
        deliverySummary={deliverySummary}
        afterContent={offerSubscription && !plansOn ? <SubscribeOffer orderNumber={orderNumber} /> : null}
        planOffer={planOffer}
      />
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex flex-col">
        <div className="flex items-center gap-3 px-8 py-6 border-b bg-background/80 backdrop-blur sticky top-20 z-20">
          <button
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </button>
          <h1 className="text-lg font-bold text-foreground ml-2">Sign In</h1>
        </div>
        <div className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-md">
            <div className="bg-card rounded-3xl border border-foreground/[0.06] shadow-sm p-8">
              <SignInForm />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5]">
      {/* Top nav */}
      <div className="border-b bg-background/80 backdrop-blur sticky top-20 z-20">
        <div className="container flex items-center h-14 gap-4">
          <button
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Cart
          </button>
          <span className="text-muted-foreground/40">/</span>
          <h1 className="text-base font-bold text-foreground">Checkout</h1>
        </div>
      </div>

      <div className="container py-8">
        <div className="grid grid-cols-12 gap-8">
          {/* Left — checkout steps */}
          <div className="col-span-12 lg:col-span-7 space-y-6">
            {banners?.(grandTotal)}

            {/* Delivery */}
            <div className="bg-card rounded-3xl border border-foreground/[0.06] shadow-sm overflow-hidden">
              <div className="px-6 py-5 border-b border-border">
                <h2 className="text-sm font-bold text-foreground">Delivery</h2>
              </div>
              <div className="px-6 py-6 space-y-5">
                <CheckoutDeliverySection
                  selectedMethod={deliveryMethod}
                  onSelectMethod={setDeliveryMethod}
                  onChangeMethod={handleMethodChange}
                />
                {deliveryMethod === "pickup" && (
                  <div className="animate-fade-in">
                    <CheckoutPickupSection
                      selectedStation={pickupStation}
                      onSelectStation={setPickupStation}
                      onChangeStation={() => setPickupStation(null)}
                    />
                  </div>
                )}
                {deliveryMethod === "address" && (
                  <div className="animate-fade-in">
                    <CheckoutAddressSection
                      selectedAddress={address}
                      onSelectAddress={(addr, lat, lng) => {
                        setAddress(addr);
                        setAddressLat(lat);
                        setAddressLng(lng);
                      }}
                      onChangeAddress={handleAddressChange}
                    />
                  </div>
                )}
                {deliveryMethod === "address" && address && (
                  <div className="animate-fade-in">
                    <DeliveryOptionsSection
                      options={delivery.options}
                      isLoading={delivery.isLoading}
                      error={delivery.error}
                      onRetry={() => delivery.refetch()}
                      choice={delivery.choice}
                      onChoose={delivery.setChoice}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Payment option (address delivery only) */}
            {hasDeliveryDetails && deliveryMethod === "address" && (
              <div className="bg-card rounded-3xl border border-foreground/[0.06] shadow-sm overflow-hidden animate-fade-in">
                <div className="px-6 py-5 border-b border-border">
                  <h2 className="text-sm font-bold text-foreground">Payment Method</h2>
                </div>
                <div className="px-6 py-6">
                  <CheckoutPaymentOptionSection
                    selectedOption={paymentOption}
                    onSelectOption={setPaymentOption}
                    onChangeOption={() => setPaymentOption(null)}
                  />
                </div>
              </div>
            )}

            {/* Contact */}
            {showContactForm && (
              <div
                ref={contactRef}
                className="bg-card rounded-3xl border border-foreground/[0.06] shadow-sm overflow-hidden animate-fade-in"
              >
                <div className="px-6 py-5 border-b border-border">
                  <h2 className="text-sm font-bold text-foreground">Your Details</h2>
                </div>
                <div className="px-6 py-6">
                  <ContactForm
                    fullName={fullName}
                    phoneNumber={phoneNumber}
                    onFullNameChange={setFullName}
                    onPhoneChange={setPhoneNumber}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Right — sticky order summary */}
          <div className="col-span-12 lg:col-span-5">
            <div className="lg:sticky lg:top-36 space-y-4">
              <div className="bg-card rounded-3xl border border-foreground/[0.06] shadow-sm p-6 space-y-4">
                <h2 className="text-sm font-bold text-foreground">Order Summary</h2>

                {orderSummary}

                <div className="border-t border-border pt-4 space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Delivery</span>
                    <span className="font-medium text-emerald-700">
                      {deliveryMethod === "pickup"
                        ? "FREE"
                        : deliveryFee > 0
                          ? formatPrice(deliveryFee)
                          : deliveryMethod
                            ? "—"
                            : "Calculated next"}
                    </span>
                  </div>
                </div>

                <div className="border-t border-border pt-3 flex justify-between">
                  <span className="font-bold text-foreground">Total</span>
                  <span className="font-bold text-lg text-foreground">{formatPrice(grandTotal)}</span>
                </div>

                {placeNote}
                {!placeNote && submitError && (
                  <p className="text-sm text-destructive text-center">{submitError}</p>
                )}

                <Button
                  ref={proceedRef}
                  variant="shop"
                  className="w-full h-12 text-base font-semibold rounded-2xl"
                  disabled={!canProceed || isSubmitting || proceedDisabled}
                  onClick={handleProceedToPayment}
                >
                  {isSubmitting
                    ? "Placing Order…"
                    : paymentOption === "pay-on-delivery"
                      ? "Place Order"
                      : "Proceed to Payment"}
                </Button>
              </div>

              <div className="flex items-center gap-2 justify-center text-xs text-muted-foreground">
                <ShieldCheck className="w-3.5 h-3.5" />
                Secure &amp; encrypted checkout
              </div>
            </div>
          </div>
        </div>
      </div>
      {notice}
    </div>
  );
}
