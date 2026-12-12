import { createContext, useContext, useState, ReactNode, useCallback, useMemo, useEffect } from "react";
import { addDays } from "date-fns";
import type { RenewalFrequency } from "@/lib/subscriptionBoxes";
import { legacyWeeks } from "@/lib/renewalFrequency";
import { usePlansStatus } from "@/hooks/useSubscribeEnabled";
import { stripSubscribeFields } from "@/lib/cartPlans";

export interface CartItem {
  variantId: string; // Variant ID from API
  productId: string;
  productName: string;
  brand: string;
  slug: string;
  // Legacy fields for backwards compatibility
  typeId: string;
  typeName: string;
  sizeId?: string;
  sizeName?: string;
  // New API fields
  attributes?: Array<{ attributeName: string; value: string; displayValue: string }>;
  quantity: number;
  unitPrice: number;
  image?: string;
  // Subscription fields
  isAutoRenew?: boolean;
  frequencyWeeks?: number; // 2-8 weeks
  subscriptionPrice?: number; // Custom subscription price from variant (in kobo)
  recommendedFrequencyWeeks?: number; // Recommended frequency from variant
  subscriptionId?: string; // ID of subscription being reordered (for preventing duplicates)
  // The new Subscribe experience. Only the new product-page card sets these; everything else leaves them out,
  // and while the experience is off they are never sent. `isAutoRenew` and `frequencyWeeks` above are always
  // kept in step with them (monthly counts as 4 weeks), so the old reminders still make sense.
  /** How often it renews. `null` is a one-time choice made on the new card (it replaces an earlier subscription choice). */
  renewalFrequency?: RenewalFrequency | null;
  /** Weekly only: the day she wants the first renewal, "YYYY-MM-DD". */
  firstRenewalDate?: string;
}

interface CartContextType {
  items: CartItem[];
  itemCount: number;
  totalAmount: number;
  isCartOpen: boolean;
  subscriptionStartDate: Date;
  openCart: () => void;
  closeCart: () => void;
  addToCart: (item: Omit<CartItem, 'quantity'>, quantity: number) => void;
  updateQuantity: (variantId: string, quantity: number) => void;
  removeFromCart: (variantId: string) => void;
  clearCart: () => void;
  setSubscriptionStartDate: (date: Date) => void;
  setItemAutoRenew: (variantId: string, isAutoRenew: boolean, frequencyWeeks?: number) => void;
  setAllItemsAutoRenew: (isAutoRenew: boolean, frequencyWeeks?: number) => void;
  /** Removes several lines at once (the unavailable ones). */
  removeItems: (variantIds: string[]) => void;
  /** Stores today's prices from the Checkout check on the lines it names. */
  applyCurrentPrices: (prices: Record<string, { unitPrice: number; subscriptionPrice?: number }>) => void;
  /**
   * What the last Checkout check found, kept in memory only (never saved), so the lines stay marked while the
   * shopper is on the cart (1.5). Unavailable lines are left out of totalAmount while they are marked.
   */
  unavailableIds: ReadonlySet<string>;
  /** Unit prices, as charged, before and after the check, for lines whose price changed (1.9). */
  priceChanges: Readonly<Record<string, { was: number; now: number }>>;
  markCheck: (marks: { unavailableIds: string[]; priceChanges: Record<string, { was: number; now: number }> }) => void;
  clearMarks: () => void;
  /**
   * Plans (NH-55 P5, AC 41a): how many lines were on auto-renew when the cart was moved to plans, until the cart has
   * said so once ("Auto-renew is now a plan"). Null when there is nothing to say.
   */
  autoRenewNotice: number | null;
  /** The cart has shown the notice: it is not shown again. */
  seeAutoRenewNotice: () => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

function getItemKey(variantId: string): string {
  return variantId;
}

const CART_STORAGE_KEY = 'nesta_cart_items';
const SUBSCRIPTION_DATE_STORAGE_KEY = 'nesta_subscription_start_date';
/** The one-time "Auto-renew is now a plan" notice: how many lines it is about (NH-55 P5, AC 41a). */
const AUTO_RENEW_NOTICE_STORAGE_KEY = 'nesta_cart_auto_renew_notice';


// Helper to safely parse JSON from localStorage
function loadFromLocalStorage<T>(key: string, defaultValue: T): T {
  try {
    const item = localStorage.getItem(key);
    return item ? JSON.parse(item) : defaultValue;
  } catch (error) {
    console.error(`Error loading ${key} from localStorage:`, error);
    return defaultValue;
  }
}

// Helper to safely save JSON to localStorage
function saveToLocalStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error(`Error saving ${key} to localStorage:`, error);
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  // Initialize state from localStorage
  const [items, setItems] = useState<CartItem[]>(() =>
    loadFromLocalStorage<CartItem[]>(CART_STORAGE_KEY, [])
  );
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [unavailableIds, setUnavailableIds] = useState<ReadonlySet<string>>(() => new Set());
  const [priceChanges, setPriceChanges] = useState<Readonly<Record<string, { was: number; now: number }>>>({});
  const [autoRenewNotice, setAutoRenewNotice] = useState<number | null>(() => loadFromLocalStorage<number | null>(AUTO_RENEW_NOTICE_STORAGE_KEY, null));
  const [subscriptionStartDate, setSubscriptionStartDateState] = useState<Date>(() => {
    const savedDate = loadFromLocalStorage<string | null>(SUBSCRIPTION_DATE_STORAGE_KEY, null);
    return savedDate ? new Date(savedDate) : addDays(new Date(), 1);
  });

