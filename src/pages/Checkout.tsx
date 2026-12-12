import { useState, useEffect, useRef } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Package, RefreshCw, Loader2 } from "lucide-react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { useCart } from "@/contexts/CartContext";
import { usePlansEnabled, useSubscribeEnabled } from "@/hooks/useSubscribeEnabled";
import { usePlanOffer } from "@/hooks/usePlanOffer";
import { toOrderItem } from "@/lib/orderItemPayload";
import { SubscribeOffer } from "@/components/subscribe-offer/SubscribeOffer";
import { futurePayments } from "@/lib/futurePayments";
import { useAuth } from "@/contexts/AuthContext";
import { clearCustomGiftDraft } from "@/lib/giftDraft";
import type { PickupStation } from "@/lib/api";
import {
  CheckoutDeliverySection,
  CheckoutPickupSection,
  CheckoutAddressSection,
  CheckoutPaymentOptionSection,
  ContactForm,
  CheckoutPaymentView,
  CheckoutSuccessView,
  DeliveryOptionsSection,
  type PaymentOption,
} from "@/components/checkout";
import { SignInForm } from "@/components/auth/SignInForm";
import { api, formatPrice, getOrderStatus, DeliveryQuoteStaleError, OrderItemsUnavailableError } from "@/lib/api";
import { noticeLinesFromRefusal, type NoticeLine } from "@/lib/cartCheck";
import type { CheckoutCarry } from "@/hooks/useCheckoutGate";
import {
  CheckoutPriceNotice,
  CheckoutUnavailableNote,
  LineThumb,
  RemovedNote,
  UnavailableNotice,
} from "@/components/cart/UnavailableNotice";
import { cn } from "@/lib/utils";
import { useDeliveryOptions } from "@/hooks/useDeliveryOptions";
import { describeOrderDelivery } from "@/lib/delivery-choice";
import { metaPixel } from "@/lib/metaPixel";
import { useGiftBundle, usePackagingOptions } from "@/hooks/useGifting";
import { useIsMobile } from "@/hooks/use-mobile";
import { DesktopCheckoutView } from "@/components/checkout/DesktopCheckoutView";
import {
  PaymentCheckingView,
  PaymentOutcomeView,
} from "@/components/gifting/PaymentOutcomeView";
import { useOrderConfirmationPoll } from "@/hooks/useOrderConfirmationPoll";
import { resolveOutcomeCopy, type CtaAction } from "@/lib/giftOutcomeCopy";
import { formatGiftPrice } from "@/data/giftCatalogue";
import type { GiftPackage } from "@/data/giftCatalogue";
import type { PackagingOption } from "@/lib/giftAdapter";
import type { CartItem } from "@/contexts/CartContext";

type DeliveryMethod = 'pickup' | 'address';

