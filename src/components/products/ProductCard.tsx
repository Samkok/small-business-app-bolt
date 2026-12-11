import React, { useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Pressable, Modal, Image } from 'react-native';
import { useTheme } from '@/src/context/ThemeContext';
import { Card } from '@/src/components/ui/Card';
import { BottomSheet } from '@/src/components/ui/BottomSheet';
import {
  Pencil,
  Info,
  Package,
  TriangleAlert as AlertTriangle,
  X,
  Trash2,
  ArchiveRestore,
  ShoppingCart,
  ChevronDown,
  ChevronUp,
  MoreHorizontal,
} from 'lucide-react-native';
import { OptimizedImage } from '@/src/components/ui/OptimizedImage';
import { useInstantCheckout } from '@/src/context/InstantCheckoutContext';
import { useCurrencyContext } from '@/src/context/CurrencyContext';
import { useTranslation } from '@/src/locales';
import type { Unit, ProductUnit } from '@/src/services/units';

interface ProductCardProps {
  product: {
    id: string;
    name: string;
    price: number;
    description?: string;
    image_url?: string;
    barcode?: string;
    current_stock: number;
    min_stock_level: number;
    cost_per_unit?: number | null;
    is_archived?: boolean;
    archived_at?: string;
    archived_by?: string;
    currency_id?: string | null;
    unit_group_id?: string | null;
  };
  onEdit: (product: any) => void;
  onViewDetails: (product: any) => void;
  /** Leave out to hide Delete from the card's menu. */
  onDelete?: (product: any) => void;
  onUnarchive?: (product: any) => void;
  isArchived?: boolean;
  units?: Unit[];
  unitPrices?: ProductUnit[];
}

interface MenuItemProps {
  icon: React.ReactNode;
  label: string;
  color: string;
  borderColor: string;
  onPress: () => void;
}

function MenuItem({ icon, label, color, borderColor, onPress }: MenuItemProps) {
  return (
    <TouchableOpacity style={[styles.menuItem, { borderBottomColor: borderColor }]} onPress={onPress} accessibilityRole="button">
      {icon}
      <Text style={[styles.menuItemText, { color }]}>{label}</Text>
    </TouchableOpacity>
  );
}

/**
 * One product in the inventory list. Tap the card for details; the small Sell
 * pill puts it in Quick Checkout; Edit and Delete live in the "..." menu so the
 * only big button on the screen is "Add product".
 */
