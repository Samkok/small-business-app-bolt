import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  TextInput
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useTheme } from '@/src/context/ThemeContext';
import { useAuth } from '@/src/context/AuthContext';
import { useCart } from '@/src/context/CartContext';
import { Card } from '@/src/components/ui/Card';
import { Button } from '@/src/components/ui/Button';
import Input from '@/src/components/ui/Input';
import { LoadingSpinner } from '@/src/components/ui/LoadingSpinner';
import { ArrowLeft, ShoppingCart, Plus, Minus, Percent, DollarSign, MapPin, Truck, Trash2, Check, Save, PhoneOff, Calendar, WifiOff, TriangleAlert } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { CartItem } from '@/src/components/sales/CartItem';
import { productService } from '@/src/services/products';
import { formatCurrency } from '@/src/utils/formatCurrency';
import { useCurrency } from '@/src/hooks/useCurrency';
import { SaleMarginCard } from '@/src/components/sales/SaleMarginCard';
import { computeSaleMargin } from '@/src/utils/saleMargin';
import { WebOrderBadge } from '@/src/components/sales/WebOrderBadge';
import { webOrderService } from '@/src/services/webOrders';
import { DeliveryPayerSelector } from '@/src/components/sales/DeliveryPayerSelector';
import { DeliveryFeeInput } from '@/src/components/sales/DeliveryFeeInput';
import { DeliveryPayer, readDelivery, deliveryColumns } from '@/src/utils/deliveryPayer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSubscription } from '@/src/context/SubscriptionContext';
import { useNetwork } from '@/src/context/NetworkContext';
import SingleDatePicker from '@/src/components/ui/SingleDatePicker';
import { UpgradePrompt } from '@/src/components/subscription/UpgradePrompt';
import { PostSaleActionModal } from '@/src/components/sales/PostSaleActionModal';
import { isFirstSale } from '@/src/services/firstSale';
import { haptic } from '@/src/lib/haptics';
import { ReceiptInput } from '@/src/utils/receipt';
import { receiptDraftStore } from '@/src/utils/receiptDraft';
import { PaymentStatusSelector } from '@/src/components/sales/PaymentStatusSelector';
import { PaymentStatus } from '@/src/utils/paymentStatus';
import { PaymentMethodIcon } from '@/src/utils/paymentMethodIcon';

type DiscountKind = 'percentage' | 'fixed';
type DiscountScope = 'per_unit' | 'total';

