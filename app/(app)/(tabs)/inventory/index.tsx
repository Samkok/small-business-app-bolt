import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
  FlatList,
  RefreshControl,
  ActivityIndicator,
  TextInput,
  Animated,
  Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { productInsightService } from '@/src/services/productInsight';
import { PlanningSettings } from '@/src/utils/inventoryPlanning';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/src/context/ThemeContext';
import { useAuth } from '@/src/context/AuthContext';
import { Card } from '@/src/components/ui/Card';
import { Button } from '@/src/components/ui/Button';
import { LoadingSpinner } from '@/src/components/ui/LoadingSpinner';
import { SkeletonProductCard, SkeletonCard, SkeletonLoader, SkeletonList } from '@/src/components/ui/SkeletonLoader';
import { ProductCard } from '@/src/components/products/ProductCard';
import { BatchHistoryCard } from '@/src/components/inventory/BatchHistoryCard';
import AddProductFlow, { ProductFlowResult } from '@/src/components/products/AddProductFlow';
import { BottomSheet } from '@/src/components/ui/BottomSheet';
import ImportStockForm from '@/src/components/inventory/ImportStockForm';
import { ReceiveBatchSheet, ReceiveBatchResult } from '@/src/components/inventory/ReceiveBatchSheet';
import { receivedMessage } from '@/src/utils/batchStatus';
import EditBatchForm from '@/src/components/inventory/EditBatchForm';
import BarcodeScanner from '@/src/components/inventory/BarcodeScanner';
import { Package, Plus, Search, ChartBar as BarChart3, TriangleAlert as AlertTriangle, Barcode, History, Archive, ArrowUp, X, Trash2, SquareCheck as CheckSquare, Square, Filter, Calendar, ArrowDown, ShoppingCart, Clock, CalendarDays, Sparkles, Layers, Download, ClipboardList, PackageMinus, Truck, ChevronRight, Ellipsis as MoreHorizontal } from 'lucide-react-native';
import { productService } from '@/src/services/products';
import { batchImportService } from '@/src/services/batchImport';
import { productTransactionService } from '@/src/services/productTransactions';
import { supabase } from '@/src/config/supabase';
import { InstantCheckoutWidget } from '@/src/components/checkout/InstantCheckoutWidget';
import { unitService, Unit, ProductUnit } from '@/src/services/units';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useCurrencyContext } from '@/src/context/CurrencyContext';
import { fetchProductsForExport, buildProductsCsv, buildProductsBarcodeHtml, shareProductsBarcodePdf } from '@/src/services/productBarcodeExport';
import { showNetworkAwareError } from '@/src/utils/offlineAlert';
import { useNetwork } from '@/src/context/NetworkContext';
import { dataCache } from '@/src/lib/dataCache';
import { SheetModal } from '@/src/components/ui/SheetModal';

const PRODUCTS_PER_PAGE = 5;