const Checkout = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { items, totalAmount, clearCart, removeItems, markCheck } = useCart();
  // The new Subscribe experience: when on, subscription lines say how often they renew in the new way.
  const subscribeOn = useSubscribeEnabled();
  const isMobile = useIsMobile();
  const { user, session, walletBalance, loading } = useAuth();

  // Curated gift-bundle checkout
  const isGiftBundle = searchParams.get('source') === 'gift-bundle';
  const giftBundleId = searchParams.get('bundleId');
  const giftPackagingId = searchParams.get('packagingId');
  const { data: giftBundle } = useGiftBundle(isGiftBundle ? giftBundleId : null);
  const { data: packagingOptionsData } = usePackagingOptions();
  const giftPackaging = isGiftBundle
    ? packagingOptionsData?.find((p) => p.id === giftPackagingId) ?? null
    : null;
  const giftBundleProductsTotal =
    ((giftBundle?.pkg.price ?? 0) + (giftPackaging?.price ?? 0)) * 100;

  // Delivery state (mobile only — desktop handled inside DesktopCheckoutView)
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod | null>(null);
  const [pickupStation, setPickupStation] = useState<PickupStation | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [addressLat, setAddressLat] = useState<number | null>(null);
  const [addressLng, setAddressLng] = useState<number | null>(null);
  const [paymentOption, setPaymentOption] = useState<PaymentOption | null>(null);

  // What delivery costs at the chosen address, and when, as the server works it out
  const delivery = useDeliveryOptions(
    session?.access_token,
    addressLat != null && addressLng != null ? { lat: addressLat, lng: addressLng } : null,
  );

  // Contact state
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');

  useEffect(() => {
    if (user) {
      if (user.name && !fullName) setFullName(user.name);
      if (user.phone && !phoneNumber) setPhoneNumber(user.phone);
    }
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  // View state (mobile)
  const [showPayment, setShowPayment] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  // Only a bank transfer has a payment to confirm. Pay-on-delivery and orders
  // fully covered by a gift card are already settled, so they skip the window.
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);
  const [orderNumber, setOrderNumber] = useState<string | null>(null);
  const [serverTotalAmount, setServerTotalAmount] = useState<number | null>(null);
  // How and when the order is being delivered, as the server stored it
  const [deliverySummary, setDeliverySummary] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingOrder, setIsLoadingOrder] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [paidWithGiftCard, setPaidWithGiftCard] = useState(false);
  const contactRef = useRef<HTMLDivElement>(null);

  // NH-17: what the cart's Checkout check found (removed lines, changed prices), and an order the api refused
  // because lines became unavailable since (1.11). The form state above is kept throughout.
  const carried = (location.state ?? null) as CheckoutCarry | null;
  const [showPrices, setShowPrices] = useState(() => (carried?.priceChanges?.length ?? 0) > 0);
  const [refused, setRefused] = useState<NoticeLine[]>([]);
  const [refusalPhase, setRefusalPhase] = useState<'none' | 'open' | 'dismissed'>('none');
  const [removedHere, setRemovedHere] = useState<number | null>(null);
  const [leavingToCart, setLeavingToCart] = useState(false);
  /** Proceed to Payment: focus returns to it when the notice closes (WCAG 2.4.3). */
  const proceedRef = useRef<HTMLButtonElement>(null);
  /** "Review items": where focus goes when every line was refused, since Proceed to Payment is then disabled. */
  const reviewLinkRef = useRef<HTMLButtonElement>(null);

  const source = searchParams.get('source');
  const orderType: 'shop' | 'bundle' | 'custom_gift' =
    source === 'gifting' ? 'bundle' : source === 'custom-gift' ? 'custom_gift' : 'shop';
  const bundleId = searchParams.get('bundleId');
  const giftSizeId = searchParams.get('giftSizeId');
  const orderParam = searchParams.get('order');
  const stepParam = searchParams.get('step');

  // Restore screen from URL on mount, wait for Supabase session to resolve first.
  useEffect(() => {
    if (loading) return;

    if (orderParam) {
      setIsLoadingOrder(true);
      getOrderStatus(orderParam, session?.access_token ?? undefined)
        .then((status) => {
          setOrderNumber(status.orderNumber);
          setServerTotalAmount(status.totalAmount);
          setDeliverySummary(describeOrderDelivery(status));
          const pastPayment =
            !!status.paymentMadeAt ||
            status.status === 'payment_made' ||
            status.status === 'processing' ||
            status.status === 'completed';
          if (stepParam === 'success' || pastPayment) {
            setAwaitingConfirmation(true);
            setShowSuccess(true);
          } else {
            setShowPayment(true);
          }
        })
        .catch(() => navigate('/catalogue', { replace: true }))
        .finally(() => setIsLoadingOrder(false));
      return;
    }

    if (isMobile && items.length === 0 && !isGiftBundle) {
      navigate('/catalogue', { replace: true });
    }
  }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps

  // §1: poll for up to 30s after "Payment Made", then release the buyer.
  const { state: pollState, status: orderStatus } = useOrderConfirmationPoll(
    awaitingConfirmation ? orderNumber : null,
    session?.access_token,
  );

  // Plans on (NH-55): the order-placed screen asks whether to carry the "Never run out" card, once the order is placed
  // and any payment check is over. Plans off: the screen and its Subscribe offer are exactly as before.
  const plansOn = usePlansEnabled();
  const planOffer = usePlanOffer(orderNumber, showSuccess && orderType === 'shop' && !(awaitingConfirmation && pollState === "waiting"));

  const deliveryFee = deliveryMethod === 'address' ? (delivery.selected?.feeKobo ?? 0) : 0;
  const productsTotal = isGiftBundle ? giftBundleProductsTotal : totalAmount;
  const grandTotal = productsTotal + deliveryFee;

  const isContactValid = fullName.trim().length >= 2 && phoneNumber.trim().length >= 10;
  const hasDeliveryDetails = deliveryMethod === 'pickup' ? !!pickupStation : (!!address && !!delivery.selected);
  const isPickup = deliveryMethod === 'pickup';
  const hasPaymentOption = isPickup || !!paymentOption;
  const showContactForm = hasDeliveryDetails && hasPaymentOption;
  const canProceed = deliveryMethod && isContactValid && hasDeliveryDetails && hasPaymentOption;

  useEffect(() => {
    if (showContactForm && contactRef.current) {
      setTimeout(() => {
        contactRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);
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

  const refusedLines = refused.filter((l) => items.some((i) => i.variantId === l.variantId));
  const allRefused = items.length > 0 && items.every((i) => refusedLines.some((l) => l.variantId === i.variantId));
  const refusalShown = refusalPhase !== 'none' && refusedLines.length > 0;
  /** Every line was refused and the notice dismissed: nothing can be ordered, so Proceed to Payment stays disabled. */
  const nothingToOrder = refusalPhase === 'dismissed' && allRefused;

  /** The api refused the order because some lines are unavailable (1.11): mark them and open the notice. */
  const handleUnavailable = (err: unknown): boolean => {
    if (!(err instanceof OrderItemsUnavailableError)) return false;
    const lines = noticeLinesFromRefusal(items, err.items);
    if (lines.length === 0) return false;
    setRefused(lines);
    markCheck({ unavailableIds: lines.map((l) => l.variantId), priceChanges: {} });
    setRemovedHere(null);
    setRefusalPhase('open');
    return true;
  };

  /** After "Not now", the button reopens the notice instead of sending the order again. */
  const reopenRefusal = (): boolean => {
    if (refusalPhase !== 'dismissed' || refusedLines.length === 0) return false;
    setRefusalPhase('open');
    return true;
  };

  /** "Remove and continue" keeps the shopper here with the form as it was; it does not place the order. */
  const removeRefused = () => {
    const ids = refusedLines.map((l) => l.variantId);
    if (allRefused) {
      // Go to the empty cart before the empty-cart redirect can send the shopper to /catalogue.
      setLeavingToCart(true);
      navigate('/cart');
      removeItems(ids);
      return;
    }
    removeItems(ids);
    setRefused([]);
    setRefusalPhase('none');
    setRemovedHere(ids.length);
  };

  const removedCount = removedHere ?? carried?.removedCount ?? 0;
  const checkoutBanners = (total: number) => (
    <>
      {removedCount > 0 && <RemovedNote count={removedCount} total={total} where={removedHere ? 'checkout' : 'cart'} />}
      {showPrices && carried?.priceChanges && (
        <CheckoutPriceNotice lines={carried.priceChanges} onDismiss={() => setShowPrices(false)} />
      )}
    </>
  );
  const unavailableNote =
    refusalPhase === 'dismissed' && refusedLines.length > 0 ? (
      <CheckoutUnavailableNote count={refusedLines.length} onReview={() => setRefusalPhase('open')} linkRef={reviewLinkRef} />
    ) : null;
  const unavailableNotice = (
    <UnavailableNotice
      open={refusalPhase === 'open' && refusedLines.length > 0}
      context="checkout"
      returnFocusRef={allRefused ? reviewLinkRef : proceedRef}
      unavailable={refusedLines}
      all={allRefused}
      onRemove={removeRefused}
      onDismiss={() => setRefusalPhase('dismissed')}
    />
  );

  /** An order refused because the shown price or day is no longer true: show what is, and let them choose again. */
  const handleOrderError = (err: unknown) => {
    if (handleUnavailable(err)) return;
    if (err instanceof DeliveryQuoteStaleError) {
      delivery.applyStale(err);
      setSubmitError(err.message);
      return;
    }
    setSubmitError(err instanceof Error ? err.message : 'Failed to place order. Please try again.');
  };

  const handleProceedToPayment = async () => {
    if (!session?.access_token) return;
    if (reopenRefusal()) return;

    metaPixel.customEvent('ProceedToPayment', {
      delivery_method: deliveryMethod,
      is_gift_bundle: isGiftBundle,
    });

    if (isGiftBundle && giftBundleId) {
      setIsSubmitting(true);
      setSubmitError(null);
      try {
        const result = await api.createGiftBundleOrder(
          {
            bundleId: giftBundleId,
            fullName: fullName.trim(),
            phoneNumber: phoneNumber.trim() || undefined,
            deliveryMethod: deliveryMethod!,
            paymentOption: deliveryMethod === 'address' ? (paymentOption ?? undefined) : undefined,
            pickupStationId: deliveryMethod === 'pickup' ? (pickupStation?.id ?? null) : null,
            deliveryAddress: deliveryMethod === 'address' ? address : null,
            ...(deliveryMethod === 'address' ? delivery.orderFields : null),
            packagingOptionId: giftPackagingId ?? undefined,
          },
          session.access_token,
        );
        setOrderNumber(result.orderNumber);
        setServerTotalAmount(result.totalAmount);
        setDeliverySummary(describeOrderDelivery(result));
        if (paymentOption === 'pay-on-delivery') {
          metaPixel.purchase({ value: result.totalAmount / 100, currency: 'NGN', order_id: result.orderNumber });
          navigate(`?order=${result.orderNumber}&step=success`, { replace: true });
          setShowSuccess(true);
        } else {
          navigate(`?order=${result.orderNumber}`, { replace: true });
          setShowPayment(true);
        }
      } catch (err) {
        handleOrderError(err);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const orderItems = items.map((item) => toOrderItem(item, subscribeOn, plansOn));

      const result = await api.createOrder(
        {
          orderType,
          fullName: fullName.trim(),
          phoneNumber: phoneNumber.trim(),
          deliveryMethod: deliveryMethod!,
          paymentOption: deliveryMethod === 'address' ? (paymentOption ?? undefined) : undefined,
          pickupStationId: deliveryMethod === 'pickup' ? pickupStation?.id ?? null : null,
          deliveryAddress: deliveryMethod === 'address' ? address : null,
          ...(deliveryMethod === 'address' ? delivery.orderFields : null),
          bundleId: orderType === 'bundle' ? (bundleId ?? null) : null,
          giftSizeId: orderType === 'custom_gift' ? (giftSizeId ?? null) : null,
          items: orderItems,
        },
        session.access_token,
      );

      setOrderNumber(result.orderNumber);
      setServerTotalAmount(result.totalAmount);
      setDeliverySummary(describeOrderDelivery(result));
      clearCart();
      clearCustomGiftDraft();

      if (paymentOption === 'pay-on-delivery') {
        metaPixel.purchase({ value: result.totalAmount / 100, currency: 'NGN', order_id: result.orderNumber });
        navigate(`?order=${result.orderNumber}&step=success`, { replace: true });
        setShowSuccess(true);
      } else {
        navigate(`?order=${result.orderNumber}`, { replace: true });
        setShowPayment(true);
      }
    } catch (err) {
      handleOrderError(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePaymentConfirmed = () => {
    navigate(`?order=${orderNumber}&step=success`, { replace: true });
    setShowPayment(false);
    setAwaitingConfirmation(true);
    setShowSuccess(true);
  };

  // CheckoutPaymentView has already told the server (markPaymentMade) by the time this runs.
  const handleGiftCardFullCoverage = () => {
    setPaidWithGiftCard(true);
    setShowPayment(false);
    setShowSuccess(true);
  };

  const spinner = (title: string, subtitle?: string) => (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="text-center">
        <Loader2 className="w-12 h-12 animate-spin text-primary mx-auto mb-4" />
        <p className="text-lg font-medium text-foreground">{title}</p>
        {subtitle && <p className="text-sm text-muted-foreground mt-2">{subtitle}</p>}
      </div>
    </div>
  );

  if (loading || isLoadingOrder) return spinner("Loading your order…", "Please wait a moment");
  if (isSubmitting) return spinner("Placing your order…", "Please wait a moment");

  // Mobile payment overlay
  if (showPayment && orderNumber) {
    return (
      <CheckoutPaymentView
        orderId={orderNumber}
        totalAmount={serverTotalAmount ?? grandTotal}
        token={session?.access_token ?? ''}
        walletBalance={walletBalance ?? 0}
        onPaymentConfirmed={handlePaymentConfirmed}
        onGiftCardFullCoverage={handleGiftCardFullCoverage}
        onBack={() => setShowPayment(false)}
      />
    );
  }

  // Mobile success overlay
  // Bank transfer: the 30-second window and its two outcomes (§1b/§1c).
  if (showSuccess && orderNumber && awaitingConfirmation) {
    if (pollState === "waiting") {
      return <PaymentCheckingView />;
    }

    const copy = resolveOutcomeCopy({
      // Regular checkout is authenticated; there is no guest path here.
      authState: "user",
      deliveryMethod: "link", // unused for a regular order
      confirmed: pollState === "confirmed",
      orderKind: "other",
      buyerEmail: orderStatus?.buyerEmail ?? session?.user?.email,
    });

    const handleAction = (action: CtaAction) => {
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
        giftCards={[]}
        onAction={handleAction}
        subscribeDesign={subscribeOn && orderType === 'shop' ? { orderId: orderNumber, deliverySummary } : undefined}
        afterContent={orderType === 'shop' && orderNumber && !plansOn ? <SubscribeOffer orderNumber={orderNumber} embedded={subscribeOn} /> : null}
        planOffer={planOffer}
      />
    );
  }

  // Already settled — pay-on-delivery, or fully covered by a gift card.
  if (showSuccess && orderNumber) {
    return (
      <CheckoutSuccessView
        orderId={orderNumber}
        paidWithGiftCard={paidWithGiftCard}
        paymentOption={paymentOption ?? undefined}
        deliverySummary={deliverySummary}
        subscribeDesign={subscribeOn && orderType === 'shop'}
        afterContent={orderType === 'shop' && !plansOn ? <SubscribeOffer orderNumber={orderNumber} embedded={subscribeOn} /> : null}
        planOffer={planOffer}
      />
    );
  }

  // Desktop gift bundle — loading guard while bundle data fetches
  if (!isMobile && isGiftBundle && !giftBundle) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center">
        <div className="animate-pulse text-muted-foreground text-sm">Loading...</div>
      </div>
    );
  }

  // Desktop gift bundle checkout
  if (!isMobile && isGiftBundle && giftBundle) {
    return (
      <DesktopCheckoutView
        productsTotal={giftBundleProductsTotal}
        orderSummary={
          <BundleOrderSummary pkg={giftBundle.pkg} selectedPackaging={giftPackaging} />
        }
        onProceed={async (params) =>
          api.createGiftBundleOrder(
            {
              bundleId: giftBundleId!,
              packagingOptionId: giftPackagingId ?? undefined,
              fullName: params.fullName,
              phoneNumber: params.phoneNumber || undefined,
              deliveryMethod: params.deliveryMethod,
              paymentOption: params.deliveryMethod === 'address' ? (params.paymentOption ?? undefined) : undefined,
              pickupStationId: params.pickupStationId,
              deliveryAddress: params.deliveryAddress,
              ...params.deliveryFields,
            },
            session!.access_token,
          )
        }
        successMessage="We're verifying your payment. You'll receive a confirmation via email once it's confirmed, and we'll get your order on the way."
        returnToPath="/gifting/bundles"
      />
    );
  }

  // Desktop shop checkout
  if (!isMobile) {
    return (
      <Layout>
        <DesktopCheckoutView
          productsTotal={totalAmount}
          orderSummary={<ShopOrderSummary items={items} />}
          onProceed={async (params) => {
            const orderItems = items.map((item) => toOrderItem(item, subscribeOn, plansOn));
            return api.createOrder(
              {
                orderType,
                fullName: params.fullName,
                phoneNumber: params.phoneNumber,
                deliveryMethod: params.deliveryMethod,
                paymentOption: params.deliveryMethod === 'address' ? (params.paymentOption ?? undefined) : undefined,
                pickupStationId: params.deliveryMethod === 'pickup' ? params.pickupStationId : null,
                deliveryAddress: params.deliveryMethod === 'address' ? params.deliveryAddress : null,
                ...params.deliveryFields,
                bundleId: orderType === 'bundle' ? (bundleId ?? null) : null,
                giftSizeId: orderType === 'custom_gift' ? (giftSizeId ?? null) : null,
                items: orderItems,
              },
              session!.access_token,
            );
          }}
          onOrderCreated={() => { setTimeout(() => { clearCart(); clearCustomGiftDraft(); }, 0); }}
          successMessage="We're verifying your payment. You'll receive a confirmation via WhatsApp once it's confirmed, and we'll get your order on the way."
          returnToPath="/catalogue"
          offerSubscription={orderType === 'shop'}
          enableResumeFlow
          // Every line marked unavailable leaves a zero total: that is not an empty cart.
          enableEmptyCartRedirect={!leavingToCart && !refusalShown}
          banners={checkoutBanners}
          placeNote={unavailableNote}
          onOrderError={handleUnavailable}
          onBeforeProceed={reopenRefusal}
          notice={unavailableNotice}
          proceedRef={proceedRef}
          proceedDisabled={nothingToOrder}
        />
      </Layout>
    );
  }

  // Mobile layout
  return (
    <Layout showNav={false}>
      <div className="min-h-screen flex flex-col">
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-4 border-b shrink-0">
          <button type="button" onClick={() => navigate(-1)}>
            <ArrowLeft className="w-5 h-5 text-foreground" />
          </button>
          <h1 className="font-semibold text-lg">Checkout</h1>
        </div>

        {/* Content */}
        <div className="flex-1 px-4 py-4 space-y-6">
          {user && checkoutBanners(grandTotal)}
          {!user ? (
            <div className="animate-fade-in">
              <SignInForm />
            </div>
          ) : (
            <>
              <div className="animate-fade-in-up">
                <CheckoutDeliverySection
                  selectedMethod={deliveryMethod}
                  onSelectMethod={setDeliveryMethod}
                  onChangeMethod={handleMethodChange}
                />

                {deliveryMethod === 'pickup' && (
                  <div className="mt-6 animate-fade-in">
                    <CheckoutPickupSection
                      selectedStation={pickupStation}
                      onSelectStation={setPickupStation}
                      onChangeStation={() => setPickupStation(null)}
                    />
                  </div>
                )}

                {deliveryMethod === 'address' && (
                  <div className="mt-6 animate-fade-in">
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

                {deliveryMethod === 'address' && address && (
                  <div className="mt-6 animate-fade-in">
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

                {hasDeliveryDetails && deliveryMethod === 'address' && (
                  <div className="mt-6 animate-fade-in-up">
                    <CheckoutPaymentOptionSection
                      selectedOption={paymentOption}
                      onSelectOption={setPaymentOption}
                      onChangeOption={() => setPaymentOption(null)}
                    />
                  </div>
                )}

                {showContactForm && (
                  <div ref={contactRef} className="mt-6 animate-fade-in-up">
                    <ContactForm
                      fullName={fullName}
                      phoneNumber={phoneNumber}
                      onFullNameChange={setFullName}
                      onPhoneChange={setPhoneNumber}
                    />
                  </div>
                )}
              </div>

              {refusalShown && (
                <div>
                  <h3 className="mb-3 text-base font-medium text-muted-foreground">Your items</h3>
                  <ShopOrderSummary items={items} />
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer with CTA */}
        {hasDeliveryDetails && (
          <div className="p-4 border-t shrink-0 animate-fade-in space-y-3">
            <div className="bg-primary/5 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Products</span>
                <span className="font-medium">{formatPrice(productsTotal)}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Delivery</span>
                <span className="font-medium">
                  {deliveryFee === 0 ? 'FREE' : formatPrice(deliveryFee)}
                </span>
              </div>
              <div className="border-t border-border/50 pt-2 flex items-center justify-between">
                <span className="font-semibold">Total</span>
                <span className="text-xl font-bold">{formatPrice(grandTotal)}</span>
              </div>
            </div>

            {unavailableNote}
            {!unavailableNote && submitError && (
              <p className="text-sm text-destructive text-center">{submitError}</p>
            )}
            <Button
              ref={proceedRef}
              variant="shop"
              className="w-full h-12 text-base font-semibold"
              onClick={handleProceedToPayment}
              disabled={!canProceed || isSubmitting || nothingToOrder}
            >
              {isSubmitting ? 'Placing Order...' : (paymentOption === 'pay-on-delivery' ? 'Place Order' : 'Proceed to Payment')}
            </Button>
          </div>
        )}
      </div>
      {unavailableNotice}
    </Layout>
  );
};

export default Checkout;

// ─── Order summary sub-components ───────────────────────────────────────────

function ShopOrderSummary({ items }: { items: CartItem[] }) {
  const { unavailableIds } = useCart();
  const sortedRenewals = futurePayments(items, usePlansEnabled());

  return (
    <>
      <div className="space-y-3">
        {items.map((item) => {
          const displayPrice =
            item.isAutoRenew && item.subscriptionPrice
              ? item.subscriptionPrice
              : item.unitPrice;
          const lineTotal = displayPrice * item.quantity;
          // The api refused the order because of this line (NH-17, 1.11): it stays listed, marked.
          const gone = unavailableIds.has(item.variantId);
          return (
            <div key={`${item.productId}-${item.typeId}`} className="flex items-center gap-3">
              {gone ? (
                <LineThumb image={item.image} alt={item.productName} faded size="sm" />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-secondary/50 overflow-hidden shrink-0">
                  {item.image && (
                    <img src={item.image} alt={item.productName} className="w-full h-full object-cover" />
                  )}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className={cn("text-xs font-medium truncate", gone ? "text-shop-muted" : "text-foreground")}>{item.productName}</p>
                <p className="text-[11px] text-muted-foreground">
                  {item.typeName}
                  {item.sizeName ? ` · ${item.sizeName}` : ""} · Qty {item.quantity}
                  {item.isAutoRenew && <span className="ml-1 text-primary">Subscribe</span>}
                </p>
                {gone && (
                  <span className="mt-0.5 inline-flex rounded-full bg-destructive/10 px-2 py-px text-[10px] font-semibold text-red-700">
                    Currently unavailable
                  </span>
                )}
              </div>
              <p className={cn("text-xs font-semibold shrink-0", gone ? "text-shop-muted line-through" : "text-foreground")}>
                {formatPrice(lineTotal)}
              </p>
            </div>
          );
        })}
      </div>

      <div className="border-t border-border pt-4 flex justify-between text-sm">
        <span className="text-muted-foreground">Subtotal</span>
        <span className="font-medium">
          {formatPrice(items.reduce((s, i) => {
            if (unavailableIds.has(i.variantId)) return s;
            const p = i.isAutoRenew && i.subscriptionPrice ? i.subscriptionPrice : i.unitPrice;
            return s + p * i.quantity;
          }, 0))}
        </span>
      </div>

      {sortedRenewals.length > 0 && (
        <div className="bg-card rounded-2xl border border-foreground/[0.06] p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-2">
            <RefreshCw className="w-4 h-4 text-primary" />
            <h3 className="text-xs font-semibold text-foreground">Future subscription payments</h3>
          </div>
          <div className="space-y-1.5">
            {sortedRenewals.map(({ key, label, amount }) => (
              <div key={key} className="flex justify-between text-sm">
                <span className="text-muted-foreground">{label}</span>
                <span className="font-medium">{formatPrice(amount)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function BundleOrderSummary({
  pkg,
  selectedPackaging,
}: {
  pkg: GiftPackage;
  selectedPackaging: PackagingOption | null;
}) {
  return (
    <>
      <div className="flex items-center gap-3">
        <div className="w-14 h-14 rounded-2xl bg-secondary/50 overflow-hidden shrink-0">
          <img src={pkg.heroImage} alt={pkg.name} className="w-full h-full object-cover" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-foreground truncate">{pkg.name}</p>
          <p className="text-xs text-muted-foreground">{pkg.items.length} items included</p>
        </div>
      </div>

      <div className="space-y-2 text-sm border-t border-border pt-3">
        <div className="flex justify-between gap-2 text-muted-foreground">
          <span>Bundle</span>
          <span className="font-medium text-foreground">{formatGiftPrice(pkg.price)}</span>
        </div>
        {selectedPackaging && (
          <div className="flex justify-between gap-2 text-muted-foreground">
            <span className="flex items-center gap-1">
              <Package className="w-3 h-3" />
              {selectedPackaging.name}
            </span>
            <span className="font-medium text-foreground">+ {formatGiftPrice(selectedPackaging.price)}</span>
          </div>
        )}
      </div>
    </>
  );
}
