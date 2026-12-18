import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { haptic } from '@/src/lib/haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from './AuthContext';
import { customerService } from '@/src/services/customers';
import { Database } from '../types/database';
import { DeliveryPayer, deliveryColumns } from '../utils/deliveryPayer';

type Customer = Database['public']['Tables']['customers']['Row'];
type Product = Database['public']['Tables']['products']['Row'];

export interface InstantCheckoutItem {
  product_id: string;
  product_name: string;
  product_image?: string;
  quantity: number;
  unit_price: number;
  cost_per_unit: number;
  original_subtotal: number;
  item_discount_type?: 'percentage' | 'fixed';
  item_discount_value?: number;
  item_discount_amount?: number;
  item_discount_scope?: 'per_unit' | 'total';
  subtotal: number;
  available_stock: number;
  currency_id?: string | null;
  unit_id?: string | null;
  unit_label?: string;
  conversion_factor?: number;
}

export interface InstantCheckoutSession {
  items: InstantCheckoutItem[];
  customer_id?: string;
  customer_name?: string;
  customer_phone?: string;
  payment_method?: 'cash' | 'card' | 'transfer' | 'other';
  /** PAID or COD. No default: the seller must choose for every sale. */
  payment_status?: 'paid' | 'cod';
  sale_date: Date;
  cart_discount_type?: 'percentage' | 'fixed';
  cart_discount_value?: number;
  /** courier fee the SHOP pays (free delivery); deducted from the sale */
  delivery_cost?: number;
  /** delivery fee the CUSTOMER pays; receipt only, never deducted. One of the two is 0. */
  delivery_charge?: number;
  notes?: string;
}

export interface InstantCheckoutSummary {
  itemsOriginalTotal: number;
  itemsTotalDiscount: number;
  itemsSubtotalAfterDiscount: number;
  cartDiscountAmount: number;
  deliveryCost: number;
  /** fee charged to the customer on top of finalTotal */
  deliveryCharge: number;
  finalTotal: number;
}

interface InstantCheckoutContextType {
  session: InstantCheckoutSession | null;
  isModalOpen: boolean;
  guestCustomer: Customer | null;
  loading: boolean;
  addProduct: (product: Product, quantity?: number, unitOverride?: { unit_id?: string | null; unit_label?: string; price?: number; conversion_factor?: number }) => void;
  /** unitId narrows to one line when the same product is in the sale in two units */
  removeProduct: (productId: string, unitId?: string | null) => void;
  updateQuantity: (productId: string, quantity: number, unitId?: string | null) => void;
  applyItemDiscount: (productId: string, discountType: 'percentage' | 'fixed', discountValue: number) => void;
  removeItemDiscount: (productId: string) => void;
  setCustomer: (customerId: string | undefined, customerName?: string, customerPhone?: string) => void;
  setPaymentMethod: (method: 'cash' | 'card' | 'transfer' | 'other') => void;
  setPaymentStatus: (status: 'paid' | 'cod') => void;
  setSaleDate: (date: Date) => void;
  applyCartDiscount: (discountType: 'percentage' | 'fixed', discountValue: number) => void;
  removeCartDiscount: () => void;
  setDeliveryCost: (cost: number) => void;
  /** Who pays the courier and how much; writes both delivery amounts together */
  setDelivery: (payer: DeliveryPayer, amount: number) => void;
  setNotes: (notes: string) => void;
  getSessionSummary: () => InstantCheckoutSummary;
  clearSession: () => void;
  openModal: () => void;
  closeModal: () => void;
  getItemCount: () => number;
}

const InstantCheckoutContext = createContext<InstantCheckoutContextType | undefined>(undefined);

const AUTO_SAVE_TIMEOUT = 3 * 60 * 1000;
const LAST_PAYMENT_STATUS_KEY = 'instant_checkout:last_payment_status';

