import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  RefreshControl,
  Platform,
  Animated
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PullToRefreshIndicator } from '@/src/components/ui/PullToRefreshIndicator';
import { useRouter, useFocusEffect } from 'expo-router';
import { useInstantCheckout } from '@/src/context/InstantCheckoutContext';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/src/context/ThemeContext';
import { useAuth } from '@/src/context/AuthContext';
import { Card } from '@/src/components/ui/Card';
import { LoadingSpinner } from '@/src/components/ui/LoadingSpinner';
import { DashboardStatsSkeleton } from '@/src/components/dashboard/DashboardSkeleton';
import ProductForm from '@/src/components/products/ProductForm';
import ImportStockForm from '@/src/components/inventory/ImportStockForm';
import CustomerForm from '@/src/components/customers/CustomerForm';
import SalesForm from '@/src/components/sales/SalesForm';
import { DollarSign, TrendingUp, TrendingDown, Package, TriangleAlert as AlertTriangle, Users, ShoppingCart, Plus, Receipt, Calculator, ChartBar as BarChart, Bell, Share2 } from 'lucide-react-native';
import { reportsService } from '@/src/services/reports';
import MonthPicker from '@/src/components/ui/MonthPicker';
import NotificationModal from '@/src/components/notifications/NotificationModal';
import { useNotifications } from '@/src/context/NotificationContext';
import { showNetworkAwareError } from '@/src/utils/offlineAlert';
import { useNetwork } from '@/src/context/NetworkContext';
import { dataCache } from '@/src/lib/dataCache';
import { ProfitCard, ProfitCardData } from '@/src/components/sharing/ProfitCard';
import { format } from 'date-fns';
import { useCurrencyContext } from '@/src/context/CurrencyContext';
import { CurrencyDropdown } from '@/src/components/ui/CurrencyDropdown';
import { OnlineMenuButton } from '@/src/components/menu/OnlineMenuButton';
import { SheetModal } from '@/src/components/ui/SheetModal';
import { GetStartedCard, useGetStartedProgress } from '@/src/components/dashboard/GetStartedCard';

interface DashboardStats {
  todayRevenue: number;
  monthlyRevenue: number;
  monthlyCOGS: number;
  inventoryWriteOffs?: number;
  totalProfit: number;
  totalExpenses: number;
  netProfit: number;
  lowStockCount: number;
  totalCustomers: number;
  totalProducts: number;
  totalCustomersBought: number;
  totalProductsSold: number;
}

interface TopProduct {
  name: string;
  quantity: number;
  revenue: number;
  cost: number;
  profit: number;
}

interface TopCustomer {
  name: string;
  phone?: string;
  totalSpent: number;
  orderCount: number;
}