export const ProductCard = React.memo(function ProductCard({ product, onEdit, onViewDetails, onDelete, onUnarchive, isArchived, units, unitPrices }: ProductCardProps) {
  const { isDark } = useTheme();
  const [showImageModal, setShowImageModal] = useState(false);
  const [showUnits, setShowUnits] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  // The sheet stays mounted until its close animation ends; unmounting it early would skip onDismissed (and the chosen action).
  const [menuMounted, setMenuMounted] = useState(false);
  const pendingAction = useRef<(() => void) | null>(null);
  const { addProduct, openModal } = useInstantCheckout();
  const { formatPrice } = useCurrencyContext();
  const { t } = useTranslation();

  const hasVariants = !!(units && units.length > 0);
  const sortedUnits = hasVariants ? units!.slice().sort((a, b) => b.conversion_factor_to_base - a.conversion_factor_to_base) : [];
  const baseUnit = hasVariants ? sortedUnits[sortedUnits.length - 1] : undefined;
  const baseUnitName = baseUnit ? (unitPrices?.find(p => p.unit_id === baseUnit.id)?.name || baseUnit.name) : undefined;

  const stock = product.current_stock;
  const isOutOfStock = stock <= 0;
  const isLowStock = !isOutOfStock && stock <= product.min_stock_level;
  // Stock on the shelf with no cost means profit reports count it at zero cost.
  const hasNoCost = !isArchived && stock > 0 && !(Number(product.cost_per_unit) > 0);

  const stockColor = isOutOfStock ? '#dc2626' : isLowStock ? '#ea580c' : '#059669';
  const stockLabel = isOutOfStock
    ? t('productCard.outOfStock')
    : isLowStock
      ? (baseUnitName ? t('productCard.lowStockUnit', { count: stock, unit: baseUnitName }) : t('productCard.lowStock', { count: stock }))
      : (baseUnitName ? t('productCard.inStockUnit', { count: stock, unit: baseUnitName }) : t('productCard.inStock', { count: stock }));

  const text = isDark ? '#f9fafb' : '#111827';
  const muted = isDark ? '#9ca3af' : '#6b7280';
  const divider = isDark ? '#4b5563' : '#e5e7eb';

  const handleSell = () => {
    addProduct(product);
    openModal();
  };

  // Close the sheet first, then act, so a form opened by the action never fights the closing sheet.
  const runFromMenu = (action: () => void) => {
    pendingAction.current = action;
    setShowMenu(false);
  };

  return (
    <Card style={styles.card} padding={0}>
      <Pressable
        onPress={() => onViewDetails(product)}
        style={({ pressed }) => [styles.pressArea, pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityLabel={product.name}
      >
        <View style={styles.row}>
          {product.image_url ? (
            <Pressable style={styles.imageBox} onPress={() => setShowImageModal(true)}>
              <OptimizedImage source={{ uri: product.image_url }} style={styles.image} resizeMode="cover" alt={product.name} />
            </Pressable>
          ) : (
            <View style={[styles.imageBox, styles.imagePlaceholder, { backgroundColor: isDark ? '#4b5563' : '#f3f4f6' }]}>
              <Package size={24} color={muted} />
            </View>
          )}

          <View style={styles.middle}>
            <Text style={[styles.name, { color: text }]} numberOfLines={2}>{product.name}</Text>

            <View style={styles.priceRow}>
              <Text style={styles.price}>{formatPrice(product.price, product.currency_id ?? undefined)}</Text>
              {baseUnitName ? (
                <Text style={[styles.perUnit, { color: muted }]} numberOfLines={1}>{t('productCard.perUnit', { unit: baseUnitName })}</Text>
              ) : null}
            </View>

            {isArchived ? (
              <Text style={[styles.stockText, { color: muted }]} numberOfLines={1}>
                {product.archived_at
                  ? t('productCard.archivedOn', { date: new Date(product.archived_at).toLocaleDateString() })
                  : t('productCard.archived')}
              </Text>
            ) : (
              <View style={styles.stockRow}>
                <View style={[styles.dot, { backgroundColor: stockColor }]} />
                <Text style={[styles.stockText, { color: stockColor }]} numberOfLines={1}>{stockLabel}</Text>
              </View>
            )}

            {hasNoCost && (
              <View style={[styles.noCostBadge, { backgroundColor: isDark ? '#422006' : '#fef3c7', borderColor: isDark ? '#a16207' : '#fcd34d' }]}>
                <AlertTriangle size={11} color={isDark ? '#fbbf24' : '#b45309'} />
                <Text style={[styles.noCostText, { color: isDark ? '#fbbf24' : '#b45309' }]}>{t('costLedger.noCost')}</Text>
              </View>
            )}
          </View>

          <View style={styles.side}>
            <TouchableOpacity
              style={styles.moreButton}
              onPress={() => {
                setMenuMounted(true);
                setShowMenu(true);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={t('productCard.more')}
            >
              <MoreHorizontal size={20} color={muted} />
            </TouchableOpacity>

            {isArchived ? (
              onUnarchive ? (
                <TouchableOpacity style={[styles.pill, { borderColor: '#2563eb' }]} onPress={() => onUnarchive(product)} accessibilityRole="button">
                  <ArchiveRestore size={14} color="#2563eb" />
                  <Text style={[styles.pillText, { color: '#2563eb' }]}>{t('actions.unarchive')}</Text>
                </TouchableOpacity>
              ) : null
            ) : !isOutOfStock ? (
              <TouchableOpacity style={[styles.pill, { borderColor: '#059669' }]} onPress={handleSell} accessibilityRole="button">
                <ShoppingCart size={14} color="#059669" />
                <Text style={[styles.pillText, { color: '#059669' }]}>{t('productCard.sell')}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </Pressable>

      {hasVariants && (
        <>
          <TouchableOpacity
            style={[styles.sizesToggle, { borderTopColor: divider }]}
            onPress={() => setShowUnits(prev => !prev)}
            accessibilityRole="button"
          >
            <Text style={[styles.sizesToggleText, { color: muted }]}>
              {showUnits ? t('productCard.hideSizes') : t('productCard.showSizes', { count: sortedUnits.length })}
            </Text>
            {showUnits ? <ChevronUp size={14} color={muted} /> : <ChevronDown size={14} color={muted} />}
          </TouchableOpacity>

          {showUnits && (
            <View style={[styles.sizesBox, { backgroundColor: isDark ? '#1f2937' : '#f9fafb' }]}>
              {(() => {
                let remainder = stock;
                return sortedUnits.map((unit, idx) => {
                  const qty = Math.max(0, Math.floor(remainder / unit.conversion_factor_to_base));
                  remainder -= qty * unit.conversion_factor_to_base;
                  const pu = unitPrices?.find(p => p.unit_id === unit.id);
                  return (
                    <View
                      key={unit.id}
                      style={[styles.sizeRow, idx < sortedUnits.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: divider }]}
                    >
                      <Text style={[styles.sizeName, { color: text }]} numberOfLines={1}>{pu?.name || unit.name}</Text>
                      <Text style={styles.sizePrice}>
                        {formatPrice(pu?.price ?? product.price, (pu?.currency_id ?? product.currency_id) ?? undefined)}
                      </Text>
                      <Text style={[styles.sizeStock, { color: muted }]}>{t('productCard.inStock', { count: qty })}</Text>
                    </View>
                  );
                });
              })()}
            </View>
          )}
        </>
      )}

      {menuMounted && (
        <BottomSheet
          visible={showMenu}
          onClose={() => setShowMenu(false)}
          onDismissed={() => {
            const action = pendingAction.current;
            pendingAction.current = null;
            setMenuMounted(false);
            // Next tick, once the sheet's modal is gone, so a form opened by the action can present.
            if (action) setTimeout(action, 0);
          }}
          backgroundColor={isDark ? '#1f2937' : '#ffffff'}
          header={
            <View style={styles.menuHeader}>
              <Text style={[styles.menuTitle, { color: text }]} numberOfLines={1}>{product.name}</Text>
            </View>
          }
        >
          <View style={styles.menuBody}>
            {!isArchived && (
              <MenuItem
                icon={<Pencil size={20} color="#2563eb" />}
                label={t('productCard.edit')}
                color={text}
                borderColor={divider}
                onPress={() => runFromMenu(() => onEdit(product))}
              />
            )}
            <MenuItem
              icon={<Info size={20} color="#059669" />}
              label={t('actions.viewDetails')}
              color={text}
              borderColor={divider}
              onPress={() => runFromMenu(() => onViewDetails(product))}
            />
            {isArchived && onUnarchive ? (
              <MenuItem
                icon={<ArchiveRestore size={20} color="#2563eb" />}
                label={t('actions.unarchive')}
                color={text}
                borderColor={divider}
                onPress={() => runFromMenu(() => onUnarchive(product))}
              />
            ) : null}
            {!isArchived && onDelete ? (
              <MenuItem
                icon={<Trash2 size={20} color="#dc2626" />}
                label={t('actions.delete')}
                color="#dc2626"
                borderColor={divider}
                onPress={() => runFromMenu(() => onDelete(product))}
              />
            ) : null}
          </View>
        </BottomSheet>
      )}

      <Modal visible={showImageModal} transparent animationType="fade" onRequestClose={() => setShowImageModal(false)}>
        <View style={styles.modalOverlay}>
          <TouchableOpacity style={styles.modalCloseButton} onPress={() => setShowImageModal(false)}>
            <X size={24} color="#ffffff" />
          </TouchableOpacity>
          <Image source={{ uri: product.image_url }} style={styles.fullImage} resizeMode="contain" />
        </View>
      </Modal>
    </Card>
  );
});

const styles = StyleSheet.create({
  card: { marginBottom: 12, overflow: 'hidden' },
  pressArea: { padding: 12 },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  imageBox: { width: 64, height: 64, borderRadius: 10, overflow: 'hidden', marginRight: 12 },
  image: { width: '100%', height: '100%' },
  imagePlaceholder: { alignItems: 'center', justifyContent: 'center' },
  middle: { flex: 1, minWidth: 0, justifyContent: 'center' },
  name: { fontSize: 16, fontWeight: '600', lineHeight: 20 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 3 },
  price: { fontSize: 15, fontWeight: '700', color: '#059669' },
  perUnit: { fontSize: 12, flexShrink: 1 },
  stockRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  stockText: { fontSize: 13, fontWeight: '500', marginTop: 0 },
  noCostBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    marginTop: 6,
  },
  noCostText: { fontSize: 11, fontWeight: '600' },
  side: { alignItems: 'flex-end', justifyContent: 'space-between', marginLeft: 8 },
  moreButton: { padding: 2 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 10,
    height: 30,
    marginTop: 8,
  },
  pillText: { fontSize: 13, fontWeight: '700' },
  sizesToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sizesToggleText: { fontSize: 12, fontWeight: '600' },
  sizesBox: { paddingHorizontal: 12, paddingBottom: 4 },
  sizeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  sizeName: { flex: 1, fontSize: 13, fontWeight: '600' },
  sizePrice: { fontSize: 13, fontWeight: '700', color: '#059669' },
  sizeStock: { fontSize: 12, minWidth: 64, textAlign: 'right' },
  menuHeader: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 8 },
  menuTitle: { fontSize: 18, fontWeight: '700' },
  menuBody: { paddingHorizontal: 20, paddingBottom: 32 },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 15, borderBottomWidth: StyleSheet.hairlineWidth },
  menuItemText: { fontSize: 16, fontWeight: '600' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.9)', justifyContent: 'center', alignItems: 'center' },
  modalCloseButton: { position: 'absolute', top: 60, right: 20, zIndex: 10, padding: 8 },
  fullImage: { width: '90%', height: '70%' },
});