  // Sync cart items to localStorage whenever they change
  useEffect(() => {
    saveToLocalStorage(CART_STORAGE_KEY, items);
  }, [items]);

  // Plans on (NH-55 P5, AC 41a): once the cart is loaded for her, lines on auto-renew become normal lines at the
  // normal price, and the cart says so once. With plans off nothing changes.
  const plans = usePlansStatus();
  useEffect(() => {
    if (plans !== 'on') return;
    const stripped = stripSubscribeFields(items);
    if (stripped.items === items) return;
    setItems(stripped.items);
    if (stripped.autoRenewed > 0) {
      setAutoRenewNotice(stripped.autoRenewed);
      saveToLocalStorage(AUTO_RENEW_NOTICE_STORAGE_KEY, stripped.autoRenewed);
    }
  }, [plans, items]);

  const seeAutoRenewNotice = useCallback(() => {
    setAutoRenewNotice(null);
    localStorage.removeItem(AUTO_RENEW_NOTICE_STORAGE_KEY);
  }, []);

  // Sync subscription start date to localStorage whenever it changes
  useEffect(() => {
    saveToLocalStorage(SUBSCRIPTION_DATE_STORAGE_KEY, subscriptionStartDate.toISOString());
  }, [subscriptionStartDate]);

  const openCart = useCallback(() => setIsCartOpen(true), []);
  const closeCart = useCallback(() => setIsCartOpen(false), []);

  const itemCount = useMemo(() => {
    return items.reduce((sum, item) => sum + item.quantity, 0);
  }, [items]);

  const totalAmount = useMemo(() => {
    return items.reduce((sum, item) => {
      if (unavailableIds.has(item.variantId)) return sum;
      // Use subscription price if item is subscribed and has custom subscription price
      const itemPrice = item.isAutoRenew && item.subscriptionPrice
        ? item.subscriptionPrice
        : item.unitPrice;
      return sum + itemPrice * item.quantity;
    }, 0);
  }, [items, unavailableIds]);

  const addToCart = useCallback((item: Omit<CartItem, 'quantity'>, quantity: number) => {
    setItems(prev => {
      const key = getItemKey(item.variantId);
      const existingIndex = prev.findIndex(i => getItemKey(i.variantId) === key);

      if (existingIndex >= 0) {
        const updated = [...prev];
        const current = updated[existingIndex];
        updated[existingIndex] = {
          ...current,
          quantity: current.quantity + quantity,
          // The last choice she made on the new card wins. An add that never touched the card (undefined) leaves
          // the line as it was, exactly as before.
          ...(item.renewalFrequency !== undefined
            ? {
                isAutoRenew: item.renewalFrequency !== null,
                frequencyWeeks: item.renewalFrequency ? legacyWeeks(item.renewalFrequency) : undefined,
                renewalFrequency: item.renewalFrequency,
                firstRenewalDate: item.renewalFrequency ? item.firstRenewalDate : undefined,
                subscriptionPrice: item.subscriptionPrice,
                recommendedFrequencyWeeks: item.recommendedFrequencyWeeks,
              }
            : {}),
        };
        return updated;
      }

      return [...prev, { ...item, quantity }];
    });
  }, []);