/** One half of the Products | Imports switch at the top of the screen. */
function SegmentButton({ label, count, badge, active, onPress, isDark }: {
  label: string; count?: number; badge?: number; active: boolean; onPress: () => void; isDark: boolean;
}) {
  return (
    <TouchableOpacity
      style={[styles.segment, active && { backgroundColor: isDark ? '#1f2937' : '#ffffff' }, active && styles.segmentActive]}
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
    >
      <Text style={[styles.segmentText, { color: active ? (isDark ? '#f9fafb' : '#111827') : (isDark ? '#9ca3af' : '#6b7280') }]}>
        {label}{count != null ? ` ${count}` : ''}
      </Text>
      {!!badge && (
        <View style={styles.segmentBadge}>
          <Text style={styles.segmentBadgeText}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

/** A row of the "More" sheet: the tools that used to sit above the product list. */
function MenuRow({ icon, label, hint, onPress, isDark }: {
  icon: React.ReactNode; label: string; hint?: string; onPress: () => void; isDark: boolean;
}) {
  return (
    <TouchableOpacity style={[styles.menuRow, { borderBottomColor: isDark ? '#374151' : '#f3f4f6' }]} onPress={onPress} accessibilityRole="button">
      {icon}
      <View style={{ flex: 1 }}>
        <Text style={[styles.menuRowLabel, { color: isDark ? '#f9fafb' : '#111827' }]}>{label}</Text>
        {!!hint && <Text style={[styles.menuRowHint, { color: isDark ? '#9ca3af' : '#6b7280' }]}>{hint}</Text>}
      </View>
      <ChevronRight size={18} color={isDark ? '#6b7280' : '#9ca3af'} />
    </TouchableOpacity>
  );
}

export default function InventoryScreen() {
  const [activeTab, setActiveTab] = useState<'products' | 'history'>('products');
  const [products, setProducts] = useState<any[]>([]);
  const [filteredProducts, setFilteredProducts] = useState<any[]>([]);
  const [batchHistory, setBatchHistory] = useState<any[]>([]);
  const [filteredBatchHistory, setFilteredBatchHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showProductForm, setShowProductForm] = useState(false);
  const [showImportForm, setShowImportForm] = useState(false);
  // Product the import form opens with ("Record import" after creating it)
  const [importProduct, setImportProduct] = useState<any>(null);
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [batchSearchQuery, setBatchSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isBatchSearching, setIsBatchSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [deletingImport, setDeletingImport] = useState<string | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<string | null>(null);
  const [selectedBatches, setSelectedBatches] = useState<Set<string>>(new Set());
  const [showEditBatchForm, setShowEditBatchForm] = useState(false);
  const [selectedBatchForEdit, setSelectedBatchForEdit] = useState<any>(null);
  const [isMultiSelectMode, setIsMultiSelectMode] = useState(false);
  const [bulkDeleteLoading, setBulkDeleteLoading] = useState(false);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  // The order being marked as arrived in the receive sheet
  const [receivingBatch, setReceivingBatch] = useState<any>(null);
  // "More" sheet: archived products and the stock tools; the chosen action runs once it has closed
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const pendingMenuAction = useRef<(() => void) | null>(null);
  const editAfterReceiveSheet = useRef<any>(null);
  const [unitGroupsCache, setUnitGroupsCache] = useState<Record<string, Unit[]>>({});
  const [unitPricesCache, setUnitPricesCache] = useState<Record<string, ProductUnit[]>>({});

  // Pagination states
  const [currentPage, setCurrentPage] = useState(0);
  const [hasMoreProducts, setHasMoreProducts] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [totalProducts, setTotalProducts] = useState(0);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [mustOrderCount, setMustOrderCount] = useState(0);

  // Archived products states
  const [showArchived, setShowArchived] = useState(false);
  const [archivedProducts, setArchivedProducts] = useState<any[]>([]);
  const [filteredArchivedProducts, setFilteredArchivedProducts] = useState<any[]>([]);
  const [totalArchivedProducts, setTotalArchivedProducts] = useState(0);
  const [unarchivingProduct, setUnarchivingProduct] = useState<string | null>(null);

  // Export states
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportFields, setExportFields] = useState({ name: true, price: true, cost: false, qty: false, barcode: true });
  // PDF draws each barcode as a scannable Code 128 image; CSV can only carry the value.
  const [exportFormat, setExportFormat] = useState<'pdf' | 'csv'>('pdf');
  const [exporting, setExporting] = useState(false);
  
  const router = useRouter();
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const { getSymbol } = useCurrencyContext();
  const { currentBusiness } = useAuth();
  const { isConnected, wasOffline } = useNetwork();
  const flatListRef = useRef<FlatList>(null);
  const historyFlatListRef = useRef<FlatList>(null);
  const scrollY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    loadData();
  }, []);

  // Auto-refetch when coming back online
  useEffect(() => {
    if (wasOffline && isConnected) {
      loadData(true);
    }
  }, [wasOffline, isConnected]);


  useEffect(() => {
    if (searchQuery.trim() === '') {
      setIsSearching(false);
      setSearchResults([]);
      if (showArchived) {
        setFilteredArchivedProducts(archivedProducts);
      } else {
        setFilteredProducts(products);
      }
    } else {
      handleSearch();
    }
  }, [searchQuery, products, archivedProducts, showArchived]);

  useEffect(() => {
    filterBatchHistory();
  }, [batchHistory, batchSearchQuery, sortOrder]);

  // Badge on "View Insight": how many products Product Insight says to order now.
  // Uses the same saved settings and classification as the insight page so the two
  // always agree. Runs in the background and never blocks the product list.
  const loadMustOrderCount = useCallback(async () => {
    if (!currentBusiness?.id) return;
    try {
      const saved = await productInsightService.getSettings(currentBusiness.id);
      const settings = { ...productInsightService.getDefaultSettings(), ...(saved || {}) };
      const { startDate, endDate, lookbackDays } = productInsightService.getDateRange(settings);
      const { products: insightProducts, demandByProduct, windowStart } = await productInsightService.fetchProductsAndSales(
        currentBusiness.id, startDate, endDate
      );
      const summary = productInsightService.classifyProducts(
        insightProducts, demandByProduct, settings as unknown as PlanningSettings, lookbackDays, windowStart
      );
      setMustOrderCount(summary.categoryCounts.must_order || 0);
    } catch {
      setMustOrderCount(0);
    }
  }, [currentBusiness?.id]);

  // Refetch whenever the tab regains focus (after a sale, a stock count, an adjustment, an import
  // or a cost change made on another screen); the mount effect covers the first focus.
  const focusedOnceRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      loadMustOrderCount();
      if (focusedOnceRef.current) loadData(true);
      focusedOnceRef.current = true;
    }, [loadMustOrderCount, currentBusiness?.id])
  );

  const loadData = async (isRefresh = false) => {
    if (!currentBusiness?.id) return;

    if (!isRefresh) {
      setLoading(true);
    }

    // Cache-first: restore from cache immediately
    if (!isRefresh) {
      try {
        const cachedProducts = await dataCache.get<any[]>('products', currentBusiness.id);
        const cachedMeta = await dataCache.get<{ batchHistory: any[]; totalProducts: number; lowStockCount: number; totalArchivedProducts: number }>('inventory_meta', currentBusiness.id);
        if (cachedProducts) {
          setProducts(cachedProducts.data);
          setFilteredProducts(cachedProducts.data);
        }
        if (cachedMeta) {
          setBatchHistory(cachedMeta.data.batchHistory);
          setFilteredBatchHistory(cachedMeta.data.batchHistory);
          setTotalProducts(cachedMeta.data.totalProducts);
          setLowStockCount(cachedMeta.data.lowStockCount);
          setTotalArchivedProducts(cachedMeta.data.totalArchivedProducts);
        }
        if (cachedProducts || cachedMeta) {
          setLoading(false);
        }
      } catch {}
    }

    // If offline, stop here - display cached data only
    if (!isConnected) {
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      const [batchData, totalCount, lowStockProducts, archivedCount] = await Promise.all([
        batchImportService.getBatchImports(currentBusiness.id),
        productService.getProductsCount(currentBusiness.id),
        productService.getLowStockProducts(currentBusiness.id),
        productService.getArchivedProductsCount(currentBusiness.id)
      ]);

      setBatchHistory(batchData);
      setFilteredBatchHistory(batchData);
      setTotalProducts(totalCount);
      setLowStockCount(lowStockProducts.length);
      setTotalArchivedProducts(archivedCount);

      // Cache metadata
      dataCache.set('inventory_meta', currentBusiness.id, {
        batchHistory: batchData,
        totalProducts: totalCount,
        lowStockCount: lowStockProducts.length,
        totalArchivedProducts: archivedCount,
      }).catch(() => {});

      // Reset pagination and load first page of products
      if (isRefresh) {
        setCurrentPage(0);
        setHasMoreProducts(true);
        if (showArchived) {
          await loadArchivedProducts(0, true);
        } else {
          await loadProducts(0, true);
        }
      } else {
        if (showArchived) {
          await loadArchivedProducts(0, false);
        } else {
          await loadProducts(0, false);
        }
      }
    } catch (error) {
      console.error('Error loading data:', error);
      showNetworkAwareError(error, t('common.error'), 'Failed to load inventory data', isConnected);
    } finally {
      if (isRefresh) {
        setRefreshing(false);
      } else {
        setLoading(false);
      }
    }
  };

  const loadProducts = async (page: number, reset: boolean = false) => {
    if (!currentBusiness?.id) return;
    if (!isConnected) return;

    try {
      const offset = page * PRODUCTS_PER_PAGE;
      const productsData = await productService.getProducts(currentBusiness.id, PRODUCTS_PER_PAGE, offset);
      
      if (reset) {
        setProducts(productsData);
        setFilteredProducts(productsData);
      } else {
        // Use functional update to ensure we're working with the latest state
        setProducts(prevProducts => {
          const combined = [...prevProducts, ...productsData];
          
          // Deduplicate by `id`
          const uniqueById = Array.from(
            new Map(combined.map(item => [item.id, item])).values()
          );
          
          return uniqueById;
        });
        
        // Also update filtered products if not searching
        if (!isSearching) {
          setFilteredProducts(prevFiltered => {
            const combined = [...prevFiltered, ...productsData];
            
            // Deduplicate by `id`
            const uniqueById = Array.from(
              new Map(combined.map(item => [item.id, item])).values()
            );
            
            return uniqueById;
          });
        }
      }
      
      setHasMoreProducts(productsData.length === PRODUCTS_PER_PAGE);
      setCurrentPage(page);

      // Load units and per-product unit prices for multi-unit products
      const multiUnitProducts = productsData.filter((p: any) => p.unit_group_id);
      if (multiUnitProducts.length > 0) {
        const newUnitEntries: Record<string, Unit[]> = {};
        const newPriceEntries: Record<string, ProductUnit[]> = {};
        await Promise.all(
          multiUnitProducts.map(async (p: any) => {
            try {
              const [units, prices] = await Promise.all([
                unitService.getUnits(p.unit_group_id),
                unitService.getProductUnits(p.id),
              ]);
              newUnitEntries[p.unit_group_id] = units;
              newPriceEntries[p.id] = prices;
            } catch {
              // silently ignore
            }
          })
        );
        if (Object.keys(newUnitEntries).length > 0) {
          setUnitGroupsCache(prev => ({ ...prev, ...newUnitEntries }));
        }
        if (Object.keys(newPriceEntries).length > 0) {
          setUnitPricesCache(prev => ({ ...prev, ...newPriceEntries }));
        }
      }

      // Cache first page products (up to 50)
      if (reset && currentBusiness?.id) {
        dataCache.set('products', currentBusiness.id, productsData.slice(0, 50)).catch(() => {});
      }
    } catch (error) {
      console.error('Error loading products:', error);
      showNetworkAwareError(error, t('common.error'), 'Failed to load products', isConnected);
    }
  };

  const loadArchivedProducts = async (page: number, reset: boolean = false) => {
    if (!currentBusiness?.id) return;
    if (!isConnected) return;

    try {
      const offset = page * PRODUCTS_PER_PAGE;
      const productsData = await productService.getArchivedProducts(currentBusiness.id, PRODUCTS_PER_PAGE, offset);

      if (reset) {
        setArchivedProducts(productsData);
        setFilteredArchivedProducts(productsData);
      } else {
        setArchivedProducts(prevProducts => {
          const combined = [...prevProducts, ...productsData];
          const uniqueById = Array.from(
            new Map(combined.map(item => [item.id, item])).values()
          );
          return uniqueById;
        });

        if (!isSearching) {
          setFilteredArchivedProducts(prevFiltered => {
            const combined = [...prevFiltered, ...productsData];
            const uniqueById = Array.from(
              new Map(combined.map(item => [item.id, item])).values()
            );
            return uniqueById;
          });
        }
      }

      setHasMoreProducts(productsData.length === PRODUCTS_PER_PAGE);
      setCurrentPage(page);
    } catch (error) {
      console.error('Error loading archived products:', error);
      showNetworkAwareError(error, t('common.error'), 'Failed to load archived products', isConnected);
    }
  };

  const loadMoreProducts = useCallback(async () => {
    if (loadingMore || !hasMoreProducts || isSearching || !isConnected) return;

    setLoadingMore(true);
    try {
      if (showArchived) {
        await loadArchivedProducts(currentPage + 1);
      } else {
        await loadProducts(currentPage + 1);
      }
    } finally {
      setLoadingMore(false);
    }
  }, [currentPage, hasMoreProducts, loadingMore, currentBusiness?.id, isSearching, showArchived]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setSearchQuery('');
    setBatchSearchQuery('');
    setSelectedBatches(new Set());
    setIsMultiSelectMode(false);
    await loadData(true);
  };

  const handleProductSave = (result: ProductFlowResult) => {
    setShowProductForm(false);
    setSelectedProduct(null);
    // Stock added in step 2 (or a restock): stock, imports and the on-the-way count all moved
    if (result.stockAdded) {
      if (result.created) setTotalProducts(prev => prev + 1);
      loadData(true);
      return;
    }
    // Refresh the current page to show updated product
    loadProducts(0, true);
    // A changed minimum or stock moves the low-stock badge
    if (currentBusiness?.id) {
      productService.getLowStockProducts(currentBusiness.id).then(p => setLowStockCount(p.length)).catch(() => {});
    }
    // Update total count
    if (!selectedProduct) {
      setTotalProducts(prev => prev + 1);
    }
  };

  const handleEditBatch = (batch: any) => {
    setSelectedBatchForEdit(batch);
    setShowEditBatchForm(true);
  };

  const handleMultiImportComplete = () => {
    setShowImportForm(false);
    setImportProduct(null);
    loadData();
  };


  const handleEditProduct = (product: any) => {
    setSelectedProduct(product);
    setShowProductForm(true);
  };

  const handleViewDetails = (product: any) => {
    router.push(`/inventory/product-details?productId=${product.id}`);
  };

  const handleDeleteProduct = async (product: any) => {
    if (!currentBusiness?.id) return;

    try {
      setDeletingProduct(product.id);
      const transactionCheck = await productTransactionService.checkProductTransactions(product.id);

      const summary = productTransactionService.getTransactionSummary(transactionCheck);

      const message = transactionCheck.hasTransactions
        ? t('inventory.archiveProductMessage', { summary })
        : t('inventory.deleteProductPermanentlyMessage');

      Alert.alert(
        transactionCheck.hasTransactions ? t('inventory.archiveProductTitle') : t('inventory.deleteProductPermanentlyTitle'),
        message,
        [
          { text: t('actions.cancel'), style: 'cancel', onPress: () => setDeletingProduct(null) },
          {
            text: transactionCheck.hasTransactions ? t('actions.archive') : t('actions.delete'),
            style: 'destructive',
            onPress: async () => {
              try {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) throw new Error('User not authenticated');

                const result = await productService.deleteProduct(product.id, user.id);

                const successMessage = result.type === 'archived'
                  ? t('inventory.productArchivedSuccess')
                  : t('inventory.productDeletedSuccess');

                Alert.alert(t('common.success'), successMessage);

                // Refresh product list
                await loadData(true);
              } catch (error) {
                console.error('Error deleting product:', error);
                Alert.alert(t('common.error'), t('inventory.deleteProductError'));
              } finally {
                setDeletingProduct(null);
              }
            },
          },
        ]
      );
    } catch (error) {
      console.error('Error checking product transactions:', error);
      Alert.alert('Error', 'Failed to check product status');
      setDeletingProduct(null);
    }
  };

  const handleMarkAsArrived = (batch: any) => {
    if (batch.status === 'completed') {
      Alert.alert(t('inventory.alreadyArrived'), t('receiveBatch.alreadyReceived'));
      return;
    }
    setReceivingBatch(batch);
  };

  const handleBatchReceived = (result: ReceiveBatchResult) => {
    setReceivingBatch(null);
    Alert.alert(t('receiveBatch.doneTitle'), receivedMessage(t, result));
    loadData(true);
  };

  // "Edit the order first": wait for the sheet to slide away, then open the edit form
  const handleEditFromReceiveSheet = () => {
    editAfterReceiveSheet.current = receivingBatch;
    setReceivingBatch(null);
  };

  const handleReceiveSheetDismissed = () => {
    const batch = editAfterReceiveSheet.current;
    editAfterReceiveSheet.current = null;
    if (batch) handleEditBatch(batch);
  };

  const ordersOnTheWay = batchHistory.filter(b => b.status === 'pending').length;

  const handleViewBatchDetails = (batch: any) => {
    router.push(`/inventory/batch-details?batchId=${batch.id}`);
  };

  const handleDeleteBatch = async (batch: any) => {
    Alert.alert(
      t('inventory.deleteBatch'),
      `${t('inventory.deleteBatchMessage')} ${batch.status === 'completed' ? t('inventory.deleteBatchStockWarning') : ''}`,
      [
        { text: t('actions.cancel'), style: 'cancel' },
        { 
          text: t('actions.delete'), 
          style: 'destructive',
          onPress: async () => {
            try {
              setDeletingImport(batch.id);
              await batchImportService.deleteBatchImport(batch.id);
              Alert.alert(t('common.success'), t('inventory.batchDeleteSuccess'));
              loadData();
            } catch (error) {
              console.error('Error deleting batch:', error);
              Alert.alert(t('common.error'), t('inventory.batchDeleteError'));
            } finally {
              setDeletingImport(null);
            }
          }
        },
      ]
    );
  };

  const handleToggleSelectBatch = (batchId: string) => {
    const newSelected = new Set(selectedBatches);
    if (newSelected.has(batchId)) {
      newSelected.delete(batchId);
    } else {
      newSelected.add(batchId);
    }
    setSelectedBatches(newSelected);
  };

  const handleToggleMultiSelectMode = () => {
    setIsMultiSelectMode(!isMultiSelectMode);
    if (!isMultiSelectMode) {
      setSelectedBatches(new Set());
    }
  };

  const handleSelectAllBatches = () => {
    if (selectedBatches.size === filteredBatchHistory.length) {
      // Deselect all
      setSelectedBatches(new Set());
    } else {
      // Select all
      const allBatchIds = filteredBatchHistory.map(item => item.id);
      setSelectedBatches(new Set(allBatchIds));
    }
  };

  const handleBulkDelete = async () => {
    if (selectedBatches.size === 0) {
      Alert.alert(t('inventory.noBatchesSelected'), t('inventory.selectBatchMessage'));
      return;
    }

    Alert.alert(
      t('inventory.deleteSelectedBatches'),
      t('inventory.deleteMultipleBatchesMessage', { count: selectedBatches.size }),
      [
        { text: t('actions.cancel'), style: 'cancel' },
        {
          text: t('actions.delete'),
          style: 'destructive',
          onPress: async () => {
            setBulkDeleteLoading(true);
            try {
              const batchIds = Array.from(selectedBatches);
              let successCount = 0;
              let errorCount = 0;

              // Process deletions sequentially to avoid race conditions
              for (const batchId of batchIds) {
                try {
                  await batchImportService.deleteBatchImport(batchId);
                  successCount++;
                } catch (error) {
                  console.error(`Error deleting batch ${batchId}:`, error);
                  errorCount++;
                }
              }

              if (errorCount === 0) {
                Alert.alert(t('common.success'), t('inventory.batchesDeletedSuccess', { count: successCount }));
              } else {
                Alert.alert(
                  t('inventory.partialSuccess'),
                  t('inventory.partialDeleteMessage', { successCount, errorCount })
                );
              }

              // Reset selection and refresh data
              setSelectedBatches(new Set());
              setIsMultiSelectMode(false);
              loadData();
            } catch (error) {
              console.error('Error in bulk delete operation:', error);
              Alert.alert(t('common.error'), t('inventory.bulkDeleteError'));
            } finally {
              setBulkDeleteLoading(false);
            }
          }
        }
      ]
    );
  };

  const runFromMenu = (action: () => void) => {
    pendingMenuAction.current = action;
    setShowMoreMenu(false);
  };

  const handleShowArchivedFromMenu = () => {
    setActiveTab('products');
    void handleShowArchived();
  };

  const handleLowStockPress = () => {
    router.push('/(app)/(tabs)/inventory/low-stock');
  };

  const handleSearch = async () => {
    if (!currentBusiness?.id || searchQuery.trim() === '') return;

    setIsSearching(true);

    // If offline, filter locally
    if (!isConnected) {
      const query = searchQuery.toLowerCase();
      const localResults = products.filter((p: any) =>
        p.name?.toLowerCase().includes(query) || p.barcode?.toLowerCase().includes(query)
      );
      setSearchResults(localResults);
      setFilteredProducts(localResults);
      return;
    }

    try {
      const results = showArchived
        ? await productService.searchArchivedProducts(currentBusiness.id, searchQuery)
        : await productService.searchProducts(currentBusiness.id, searchQuery);

      setSearchResults(results);

      if (showArchived) {
        setFilteredArchivedProducts(results);
      } else {
        setFilteredProducts(results);
      }
    } catch (error) {
      console.error('Error searching products:', error);
      // Fallback to local filter on error
      const query = searchQuery.toLowerCase();
      const localResults = products.filter((p: any) =>
        p.name?.toLowerCase().includes(query) || p.barcode?.toLowerCase().includes(query)
      );
      setSearchResults(localResults);
      setFilteredProducts(localResults);
    }
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setIsSearching(false);
    setSearchResults([]);
    if (showArchived) {
      setFilteredArchivedProducts(archivedProducts);
    } else {
      setFilteredProducts(products);
    }
  };

  const handleToggleArchiveFilter = async () => {
    const newShowArchived = !showArchived;
    setShowArchived(newShowArchived);
    setSearchQuery('');
    setIsSearching(false);
    setCurrentPage(0);
    setHasMoreProducts(true);

    if (newShowArchived) {
      if (archivedProducts.length === 0) {
        await loadArchivedProducts(0, true);
      }
    }
  };

  const handleShowActive = async () => {
    if (showArchived) {
      setShowArchived(false);
      setSearchQuery('');
      setIsSearching(false);
      setCurrentPage(0);
      setHasMoreProducts(true);
    }
  };

  const handleShowArchived = async () => {
    if (!showArchived) {
      setShowArchived(true);
      setSearchQuery('');
      setIsSearching(false);
      setCurrentPage(0);
      setHasMoreProducts(true);

      if (archivedProducts.length === 0) {
        await loadArchivedProducts(0, true);
      }
    }
  };

  const handleUnarchiveProduct = async (product: any) => {
    if (!currentBusiness?.id) return;

    Alert.alert(
      t('inventory.unarchiveProduct'),
      t('inventory.unarchiveProductMessage', { name: product.name }),
      [
        { text: t('actions.cancel'), style: 'cancel' },
        {
          text: t('actions.unarchive'),
          onPress: async () => {
            try {
              setUnarchivingProduct(product.id);
              const { data: { user } } = await supabase.auth.getUser();
              if (!user) throw new Error('User not authenticated');

              await productService.unarchiveProduct(product.id, user.id);

              Alert.alert(t('common.success'), t('inventory.unarchiveSuccess'));

              await loadData(true);
            } catch (error) {
              console.error('Error unarchiving product:', error);
              Alert.alert(t('common.error'), t('inventory.unarchiveError'));
            } finally {
              setUnarchivingProduct(null);
            }
          },
        },
      ]
    );
  };

  const handleBatchSearch = () => {
    filterBatchHistory();
  };

  const handleClearBatchSearch = () => {
    setBatchSearchQuery('');
    setIsBatchSearching(false);
    setFilteredBatchHistory(batchHistory);
  };

  const filterBatchHistory = () => {
    if (!batchHistory.length) return;
    
    let filtered = [...batchHistory];
    
    // Apply search filter if query exists
    if (batchSearchQuery.trim()) {
      setIsBatchSearching(true);
      filtered = filtered.filter(batch => {
        const batchId = batch.id.toLowerCase();
        const notes = batch.notes?.toLowerCase() || '';
        const query = batchSearchQuery.toLowerCase();
        
        // Search in batch properties
        const batchMatch = batchId.includes(query) || notes.includes(query);
        
        // Search in product names within the batch
        const productMatch = batch.inventory_imports.some(importItem => {
          const productName = importItem.products?.name?.toLowerCase() || '';
          const productBarcode = importItem.products?.barcode?.toLowerCase() || '';
          return productName.includes(query) || productBarcode.includes(query);
        });
        
        return (
          batchMatch || productMatch ||
          batch.total_batch_cost.toString().includes(query)
        );
      });
    } else {
      setIsBatchSearching(false);
    }
    
    // Orders still on the way come first, so they are never buried; then the chosen date order
    filtered.sort((a, b) => {
      const waitingA = a.status === 'pending' ? 0 : 1;
      const waitingB = b.status === 'pending' ? 0 : 1;
      if (waitingA !== waitingB) return waitingA - waitingB;
      const dateA = new Date(a.created_at).getTime();
      const dateB = new Date(b.created_at).getTime();
      return sortOrder === 'newest' ? dateB - dateA : dateA - dateB;
    });
    
    setFilteredBatchHistory(filtered);
  };

  const toggleSortOrder = () => {
    setSortOrder(sortOrder === 'newest' ? 'oldest' : 'newest');
  };

  const handleBarcodeScanned = async (barcode: string) => {
    setShowBarcodeScanner(false);
    
    // Simply set the search query to the scanned barcode
    setSearchQuery(barcode);
    setIsSearching(true);
  };

  const scrollToTop = () => {
    if (flatListRef.current) {
      flatListRef.current.scrollToOffset({ offset: 0, animated: true });
    }
  };

  const scrollHistoryToTop = () => {
    if (historyFlatListRef.current) {
      historyFlatListRef.current.scrollToOffset({ offset: 0, animated: true });
    }
  };

  const handleScroll = Animated.event(
    [{ nativeEvent: { contentOffset: { y: scrollY } } }],
    { 
      useNativeDriver: false,
      listener: (event: any) => {
        const offsetY = event.nativeEvent.contentOffset.y;
        setShowBackToTop(offsetY > 200);
      }
    }
  );


  const handleExportProducts = async () => {
    if (!currentBusiness?.id) return;

    setExporting(true);
    try {
      const rows = await fetchProductsForExport(currentBusiness.id);
      if (rows.length === 0) {
        Alert.alert(t('common.error'), 'No products to export');
        return;
      }

      const baseName = `products_${currentBusiness.business_name?.replace(/\s+/g, '_') || 'export'}`;

      if (exportFormat === 'pdf') {
        const html = buildProductsBarcodeHtml(rows, exportFields, {
          businessName: currentBusiness.business_name || undefined,
          currencySymbol: getSymbol(),
        });
        await shareProductsBarcodePdf(html, `${baseName}.pdf`);
        setShowExportModal(false);
        return;
      }

      const csv = buildProductsCsv(rows, exportFields);
      const fileName = `${baseName}.csv`;
      const fileUri = FileSystem.documentDirectory + fileName;

      await FileSystem.writeAsStringAsync(fileUri, csv, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      if (Platform.OS === 'web') {
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        link.click();
        URL.revokeObjectURL(url);
      } else {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'text/csv',
          UTI: 'public.comma-separated-values-text',
        });
      }

      setShowExportModal(false);
    } catch (error) {
      console.error('Error exporting products:', error);
      Alert.alert(t('common.error'), 'Failed to export products');
    } finally {
      setExporting(false);
    }
  };

  const renderProductItem = ({ item }: { item: any }) => (
    <ProductCard
      product={item}
      onEdit={handleEditProduct}
      onViewDetails={handleViewDetails}
      onDelete={handleDeleteProduct}
      onUnarchive={handleUnarchiveProduct}
      isArchived={showArchived}
      units={item.unit_group_id ? unitGroupsCache[item.unit_group_id] : undefined}
      unitPrices={unitPricesCache[item.id]}
    />
  );

  const renderProductsTab = () => {
    if (loading) {
      return (
        <View style={styles.tabContent}>
          <View style={styles.quickRow}>
            <SkeletonLoader height={40} width="48%" borderRadius={10} />
            <SkeletonLoader height={40} width="48%" borderRadius={10} />
          </View>
          <SkeletonList itemComponent={SkeletonProductCard} itemCount={5} />
        </View>
      );
    }

    // Everything above the list scrolls with it (as a FlatList header element, not a
    // component, so the search field keeps focus while typing). Pinned, the toggles,
    // search, stat cards and tool banners left the list a strip about 200 points tall.
    const listHeader = (
      <View>
        {showArchived && (
          <View style={[styles.archivedBar, { backgroundColor: isDark ? '#1f2937' : '#f3f4f6' }]}>
            <Archive size={18} color={isDark ? '#d1d5db' : '#4b5563'} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.archivedBarTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
                {t('inventoryPage.archivedTitle', { count: totalArchivedProducts })}
              </Text>
              <Text style={[styles.archivedBarHint, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
                {t('inventoryPage.archivedHint')}
              </Text>
            </View>
            <TouchableOpacity onPress={handleShowActive} accessibilityRole="button" style={styles.archivedBarButton}>
              <Text style={styles.archivedBarButtonText}>{t('inventoryPage.backToProducts')}</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.searchContainer}>
          <View style={[styles.searchInputContainer, { backgroundColor: isDark ? '#374151' : '#ffffff' }]}>
            <Search size={20} color={isDark ? '#9ca3af' : '#6b7280'} />
            <TextInput
              style={[styles.searchInput, { color: isDark ? '#f9fafb' : '#111827' }]}
              placeholder={`${t('actions.search')} ${showArchived ? t('inventory.archived').toLowerCase() + ' ' : ''}${t('inventory.products').toLowerCase()}...`}
              placeholderTextColor={isDark ? '#9ca3af' : '#6b7280'}
              value={searchQuery}
              onChangeText={setSearchQuery}
              returnKeyType="search"
              onSubmitEditing={handleSearch}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={handleClearSearch}>
                <X size={20} color={isDark ? '#9ca3af' : '#6b7280'} />
              </TouchableOpacity>
            )}
          </View>
          {!showArchived && (
            <TouchableOpacity
              style={[styles.barcodeButton, { backgroundColor: isDark ? '#374151' : '#ffffff' }]}
              onPress={() => setShowBarcodeScanner(true)}
              accessibilityLabel="Scan barcode"
            >
              <Barcode size={20} color="#2563eb" />
            </TouchableOpacity>
          )}
        </View>

        {/* Two shortcuts instead of stat cards and a tools row (the tools are under More) */}
        {!showArchived && (
          <View style={styles.quickRow}>
            <TouchableOpacity
              style={[styles.quickChip, {
                backgroundColor: lowStockCount > 0 ? (isDark ? '#431407' : '#fff7ed') : (isDark ? '#1f2937' : '#ffffff'),
                borderColor: lowStockCount > 0 ? (isDark ? '#ea580c' : '#fed7aa') : (isDark ? '#374151' : '#e5e7eb'),
              }]}
              onPress={handleLowStockPress}
              accessibilityRole="button"
            >
              <AlertTriangle size={16} color={lowStockCount > 0 ? '#ea580c' : (isDark ? '#9ca3af' : '#6b7280')} />
              <Text style={[styles.quickChipText, { color: lowStockCount > 0 ? '#c2410c' : (isDark ? '#d1d5db' : '#4b5563') }]} numberOfLines={1}>
                {lowStockCount > 0 ? t('inventoryPage.lowStock', { count: lowStockCount }) : t('inventoryPage.noLowStock')}
              </Text>
              <ChevronRight size={14} color={lowStockCount > 0 ? '#ea580c' : (isDark ? '#6b7280' : '#9ca3af')} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.quickChip, { backgroundColor: isDark ? '#1e3a5f' : '#eff6ff', borderColor: isDark ? '#2563eb' : '#bfdbfe' }]}
              onPress={() => router.push('/inventory/product-insight')}
              accessibilityRole="button"
            >
              <Sparkles size={16} color="#2563eb" />
              <Text style={[styles.quickChipText, { color: '#2563eb' }]} numberOfLines={1}>{t('inventoryPage.insight')}</Text>
              {mustOrderCount > 0 && (
                <View style={styles.insightBadge} accessibilityLabel={`${mustOrderCount} products to order`}>
                  <Text style={styles.insightBadgeText}>{mustOrderCount > 99 ? '99+' : mustOrderCount}</Text>
                </View>
              )}
              <ChevronRight size={14} color="#2563eb" />
            </TouchableOpacity>
          </View>
        )}

        {isSearching && (
          <View style={styles.searchResultsHeader}>
            <Text style={[styles.searchResultsText, { color: isDark ? '#f9fafb' : '#111827' }]}>
              {searchResults.length === 0
                ? t('empty.noProductsForQuery', { query: searchQuery })
                : t('search.foundResults', { count: searchResults.length })}
            </Text>
            {searchResults.length > 0 && (
              <TouchableOpacity onPress={handleClearSearch}>
                <Text style={styles.clearSearchText}>{t('actions.clear')}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

      </View>
    );

    return (
      <View style={styles.tabContent}>
        <FlatList
          ref={flatListRef}
          ListHeaderComponent={listHeader}
          data={showArchived ? filteredArchivedProducts : filteredProducts}
          renderItem={renderProductItem}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={['#2563eb']}
              tintColor="#2563eb"
              title={t('actions.refresh')}
              titleColor={isDark ? '#f9fafb' : '#111827'}
            />
          }
          onEndReached={loadMoreProducts}
          onEndReachedThreshold={0.1}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          ListFooterComponent={() => {
            if (loadingMore) {
              return (
                <View style={styles.loadingMore}>
                  <ActivityIndicator size="small" color="#2563eb" />
                  <Text style={[styles.loadingMoreText, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
                    Loading more products...
                  </Text>
                </View>
              );
            }

            const currentProducts = showArchived ? filteredArchivedProducts : filteredProducts;
            if (!hasMoreProducts && currentProducts.length > 0 && !isSearching) {
              return (
                <View style={styles.endOfList}>
                  <Text style={[styles.endOfListText, { color: isDark ? '#9ca3af' : '#9ca3af' }]}>
                    You've reached the end of {showArchived ? 'archived products' : 'your products'}
                  </Text>
                </View>
              );
            }

            return null;
          }}
          ListEmptyComponent={() => (
            <Card style={styles.emptyState}>
              {showArchived ? <Archive size={48} color={isDark ? '#6b7280' : '#9ca3af'} /> : <Package size={48} color={isDark ? '#6b7280' : '#9ca3af'} />}
              <Text style={[styles.emptyTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
                {isSearching ? t('empty.noProductsFound') : (showArchived ? t('empty.noArchivedProducts') : t('empty.noProducts'))}
              </Text>
              <Text style={[styles.emptyText, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
                {isSearching
                  ? t('empty.noProductsSearchMessage', { query: searchQuery, type: showArchived ? t('inventory.archived').toLowerCase() + ' ' : '' })
                  : (showArchived ? t('empty.archivedProductsMessage') : t('empty.addFirstProduct'))}
              </Text>
              {isSearching ? (
                <Button
                  title={t('actions.clearSearch')}
                  onPress={handleClearSearch}
                  style={styles.emptyButton}
                />
              ) : !showArchived ? (
                <Button
                  title={t('inventory.addProduct')}
                  onPress={() => setShowProductForm(true)}
                  style={styles.emptyButton}
                />
              ) : null}
            </Card>
          )}
          contentContainerStyle={(showArchived ? filteredArchivedProducts : filteredProducts).length === 0 ? styles.emptyContainer : styles.productsList}
        />
      </View>
    );
  };

  const renderHistoryTab = () => {
    if (loading) {
      return (
        <View style={styles.tabContent}>
          <SkeletonList 
            itemComponent={() => (
              <SkeletonCard style={{ padding: 16, marginBottom: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
                  <View style={{ flex: 1 }}>
                    <SkeletonLoader height={16} width="70%" style={{ marginBottom: 4 }} />
                    <SkeletonLoader height={12} width="40%" />
                  </View>
                  <SkeletonLoader height={32} width={32} borderRadius={8} />
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                  <SkeletonLoader height={14} width="30%" />
                  <SkeletonLoader height={14} width="30%" />
                  <SkeletonLoader height={14} width="30%" />
                </View>
              </SkeletonCard>
            )}
            itemCount={5}
          />
        </View>
      );
    }

    const renderHistoryItem = ({ item }: { item: any }) => (
      <View style={styles.batchCardContainer}>
        {isMultiSelectMode && (
          <TouchableOpacity
            style={styles.selectCheckbox}
            onPress={() => handleToggleSelectBatch(item.id)}
          >
            {selectedBatches.has(item.id) ? (
              <CheckSquare size={24} color="#2563eb" />
            ) : (
              <Square size={24} color={isDark ? '#9ca3af' : '#6b7280'} />
            )}
          </TouchableOpacity>
        )}
        <View style={[styles.batchCardWrapper, isMultiSelectMode && styles.batchCardWithCheckbox]}>
          <BatchHistoryCard 
            batch={item}
            onEdit={handleEditBatch}
            onDelete={handleDeleteBatch}
            onMarkAsArrived={handleMarkAsArrived}
            onViewDetails={handleViewBatchDetails}
          />
        </View>
      </View>
    );

    const renderHistoryHeader = () => (
      <>
        {/* Search and Filter Bar for Import History */}
        <View style={styles.batchSearchContainer}>
          <View style={[styles.searchInputContainer, { backgroundColor: isDark ? '#374151' : '#ffffff', flex: 1 }]}>
            <Search size={20} color={isDark ? '#9ca3af' : '#6b7280'} />
            <TextInput
              style={[styles.searchInput, { color: isDark ? '#f9fafb' : '#111827' }]}
              placeholder={t('inventory.searchBatches')}
              placeholderTextColor={isDark ? '#9ca3af' : '#6b7280'}
              value={batchSearchQuery}
              onChangeText={setBatchSearchQuery}
              returnKeyType="search"
              onSubmitEditing={handleBatchSearch}
            />
            {batchSearchQuery.length > 0 && (
              <TouchableOpacity onPress={handleClearBatchSearch}>
                <X size={20} color={isDark ? '#9ca3af' : '#6b7280'} />
              </TouchableOpacity>
            )}
          </View>
          
          <TouchableOpacity 
            style={[styles.sortButton, { backgroundColor: isDark ? '#374151' : '#ffffff' }]}
            onPress={toggleSortOrder}
          >
            {sortOrder === 'newest' ? (
              <ArrowDown size={20} color="#2563eb" />
            ) : (
              <ArrowUp size={20} color="#2563eb" />
            )}
          </TouchableOpacity>
        </View>

        {isBatchSearching && (
          <View style={styles.searchResultsHeader}>
            <Text style={[styles.searchResultsText, { color: isDark ? '#f9fafb' : '#111827' }]}>
              {filteredBatchHistory.length === 0 
                ? t('empty.noBatchesForQuery', { query: batchSearchQuery })
                : t('search.foundBatches', { count: filteredBatchHistory.length })}
            </Text>
            <TouchableOpacity onPress={handleClearBatchSearch}>
              <Text style={styles.clearSearchText}>Clear</Text>
            </TouchableOpacity>
          </View>
        )}

        {filteredBatchHistory.length > 0 && (
          <View style={styles.historyActions}>
            <TouchableOpacity 
              style={[
                styles.multiSelectButton, 
                { backgroundColor: isMultiSelectMode ? '#2563eb' : (isDark ? '#374151' : '#f3f4f6') }
              ]}
              onPress={handleToggleMultiSelectMode}
            >
              <CheckSquare size={16} color={isMultiSelectMode ? '#ffffff' : (isDark ? '#f9fafb' : '#374151')} />
              <Text style={[
                styles.multiSelectButtonText, 
                { color: isMultiSelectMode ? '#ffffff' : (isDark ? '#f9fafb' : '#374151') }
              ]}>
                {isMultiSelectMode ? t('actions.cancelSelection') : t('actions.selectMultiple')}
              </Text>
            </TouchableOpacity>

            {isMultiSelectMode && (
              <View style={styles.bulkActionButtons}>
                <TouchableOpacity 
                  style={[
                    styles.bulkActionButton, 
                    { backgroundColor: isDark ? '#374151' : '#f3f4f6' }
                  ]}
                  onPress={handleSelectAllBatches}
                >
                  <Text style={{ color: isDark ? '#f9fafb' : '#374151' }}>
                    {selectedBatches.size === filteredBatchHistory.length ? t('actions.deselectAll') : t('actions.selectAll')}
                  </Text>
                </TouchableOpacity>
                
                <TouchableOpacity 
                  style={[
                    styles.bulkActionButton, 
                    { 
                      backgroundColor: selectedBatches.size > 0 ? '#dc2626' : (isDark ? '#4b5563' : '#e5e7eb'),
                      opacity: selectedBatches.size > 0 ? 1 : 0.5
                    }
                  ]}
                  onPress={handleBulkDelete}
                  disabled={selectedBatches.size === 0 || bulkDeleteLoading}
                >
                  {bulkDeleteLoading ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <>
                      <Trash2 size={16} color="#ffffff" />
                      <Text style={{ color: '#ffffff', marginLeft: 4 }}>
                        {t('actions.delete')} ({selectedBatches.size})
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
      </>
    );

    const renderHistoryEmpty = () => (
      <Card style={styles.emptyState}>
        <Archive size={48} color={isDark ? '#6b7280' : '#9ca3af'} />
        <Text style={[styles.emptyTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
          {isBatchSearching ? t('empty.noMatchingBatches') : t('empty.noImportHistory')}
        </Text>
        <Text style={[styles.emptyText, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
          {isBatchSearching
            ? t('empty.noBatchesSearchMessage', { query: batchSearchQuery })
            : t('empty.importBatchesMessage')
          }
        </Text>
        {isBatchSearching ? (
          <Button
            title={t('actions.clearSearch')}
            onPress={handleClearBatchSearch}
            style={styles.emptyButton}
          />
        ) : (
          <Button
            title={t('inventory.createNewImport')}
            onPress={() => setShowImportForm(true)}
            style={styles.emptyButton}
          />
        )}
      </Card>
    );

    return (
      <View style={styles.tabContent}>
        <FlatList
          ref={historyFlatListRef}
          data={filteredBatchHistory}
          renderItem={renderHistoryItem}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={renderHistoryHeader}
          ListEmptyComponent={renderHistoryEmpty}
          contentContainerStyle={filteredBatchHistory.length === 0 ? styles.emptyContainer : styles.historyList}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={['#2563eb']}
              tintColor="#2563eb"
              title={t('actions.refresh')}
              titleColor={isDark ? '#f9fafb' : '#111827'}
            />
          }
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { y: scrollY } } }],
            { 
              useNativeDriver: false,
              listener: (event: any) => {
                const offsetY = event.nativeEvent.contentOffset.y;
                setShowBackToTop(offsetY > 200);
              }
            }
          )}
          scrollEventThrottle={16}
        />
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#111827' : '#f9fafb' }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: isDark ? '#f9fafb' : '#111827' }]}>
          {t('inventory.title')}
        </Text>
        <TouchableOpacity
          style={[styles.moreButton, { backgroundColor: isDark ? '#374151' : '#ffffff', borderColor: isDark ? '#4b5563' : '#e5e7eb' }]}
          onPress={() => setShowMoreMenu(true)}
          accessibilityRole="button"
          accessibilityLabel={t('inventoryMenu.title')}
        >
          <MoreHorizontal size={20} color={isDark ? '#f9fafb' : '#374151'} />
          <Text style={[styles.moreButtonText, { color: isDark ? '#f9fafb' : '#374151' }]}>{t('inventoryMenu.title')}</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.segmentBar, { backgroundColor: isDark ? '#374151' : '#e5e7eb' }]} accessibilityRole="tablist">
        <SegmentButton
          label={t('inventory.products')}
          count={totalProducts}
          active={activeTab === 'products'}
          onPress={() => setActiveTab('products')}
          isDark={isDark}
        />
        <SegmentButton
          label={t('inventoryPage.imports')}
          badge={ordersOnTheWay}
          active={activeTab === 'history'}
          onPress={() => setActiveTab('history')}
          isDark={isDark}
        />
      </View>

      {/* On the Products tab only: on Imports the orders on the way are already listed first */}
      {ordersOnTheWay > 0 && activeTab === 'products' && (
        <TouchableOpacity
          style={[styles.onTheWayBanner, { backgroundColor: isDark ? '#78350f55' : '#fef3c7' }]}
          activeOpacity={0.8}
          onPress={() => {
            setActiveTab('history');
            setTimeout(scrollHistoryToTop, 50);
          }}
          accessibilityRole="button"
        >
          <Truck size={18} color="#b45309" />
          <View style={{ flex: 1 }}>
            <Text style={styles.onTheWayTitle}>{t('receiveBatch.ordersOnTheWay', { count: ordersOnTheWay })}</Text>
            <Text style={[styles.onTheWayHint, { color: isDark ? '#fcd34d' : '#92400e' }]}>{t('receiveBatch.ordersOnTheWayHint')}</Text>
          </View>
          <ChevronRight size={18} color="#b45309" />
        </TouchableOpacity>
      )}

      <View style={styles.content}>
        {activeTab === 'products' && renderProductsTab()}
        {activeTab === 'history' && renderHistoryTab()}
      </View>

      {showBackToTop && (
        <TouchableOpacity 
          style={[styles.backToTopButton, { backgroundColor: isDark ? '#374151' : '#ffffff' }]}
          onPress={activeTab === 'products' ? scrollToTop : scrollHistoryToTop}
        >
          <ArrowUp size={20} color="#2563eb" />
        </TouchableOpacity>
      )}

      {/* One labelled button: what it adds follows the tab */}
      {!(activeTab === 'products' && showArchived) && !isMultiSelectMode && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => (activeTab === 'products' ? setShowProductForm(true) : setShowImportForm(true))}
          accessibilityRole="button"
        >
          <Plus size={20} color="#ffffff" />
          <Text style={styles.fabText}>
            {activeTab === 'products' ? t('inventory.addProduct') : t('inventoryPage.newImport')}
          </Text>
        </TouchableOpacity>
      )}

      <BottomSheet
        visible={showMoreMenu}
        onClose={() => setShowMoreMenu(false)}
        onDismissed={() => {
          const action = pendingMenuAction.current;
          pendingMenuAction.current = null;
          action?.();
        }}
        backgroundColor={isDark ? '#1f2937' : '#ffffff'}
        header={
          <View style={styles.menuHeader}>
            <Text style={[styles.menuTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>{t('inventoryMenu.title')}</Text>
          </View>
        }
      >
        <View style={styles.menuBody}>
          <MenuRow
            icon={<Archive size={20} color={isDark ? '#d1d5db' : '#4b5563'} />}
            label={t('inventoryMenu.archived', { count: totalArchivedProducts })}
            hint={t('inventoryMenu.archivedHint')}
            onPress={() => runFromMenu(handleShowArchivedFromMenu)}
            isDark={isDark}
          />
          <MenuRow
            icon={<ClipboardList size={20} color="#d97706" />}
            label={t('inventoryMenu.stockCount')}
            hint={t('inventoryMenu.stockCountHint')}
            onPress={() => runFromMenu(() => router.push('/inventory/stock-count'))}
            isDark={isDark}
          />
          <MenuRow
            icon={<PackageMinus size={20} color="#dc2626" />}
            label={t('inventoryMenu.adjustments')}
            hint={t('inventoryMenu.adjustmentsHint')}
            onPress={() => runFromMenu(() => router.push('/inventory/stock-adjustments'))}
            isDark={isDark}
          />
          <MenuRow
            icon={<Layers size={20} color="#0d9488" />}
            label={t('inventoryMenu.unitGroups')}
            hint={t('inventoryMenu.unitGroupsHint')}
            onPress={() => runFromMenu(() => router.push('/inventory/unit-groups'))}
            isDark={isDark}
          />
          <MenuRow
            icon={<Download size={20} color="#059669" />}
            label={t('inventoryMenu.export')}
            hint={t('inventoryMenu.exportHint')}
            onPress={() => runFromMenu(() => setShowExportModal(true))}
            isDark={isDark}
          />
        </View>
      </BottomSheet>

      <SheetModal
        visible={showProductForm}
        animationType="slide"
        presentationStyle="pageSheet"
      >
        <AddProductFlow
          product={selectedProduct}
          onDone={handleProductSave}
          onCancel={() => {
            setShowProductForm(false);
            setSelectedProduct(null);
          }}
        />
      </SheetModal>

      <SheetModal
        visible={showImportForm}
        animationType="slide"
        presentationStyle="pageSheet"
      >
        <ImportStockForm
          key={importProduct?.id ?? 'import'}
          initialProduct={importProduct}
          onComplete={handleMultiImportComplete}
          onCancel={() => {
            setShowImportForm(false);
            setImportProduct(null);
          }}
        />
      </SheetModal>


      <Modal
        visible={showBarcodeScanner}
        animationType="slide"
        onRequestClose={() => setShowBarcodeScanner(false)}
      >
        <BarcodeScanner
          onBarcodeScan={handleBarcodeScanned}
          onClose={() => setShowBarcodeScanner(false)}
        />
      </Modal>

      <SheetModal
        visible={showEditBatchForm}
        animationType="slide"
        presentationStyle="pageSheet"
      >
        <EditBatchForm
          batch={selectedBatchForEdit}
          onComplete={handleRefresh}
          onCancel={() => setShowEditBatchForm(false)}
        />
      </SheetModal>

      <ReceiveBatchSheet
        batchId={receivingBatch?.id ?? null}
        visible={!!receivingBatch}
        onClose={() => setReceivingBatch(null)}
        onReceived={handleBatchReceived}
        onEditOrder={handleEditFromReceiveSheet}
        onDismissed={handleReceiveSheetDismissed}
      />

      {/* Export Products Modal */}
      <Modal
        visible={showExportModal}
        animationType="fade"
        transparent
        onRequestClose={() => setShowExportModal(false)}
      >
        <View style={styles.exportModalOverlay}>
          <View style={[styles.exportModalContent, { backgroundColor: isDark ? '#1f2937' : '#ffffff' }]}>
            <Text style={[styles.exportModalTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
              Export Products
            </Text>
            <Text style={[styles.exportModalSubtitle, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
              Select fields to include in the export
            </Text>

            <View style={styles.exportFieldsList}>
              <TouchableOpacity
                style={[styles.exportFieldRow, { borderColor: isDark ? '#374151' : '#e5e7eb' }]}
                onPress={() => setExportFields(prev => ({ ...prev, name: !prev.name }))}
              >
                {exportFields.name ? (
                  <CheckSquare size={22} color="#2563eb" />
                ) : (
                  <Square size={22} color={isDark ? '#6b7280' : '#9ca3af'} />
                )}
                <Text style={[styles.exportFieldLabel, { color: isDark ? '#f9fafb' : '#111827' }]}>
                  Name
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.exportFieldRow, { borderColor: isDark ? '#374151' : '#e5e7eb' }]}
                onPress={() => setExportFields(prev => ({ ...prev, price: !prev.price }))}
              >
                {exportFields.price ? (
                  <CheckSquare size={22} color="#2563eb" />
                ) : (
                  <Square size={22} color={isDark ? '#6b7280' : '#9ca3af'} />
                )}
                <Text style={[styles.exportFieldLabel, { color: isDark ? '#f9fafb' : '#111827' }]}>
                  Price
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.exportFieldRow, { borderColor: isDark ? '#374151' : '#e5e7eb' }]}
                onPress={() => setExportFields(prev => ({ ...prev, cost: !prev.cost }))}
              >
                {exportFields.cost ? (
                  <CheckSquare size={22} color="#2563eb" />
                ) : (
                  <Square size={22} color={isDark ? '#6b7280' : '#9ca3af'} />
                )}
                <Text style={[styles.exportFieldLabel, { color: isDark ? '#f9fafb' : '#111827' }]}>
                  Cost
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.exportFieldRow, { borderColor: isDark ? '#374151' : '#e5e7eb' }]}
                onPress={() => setExportFields(prev => ({ ...prev, qty: !prev.qty }))}
              >
                {exportFields.qty ? (
                  <CheckSquare size={22} color="#2563eb" />
                ) : (
                  <Square size={22} color={isDark ? '#6b7280' : '#9ca3af'} />
                )}
                <Text style={[styles.exportFieldLabel, { color: isDark ? '#f9fafb' : '#111827' }]}>
                  Quantity
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.exportFieldRow, { borderColor: isDark ? '#374151' : '#e5e7eb' }]}
                onPress={() => setExportFields(prev => ({ ...prev, barcode: !prev.barcode }))}
              >
                {exportFields.barcode ? (
                  <CheckSquare size={22} color="#2563eb" />
                ) : (
                  <Square size={22} color={isDark ? '#6b7280' : '#9ca3af'} />
                )}
                <Text style={[styles.exportFieldLabel, { color: isDark ? '#f9fafb' : '#111827' }]}>
                  Barcode
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.exportModalSubtitle, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
              Format
            </Text>
            <View style={styles.exportFormatRow}>
              {([
                { key: 'pdf', label: 'PDF with barcodes' },
                { key: 'csv', label: 'CSV' },
              ] as const).map(opt => {
                const active = exportFormat === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    style={[
                      styles.exportFormatChip,
                      { borderColor: active ? '#2563eb' : (isDark ? '#374151' : '#e5e7eb'), backgroundColor: active ? '#2563eb' : 'transparent' },
                    ]}
                    onPress={() => setExportFormat(opt.key)}
                  >
                    <Text style={[styles.exportFormatChipText, { color: active ? '#ffffff' : (isDark ? '#d1d5db' : '#374151') }]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.exportModalActions}>
              <TouchableOpacity
                style={[styles.exportModalCancelButton, { borderColor: isDark ? '#374151' : '#e5e7eb' }]}
                onPress={() => setShowExportModal(false)}
              >
                <Text style={[styles.exportModalCancelText, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
                  {t('actions.cancel')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.exportModalExportButton,
                  (!exportFields.name && !exportFields.price && !exportFields.cost && !exportFields.qty && !exportFields.barcode) && { opacity: 0.5 }
                ]}
                onPress={handleExportProducts}
                disabled={exporting || (!exportFields.name && !exportFields.price && !exportFields.cost && !exportFields.qty && !exportFields.barcode)}
              >
                {exporting ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <>
                    <Download size={18} color="#ffffff" />
                    <Text style={styles.exportModalExportText}>Export</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Loading overlay for deleting import */}
      {deletingImport && (
        <View style={styles.loadingOverlay}>
          <LoadingSpinner text="Deleting import record..." />
        </View>
      )}

      {/* Loading overlay for bulk delete */}
      {bulkDeleteLoading && (
        <View style={styles.loadingOverlay}>
          <LoadingSpinner text={`Deleting ${selectedImports.size} import records...`} />
        </View>
      )}

      {/* Loading overlay for deleting product */}
      {deletingProduct && (
        <View style={styles.loadingOverlay}>
          <LoadingSpinner text="Processing..." />
        </View>
      )}

      {/* Loading overlay for unarchiving product */}
      {unarchivingProduct && (
        <View style={styles.loadingOverlay}>
          <LoadingSpinner text="Unarchiving product..." />
        </View>
      )}

      <InstantCheckoutWidget />
    </View>
  );
}

const styles = StyleSheet.create({
  onTheWayBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginTop: -6,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  onTheWayTitle: { fontSize: 14, fontWeight: '700', color: '#b45309' },
  onTheWayHint: { fontSize: 12, marginTop: 1 },
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    paddingTop: 60,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
  },
  headerActions: {
    flexDirection: 'row',
  },
  iconButton: {
    padding: 8,
    marginLeft: 8,
  },
  tabs: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginBottom: 16,
    gap: 8,
  },
  content: {
    flex: 1,
    paddingHorizontal: 16,
  },
  tabContent: {
    flex: 1,
  },
  filterRow: {
    flexDirection: 'row',
    marginBottom: 16,
    gap: 8,
  },
  filterButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  filterButtonText: {
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
  },
  searchContainer: {
    flexDirection: 'row',
    marginBottom: 16,
    gap: 8,
  },
  batchSearchContainer: {
    flexDirection: 'row',
    marginBottom: 16,
    gap: 8,
  },
  searchInputContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 16,
  },
  barcodeButton: {
    width: 48,
    height: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  sortButton: {
    width: 48,
    height: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  searchResultsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  searchResultsText: {
    fontSize: 14,
    fontWeight: '500',
  },
  clearSearchText: {
    fontSize: 14,
    color: '#2563eb',
    fontWeight: '500',
  },
  summaryCards: {
    flexDirection: 'row',
    marginBottom: 10,
    gap: 10,
  },
  summaryCard: {
    flex: 1,
    padding: 14,
  },
  summaryCardInner: {
    flex: 1,
    padding: 14,
  },
  summaryIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  summaryContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryText: {
    marginLeft: 12,
  },
  summaryValue: {
    fontSize: 22,
    fontWeight: '700',
  },
  summaryLabel: {
    fontSize: 12,
    marginBottom: 6,
  },
  summaryAction: {
    fontSize: 11,
    fontWeight: '500',
  },
  alertDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ea580c',
  },
  unitGroupsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
    gap: 8,
  },
  unitGroupsChipText: {
    fontSize: 14,
    fontWeight: '600',
  },
  unitGroupsChipSub: {
    flex: 1,
    fontSize: 12,
  },
  unitGroupsChipArrow: {
    fontSize: 18,
    fontWeight: '300',
  },
  toolsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  toolChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    gap: 6,
  },
  toolChipText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  stockToolsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  stockToolChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  stockToolChipSub: {
    fontSize: 11,
    marginTop: 1,
  },
  insightButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    gap: 5,
  },
  insightButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563eb',
  },
  insightBadge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: '#ea580c',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  insightBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
  },
  alertIndicator: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#ea580c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  productsList: {
    paddingBottom: 120, // the last card's buttons clear the two floating buttons
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  historyList: {
    paddingBottom: 80,
  },
  historyActions: {
    marginBottom: 12,
  },
  multiSelectButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginBottom: 8,
  },
  multiSelectButtonText: {
    fontSize: 14,
    fontWeight: '500',
    marginLeft: 8,
  },
  bulkActionButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  bulkActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    minWidth: 100,
  },
  batchCardContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  selectCheckbox: {
    marginRight: 12,
  },
  batchCardWrapper: {
    flex: 1,
  },
  batchCardWithCheckbox: {
    flex: 1,
  },
  emptyState: {
    alignItems: 'center',
    padding: 40,
    marginTop: 40,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginTop: 16,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  emptyButton: {
    marginTop: 16,
  },
  importButtonCard: {
    padding: 16,
    marginBottom: 16,
  },
  importButtonHeader: {
    marginBottom: 16,
  },
  importButtonTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  importButtonTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginLeft: 8,
  },
  importButtonSubtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  importButton: {
    width: '100%',
  },
  loadingMore: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
  },
  loadingMoreText: {
    marginLeft: 8,
    fontSize: 14,
  },
  endOfList: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  endOfListText: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  fab: {
    position: 'absolute',
    bottom: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#2563eb',
    height: 52,
    paddingHorizontal: 18,
    borderRadius: 26,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  fabText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  moreButton: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 6 },
  moreButtonText: { fontSize: 14, fontWeight: '600' },
  segmentBar: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 12, padding: 3, borderRadius: 10 },
  segment: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: 8 },
  segmentActive: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2, elevation: 1 },
  segmentText: { fontSize: 15, fontWeight: '600' },
  segmentBadge: { backgroundColor: '#d97706', borderRadius: 9, minWidth: 18, height: 18, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  segmentBadgeText: { color: '#ffffff', fontSize: 11, fontWeight: '700' },
  quickRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  quickChip: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 10 },
  quickChipText: { flex: 1, fontSize: 14, fontWeight: '600' },
  archivedBar: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, padding: 12, marginBottom: 12 },
  archivedBarTitle: { fontSize: 15, fontWeight: '700' },
  archivedBarHint: { fontSize: 12, marginTop: 1 },
  archivedBarButton: { paddingVertical: 6, paddingLeft: 6 },
  archivedBarButtonText: { color: '#2563eb', fontSize: 14, fontWeight: '600' },
  menuHeader: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 8 },
  menuTitle: { fontSize: 18, fontWeight: '700' },
  menuBody: { paddingHorizontal: 20, paddingBottom: 32 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  menuRowLabel: { fontSize: 16, fontWeight: '600' },
  menuRowHint: { fontSize: 12, marginTop: 2 },
  backToTopButton: {
    position: 'absolute',
    bottom: 90,
    right: 20,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  exportModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  exportModalContent: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 16,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 12,
  },
  exportModalTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 4,
  },
  exportModalSubtitle: {
    fontSize: 14,
    marginBottom: 20,
  },
  exportFieldsList: {
    gap: 4,
    marginBottom: 24,
  },
  exportFieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    gap: 12,
  },
  exportFieldLabel: {
    fontSize: 16,
    fontWeight: '500',
  },
  exportFormatRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 20,
  },
  exportFormatChip: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  exportFormatChipText: {
    fontSize: 14,
    fontWeight: '600',
  },
  exportModalActions: {
    flexDirection: 'row',
    gap: 12,
  },
  exportModalCancelButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportModalCancelText: {
    fontSize: 15,
    fontWeight: '600',
  },
  exportModalExportButton: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#059669',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  exportModalExportText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ffffff',
  },
});