export function InstantCheckoutProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<InstantCheckoutSession | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  // PAID or COD: a new sale starts with the last choice (PAID the first time), so the usual
  // sale needs no extra tap; the selector still shows it and COD is one tap away.
  const lastPaymentStatusRef = useRef<'paid' | 'cod'>('paid');
  useEffect(() => {
    AsyncStorage.getItem(LAST_PAYMENT_STATUS_KEY)
      .then((v) => { if (v === 'paid' || v === 'cod') lastPaymentStatusRef.current = v; })
      .catch(() => {});
  }, []);
  const [guestCustomer, setGuestCustomer] = useState<Customer | null>(null);
  const [loading, setLoading] = useState(false);
  const { currentBusiness } = useAuth();
  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const persistTimerRef = useRef<NodeJS.Timeout | null>(null);

  const getStorageKey = (businessId: string) => `instant_checkout_session_${businessId}`;

  const persistSession = useCallback((sessionData: InstantCheckoutSession | null, businessId?: string) => {
    const bid = businessId || currentBusiness?.id;
    if (!bid) return;

    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    persistTimerRef.current = setTimeout(async () => {
      try {
        if (sessionData && sessionData.items.length > 0) {
          const toStore = {
            ...sessionData,
            sale_date: sessionData.sale_date.toISOString(),
          };
          await AsyncStorage.setItem(getStorageKey(bid), JSON.stringify(toStore));
        } else {
          await AsyncStorage.removeItem(getStorageKey(bid));
        }
      } catch {}
    }, 500);
  }, [currentBusiness?.id]);

  const restoreSession = async (businessId: string) => {
    try {
      const raw = await AsyncStorage.getItem(getStorageKey(businessId));
      if (raw) {
        const parsed = JSON.parse(raw);
        parsed.sale_date = new Date(parsed.sale_date);
        setSession(parsed);
      }
    } catch {}
  };

  const clearPersistedSession = async () => {
    if (currentBusiness?.id) {
      await AsyncStorage.removeItem(getStorageKey(currentBusiness.id));
    }
  };

  useEffect(() => {
    if (currentBusiness?.id) {
      loadGuestCustomer();
      restoreSession(currentBusiness.id);
    }
  }, [currentBusiness?.id]);

  // Persist session to AsyncStorage on every change
  useEffect(() => {
    persistSession(session);
  }, [session, persistSession]);

  const loadGuestCustomer = async () => {
    if (!currentBusiness?.id) return;

    try {
      const guest = await customerService.getGuestCustomer(currentBusiness.id);
      setGuestCustomer(guest);
    } catch (error) {
      console.error('Failed to load guest customer:', error);
    }
  };

  const resetAutoSaveTimer = useCallback(() => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    if (session && session.items.length > 0 && isModalOpen) {
      autoSaveTimerRef.current = setTimeout(() => {
      }, AUTO_SAVE_TIMEOUT);
    }
  }, [session, isModalOpen]);

  useEffect(() => {
    resetAutoSaveTimer();
    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [resetAutoSaveTimer]);

  const calculateItemDiscount = useCallback((
    quantity: number,
    unitPrice: number,
    subtotal: number,
    discountType?: 'percentage' | 'fixed',
    discountValue?: number,
    discountScope?: 'per_unit' | 'total'
  ): number => {
    if (!discountType || !discountValue) return 0;

    const scope = discountScope || 'total';

    if (discountType === 'percentage') {
      if (scope === 'per_unit') {
        return unitPrice * (discountValue / 100) * quantity;
      } else {
        return subtotal * (discountValue / 100);
      }
    } else {
      if (scope === 'per_unit') {
        return Math.min(discountValue, unitPrice) * quantity;
      } else {
        return Math.min(discountValue, subtotal);
      }
    }
  }, []);

  const calculateCartDiscount = useCallback((
    subtotalAmount: number,
    discountType?: 'percentage' | 'fixed',
    discountValue?: number
  ): number => {
    if (!discountType || !discountValue) return 0;

    if (discountType === 'percentage') {
      return subtotalAmount * (discountValue / 100);
    } else {
      return Math.min(discountValue, subtotalAmount);
    }
  }, []);

  const addProduct = useCallback((product: Product, quantity: number = 1, unitOverride?: { unit_id?: string | null; unit_label?: string; price?: number; conversion_factor?: number }) => {
    // Every add (Sell pill, scan, picker) is felt at once
    haptic.tap();
    const unitPrice = unitOverride?.price ?? product.price;
    const unitId = unitOverride?.unit_id ?? null;
    setSession((prev) => {
      const existingItemIndex = prev?.items.findIndex(item => item.product_id === product.id && (item.unit_id ?? null) === unitId) ?? -1;

      if (existingItemIndex !== -1 && prev) {
        const updatedItems = [...prev.items];
        const existingItem = updatedItems[existingItemIndex];
        const newQuantity = existingItem.quantity + quantity;
        const originalSubtotal = existingItem.unit_price * newQuantity;
        const itemDiscountAmount = calculateItemDiscount(
          newQuantity,
          existingItem.unit_price,
          originalSubtotal,
          existingItem.item_discount_type,
          existingItem.item_discount_value,
          existingItem.item_discount_scope
        );

        updatedItems[existingItemIndex] = {
          ...existingItem,
          quantity: newQuantity,
          original_subtotal: originalSubtotal,
          item_discount_amount: itemDiscountAmount,
          subtotal: originalSubtotal - itemDiscountAmount,
        };

        return { ...prev, items: updatedItems };
      } else {
        const originalSubtotal = unitPrice * quantity;
        const newItem: InstantCheckoutItem = {
          product_id: product.id,
          product_name: product.name,
          product_image: product.image_url || undefined,
          quantity,
          unit_price: unitPrice,
          // Cost of ONE sold unit: a Box of 24 costs 24x the base unit. This value is
          // snapshotted onto the sale line, so it is what COGS and profit are built from.
          cost_per_unit: ((product as any).cost_per_unit || 0) * (unitOverride?.conversion_factor && unitOverride.conversion_factor > 0 ? unitOverride.conversion_factor : 1),
          original_subtotal: originalSubtotal,
          subtotal: originalSubtotal,
          available_stock: product.current_stock || 0,
          currency_id: (product as any).currency_id ?? null,
          unit_id: unitId,
          unit_label: unitOverride?.unit_label,
          conversion_factor: unitOverride?.conversion_factor ?? 1,
        };

        return prev
          ? { ...prev, items: [...prev.items, newItem] }
          : {
              items: [newItem],
              sale_date: new Date(),
              // Most sales are paid by transfer; PAID/COD starts as the last choice
              payment_method: 'transfer' as const,
              payment_status: lastPaymentStatusRef.current,
            };
      }
    });

    resetAutoSaveTimer();
  }, [calculateItemDiscount, resetAutoSaveTimer]);

  const matchesLine = (item: InstantCheckoutItem, productId: string, unitId?: string | null) =>
    item.product_id === productId && (unitId === undefined || (item.unit_id ?? null) === unitId);

  const removeProduct = useCallback((productId: string, unitId?: string | null) => {
    setSession((prev) => {
      if (!prev) return null;
      const updatedItems = prev.items.filter(item => !matchesLine(item, productId, unitId));
      return updatedItems.length > 0 ? { ...prev, items: updatedItems } : null;
    });

    resetAutoSaveTimer();
  }, [resetAutoSaveTimer]);

  const updateQuantity = useCallback((productId: string, quantity: number, unitId?: string | null) => {
    if (quantity <= 0) {
      removeProduct(productId, unitId);
      return;
    }

    setSession((prev) => {
      if (!prev) return null;

      const updatedItems = prev.items.map(item => {
        if (matchesLine(item, productId, unitId)) {
          const originalSubtotal = item.unit_price * quantity;
          const itemDiscountAmount = calculateItemDiscount(
            quantity,
            item.unit_price,
            originalSubtotal,
            item.item_discount_type,
            item.item_discount_value,
            item.item_discount_scope
          );

          return {
            ...item,
            quantity,
            original_subtotal: originalSubtotal,
            item_discount_amount: itemDiscountAmount,
            subtotal: originalSubtotal - itemDiscountAmount,
          };
        }
        return item;
      });

      return { ...prev, items: updatedItems };
    });

    resetAutoSaveTimer();
  }, [calculateItemDiscount, removeProduct, resetAutoSaveTimer]);

  const applyItemDiscount = useCallback((
    productId: string,
    discountType: 'percentage' | 'fixed',
    discountValue: number,
    discountScope: 'per_unit' | 'total' = 'total'
  ) => {
    setSession((prev) => {
      if (!prev) return null;

      const updatedItems = prev.items.map(item => {
        if (item.product_id === productId) {
          const itemDiscountAmount = calculateItemDiscount(
            item.quantity,
            item.unit_price,
            item.original_subtotal,
            discountType,
            discountValue,
            discountScope
          );

          return {
            ...item,
            item_discount_type: discountType,
            item_discount_value: discountValue,
            item_discount_scope: discountScope,
            item_discount_amount: itemDiscountAmount,
            subtotal: item.original_subtotal - itemDiscountAmount,
          };
        }
        return item;
      });

      return { ...prev, items: updatedItems };
    });

    resetAutoSaveTimer();
  }, [calculateItemDiscount, resetAutoSaveTimer]);

  const removeItemDiscount = useCallback((productId: string) => {
    setSession((prev) => {
      if (!prev) return null;

      const updatedItems = prev.items.map(item => {
        if (item.product_id === productId) {
          return {
            ...item,
            item_discount_type: undefined,
            item_discount_value: undefined,
            item_discount_amount: undefined,
            item_discount_scope: undefined,
            subtotal: item.original_subtotal,
          };
        }
        return item;
      });

      return { ...prev, items: updatedItems };
    });

    resetAutoSaveTimer();
  }, [resetAutoSaveTimer]);

  const setCustomer = useCallback((customerId: string | undefined, customerName?: string, customerPhone?: string) => {
    setSession((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        customer_id: customerId,
        customer_name: customerName,
        customer_phone: customerPhone,
      };
    });

    resetAutoSaveTimer();
  }, [resetAutoSaveTimer]);

  const setPaymentMethod = useCallback((method: 'cash' | 'card' | 'transfer' | 'other') => {
    setSession((prev) => {
      if (!prev) return null;
      return { ...prev, payment_method: method };
    });

    resetAutoSaveTimer();
  }, [resetAutoSaveTimer]);

  const setPaymentStatus = useCallback((status: 'paid' | 'cod') => {
    lastPaymentStatusRef.current = status;
    AsyncStorage.setItem(LAST_PAYMENT_STATUS_KEY, status).catch(() => {});
    setSession((prev) => {
      if (!prev) return null;
      return { ...prev, payment_status: status };
    });

    resetAutoSaveTimer();
  }, [resetAutoSaveTimer]);

  const setSaleDate = useCallback((date: Date) => {
    setSession((prev) => {
      if (!prev) return null;
      return { ...prev, sale_date: date };
    });

    resetAutoSaveTimer();
  }, [resetAutoSaveTimer]);

  const applyCartDiscount = useCallback((discountType: 'percentage' | 'fixed', discountValue: number) => {
    setSession((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        cart_discount_type: discountType,
        cart_discount_value: discountValue,
      };
    });

    resetAutoSaveTimer();
  }, [resetAutoSaveTimer]);

  const removeCartDiscount = useCallback(() => {
    setSession((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        cart_discount_type: undefined,
        cart_discount_value: undefined,
      };
    });

    resetAutoSaveTimer();
  }, [resetAutoSaveTimer]);

  const setDeliveryCost = useCallback((cost: number) => {
    setSession((prev) => {
      if (!prev) return null;
      return { ...prev, delivery_cost: cost, delivery_charge: 0 };
    });

    resetAutoSaveTimer();
  }, [resetAutoSaveTimer]);

  const setDelivery = useCallback((payer: DeliveryPayer, amount: number) => {
    setSession((prev) => {
      if (!prev) return null;
      return { ...prev, ...deliveryColumns(payer, amount) };
    });

    resetAutoSaveTimer();
  }, [resetAutoSaveTimer]);

  const setNotes = useCallback((notes: string) => {
    setSession((prev) => {
      if (!prev) return null;
      return { ...prev, notes };
    });

    resetAutoSaveTimer();
  }, [resetAutoSaveTimer]);

  const getSessionSummary = useCallback((): InstantCheckoutSummary => {
    if (!session) {
      return {
        itemsOriginalTotal: 0,
        itemsTotalDiscount: 0,
        itemsSubtotalAfterDiscount: 0,
        cartDiscountAmount: 0,
        deliveryCost: 0,
        deliveryCharge: 0,
        finalTotal: 0,
      };
    }

    const itemsOriginalTotal = session.items.reduce((sum, item) => sum + item.original_subtotal, 0);
    const itemsTotalDiscount = session.items.reduce((sum, item) => sum + (item.item_discount_amount || 0), 0);
    const itemsSubtotalAfterDiscount = itemsOriginalTotal - itemsTotalDiscount;
    const cartDiscountAmount = calculateCartDiscount(
      itemsSubtotalAfterDiscount,
      session.cart_discount_type,
      session.cart_discount_value
    );
    const deliveryCost = session.delivery_cost || 0;
    const finalTotal = itemsSubtotalAfterDiscount - cartDiscountAmount - deliveryCost;

    return {
      itemsOriginalTotal,
      itemsTotalDiscount,
      itemsSubtotalAfterDiscount,
      cartDiscountAmount,
      deliveryCost,
      deliveryCharge: session.delivery_charge || 0,
      finalTotal,
    };
  }, [session, calculateCartDiscount]);

  const clearSession = useCallback(() => {
    setSession(null);
    clearPersistedSession();
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }
  }, []);

  const openModal = useCallback(() => {
    setIsModalOpen(true);
    resetAutoSaveTimer();
  }, [resetAutoSaveTimer]);

  const closeModal = useCallback(() => {
    setIsModalOpen(false);
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }
  }, []);

  const getItemCount = useCallback(() => {
    return session?.items.length || 0;
  }, [session]);

  const value: InstantCheckoutContextType = {
    session,
    isModalOpen,
    guestCustomer,
    loading,
    addProduct,
    removeProduct,
    updateQuantity,
    applyItemDiscount,
    removeItemDiscount,
    setCustomer,
    setPaymentMethod,
    setPaymentStatus,
    setSaleDate,
    applyCartDiscount,
    removeCartDiscount,
    setDeliveryCost,
    setDelivery,
    setNotes,
    getSessionSummary,
    clearSession,
    openModal,
    closeModal,
    getItemCount,
  };

  return (
    <InstantCheckoutContext.Provider value={value}>
      {children}
    </InstantCheckoutContext.Provider>
  );
}

export function useInstantCheckout() {
  const context = useContext(InstantCheckoutContext);
  if (context === undefined) {
    throw new Error('useInstantCheckout must be used within an InstantCheckoutProvider');
  }
  return context;
}