  const updateQuantity = useCallback((variantId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(variantId);
      return;
    }

    setItems(prev =>
      prev.map(item =>
        getItemKey(item.variantId) === getItemKey(variantId)
          ? { ...item, quantity }
          : item
      )
    );
  }, []);

  /** Forgets what the last check said about these lines. */
  const unmark = useCallback((variantIds: string[]) => {
    setUnavailableIds(prev => {
      if (!variantIds.some(id => prev.has(id))) return prev;
      const next = new Set(prev);
      variantIds.forEach(id => next.delete(id));
      return next;
    });
    setPriceChanges(prev => {
      if (!variantIds.some(id => id in prev)) return prev;
      const next = { ...prev };
      variantIds.forEach(id => delete next[id]);
      return next;
    });
  }, []);

  const removeFromCart = useCallback((variantId: string) => {
    setItems(prev =>
      prev.filter(item => getItemKey(item.variantId) !== getItemKey(variantId))
    );
    unmark([variantId]);
  }, [unmark]);

  const removeItems = useCallback((variantIds: string[]) => {
    const keys = new Set(variantIds.map(getItemKey));
    setItems(prev => prev.filter(item => !keys.has(getItemKey(item.variantId))));
    unmark(variantIds);
  }, [unmark]);

  const applyCurrentPrices = useCallback((prices: Record<string, { unitPrice: number; subscriptionPrice?: number }>) => {
    setItems(prev =>
      prev.map(item => {
        const current = prices[item.variantId];
        if (!current) return item;
        if (item.unitPrice === current.unitPrice && item.subscriptionPrice === current.subscriptionPrice) return item;
        return { ...item, unitPrice: current.unitPrice, subscriptionPrice: current.subscriptionPrice };
      })
    );
  }, []);

  const markCheck = useCallback((marks: { unavailableIds: string[]; priceChanges: Record<string, { was: number; now: number }> }) => {
    setUnavailableIds(new Set(marks.unavailableIds));
    setPriceChanges(marks.priceChanges);
  }, []);

  const clearMarks = useCallback(() => {
    setUnavailableIds(new Set());
    setPriceChanges({});
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    localStorage.removeItem(CART_STORAGE_KEY);
    clearMarks();
  }, [clearMarks]);

  const setSubscriptionStartDate = useCallback((date: Date) => {
    setSubscriptionStartDateState(date);
  }, []);

  const setItemAutoRenew = useCallback((
    variantId: string,
    isAutoRenew: boolean,
    frequencyWeeks?: number
  ) => {
    setItems(prev =>
      prev.map(item =>
        getItemKey(item.variantId) === getItemKey(variantId)
          ? {
              ...item,
              isAutoRenew,
              frequencyWeeks: isAutoRenew ? (frequencyWeeks ?? 4) : undefined,
              renewalFrequency: undefined,
              firstRenewalDate: undefined,
            }
          : item
      )
    );
  }, []);

  const setAllItemsAutoRenew = useCallback((isAutoRenew: boolean, frequencyWeeks?: number) => {
    setItems(prev =>
      prev.map(item => ({
        ...item,
        isAutoRenew,
        frequencyWeeks: isAutoRenew ? (frequencyWeeks ?? 4) : undefined,
        renewalFrequency: undefined,
        firstRenewalDate: undefined,
      }))
    );
  }, []);

  const value = useMemo(() => ({
    items,
    itemCount,
    totalAmount,
    isCartOpen,
    subscriptionStartDate,
    openCart,
    closeCart,
    addToCart,
    updateQuantity,
    removeFromCart,
    clearCart,
    setSubscriptionStartDate,
    setItemAutoRenew,
    setAllItemsAutoRenew,
    removeItems,
    applyCurrentPrices,
    unavailableIds,
    priceChanges,
    markCheck,
    clearMarks,
    autoRenewNotice,
    seeAutoRenewNotice,
  }), [items, itemCount, totalAmount, isCartOpen, subscriptionStartDate, openCart, closeCart, addToCart, updateQuantity, removeFromCart, clearCart, setSubscriptionStartDate, setItemAutoRenew, setAllItemsAutoRenew, removeItems, applyCurrentPrices, unavailableIds, priceChanges, markCheck, clearMarks, autoRenewNotice, seeAutoRenewNotice]);

  return (
    <CartContext.Provider value={value}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (context === undefined) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
}