export default function DashboardScreen() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [topProducts, setTopProducts] = useState<TopProduct[]>([]);
  const [topCustomers, setTopCustomers] = useState<TopCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showProductForm, setShowProductForm] = useState(false);
  // "Record import" after creating a product opens the import form with it
  const [importProduct, setImportProduct] = useState<any>(null);
  const [showCustomerForm, setShowCustomerForm] = useState(false);
  const [showSalesForm, setShowSalesForm] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(new Date());
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfitCard, setShowProfitCard] = useState(false);

  const { t } = useTranslation();
  const { isDark } = useTheme();
  const { currentBusiness, user } = useAuth();
  // First-run checklist and greeting: a business with no sales yet is new, not "back"
  const getStarted = useGetStartedProgress(currentBusiness?.id);
  const welcomeLabel = getStarted.loaded && getStarted.saleCount === 0 ? t('dashboard.welcome') : t('dashboard.welcomeBack');
  const isOwner = !!user?.id && currentBusiness?.owner_user_id === user.id;
  const receiptDone = !!(currentBusiness?.receipt_phone || currentBusiness?.receipt_address || currentBusiness?.receipt_payment_note || currentBusiness?.receipt_payment_qr_url);
  const { unreadCount } = useNotifications();
  const { isConnected, wasOffline } = useNetwork();
  const { formatPrice, getSymbol, currencies, defaultCurrency } = useCurrencyContext();
  const [selectedCurrencyId, setSelectedCurrencyId] = useState<string | null>(null);
  const activeCurrencyId = selectedCurrencyId || defaultCurrency?.id || null;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // Scroll offset on the native thread, for the pull-to-refresh cue
  const scrollY = useRef(new Animated.Value(0)).current;
  const onScroll = useRef(
    Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })
  ).current;

  // Figures arrive already expressed in activeCurrencyId (the report service converts
  // each sale with its exchange rate at sale), so nothing is converted again here.
  const displayAmount = useCallback((amount: number): number => amount, []);

  // Reload every time the tab is focused (a sale, return, expense or stock adjustment made
  // elsewhere changes these numbers); the first load shows the cached snapshot while it runs.
  const hasLoadedRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      loadDashboardData(hasLoadedRef.current);
      hasLoadedRef.current = true;
    }, [currentBusiness?.id, selectedMonth, activeCurrencyId])
  );

  useEffect(() => {
    if (wasOffline && isConnected && currentBusiness?.id) {
      loadDashboardData(true);
    }
  }, [wasOffline, isConnected]);

  const { openModal: openInstantCheckoutModal } = useInstantCheckout();
  const handleNewSale = useCallback(() => {
    // The sheet is mounted once for the whole app, so it opens over the dashboard
    openInstantCheckoutModal();
  }, [openInstantCheckoutModal]);

  const loadDashboardData = async (isRefresh = false) => {
    if (!currentBusiness?.id) {
      console.log('DashboardScreen: No profile ID available, skipping data load');
      setLoading(false);
      return;
    }

    const monthKey = `${selectedMonth.getFullYear()}_${selectedMonth.getMonth() + 1}_${activeCurrencyId || 'default'}`;
    const businessId = currentBusiness.id;

    if (!isRefresh) {
      setLoading(true);
    }

    setError(null);

    // Step 1: the cached snapshot is only for the first paint; a refresh always goes to the server
    const cachedStats = isRefresh ? null : await dataCache.get<DashboardStats>(`dashboard_stats_${monthKey}`, businessId);
    if (cachedStats) {
      const cachedProducts = await dataCache.get<TopProduct[]>(`dashboard_top_products_${monthKey}`, businessId);
      const cachedCustomers = await dataCache.get<TopCustomer[]>(`dashboard_top_customers_${monthKey}`, businessId);
      setStats(cachedStats.data);
      setTopProducts(cachedProducts?.data || []);
      setTopCustomers(cachedCustomers?.data || []);
      setLoading(false);
    }

    // Step 2: If offline, stop here
    if (!isConnected) {
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      const year = selectedMonth.getFullYear();
      const month = selectedMonth.getMonth() + 1;

      // Each block stands on its own: a failing top-products query must not throw away fresh totals
      const [statsResult, productsResult, customersResult] = await Promise.allSettled([
        reportsService.getDashboardStats(businessId, year, month, activeCurrencyId || undefined),
        reportsService.getTopProducts(businessId, 3, year, month, activeCurrencyId || undefined),
        reportsService.getTopCustomers(businessId, 3, year, month, activeCurrencyId || undefined)
      ]);

      if (statsResult.status === 'fulfilled' && statsResult.value) {
        setStats(statsResult.value);
        setError(null);
        await dataCache.set(`dashboard_stats_${monthKey}`, businessId, statsResult.value);
      }
      if (productsResult.status === 'fulfilled') {
        setTopProducts(productsResult.value);
        await dataCache.set(`dashboard_top_products_${monthKey}`, businessId, productsResult.value);
      }
      if (customersResult.status === 'fulfilled') {
        setTopCustomers(customersResult.value);
        await dataCache.set(`dashboard_top_customers_${monthKey}`, businessId, customersResult.value);
      }

      const failure = [statsResult, productsResult, customersResult].find(r => r.status === 'rejected') as PromiseRejectedResult | undefined;
      if (failure) throw failure.reason;
    } catch (err) {
      console.error('Error loading dashboard data:', err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to load dashboard data';
      // Say so even when a cached snapshot is on screen, so stale numbers are never mistaken for fresh ones
      if (!stats && !cachedStats) setError(errorMessage);
      if (Platform.OS !== 'web') {
        showNetworkAwareError(err, t('common.error'), errorMessage, isConnected);
      }
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadDashboardData(true);
  };

  const handleProductSave = () => {
    setShowProductForm(false);
    loadDashboardData(); // Refresh stats
    getStarted.reload();
  };

  const handleImportDone = () => {
    setImportProduct(null);
    loadDashboardData();
  };

  const handleCustomerSave = () => {
    setShowCustomerForm(false);
    loadDashboardData(); // Refresh stats
  };

  const handleSaleComplete = () => {
    setShowSalesForm(false);
    loadDashboardData(); // Refresh stats
  };

  // Each dashboard card opens its own breakdown, for the month and currency on screen
  const openMetric = (metric: string) => {
    router.push({
      pathname: '/reports/metric',
      params: {
        metric,
        year: String(selectedMonth.getFullYear()),
        month: String(selectedMonth.getMonth() + 1),
        ...(activeCurrencyId ? { currencyId: activeCurrencyId } : {}),
      },
    } as any);
  };

  const handleViewReports = () => {
    router.push('/reports');
  };

  const handleLowStockPress = () => {
    // Use router.navigate instead of router.push to properly handle tab navigation
    router.navigate('/(app)/(tabs)/inventory/low-stock');
  };

  const StatCard = ({ 
    title, 
    value, 
    icon, 
    color = '#2563eb',
    trend,
    onPress
  }: {
    title: string;
    value: string;
    icon: React.ReactNode;
    color?: string;
    trend?: 'up' | 'down';
    onPress?: () => void;
  }) => (
    <TouchableOpacity onPress={onPress} disabled={!onPress} style={styles.statCardContainer}>
      <Card style={styles.statCard}>
        <View style={styles.statHeader}>
          <View style={[styles.iconContainer, { backgroundColor: color + '20' }]}>
            {icon}
          </View>
          {trend && (
            <View style={styles.trendContainer}>
              {trend === 'up' ? (
                <TrendingUp size={14} color="#059669" />
              ) : (
                <TrendingDown size={14} color="#dc2626" />
              )}
            </View>
          )}
        </View>
        <View style={styles.statContent}>
          <Text style={[styles.statValue, { color: isDark ? '#f9fafb' : '#111827' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {value}
          </Text>
          <Text style={[styles.statTitle, { color: isDark ? '#d1d5db' : '#6b7280' }]} numberOfLines={2}>
            {title}
          </Text>
        </View>
      </Card>
    </TouchableOpacity>
  );

  const TopProductCard = ({ product }: { product: TopProduct }) => (
    <View style={styles.topItemRow}>
      <View style={styles.topItemInfo}>
        <Text style={[styles.topItemName, { color: isDark ? '#f9fafb' : '#111827' }]} numberOfLines={1}>
          {product.name}
        </Text>
        <Text style={[styles.topItemSubtext, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
          {product.quantity} {t('dashboard.sold')}
        </Text>
      </View>
      <View style={styles.topItemValues}>
        <Text style={[styles.topItemValue, { color: '#059669' }]}>
          {formatPrice(displayAmount(product.revenue), activeCurrencyId || undefined)}
        </Text>
        <Text style={[styles.topItemProfit, { color: product.profit >= 0 ? '#059669' : '#dc2626' }]}>
          {t('financials.profit')}: {formatPrice(displayAmount(product.profit), activeCurrencyId || undefined)}
        </Text>
      </View>
    </View>
  );

  const TopCustomerCard = ({ customer }: { customer: TopCustomer }) => (
    <View style={styles.topItemRow} >
      <View style={styles.topItemInfo}>
        <Text style={[styles.topItemName, { color: isDark ? '#f9fafb' : '#111827' }]} numberOfLines={1}>
          {customer.name}
        </Text>
        <Text style={[styles.topItemSubtext, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
          {customer.orderCount} {t('dashboard.orders')}
        </Text>
      </View>
      <Text style={[styles.topItemValue, { color: '#059669' }]}>
        {formatPrice(displayAmount(customer.totalSpent), activeCurrencyId || undefined)}
      </Text>
    </View>
  );

  // Show error state
  if (error && !loading) {
    return (
      <View style={[styles.container, { backgroundColor: isDark ? '#111827' : '#f9fafb' }]}>
        <View style={styles.header}>
          <Text style={[styles.welcomeText, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
            {welcomeLabel},
          </Text>
          <Text style={[styles.businessName, { color: isDark ? '#f9fafb' : '#111827' }]} numberOfLines={1}>
            {currentBusiness?.business_name || t('dashboard.businessOwner')}
          </Text>
        </View>
        
        <View style={styles.errorContainer}>
          <Card style={styles.errorCard}>
            <AlertTriangle size={48} color="#dc2626" style={styles.errorIcon} />
            <Text style={[styles.errorTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
              {t('dashboard.unableToLoad')}
            </Text>
            <Text style={[styles.errorMessage, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
              {error}
            </Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={() => loadDashboardData()}
            >
              <Text style={styles.retryButtonText}>{t('actions.tryAgain')}</Text>
            </TouchableOpacity>
          </Card>
        </View>
      </View>
    );
  }

  // Show no data state when loading is complete but stats is null
  if (!loading && !stats) {
    return (
      <View style={[styles.container, { backgroundColor: isDark ? '#111827' : '#f9fafb' }]}>
        <View style={styles.header}>
          <Text style={[styles.welcomeText, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
            {welcomeLabel},
          </Text>
          <Text style={[styles.businessName, { color: isDark ? '#f9fafb' : '#111827' }]} numberOfLines={1}>
            {currentBusiness?.business_name || t('dashboard.businessOwner')}
          </Text>
        </View>
        
        <View style={styles.errorContainer}>
          <Card style={styles.errorCard}>
            <Package size={48} color="#6b7280" style={styles.errorIcon} />
            <Text style={[styles.errorTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
              {t('dashboard.noData')}
            </Text>
            <Text style={[styles.errorMessage, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
              {t('dashboard.noDataMessage')}
            </Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={() => loadDashboardData()}
            >
              <Text style={styles.retryButtonText}>{t('actions.refresh')}</Text>
            </TouchableOpacity>
          </Card>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#111827' : '#f9fafb' }]}>
    <Animated.ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      onScroll={onScroll}
      scrollEventThrottle={16}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          colors={['#2563eb']} // Android
          // iOS draws its spinner under the status bar here; PullToRefreshIndicator shows instead
          tintColor={Platform.OS === 'ios' ? 'transparent' : '#2563eb'}
        />
      }
    >
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={[styles.welcomeText, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
            {welcomeLabel},
          </Text>
          <Text style={[styles.businessName, { color: isDark ? '#f9fafb' : '#111827' }]} numberOfLines={1}>
            {currentBusiness?.business_name || t('dashboard.businessOwner')}
          </Text>
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity
            style={styles.notificationButton}
            onPress={() => setShowNotifications(true)}
          >
            <Bell size={24} color={isDark ? '#f9fafb' : '#111827'} />
            {unreadCount > 0 && (
              <View style={styles.notificationBadge}>
                <Text style={styles.notificationBadgeText}>
                  {unreadCount > 99 ? '99+' : unreadCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
          <View style={styles.dateAndCurrency}>
            <MonthPicker
              selectedMonth={selectedMonth}
              onMonthChange={setSelectedMonth}
              maxDate={new Date()}
            />
            {currencies.length > 1 && (
              <CurrencyDropdown
                currencies={currencies}
                selectedCurrencyId={activeCurrencyId}
                onSelect={setSelectedCurrencyId}
              />
            )}
          </View>
        </View>
      </View>

      {isOwner && currentBusiness?.id && (
        <GetStartedCard
          businessId={currentBusiness.id}
          progress={getStarted}
          receiptDone={receiptDone}
          onAddProduct={() => setShowProductForm(true)}
          onRecordSale={() => openInstantCheckoutModal()}
          onSetUpReceipt={() => router.push('/settings/business')}
        />
      )}

      <OnlineMenuButton />

      {loading ? (
        <DashboardStatsSkeleton />
      ) : (
        <>
          <View style={styles.statsGrid}>
            <StatCard
              title={t('financials.todayRevenue')}
              onPress={() => openMetric('todayRevenue')}
              value={formatPrice(displayAmount(stats.todayRevenue), activeCurrencyId || undefined)}
              icon={<DollarSign size={20} color="#2563eb" />}
              color="#2563eb"
              trend={stats.todayRevenue > 0 ? "up" : undefined}
            />
            <StatCard
              title={t('financials.monthlyRevenue')}
              onPress={() => openMetric('monthlyRevenue')}
              value={formatPrice(displayAmount(stats.monthlyRevenue), activeCurrencyId || undefined)}
              icon={<TrendingUp size={20} color="#059669" />}
              color="#059669"
              trend={stats.monthlyRevenue > 0 ? "up" : undefined}
            />
            <StatCard
              title={t('dashboard.monthlyCOGS')}
              onPress={() => openMetric('cogs')}
              value={formatPrice(displayAmount(stats.monthlyCOGS), activeCurrencyId || undefined)}
              icon={<Calculator size={20} color="#8b5cf6" />}
              color="#8b5cf6"
            />
            <StatCard
              title={t('financials.grossProfit')}
              onPress={() => openMetric('grossProfit')}
              value={formatPrice(displayAmount(stats.totalProfit), activeCurrencyId || undefined)}
              icon={<DollarSign size={20} color="#059669" />}
              color="#059669"
              trend={stats.totalProfit >= 0 ? "up" : "down"}
            />
            <StatCard
              title={t('expenses.totalExpenses')}
              onPress={() => openMetric('expenses')}
              value={formatPrice(displayAmount(stats.totalExpenses), activeCurrencyId || undefined)}
              icon={<TrendingDown size={20} color="#ea580c" />}
              color="#ea580c"
            />
            <StatCard
              title={t('financials.netProfit')}
              onPress={() => openMetric('netProfit')}
              value={formatPrice(displayAmount(stats.netProfit), activeCurrencyId || undefined)}
              icon={<DollarSign size={20} color={stats.netProfit >= 0 ? "#059669" : "#dc2626"} />}
              color={stats.netProfit >= 0 ? "#059669" : "#dc2626"}
              trend={stats.netProfit >= 0 ? "up" : "down"}
            />
          </View>

          <View style={styles.statsRow}>
            <StatCard
              title={t('dashboard.totalProductsSold')}
              onPress={() => openMetric('productsSold')}
              value={stats.totalProductsSold.toString()}
              icon={<Package size={20} color="#8b5cf6" />}
              color="#8b5cf6"
            />
            <StatCard
              title={t('dashboard.monthlyCustomer')}
              onPress={() => openMetric('customers')}
              value={stats.totalCustomersBought.toString()}
              icon={<Users size={20} color="#06b6d4" />}
              color="#06b6d4"
            />
          </View>

          {/* Share Month Button */}
          {stats.netProfit > 0 && (
            <TouchableOpacity onPress={() => setShowProfitCard(true)} style={styles.shareMonthBtn}>
              <Card style={[styles.shareMonthCard, { borderColor: '#2563eb20' }]}>
                <View style={styles.shareMonthContent}>
                  <Share2 size={20} color="#2563eb" />
                  <Text style={[styles.shareMonthText, { color: isDark ? '#93c5fd' : '#2563eb' }]}>
                    {t('profitCard.shareMonth')}
                  </Text>
                </View>
              </Card>
            </TouchableOpacity>
          )}

          {/* Reports Card */}
          <TouchableOpacity onPress={handleViewReports}>
            <Card style={styles.reportsCard}>
              <View style={styles.reportsContent}>
                <BarChart size={24} color="#2563eb" />
                <View style={styles.reportsText}>
                  <Text style={[styles.reportsTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
                    {t('dashboard.businessReports')}
                  </Text>
                  <Text style={[styles.reportsSubtitle, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
                    {t('dashboard.viewReports')}
                  </Text>
                </View>
              </View>
            </Card>
          </TouchableOpacity>

          {/* Top Products Section */}
          {topProducts.length > 0 && (
            <TouchableOpacity onPress={() => router.push('/top-products')}>
              <Card style={styles.topSection}>
                <Text style={[styles.sectionTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
                  {t('dashboard.topProductsMonth')}
                </Text>
                {topProducts.map((product, index) => (
                  <TopProductCard key={index} product={product} />
                ))}
              </Card>
            </TouchableOpacity>
          )}

          {/* Top Customers Section */}
          {topCustomers.length > 0 && (
            <TouchableOpacity onPress={() => router.push({ pathname: '/top-customers', params: { year: String(selectedMonth.getFullYear()), month: String(selectedMonth.getMonth() + 1) } })}>
              <Card style={styles.topSection}>
                <Text style={[styles.sectionTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
                  {t('dashboard.topCustomersMonth')}
                </Text>
                {topCustomers.map((customer, index) => (
                  <TopCustomerCard key={index} customer={customer} />
                ))}
              </Card>
            </TouchableOpacity>
          )}
        </>
      )}

      {/* Modals */}
      <SheetModal
        visible={showProductForm}
        animationType="slide"
        presentationStyle="pageSheet"
      >
        <ProductForm
          onSave={handleProductSave}
          onRecordImport={setImportProduct}
          onCancel={() => setShowProductForm(false)}
        />
      </SheetModal>

      <SheetModal
        visible={!!importProduct}
        animationType="slide"
        presentationStyle="pageSheet"
      >
        {importProduct && (
          <ImportStockForm
            key={importProduct.id}
            initialProduct={importProduct}
            onComplete={handleImportDone}
            onCancel={() => setImportProduct(null)}
          />
        )}
      </SheetModal>

      <SheetModal
        visible={showCustomerForm}
        animationType="slide"
        presentationStyle="pageSheet"
      >
        <CustomerForm
          onSave={handleCustomerSave}
          onCancel={() => setShowCustomerForm(false)}
        />
      </SheetModal>

      <SheetModal
        visible={showSalesForm}
        animationType="slide"
        presentationStyle="pageSheet"
      >
        <SalesForm
          onComplete={handleSaleComplete}
          onCancel={() => setShowSalesForm(false)}
        />
      </SheetModal>


      {stats && (
        <ProfitCard
          visible={showProfitCard}
          onClose={() => setShowProfitCard(false)}
          data={{
            businessName: currentBusiness?.business_name || '',
            period: format(selectedMonth, 'MMMM yyyy'),
            profit: displayAmount(stats.netProfit),
            revenue: displayAmount(stats.monthlyRevenue),
            salesCount: stats.totalProductsSold,
            topProductName: topProducts[0]?.name,
            growthPercent: undefined,
            currencySymbol: getSymbol(activeCurrencyId || undefined),
          }}
        />
      )}
      <NotificationModal
        visible={showNotifications}
        onClose={() => setShowNotifications(false)}
      />
    </Animated.ScrollView>
    <PullToRefreshIndicator
      scrollY={scrollY}
      refreshing={refreshing}
      topInset={insets.top}
      contentTop={styles.content.paddingTop}
      label={t('common.pullToRefresh')}
      refreshingLabel={t('common.refreshing')}
      color="#2563eb"
      textColor={isDark ? '#d1d5db' : '#6b7280'}
    />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingTop: 60,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 24,
    gap: 12,
  },
  headerLeft: {
    flex: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingTop: 4,
  },
  dateAndCurrency: {
    gap: 6,
  },
  notificationButton: {
    position: 'relative',
    padding: 8,
  },
  notificationBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: '#dc2626',
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  notificationBadgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  welcomeText: {
    fontSize: 16,
  },
  businessName: {
    fontSize: 24,
    fontWeight: 'bold',
    marginTop: 4,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorCard: {
    padding: 24,
    alignItems: 'center',
    maxWidth: 400,
    width: '100%',
  },
  errorIcon: {
    marginBottom: 16,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8,
    textAlign: 'center',
  },
  errorMessage: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 20,
  },
  retryButton: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  retryButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 16,
    gap: 8,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
    gap: 8,
  },
  statCardContainer: {
    flexBasis: '47%',
    flexGrow: 1,
    minWidth: 0,
  },
  statCard: {
    padding: 12,
    minHeight: 100,
  },
  statHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  iconContainer: {
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trendContainer: {
    padding: 2,
  },
  statContent: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  statValue: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 2,
  },
  statTitle: {
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 14,
  },
  reportsCard: {
    marginBottom: 16,
    padding: 16,
  },
  reportsContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  reportsText: {
    marginLeft: 12,
    flex: 1,
  },
  reportsTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 2,
  },
  reportsSubtitle: {
    fontSize: 14,
  },
  alertCard: {
    marginBottom: 16,
    padding: 16,
  },
  alertContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  alertText: {
    marginLeft: 12,
    flex: 1,
  },
  alertTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 2,
  },
  alertSubtitle: {
    fontSize: 14,
  },
  topSection: {
    padding: 16,
    marginBottom: 16,
  },
  topItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  topItemInfo: {
    flex: 1,
    marginRight: 12,
  },
  topItemName: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 2,
  },
  topItemSubtext: {
    fontSize: 12,
  },
  topItemValues: {
    alignItems: 'flex-end',
  },
  topItemValue: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  topItemProfit: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  quickActions: {
    padding: 16,
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  actionsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  actionButton: {
    alignItems: 'center',
    padding: 16,
    flex: 1,
  },
  actionIconContainer: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  actionText: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
  },
  errorText: {
    fontSize: 16,
    textAlign: 'center',
    margin: 20,
  },
  shareMonthBtn: {
    marginBottom: 12,
  },
  shareMonthCard: {
    borderWidth: 1,
    borderColor: '#2563eb20',
  },
  shareMonthContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    gap: 8,
  },
  shareMonthText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