// Both dialogs live at module level on purpose: a component defined inside the screen gets a
// new identity on every screen re-render, so React remounted it, wiped the typed value and
// dismissed the keyboard as soon as it opened.
function DiscountModal({ item, isDark, onApply, onCancel }: {
  item: { item_discount_type?: DiscountKind | null; item_discount_value?: number | null; item_discount_scope?: DiscountScope | null } | undefined;
  isDark: boolean;
  onApply: (type: DiscountKind, value: number, scope: DiscountScope) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();

  const [discountType, setDiscountType] = useState<DiscountKind>(
    item?.item_discount_type || 'percentage'
  );
  const [discountValue, setDiscountValue] = useState(
    item?.item_discount_value ? item.item_discount_value.toString() : ''
  );
  const [discountScope, setDiscountScope] = useState<DiscountScope>(
    item?.item_discount_scope || 'total'
  );

  const handleApply = () => {
    const value = parseFloat(discountValue);
    if (isNaN(value) || value <= 0) {
      Alert.alert('Error', 'Please enter a valid discount value');
      return;
    }
    if (discountType === 'percentage' && value > 100) {
      Alert.alert('Error', 'Percentage discount cannot exceed 100%');
      return;
    }
    onApply(discountType, value, discountScope);
  };

  return (
    <View style={styles.modalOverlay}>
      <Card style={styles.discountModal}>
        <Text style={[styles.modalTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
          Apply Discount
        </Text>

        <View style={styles.discountTypeButtons}>
          <TouchableOpacity
            style={[
              styles.discountTypeButton,
              {
                backgroundColor: discountType === 'percentage' ? '#2563eb' : (isDark ? '#374151' : '#f3f4f6'),
                borderColor: discountType === 'percentage' ? '#2563eb' : (isDark ? '#4b5563' : '#d1d5db'),
              }
            ]}
            onPress={() => setDiscountType('percentage')}
          >
            <Percent size={16} color={discountType === 'percentage' ? '#ffffff' : (isDark ? '#f9fafb' : '#374151')} />
            <Text style={[
              styles.discountTypeText,
              { color: discountType === 'percentage' ? '#ffffff' : (isDark ? '#f9fafb' : '#374151') }
            ]}>
              Percentage
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.discountTypeButton,
              {
                backgroundColor: discountType === 'fixed' ? '#2563eb' : (isDark ? '#374151' : '#f3f4f6'),
                borderColor: discountType === 'fixed' ? '#2563eb' : (isDark ? '#4b5563' : '#d1d5db'),
              }
            ]}
            onPress={() => setDiscountType('fixed')}
          >
            <DollarSign size={16} color={discountType === 'fixed' ? '#ffffff' : (isDark ? '#f9fafb' : '#374151')} />
            <Text style={[
              styles.discountTypeText,
              { color: discountType === 'fixed' ? '#ffffff' : (isDark ? '#f9fafb' : '#374151') }
            ]}>
              Fixed Amount
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.discountScopeSection}>
          <Text style={[styles.discountScopeLabel, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
            {t('sales.discountScope')}
          </Text>
          <View style={styles.discountScopeButtons}>
            <TouchableOpacity
              style={[styles.discountScopeButton, {
                backgroundColor: discountScope === 'per_unit' ? '#10b981' : (isDark ? '#374151' : '#f3f4f6'),
                borderColor: discountScope === 'per_unit' ? '#10b981' : (isDark ? '#4b5563' : '#d1d5db'),
              }]}
              onPress={() => setDiscountScope('per_unit')}
            >
              {discountScope === 'per_unit' && (
                <Check size={14} color="#ffffff" style={{ marginRight: 4 }} />
              )}
              <Text style={[styles.discountScopeButtonText, { color: discountScope === 'per_unit' ? '#ffffff' : (isDark ? '#f9fafb' : '#111827') }]}>
                {t('sales.perUnit')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.discountScopeButton, {
                backgroundColor: discountScope === 'total' ? '#10b981' : (isDark ? '#374151' : '#f3f4f6'),
                borderColor: discountScope === 'total' ? '#10b981' : (isDark ? '#4b5563' : '#d1d5db'),
              }]}
              onPress={() => setDiscountScope('total')}
            >
              {discountScope === 'total' && (
                <Check size={14} color="#ffffff" style={{ marginRight: 4 }} />
              )}
              <Text style={[styles.discountScopeButtonText, { color: discountScope === 'total' ? '#ffffff' : (isDark ? '#f9fafb' : '#111827') }]}>
                {t('sales.toTotal')}
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={[styles.discountScopeDescription, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
            {discountScope === 'per_unit' ? t('sales.perUnitDescription') : t('sales.toTotalDescription')}
          </Text>
        </View>

        <Input
          label={`Discount ${discountType === 'percentage' ? 'Percentage' : 'Amount'}`}
          value={discountValue}
          onChangeText={setDiscountValue}
          placeholder={discountType === 'percentage' ? '10' : '5.00'}
          keyboardType="decimal-pad"
        />

        <View style={styles.modalActions}>
          <Button
            title="Cancel"
            variant="outline"
            onPress={onCancel}
            style={styles.modalButton}
          />
          <Button
            title="Apply"
            onPress={handleApply}
            style={styles.modalButton}
          />
        </View>
      </Card>
    </View>
  );
}

function CartDiscountModal({ initialType, initialValue, isDark, onApply, onCancel }: {
  initialType?: DiscountKind | null;
  initialValue?: number | null;
  isDark: boolean;
  onApply: (type: DiscountKind, value: number) => void;
  onCancel: () => void;
}) {
  const [discountType, setDiscountType] = useState<DiscountKind>(initialType || 'percentage');
  const [discountValue, setDiscountValue] = useState(initialValue ? initialValue.toString() : '');

  const handleApply = () => {
    const value = parseFloat(discountValue);
    if (isNaN(value) || value <= 0) {
      Alert.alert('Error', 'Please enter a valid discount value');
      return;
    }
    if (discountType === 'percentage' && value > 100) {
      Alert.alert('Error', 'Percentage discount cannot exceed 100%');
      return;
    }
    onApply(discountType, value);
  };

  return (
    <View style={styles.modalOverlay}>
      <Card style={styles.discountModal}>
        <Text style={[styles.modalTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
          Cart Discount
        </Text>
        
        <View style={styles.discountTypeButtons}>
          <TouchableOpacity
            style={[
              styles.discountTypeButton,
              {
                backgroundColor: discountType === 'percentage' ? '#2563eb' : (isDark ? '#374151' : '#f3f4f6'),
                borderColor: discountType === 'percentage' ? '#2563eb' : (isDark ? '#4b5563' : '#d1d5db'),
              }
            ]}
            onPress={() => setDiscountType('percentage')}
          >
            <Percent size={16} color={discountType === 'percentage' ? '#ffffff' : (isDark ? '#f9fafb' : '#374151')} />
            <Text style={[
              styles.discountTypeText,
              { color: discountType === 'percentage' ? '#ffffff' : (isDark ? '#f9fafb' : '#374151') }
            ]}>
              Percentage
            </Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[
              styles.discountTypeButton,
              {
                backgroundColor: discountType === 'fixed' ? '#2563eb' : (isDark ? '#374151' : '#f3f4f6'),
                borderColor: discountType === 'fixed' ? '#2563eb' : (isDark ? '#4b5563' : '#d1d5db'),
              }
            ]}
            onPress={() => setDiscountType('fixed')}
          >
            <DollarSign size={16} color={discountType === 'fixed' ? '#ffffff' : (isDark ? '#f9fafb' : '#374151')} />
            <Text style={[
              styles.discountTypeText,
              { color: discountType === 'fixed' ? '#ffffff' : (isDark ? '#f9fafb' : '#374151') }
            ]}>
              Fixed Amount
            </Text>
          </TouchableOpacity>
        </View>
        
        <Input
          label={`Discount ${discountType === 'percentage' ? 'Percentage' : 'Amount'}`}
          value={discountValue}
          onChangeText={setDiscountValue}
          placeholder={discountType === 'percentage' ? '10' : '5.00'}
          keyboardType="decimal-pad"
        />
        
        <View style={styles.modalActions}>
          <Button
            title="Cancel"
            variant="outline"
            onPress={onCancel}
            style={styles.modalButton}
          />
          <Button
            title="Apply"
            onPress={handleApply}
            style={styles.modalButton}
          />
        </View>
      </Card>
    </View>
  );
}

export default function CartScreen() {
  const { t } = useTranslation();
  const [showDiscountModal, setShowDiscountModal] = useState<string | null>(null);
  const [showCartDiscountModal, setShowCartDiscountModal] = useState(false);
  // The delivery amount typed in, and who pays it (see src/utils/deliveryPayer.ts)
  const [deliveryCost, setDeliveryCost] = useState('');
  const [deliveryPayer, setDeliveryPayer] = useState<DeliveryPayer>('shop');
  // Currency the fee is TYPED in. The order itself is computed and recorded in the business's
  // default currency, so a fee typed in another currency is converted before it is used or saved.
  const [deliveryCurrencyId, setDeliveryCurrencyId] = useState<string | null>(null);
  const deliveryCurrencyTouched = useRef(false);
  const [notes, setNotes] = useState('');
  const [updating, setUpdating] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [productStockMap, setProductStockMap] = useState<Map<string, number>>(new Map());
  const [productCurrencyMap, setProductCurrencyMap] = useState<Map<string, string | null>>(new Map());
  const [loadingStock, setLoadingStock] = useState(false);

  // Track initial state and local changes
  const [initialState, setInitialState] = useState<{
    items: Map<string, number>;
    deliveryCost: string;
    deliveryPayer: DeliveryPayer;
    deliveryCurrencyId: string | null;
    notes: string;
    cartDiscount: { type?: 'percentage' | 'fixed'; value?: number };
    itemDiscounts: Map<string, { type: 'percentage' | 'fixed'; value: number }>;
  }>({
    items: new Map(),
    deliveryCost: '',
    deliveryPayer: 'shop',
    deliveryCurrencyId: null,
    notes: '',
    cartDiscount: {},
    itemDiscounts: new Map()
  });

  const [localItemQuantities, setLocalItemQuantities] = useState<Map<string, number>>(new Map());
  const [localItemDiscounts, setLocalItemDiscounts] = useState<Map<string, { type: 'percentage' | 'fixed'; value: number }>>(new Map());
  const [displayCurrencyId, setDisplayCurrencyId] = useState<string | undefined>(undefined);

  const router = useRouter();
  const { cartId } = useLocalSearchParams();
  const { isDark } = useTheme();
  const { currentBusiness, user } = useAuth();
  const { formatPrice, getSymbol, currencies, defaultCurrency, convertBetween } = useCurrency(currentBusiness?.id);

  const displayAmount = (amount: number) => {
    if (!displayCurrencyId || displayCurrencyId === defaultCurrency?.id) {
      return formatPrice(amount);
    }
    const converted = convertBetween(amount, defaultCurrency?.id, displayCurrencyId);
    return formatPrice(converted, displayCurrencyId);
  };
  const {
    getCart,
    updateCart,
    updateCartItem,
    removeCartItem,
    applyItemDiscount,
    removeItemDiscount,
    getCartSummary,
    refreshCarts,
    completeSale,
    loading: cartsLoading
  } = useCart();
  const { salesCountData, showPaywall, businessDisableReason, isSubscribed, reverifyPlan, refreshSalesCount } = useSubscription();
  const { isConnected } = useNetwork();

  // Get cart
  const cart = getCart(cartId as string);

  // ---- Checkout, on the same screen as the cart ------------------------------------------
  const scrollRef = useRef<ScrollView>(null);
  const [processing, setProcessing] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  // Set once the success prompt is answered, so nothing else renders while we navigate away
  const [leaving, setLeaving] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'transfer' | 'other'>('transfer');
  // PAID or COD has no default on purpose: it must be chosen for every sale
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | null>(null);
  const [paymentStatusMissing, setPaymentStatusMissing] = useState(false);
  const [saleDate, setSaleDate] = useState(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showUpgradePrompt, setShowUpgradePrompt] = useState(false);
  const [completedSale, setCompletedSale] = useState<{ saleId: string; offline: boolean; amount: number; customerName: string; firstSale: boolean } | null>(null);

  // The PAID / COD choice and the payment method are remembered on the cart as soon as they
  // are picked, so leaving and coming back (or another phone) shows the same choice. A cart
  // with no choice yet starts from the last one used in this business.
  const lastPaymentStatusKey = currentBusiness?.id ? `checkout_last_payment_status_${currentBusiness.id}` : null;
  const draftLoadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!cart?.id || draftLoadedFor.current === cart.id) return;
    draftLoadedFor.current = cart.id;
    if (cart.payment_method) setPaymentMethod(cart.payment_method);
    if (cart.payment_status) {
      setPaymentStatus(cart.payment_status);
    } else if (lastPaymentStatusKey) {
      AsyncStorage.getItem(lastPaymentStatusKey)
        .then(v => { if (v === 'paid' || v === 'cod') setPaymentStatus(v); })
        .catch(() => {});
    }
  }, [cart?.id, cart?.payment_method, cart?.payment_status, lastPaymentStatusKey]);

  const rememberDraft = useCallback((updates: { payment_status?: PaymentStatus | null; payment_method?: 'cash' | 'card' | 'transfer' | 'other' }) => {
    if (!cartId) return;
    updateCart(cartId as string, updates).catch(err => console.warn('Could not save checkout choice on the cart:', err));
    if (updates.payment_status && lastPaymentStatusKey) AsyncStorage.setItem(lastPaymentStatusKey, updates.payment_status).catch(() => {});
  }, [cartId, updateCart, lastPaymentStatusKey]);

  const choosePaymentStatus = useCallback((v: PaymentStatus) => {
    setPaymentStatus(v);
    setPaymentStatusMissing(false);
    rememberDraft({ payment_status: v });
  }, [rememberDraft]);

  const choosePaymentMethod = useCallback((v: 'cash' | 'card' | 'transfer' | 'other') => {
    setPaymentMethod(v);
    rememberDraft({ payment_method: v });
  }, [rememberDraft]);

  const paymentMethods = [
    { value: 'cash', label: 'Cash' },
    { value: 'card', label: 'Card' },
    { value: 'transfer', label: 'Transfer' },
    { value: 'other', label: 'Other' },
  ];

  // Delivery fee currency. Default: the currency of the products in the cart (when they all
  // share one), otherwise the business's default currency.
  const orderCurrencyId = defaultCurrency?.id;
  const productsCurrencyId = useMemo(() => {
    const ids = new Set((cart?.items || []).map(item => productCurrencyMap.get(item.product_id)).filter(Boolean) as string[]);
    return ids.size === 1 ? Array.from(ids)[0] : undefined;
  }, [cart?.items, productCurrencyMap]);
  useEffect(() => {
    if (deliveryCurrencyTouched.current) return;
    setDeliveryCurrencyId(productsCurrencyId ?? orderCurrencyId ?? null);
  }, [productsCurrencyId, orderCurrencyId]);
  const typedDeliveryCurrencyId = deliveryCurrencyId ?? orderCurrencyId ?? null;
  const deliveryFeeInOrderCurrency = useMemo(() => {
    const typed = parseFloat(deliveryCost) || 0;
    if (typed <= 0) return 0;
    const converted = convertBetween(typed, typedDeliveryCurrencyId ?? undefined, orderCurrencyId);
    return Math.round(converted * 100) / 100;
  }, [deliveryCost, typedDeliveryCurrencyId, orderCurrencyId, convertBetween]);

  const [cartLookupDone, setCartLookupDone] = useState(false);
  // A notification can switch business on the way here; look again under the new business
  useEffect(() => {
    setCartLookupDone(false);
  }, [currentBusiness?.id]);
  useEffect(() => {
    if (cart) {
      if (!cartLookupDone) setCartLookupDone(true);
      return;
    }
    if (cartLookupDone) return;
    let cancelled = false;
    refreshCarts(true).finally(() => { if (!cancelled) setCartLookupDone(true); });
    return () => { cancelled = true; };
  }, [cart, cartLookupDone, refreshCarts]);

  // Web orders only: is this customer's number already on the block list?
  const [phoneBlocked, setPhoneBlocked] = useState(false);
  const webCartBusinessId = cart?.source === 'web' ? (cart.business_id || currentBusiness?.id) : undefined;
  const webCartPhone = cart?.source === 'web' ? cart.customer_phone : undefined;
  // Checked every time the screen gains focus, so it is right after unblocking in Settings
  useFocusEffect(
    useCallback(() => {
      if (!webCartBusinessId || !webCartPhone) {
        setPhoneBlocked(false);
        return;
      }
      let cancelled = false;
      webOrderService.isPhoneBlocked(webCartBusinessId, webCartPhone)
        .then(blocked => { if (!cancelled) setPhoneBlocked(blocked); })
        .catch(error => console.error('Error checking blocked number:', error));
      return () => { cancelled = true; };
    }, [webCartBusinessId, webCartPhone])
  );

  // Web orders only: stop this phone number from ordering from the online menu again
  const handleBlockWebNumber = useCallback(() => {
    const phone = cart?.customer_phone;
    const businessId = cart?.business_id || currentBusiness?.id;
    if (!phone || !businessId) return;
    Alert.alert(
      t('onlineMenu.blockNumberTitle'),
      t('onlineMenu.blockNumberMessage', { phone }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('onlineMenu.blockNumberConfirm'),
          style: 'destructive',
          onPress: async () => {
            try {
              await webOrderService.blockPhone(businessId, phone, user?.id);
              setPhoneBlocked(true);
              Alert.alert(t('onlineMenu.blockNumberTitle'), t('onlineMenu.blockNumberDone', { phone }));
            } catch (error) {
              console.error('Error blocking web order number:', error);
              Alert.alert(t('onlineMenu.blockNumberTitle'), t('onlineMenu.errors.saveFailed'));
            }
          },
        },
      ]
    );
  }, [cart?.customer_phone, cart?.business_id, currentBusiness?.id, user?.id, t]);

  // Memoized stock lookup map for O(1) access
  const stockLookup = useMemo(() => {
    return productStockMap;
  }, [productStockMap]);

  // Load product stock data
  useEffect(() => {
    const loadStockData = async () => {
      if (!cart || !currentBusiness?.id) return;

      setLoadingStock(true);
      try {
        const productIds = cart.items.map(item => item.product_id);

        if (productIds.length === 0) {
          setLoadingStock(false);
          return;
        }

        const products = await productService.getProducts(currentBusiness.id);

        const stockMap = new Map<string, number>();
        const currencyMap = new Map<string, string | null>();
        products.forEach(product => {
          if (productIds.includes(product.id)) {
            stockMap.set(product.id, product.current_stock || 0);
            currencyMap.set(product.id, (product as any).currency_id ?? null);
          }
        });

        setProductStockMap(stockMap);
        setProductCurrencyMap(currencyMap);
      } catch (error) {
        console.error('Error loading stock data:', error);
      } finally {
        setLoadingStock(false);
      }
    };

    loadStockData();
  }, [cart?.id, currentBusiness?.id]);

  // Initialize local state from cart
  useEffect(() => {
    if (cart) {
      const itemQuantities = new Map<string, number>();
      const itemDiscounts = new Map<string, { type: 'percentage' | 'fixed'; value: number }>();

      cart.items.forEach(item => {
        itemQuantities.set(item.id, item.quantity);
        if (item.item_discount_type && item.item_discount_value) {
          itemDiscounts.set(item.id, {
            type: item.item_discount_type,
            value: item.item_discount_value
          });
        }
      });

      const savedDelivery = readDelivery(cart.delivery_cost, cart.delivery_charge);
      const cartDeliveryCost = savedDelivery.amount > 0 ? savedDelivery.amount.toString() : (cart.delivery_cost?.toString() || '');
      const cartNotes = cart.notes || '';

      setLocalItemQuantities(itemQuantities);
      setLocalItemDiscounts(itemDiscounts);
      setDeliveryCost(cartDeliveryCost);
      setDeliveryPayer(savedDelivery.payer);
      // A saved fee is stored in the order's currency, so that is what the box shows
      if (savedDelivery.amount > 0) {
        deliveryCurrencyTouched.current = true;
        setDeliveryCurrencyId(defaultCurrency?.id ?? null);
      }
      setNotes(cartNotes);

      setInitialState({
        items: new Map(itemQuantities),
        deliveryCost: cartDeliveryCost,
        deliveryPayer: savedDelivery.payer,
        deliveryCurrencyId: savedDelivery.amount > 0 ? (defaultCurrency?.id ?? null) : null,
        notes: cartNotes,
        cartDiscount: {
          type: cart.discount_type,
          value: cart.discount_value
        },
        itemDiscounts: new Map(itemDiscounts)
      });
    }
  }, [cart?.id]);

  // Helper function to check if there are any pending changes
  const getPendingChanges = useCallback(() => {
    const changes: any = {};
    let hasChanges = false;

    if (!cart) return { hasChanges, changes };

    // Check item quantity changes
    const itemChanges: Array<{ itemId: string; quantity: number }> = [];
    localItemQuantities.forEach((quantity, itemId) => {
      const initial = initialState.items.get(itemId) || 0;
      if (quantity !== initial) {
        itemChanges.push({ itemId, quantity });
        hasChanges = true;
      }
    });

    // Check delivery cost changes
    if (
      deliveryCost !== initialState.deliveryCost ||
      deliveryPayer !== initialState.deliveryPayer ||
      // the same digits in another currency are a different fee
      ((parseFloat(deliveryCost) || 0) > 0 && (deliveryCurrencyId ?? null) !== (initialState.deliveryCurrencyId ?? deliveryCurrencyId ?? null))
    ) {
      changes.deliveryCost = deliveryCost;
      hasChanges = true;
    }

    // Check notes changes
    if (notes.trim() !== initialState.notes.trim()) {
      changes.notes = notes.trim() || undefined;
      hasChanges = true;
    }

    // Check cart discount changes
    const currentCartDiscount = cart.discount_type && cart.discount_value
      ? { type: cart.discount_type, value: cart.discount_value }
      : {};
    if (JSON.stringify(currentCartDiscount) !== JSON.stringify(initialState.cartDiscount)) {
      changes.cartDiscount = currentCartDiscount;
      hasChanges = true;
    }

    // Check item discount changes
    const discountChanges: Array<{ itemId: string; type: 'percentage' | 'fixed'; value: number } | { itemId: string; remove: true }> = [];
    localItemDiscounts.forEach((discount, itemId) => {
      const initial = initialState.itemDiscounts.get(itemId);
      if (!initial || JSON.stringify(discount) !== JSON.stringify(initial)) {
        discountChanges.push({ itemId, ...discount });
        hasChanges = true;
      }
    });

    if (itemChanges.length > 0) changes.itemChanges = itemChanges;
    if (discountChanges.length > 0) changes.discountChanges = discountChanges;

    return { hasChanges, changes };
  }, [cart, localItemQuantities, deliveryCost, deliveryPayer, deliveryCurrencyId, notes, initialState, localItemDiscounts]);

  // Calculate local cart summary using local state values
  const getLocalCartSummary = useCallback(() => {
    if (!cart) return null;

    // Calculate item totals using local quantities
    let itemsOriginalTotal = 0;
    let itemsTotalDiscount = 0;
    let itemsSubtotalAfterDiscount = 0;

    cart.items.forEach(item => {
      const quantity = localItemQuantities.get(item.id) ?? item.quantity;
      const originalSubtotal = quantity * item.unit_price;
      itemsOriginalTotal += originalSubtotal;

      // Calculate item discount with scope support
      let itemDiscountAmount = 0;
      if (item.item_discount_type && item.item_discount_value) {
        const discountScope = item.item_discount_scope || 'total';

        if (item.item_discount_type === 'percentage') {
          if (discountScope === 'per_unit') {
            itemDiscountAmount = (item.unit_price * (item.item_discount_value / 100)) * quantity;
          } else {
            itemDiscountAmount = originalSubtotal * (item.item_discount_value / 100);
          }
        } else if (item.item_discount_type === 'fixed') {
          if (discountScope === 'per_unit') {
            itemDiscountAmount = Math.min(item.item_discount_value, item.unit_price) * quantity;
          } else {
            itemDiscountAmount = Math.min(item.item_discount_value, originalSubtotal);
          }
        }
      }

      itemsTotalDiscount += itemDiscountAmount;
      itemsSubtotalAfterDiscount += (originalSubtotal - itemDiscountAmount);
    });

    // Calculate cart-level discount
    let cartDiscountAmount = 0;
    if (cart.discount_type && cart.discount_value) {
      if (cart.discount_type === 'percentage') {
        cartDiscountAmount = itemsSubtotalAfterDiscount * (cart.discount_value / 100);
      } else {
        cartDiscountAmount = Math.min(cart.discount_value, itemsSubtotalAfterDiscount);
      }
    }

    // Only a fee the SHOP pays comes out of the sale. A fee charged to the customer is
    // added to what the customer pays (receipt) and leaves the shop's total alone.
    const localDelivery = deliveryColumns(deliveryPayer, deliveryFeeInOrderCurrency);
    const localDeliveryCostValue = localDelivery.delivery_cost;
    const finalTotal = Math.max(0, itemsSubtotalAfterDiscount - cartDiscountAmount - localDeliveryCostValue);

    return {
      itemsOriginalTotal,
      itemsTotalDiscount,
      itemsSubtotalAfterDiscount,
      cartDiscountAmount,
      deliveryCost: localDeliveryCostValue,
      deliveryCharge: localDelivery.delivery_charge,
      finalTotal
    };
  }, [cart, localItemQuantities, deliveryFeeInOrderCurrency, deliveryPayer]);

  const cartSummary = getLocalCartSummary();

  // Profit preview, using the same unsaved quantities and delivery fee as the summary above
  const saleMargin = cart && cartSummary
    ? computeSaleMargin({
        itemsOriginalTotal: cartSummary.itemsOriginalTotal,
        itemsSubtotalAfterDiscount: cartSummary.itemsSubtotalAfterDiscount,
        cartDiscountAmount: cartSummary.cartDiscountAmount,
        deliveryCost: cartSummary.deliveryCost,
        lines: cart.items.map(item => ({
          quantity: localItemQuantities.get(item.id) ?? item.quantity,
          cost: item.cost_per_unit ?? 0,
        })),
      })
    : null;

  const savePendingChanges = useCallback(async () => {
    if (!cart || isSaving) return;

    const { hasChanges, changes } = getPendingChanges();
    if (!hasChanges) return;

    setIsSaving(true);

    try {
      // Save item quantity changes
      if (changes.itemChanges) {
        await Promise.all(
          changes.itemChanges.map(async ({ itemId, quantity }: { itemId: string; quantity: number }) => {
            if (quantity === 0) {
              await removeCartItem(cart.id, itemId);
            } else {
              await updateCartItem(cart.id, itemId, { quantity });
            }
          })
        );
      }

      // Save cart-level changes (delivery cost, notes, discounts)
      const cartUpdates: any = {};
      if (changes.deliveryCost !== undefined) {
        // Both columns are written together so only one payer ever holds the amount
        Object.assign(cartUpdates, deliveryColumns(deliveryPayer, deliveryFeeInOrderCurrency));
      }
      if (changes.notes !== undefined) {
        cartUpdates.notes = changes.notes;
      }

      if (Object.keys(cartUpdates).length > 0) {
        await updateCart(cart.id, cartUpdates);
      }

      // Update initial state to reflect saved state
      const newItemQuantities = new Map(localItemQuantities);
      setInitialState({
        items: new Map(newItemQuantities),
        deliveryCost,
        deliveryPayer,
        deliveryCurrencyId,
        notes,
        cartDiscount: changes.cartDiscount || initialState.cartDiscount,
        itemDiscounts: new Map(localItemDiscounts)
      });
    } catch (error) {
      console.error('Error saving changes:', error);
      Alert.alert('Error', 'Failed to save changes. Please try again.');
      throw error;
    } finally {
      setIsSaving(false);
    }
  }, [cart, isSaving, getPendingChanges, localItemQuantities, deliveryCost, deliveryPayer, deliveryCurrencyId, deliveryFeeInOrderCurrency, notes, localItemDiscounts, initialState, updateCart, updateCartItem, removeCartItem]);

  const handleQuantityChange = useCallback((itemId: string, newQuantity: number) => {
    setLocalItemQuantities(prev => {
      const updated = new Map(prev);
      updated.set(itemId, newQuantity);
      return updated;
    });
  }, []);

  const handleItemDiscount = useCallback(async (itemId: string, discountType: 'percentage' | 'fixed', discountValue: number, discountScope: 'per_unit' | 'total' = 'total') => {
    if (!cart) return;

    // Close modal immediately to prevent flashing during cart refresh
    setShowDiscountModal(null);
    setUpdating(itemId);

    try {
      await applyItemDiscount(cart.id, itemId, discountType, discountValue, discountScope);
      setLocalItemDiscounts(prev => {
        const updated = new Map(prev);
        updated.set(itemId, { type: discountType, value: discountValue });
        return updated;
      });
    } catch (error) {
      console.error('Error applying discount:', error);
      Alert.alert('Error', 'Failed to apply discount');
    } finally {
      setUpdating(null);
    }
  }, [cart, applyItemDiscount]);

  const handleRemoveItemDiscount = useCallback(async (itemId: string) => {
    if (!cart) return;

    setUpdating(itemId);
    try {
      await removeItemDiscount(cart.id, itemId);
      setLocalItemDiscounts(prev => {
        const updated = new Map(prev);
        updated.delete(itemId);
        return updated;
      });
    } catch (error) {
      console.error('Error removing discount:', error);
      Alert.alert('Error', 'Failed to remove discount');
    } finally {
      setUpdating(null);
    }
  }, [cart, removeItemDiscount]);

  const handleCartDiscount = useCallback(async (discountType: 'percentage' | 'fixed', discountValue: number) => {
    if (!cart) return;

    // Close modal immediately to prevent flashing during cart refresh
    setShowCartDiscountModal(false);

    try {
      await updateCart(cart.id, {
        discount_type: discountType,
        discount_value: discountValue
      });
    } catch (error) {
      console.error('Error applying cart discount:', error);
      Alert.alert('Error', 'Failed to apply cart discount');
    }
  }, [cart, updateCart]);

  const handleRemoveCartDiscount = useCallback(async () => {
    if (!cart) return;
    
    try {
      await updateCart(cart.id, {
        discount_type: undefined,
        discount_value: undefined
      });
    } catch (error) {
      console.error('Error removing cart discount:', error);
      Alert.alert('Error', 'Failed to remove cart discount');
    }
  }, [cart, updateCart]);

  const handleDeliveryCostChange = useCallback((value: string) => {
    setDeliveryCost(value);
  }, []);

  const handleNotesChange = useCallback((value: string) => {
    setNotes(value);
  }, []);

  // After the sale: land on the Sales list (dropping this screen, whose cart no longer exists)
  const leaveTo = useCallback((next?: string) => {
    setLeaving(true);
    setCompletedSale(null);
    try {
      router.dismissTo('/sales');
    } catch {
      router.replace('/sales');
    }
    if (next) setTimeout(() => router.push(next as any), 80);
  }, [router]);

  const handleUpgradeFromPrompt = useCallback(() => {
    setShowUpgradePrompt(false);
    showPaywall();
  }, [showPaywall]);

  const handleCompleteSale = useCallback(async () => {
    if (!currentBusiness?.id || !cartId || !cart) {
      Alert.alert('Error', 'Missing required information');
      return;
    }
    if (businessDisableReason === 'owner_disabled') {
      Alert.alert('Business Disabled', 'This business has been disabled. Sales cannot be created until it is re-enabled.');
      return;
    }
    if (cart.items.length === 0 || cart.items.every(item => (localItemQuantities.get(item.id) ?? item.quantity) === 0)) {
      Alert.alert('Error', 'Cart is empty');
      return;
    }
    if (!paymentStatus) {
      setPaymentStatusMissing(true);
      scrollRef.current?.scrollToEnd({ animated: true });
      Alert.alert('PAID or COD?', 'Choose whether this sale is already paid or cash on delivery.');
      return;
    }

    // Felt at once, before the server answers
    haptic.press();
    setProcessing(true);
    try {
      // Quantities, discounts, delivery and notes edited here are saved first, so the sale
      // is made from exactly what is on screen
      try {
        await savePendingChanges();
      } catch {
        return; // already reported
      }

      // Generate automatic remark if sale date is in the past
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const selectedDate = new Date(saleDate);
      selectedDate.setHours(0, 0, 0, 0);
      let finalNotes = notes;
      if (selectedDate < today) {
        const addedDate = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
        const remarkText = `Added from ${addedDate}`;
        finalNotes = notes ? `${notes}\n${remarkText}` : remarkText;
      }

      // Snapshot what a receipt needs now: the cart is gone once the sale completes.
      // Used only for a sale saved offline, which has no server record to print from yet.
      const summaryNow = getCartSummary(cartId as string);
      const receiptDraft: ReceiptInput = {
        business: {
          name: currentBusiness?.business_name || '',
          logoUrl: (currentBusiness as any)?.business_image_url ?? null,
          phone: (currentBusiness as any)?.receipt_phone ?? null,
          address: (currentBusiness as any)?.receipt_address ?? null,
          pageName: (currentBusiness as any)?.receipt_page_name ?? null,
          footer: (currentBusiness as any)?.receipt_footer ?? null,
          paymentNote: (currentBusiness as any)?.receipt_payment_note ?? null,
          paymentQrUrl: (currentBusiness as any)?.receipt_payment_qr_url ?? null,
        },
        provisional: true,
        date: saleDate,
        status: 'completed',
        customerName: cart.customer_name,
        customerPhone: cart.customer_phone ?? null,
        paymentMethod,
        paymentStatus,
        notes: finalNotes || null,
        lines: cart.items
          .filter(item => (localItemQuantities.get(item.id) ?? item.quantity) > 0)
          .map(item => ({
            name: item.product_name,
            quantity: localItemQuantities.get(item.id) ?? item.quantity,
            unitPrice: item.unit_price,
            itemDiscountAmount: item.item_discount_amount ?? 0,
            itemDiscountType: item.item_discount_type ?? null,
            itemDiscountValue: item.item_discount_value ?? null,
            itemDiscountScope: item.item_discount_scope ?? null,
          })),
        orderDiscountAmount: summaryNow.cartDiscountAmount,
        orderDiscountType: cart.discount_type ?? null,
        orderDiscountValue: cart.discount_value ?? null,
        deliveryCost: summaryNow.deliveryCost,
        deliveryCharge: cart.delivery_charge ?? 0,
      };
      const customerNameNow = cart.customer_name || 'Customer';

      let result = await completeSale(cartId as string, paymentMethod, saleDate.toISOString(), finalNotes, paymentStatus);

      // The server applied the free limit although the plan is paid: its mirror of the
      // subscription is behind RevenueCat. Have it re-verified, then try once more.
      if (!result.success && isSubscribed && (result.error?.includes('free limit') || result.error?.includes('upgrade'))) {
        await reverifyPlan();
        result = await completeSale(cartId as string, paymentMethod, saleDate.toISOString(), finalNotes, paymentStatus);
      }

      if (result.success) {
        void refreshSalesCount();
        const isOfflineSale = !!(result as any).offline;
        if (isOfflineSale) receiptDraftStore.set(receiptDraft);
        const firstSale = !isOfflineSale && (await isFirstSale(currentBusiness.id));
        setCompletedSale({
          saleId: (result as any).saleId || '',
          offline: isOfflineSale,
          amount: summaryNow.finalTotal,
          customerName: customerNameNow,
          firstSale,
        });
      } else if (result.error?.includes('free limit') || result.error?.includes('upgrade')) {
        setShowUpgradePrompt(true);
      } else {
        Alert.alert('Error', result.error || 'Failed to complete sale');
      }
    } catch (error) {
      console.error('Error completing sale:', error);
      Alert.alert('Error', 'Failed to complete sale');
    } finally {
      setProcessing(false);
    }
  }, [currentBusiness, cartId, cart, businessDisableReason, localItemQuantities, paymentStatus, paymentMethod, saleDate, notes, savePendingChanges, getCartSummary, completeSale, isSubscribed, reverifyPlan, refreshSalesCount]);

  // Keep the cart open with everything chosen so far, and go back to Active Carts
  const handleSaveDraft = useCallback(async () => {
    if (!cartId || !cart) return;
    setSavingDraft(true);
    try {
      try {
        await savePendingChanges();
      } catch {
        return;
      }
      await updateCart(cartId as string, { payment_status: paymentStatus ?? null, payment_method: paymentMethod });
      setLeaving(true);
      try {
        router.dismissTo('/sales?tab=carts' as any);
      } catch {
        router.replace('/sales?tab=carts' as any);
      }
    } catch (error) {
      console.error('Error saving draft:', error);
      Alert.alert('Error', 'Could not save the draft. Check your connection and try again.');
    } finally {
      setSavingDraft(false);
    }
  }, [cartId, cart, savePendingChanges, updateCart, paymentStatus, paymentMethod, router]);

  // Built before the early returns below: completing the sale removes the cart from memory,
  // and the success prompt (receipt, view sale, new sale) must still show at that moment.
  const postSaleModal = completedSale ? (
    <PostSaleActionModal
      visible
      saleId={completedSale.saleId}
      saleAmount={completedSale.amount}
      customerName={completedSale.customerName}
      offline={completedSale.offline}
      firstSale={completedSale.firstSale}
      onDismiss={() => leaveTo()}
      onNewSale={() => leaveTo()}
      onViewSale={() => leaveTo(completedSale.saleId ? `/(app)/(tabs)/sales/details/${completedSale.saleId}` : undefined)}
      onReceipt={
        completedSale.saleId
          ? () => leaveTo(`/(app)/(tabs)/sales/receipt?saleId=${completedSale.saleId}`)
          : completedSale.offline && receiptDraftStore.get()
            ? () => leaveTo('/(app)/(tabs)/sales/receipt?draft=1')
            : undefined
      }
    />
  ) : null;

  const handleBack = useCallback(async () => {
    const { hasChanges } = getPendingChanges();

    if (hasChanges) {
      Alert.alert(
        'Unsaved Changes',
        'You have unsaved changes. Do you want to save before going back?',
        [
          {
            text: 'Discard',
            style: 'destructive',
            onPress: () => router.back()
          },
          {
            text: 'Save',
            onPress: async () => {
              try {
                await savePendingChanges();
                router.back();
              } catch (error) {
                // Error already handled in savePendingChanges
              }
            }
          }
        ]
      );
    } else {
      router.back();
    }
  }, [router, getPendingChanges, savePendingChanges]);

  // The sale just went through: the cart is gone by design, so show the prompt, not an error
  // (also while the sale is still being saved, so "Cart Not Found" never flashes in between)
  if ((completedSale || processing || leaving) && (!cart || !cartSummary)) {
    return (
      <View style={[styles.container, { backgroundColor: isDark ? '#111827' : '#f9fafb', justifyContent: 'center' }]}>
        {!completedSale && !leaving && <LoadingSpinner />}
        {postSaleModal}
      </View>
    );
  }

  // Opened from a notification, the cart may not be in memory yet (new web order, or the
  // business was just switched). Look once before saying it does not exist.
  if (!cart && (!cartLookupDone || cartsLoading)) {
    return (
      <View style={[styles.container, { backgroundColor: isDark ? '#111827' : '#f9fafb', justifyContent: 'center' }]}>
        <LoadingSpinner />
      </View>
    );
  }

  if (!cart || !cartSummary) {
    return (
      <View style={[styles.container, { backgroundColor: isDark ? '#111827' : '#f9fafb' }]}>
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
          >
            <ArrowLeft size={24} color={isDark ? '#f9fafb' : '#111827'} />
          </TouchableOpacity>
          <Text style={[styles.title, { color: isDark ? '#f9fafb' : '#111827' }]}>
            Cart Not Found
          </Text>
          <View style={styles.headerRight} />
        </View>
        
        <View style={styles.errorContainer}>
          <Text style={[styles.errorText, { color: isDark ? '#f9fafb' : '#111827' }]}>
            The cart you're looking for doesn't exist or has been deleted.
          </Text>
          <Button
            title="Go Back"
            onPress={() => router.back()}
            style={styles.errorButton}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#111827' : '#f9fafb' }]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={handleBack}
        >
          <ArrowLeft size={24} color={isDark ? '#f9fafb' : '#111827'} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: isDark ? '#f9fafb' : '#111827' }]}>
          Cart & Checkout
        </Text>
        <View style={styles.headerRight}>
          {getPendingChanges().hasChanges && (
            <View style={styles.pendingBadge}>
              <Save size={14} color="#ffffff" />
            </View>
          )}
        </View>
      </View>

      {/* Customer Info */}
      <Card style={styles.customerInfo}>
        <View style={styles.customerRow}>
          <Text style={[styles.customerLabel, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
            Customer:
          </Text>
          <Text style={[styles.customerName, styles.customerNameFlex, { color: isDark ? '#f9fafb' : '#111827' }]} numberOfLines={1}>
            {cart.customer_name}
          </Text>
        </View>
        {cart.source === 'web' && (
          <View style={styles.webOrderRow}>
            <WebOrderBadge orderRef={cart.order_ref} />
            {!!cart.customer_phone && !phoneBlocked && (
              <TouchableOpacity onPress={handleBlockWebNumber} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button">
                <Text style={styles.blockNumberText}>{t('onlineMenu.blockNumber')}</Text>
              </TouchableOpacity>
            )}
            {!!cart.customer_phone && phoneBlocked && (
              <TouchableOpacity
                style={styles.blockedLink}
                onPress={() => router.push('/settings/online-menu?section=blocked' as any)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="link"
                accessibilityLabel={`${t('onlineMenu.numberBlocked')}. ${t('onlineMenu.manageBlocked')}`}
              >
                <PhoneOff size={13} color="#dc2626" />
                <Text style={styles.blockNumberText}>{t('onlineMenu.numberBlocked')}</Text>
                <Text style={styles.manageBlockedText}>{t('onlineMenu.manageBlocked')}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </Card>

      <ScrollView ref={scrollRef} style={styles.content} showsVerticalScrollIndicator={false}>
        {!isConnected && (
          <View style={styles.offlineNotice}>
            <WifiOff size={16} color="#92400E" />
            <Text style={styles.offlineNoticeText}>
              You are offline. The sale will be saved locally and synced when you reconnect.
            </Text>
          </View>
        )}
        {/* Cart Items */}
        <Card style={styles.itemsCard}>
          <View style={styles.itemsHeader}>
            <Text style={[styles.itemsTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
              Items ({cart.items?.length || 0})
            </Text>
            <TouchableOpacity
              style={styles.addMoreButton}
              onPress={() => router.push(`/sales/product-selection?cartId=${cartId}`)}
            >
              <Plus size={16} color="#2563eb" />
              <Text style={styles.addMoreText}>Add More</Text>
            </TouchableOpacity>
          </View>

          {cart.items?.map((item) => {
            const displayQuantity = localItemQuantities.get(item.id) ?? item.quantity;
            const initialQuantity = initialState.items.get(item.id) || 0;
            const availableStock = stockLookup.get(item.product_id) || 0;

            // Calculate subtotal properly based on discount scope
            const originalSubtotal = displayQuantity * item.unit_price;
            let itemDiscountAmount = 0;

            if (item.item_discount_type && item.item_discount_value) {
              const discountScope = item.item_discount_scope || 'total';

              if (item.item_discount_type === 'percentage') {
                if (discountScope === 'per_unit') {
                  itemDiscountAmount = (item.unit_price * (item.item_discount_value / 100)) * displayQuantity;
                } else {
                  itemDiscountAmount = originalSubtotal * (item.item_discount_value / 100);
                }
              } else if (item.item_discount_type === 'fixed') {
                if (discountScope === 'per_unit') {
                  itemDiscountAmount = Math.min(item.item_discount_value, item.unit_price) * displayQuantity;
                } else {
                  itemDiscountAmount = Math.min(item.item_discount_value, originalSubtotal);
                }
              }
            }

            const subtotal = originalSubtotal - itemDiscountAmount;

            return (
              <CartItem
                key={item.id}
                itemId={item.id}
                productId={item.product_id}
                productName={item.product_name}
                unitPrice={item.unit_price}
                quantity={displayQuantity}
                originalSubtotal={originalSubtotal}
                subtotal={subtotal}
                itemDiscountType={item.item_discount_type}
                itemDiscountValue={item.item_discount_value}
                itemDiscountScope={item.item_discount_scope}
                initialQuantity={initialQuantity}
                availableStock={availableStock}
                unitName={(item as any).unit_name}
                onQuantityChange={handleQuantityChange}
                onShowDiscount={setShowDiscountModal}
                onRemoveDiscount={handleRemoveItemDiscount}
                isUpdating={updating === item.id}
                currencySymbol={getSymbol(productCurrencyMap.get(item.product_id) ?? undefined)}
              />
            );
          })}
        </Card>

        {/* Cart Discount */}
        <Card style={styles.discountCard}>
          <View style={styles.discountHeader}>
            <Text style={[styles.discountTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
              Cart Discount
            </Text>
            <TouchableOpacity
              style={styles.addDiscountButton}
              onPress={() => setShowCartDiscountModal(true)}
            >
              <Percent size={16} color="#8b5cf6" />
              <Text style={styles.addDiscountText}>
                {cart.discount_type ? 'Edit' : 'Add'} Discount
              </Text>
            </TouchableOpacity>
          </View>

          {cart.discount_type && (
            <View style={styles.appliedDiscount}>
              <View style={styles.discountInfo}>
                <Text style={[styles.discountLabel, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
                  {cart.discount_type === 'percentage' ? 'Percentage:' : 'Fixed Amount:'}
                </Text>
                <Text style={[styles.discountValue, { color: isDark ? '#f9fafb' : '#111827' }]}>
                  {cart.discount_type === 'percentage' 
                    ? `${cart.discount_value}%`
                    : formatPrice(cart.discount_value)
                  }
                </Text>
              </View>
              {cartSummary?.cartDiscountAmount > 0 && (
                <View style={styles.discountInfo}>
                  <Text style={[styles.discountLabel, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
                    Discount Amount:
                  </Text>
                  <Text style={[styles.discountAmount, { color: '#dc2626' }]}>
                    -{formatPrice(cartSummary.cartDiscountAmount)}
                  </Text>
                </View>
              )}
              <TouchableOpacity
                style={styles.removeDiscountButton}
                onPress={handleRemoveCartDiscount}
              >
                <Trash2 size={14} color="#dc2626" />
                <Text style={styles.removeDiscountText}>Remove</Text>
              </TouchableOpacity>
            </View>
          )}
        </Card>

        {/* Delivery Information */}
        <Card style={styles.deliveryCard}>
          <View style={styles.deliveryHeader}>
            <View style={styles.sectionTitleContainer}>
              <Truck size={20} color="#ea580c" />
              <Text style={[styles.deliveryTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
                Delivery Information
              </Text>
            </View>
          </View>

          <View style={styles.deliveryCostContainer}>
            <DeliveryPayerSelector value={deliveryPayer} onChange={setDeliveryPayer} />
          </View>

          <View style={styles.deliveryCostContainer}>
            <Text style={[styles.deliveryLabel, { color: isDark ? '#f9fafb' : '#374151' }]}>
              {t('delivery.fee')}
            </Text>
            <DeliveryFeeInput
              value={deliveryCost}
              onChangeText={handleDeliveryCostChange}
              currencies={currencies as any}
              currencyId={typedDeliveryCurrencyId}
              onCurrencyChange={(id) => { deliveryCurrencyTouched.current = true; setDeliveryCurrencyId(id); }}
              convertedHint={
                deliveryFeeInOrderCurrency > 0 && typedDeliveryCurrencyId && orderCurrencyId && typedDeliveryCurrencyId !== orderCurrencyId
                  ? t('delivery.convertedHint', { amount: formatPrice(deliveryFeeInOrderCurrency, orderCurrencyId) })
                  : null
              }
            />
          </View>

          <View style={styles.notesContainer}>
            <Text style={[styles.deliveryLabel, { color: isDark ? '#f9fafb' : '#374151' }]}>
              Notes
            </Text>
            <TextInput
              style={[styles.notesInput, {
                backgroundColor: isDark ? '#374151' : '#f9fafb',
                borderColor: isDark ? '#4b5563' : '#d1d5db',
                color: isDark ? '#f9fafb' : '#111827'
              }]}
              value={notes}
              onChangeText={handleNotesChange}
              placeholder="Delivery address, special instructions, etc."
              placeholderTextColor={isDark ? '#9ca3af' : '#6b7280'}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
            />
          </View>
        </Card>

        {/* Sale Date */}
        <Card style={styles.dateCard}>
          <View style={styles.sectionHeader}>
            <Calendar size={20} color="#8b5cf6" />
            <Text style={[styles.sectionTitle, { color: isDark ? '#f9fafb' : '#111827', marginBottom: 0 }]}>
              Sale Date
            </Text>
          </View>
          <TouchableOpacity onPress={() => setShowDatePicker(true)} activeOpacity={0.7}>
            <View pointerEvents="none">
              <Input
                label="Sale Date"
                value={saleDate.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}
                editable={false}
                placeholder="Select sale date"
              />
            </View>
          </TouchableOpacity>
          {saleDate.toDateString() !== new Date().toDateString() && (
            <View style={[styles.dateWarning, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
              <TriangleAlert size={14} color="#d97706" />
              <Text style={[styles.dateWarningText, { color: '#d97706', flex: 1 }]}>
                This sale will be recorded for {saleDate.toLocaleDateString()}
              </Text>
            </View>
          )}
        </Card>

        {/* Payment Method */}
        <Card style={styles.paymentCard}>
          <Text style={[styles.sectionTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
            Payment Method
          </Text>
          <View style={styles.paymentGrid}>
            {paymentMethods.map((method) => (
              <TouchableOpacity
                key={method.value}
                style={[
                  styles.paymentMethod,
                  {
                    backgroundColor: paymentMethod === method.value ? '#2563eb' : (isDark ? '#374151' : '#f3f4f6'),
                    borderColor: paymentMethod === method.value ? '#2563eb' : (isDark ? '#4b5563' : '#d1d5db'),
                  }
                ]}
                onPress={() => choosePaymentMethod(method.value as 'cash' | 'card' | 'transfer' | 'other')}
              >
                <PaymentMethodIcon method={method.value} size={20} color={paymentMethod === method.value ? '#ffffff' : (isDark ? '#f9fafb' : '#111827')} />
                <Text style={[styles.paymentLabel, { color: paymentMethod === method.value ? '#ffffff' : (isDark ? '#f9fafb' : '#111827') }]}>
                  {method.label}
                </Text>
                {paymentMethod === method.value && (
                  <View style={styles.selectedIndicator}>
                    <Check size={16} color="#ffffff" />
                  </View>
                )}
              </TouchableOpacity>
            ))}
          </View>
        </Card>

        {/* PAID or COD: required, no default */}
        <Card style={styles.paymentCard}>
          <Text style={[styles.sectionTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
            Paid or Cash on Delivery
          </Text>
          <PaymentStatusSelector
            value={paymentStatus}
            onChange={choosePaymentStatus}
            showError={paymentStatusMissing}
            disabled={processing}
          />
        </Card>

        {/* Order Summary */}
        {cartSummary && (
          <Card style={styles.summaryCard}>
            <View style={styles.summaryHeader}>
              <Text style={[styles.summaryTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
                Order Summary
              </Text>
              {currencies.length > 1 && (
                <View style={styles.currencyPills}>
                  {currencies.map(c => {
                    const isSelected = (displayCurrencyId ?? defaultCurrency?.id) === c.id;
                    return (
                      <TouchableOpacity
                        key={c.id}
                        style={[
                          styles.currencyPill,
                          isSelected
                            ? { backgroundColor: '#2563eb' }
                            : { backgroundColor: isDark ? '#374151' : '#e5e7eb' },
                        ]}
                        onPress={() => setDisplayCurrencyId(c.id)}
                      >
                        <Text style={[styles.currencyPillText, { color: isSelected ? '#fff' : (isDark ? '#d1d5db' : '#374151') }]}>
                          {c.code}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>

            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
                Items Subtotal:
              </Text>
              <Text style={[styles.summaryValue, { color: isDark ? '#f9fafb' : '#111827' }]}>
                {displayAmount(cartSummary.itemsOriginalTotal)}
              </Text>
            </View>

            {cartSummary.itemsTotalDiscount > 0 && (
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
                  Item Discounts:
                </Text>
                <Text style={[styles.discountAmount, { color: '#dc2626' }]}>
                  -{displayAmount(cartSummary.itemsTotalDiscount)}
                </Text>
              </View>
            )}

            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
                Subtotal after Item Discounts:
              </Text>
              <Text style={[styles.summaryValue, { color: isDark ? '#f9fafb' : '#111827' }]}>
                {displayAmount(cartSummary.itemsSubtotalAfterDiscount)}
              </Text>
            </View>

            {cartSummary.cartDiscountAmount > 0 && (
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
                  Cart Discount:
                </Text>
                <Text style={[styles.discountAmount, { color: '#dc2626' }]}>
                  -{displayAmount(cartSummary.cartDiscountAmount)}
                </Text>
              </View>
            )}

            {cartSummary.deliveryCost > 0 && (
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
                  {t('delivery.shopPaysRow')}:
                </Text>
                <Text style={[styles.discountAmount, { color: '#dc2626' }]}>
                  -{displayAmount(cartSummary.deliveryCost)}
                </Text>
              </View>
            )}

            <View style={[styles.summaryRow, styles.totalRow]}>
              <Text style={[styles.totalLabel, { color: isDark ? '#f9fafb' : '#111827' }]}>
                Total:
              </Text>
              <Text style={[styles.totalValue, { color: '#059669' }]}>
                {displayAmount(cartSummary.finalTotal)}
              </Text>
            </View>

            {cartSummary.deliveryCharge > 0 && (
              <View style={[styles.customerPaysBox, { backgroundColor: isDark ? '#1e3a8a33' : '#eff6ff' }]}>
                <View style={styles.summaryRow}>
                  <Text style={[styles.summaryLabel, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
                    {t('delivery.customerPaysRow')}:
                  </Text>
                  <Text style={[styles.summaryLabel, { color: '#2563eb', fontWeight: '600' }]}>
                    +{displayAmount(cartSummary.deliveryCharge)}
                  </Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={[styles.summaryLabel, { color: isDark ? '#f9fafb' : '#111827', fontWeight: '700' }]}>
                    {t('delivery.customerTotal')}:
                  </Text>
                  <Text style={[styles.summaryLabel, { color: isDark ? '#f9fafb' : '#111827', fontWeight: '700' }]}>
                    {displayAmount(cartSummary.finalTotal + cartSummary.deliveryCharge)}
                  </Text>
                </View>
              </View>
            )}
          </Card>
        )}

        {saleMargin && <SaleMarginCard margin={saleMargin} formatAmount={displayAmount} />}
      </ScrollView>

      {/* Complete the sale, or keep the cart open with everything chosen so far */}
      <View style={styles.footer}>
        <Button
          title={`Complete Sale - ${displayAmount(cartSummary?.finalTotal ?? 0)}`}
          onPress={handleCompleteSale}
          loading={processing || (isSaving && !savingDraft)}
          disabled={!cart || cart.items.length === 0 || savingDraft}
          style={styles.checkoutButton}
        />
        <Button
          title="Save draft"
          variant="outline"
          onPress={handleSaveDraft}
          loading={savingDraft}
          disabled={processing}
          style={styles.draftButton}
        />
      </View>

      {/* Sale date picker */}
      {showDatePicker && (
        <View style={styles.modalOverlay}>
          <Card style={styles.datePickerContainer}>
            <Text style={[styles.datePickerTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
              Select Sale Date
            </Text>
            <SingleDatePicker
              selectedDate={saleDate}
              maxDate={new Date()}
              onConfirm={(date) => { setSaleDate(date); setShowDatePicker(false); }}
              onCancel={() => setShowDatePicker(false)}
            />
          </Card>
        </View>
      )}

      <UpgradePrompt
        visible={showUpgradePrompt}
        onClose={() => setShowUpgradePrompt(false)}
        onUpgrade={handleUpgradeFromPrompt}
        salesCount={salesCountData.salesCount}
        message="You've reached the free limit. Upgrade to continue creating sales."
      />

      {postSaleModal}

      {/* Item Discount Modal */}
      {showDiscountModal && (
        <DiscountModal
          key={showDiscountModal}
          item={cart?.items.find(i => i.id === showDiscountModal)}
          isDark={isDark}
          onApply={(type, value, scope) => handleItemDiscount(showDiscountModal, type, value, scope)}
          onCancel={() => setShowDiscountModal(null)}
        />
      )}

      {/* Cart Discount Modal */}
      {showCartDiscountModal && (
        <CartDiscountModal
          initialType={cart?.discount_type}
          initialValue={cart?.discount_value}
          isDark={isDark}
          onApply={handleCartDiscount}
          onCancel={() => setShowCartDiscountModal(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 60,
    paddingBottom: 16,
  },
  backButton: {
    padding: 8,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    flex: 1,
    textAlign: 'center',
    marginHorizontal: 16,
  },
  headerRight: {
    width: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingBadge: {
    backgroundColor: '#ea580c',
    borderRadius: 12,
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  changedBadge: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ea580c',
    marginLeft: 4,
  },
  changedBadgeText: {
    color: '#ea580c',
    fontSize: 16,
    fontWeight: 'bold',
    lineHeight: 8,
  },
  customerInfo: {
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 12,
  },
  customerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  customerNameFlex: {
    flexShrink: 1,
  },
  customerLabel: {
    fontSize: 14,
    marginRight: 8,
  },
  webOrderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  blockedLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  manageBlockedText: {
    color: '#2563eb',
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  blockNumberText: {
    color: '#dc2626',
    fontSize: 12,
    fontWeight: '600',
  },
  customerName: {
    fontSize: 16,
    fontWeight: '600',
  },
  content: {
    flex: 1,
    paddingHorizontal: 16,
  },
  itemsCard: {
    padding: 16,
    marginBottom: 16,
  },
  itemsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  itemsTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  addMoreButton: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  addMoreText: {
    fontSize: 14,
    color: '#2563eb',
    fontWeight: '500',
    marginLeft: 4,
  },
  discountCard: {
    padding: 16,
    marginBottom: 16,
  },
  discountHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  discountTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  addDiscountButton: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  addDiscountText: {
    fontSize: 14,
    color: '#8b5cf6',
    fontWeight: '500',
    marginLeft: 4,
  },
  appliedDiscount: {
    backgroundColor: '#8b5cf610',
    borderRadius: 8,
    padding: 12,
  },
  discountInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  discountLabel: {
    fontSize: 14,
  },
  discountValue: {
    fontSize: 14,
    fontWeight: '500',
  },
  discountAmount: {
    fontSize: 14,
    fontWeight: '500',
  },
  removeDiscountText: {
    fontSize: 12,
    color: '#dc2626',
    marginLeft: 4,
  },
  deliveryCard: {
    padding: 16,
    marginBottom: 16,
  },
  deliveryHeader: {
    marginBottom: 16,
  },
  sectionTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  deliveryTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  customerPaysBox: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginTop: 10,
  },
  deliveryCostContainer: {
    marginBottom: 16,
  },
  deliveryLabel: {
    fontSize: 14,
    fontWeight: '500',
    marginBottom: 8,
  },
  deliveryCostInput: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    position: 'relative',
  },
  deliveryCostTextInput: {
    flex: 1,
    fontSize: 16,
    marginLeft: 8,
  },
  updatingIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#2563eb',
    position: 'absolute',
    right: 12,
  },
  notesContainer: {
    marginBottom: 8,
  },
  notesHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  saveStatusText: {
    fontSize: 12,
    fontWeight: '500',
  },
  savedIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  notesInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
    minHeight: 100,
  },
  summaryCard: {
    padding: 16,
    marginBottom: 20,
  },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    flexWrap: 'wrap',
    gap: 8,
  },
  summaryTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  currencyPills: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
  },
  currencyPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  currencyPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  summaryLabel: {
    fontSize: 14,
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: '500',
  },
  totalRow: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  totalValue: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
  },
  checkoutButton: {
    backgroundColor: '#059669',
  },
  draftButton: { marginTop: 10 },
  offlineNotice: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FEF3C7', borderRadius: 8, padding: 12, marginBottom: 16 },
  offlineNoticeText: { flex: 1, fontSize: 13, color: '#92400E', lineHeight: 18 },
  dateCard: { padding: 16, marginBottom: 16 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, gap: 8 },
  sectionTitle: { fontSize: 18, fontWeight: '600', marginBottom: 16 },
  dateWarning: { marginTop: 12, padding: 12, backgroundColor: '#fef3c7', borderRadius: 6, borderLeftWidth: 3, borderLeftColor: '#d97706' },
  dateWarningText: { fontSize: 13 },
  paymentCard: { padding: 16, marginBottom: 16 },
  paymentGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  paymentMethod: { width: '48%', padding: 16, borderRadius: 8, borderWidth: 1, alignItems: 'center', position: 'relative' },
  paymentIcon: { fontSize: 24, marginBottom: 8 },
  paymentLabel: { fontSize: 14, fontWeight: '500' },
  selectedIndicator: { position: 'absolute', top: 8, right: 8, width: 20, height: 20, borderRadius: 10, backgroundColor: '#059669', alignItems: 'center', justifyContent: 'center' },
  datePickerContainer: { width: '90%', maxWidth: 420, padding: 16 },
  datePickerTitle: { fontSize: 18, fontWeight: '600', marginBottom: 16, textAlign: 'center' },
  modalOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  discountModal: {
    width: '100%',
    maxWidth: 400,
    padding: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 16,
    textAlign: 'center',
  },
  discountTypeButtons: {
    flexDirection: 'row',
    marginBottom: 16,
    gap: 8,
  },
  discountTypeButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  discountTypeText: {
    fontSize: 14,
    fontWeight: '500',
    marginLeft: 6,
  },
  discountScopeSection: {
    marginBottom: 16,
  },
  discountScopeLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  discountScopeButtons: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  discountScopeButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  discountScopeButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  discountScopeDescription: {
    fontSize: 12,
    fontStyle: 'italic',
    marginTop: 4,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    gap: 12,
  },
  modalButton: {
    flex: 1,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorText: {
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 20,
  },
  errorButton: {
    minWidth: 120,
  },
});