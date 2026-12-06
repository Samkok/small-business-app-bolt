import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X, Calendar, ChevronDown, ChevronUp } from 'lucide-react-native';
import { isSameDay } from 'date-fns';
import { useTheme } from '@/src/context/ThemeContext';
import { useCurrencyContext } from '@/src/context/CurrencyContext';
import { BottomSheet } from '@/src/components/ui/BottomSheet';
import { SkeletonLoader } from '@/src/components/ui/SkeletonLoader';
import SingleDatePicker from '@/src/components/ui/SingleDatePicker';
import { batchImportService, ReceivePreview } from '@/src/services/batchImport';
import { shortDate } from '@/src/utils/batchStatus';

/**
 * "Mark as arrived" for a stock order that was saved as on the way. Before anything
 * changes it shows, per product, the stock before and after and the cost per item
 * before and after (the same weighted average the server applies), lets the user set
 * the day the goods came in, and names the result on the button.
 *
 * The inventory list and the order details screen both open this sheet, so there is
 * one way to receive an order.
 */
export interface ReceiveBatchResult {
  totalBaseQty: number;
  rows: ReceivePreview['rows'];
}

interface Props {
  batchId: string | null;
  visible: boolean;
  onClose: () => void;
  onReceived: (result: ReceiveBatchResult) => void;
  /** Opens the order's edit form; the sheet closes first. */
  onEditOrder?: () => void;
  /** Fires once the sheet has slid away; safe to open another modal here. */
  onDismissed?: () => void;
}

function formatQty(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function PreviewSkeleton() {
  return (
    <View style={{ gap: 14 }}>
      <SkeletonLoader height={44} borderRadius={10} />
      {[0, 1, 2].map(i => (
        <View key={i} style={{ gap: 6 }}>
          <SkeletonLoader height={15} width="60%" />
          <SkeletonLoader height={12} width="85%" />
        </View>
      ))}
      <SkeletonLoader height={46} borderRadius={10} style={{ marginTop: 8 }} />
    </View>
  );
}

export function ReceiveBatchSheet({ batchId, visible, onClose, onReceived, onEditOrder, onDismissed }: Props) {
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const { formatPrice } = useCurrencyContext();
  const insets = useSafeAreaInsets();

  const [preview, setPreview] = useState<ReceivePreview | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [arrivalDate, setArrivalDate] = useState(new Date());
  const [pickingDate, setPickingDate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const colors = {
    bg: isDark ? '#1f2937' : '#ffffff',
    text: isDark ? '#f9fafb' : '#111827',
    subtext: isDark ? '#9ca3af' : '#6b7280',
    border: isDark ? '#374151' : '#e5e7eb',
    field: isDark ? '#374151' : '#f3f4f6',
  };

  const load = async (id: string) => {
    setPreview(null);
    setLoadError(false);
    try {
      setPreview(await batchImportService.getReceivePreview(id));
    } catch (error) {
      console.error('Error loading receive preview:', error);
      setLoadError(true);
    }
  };

  useEffect(() => {
    if (visible && batchId) {
      setArrivalDate(new Date());
      setPickingDate(false);
      setSaveError(null);
      load(batchId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, batchId]);

  const handleConfirm = async () => {
    if (!preview || !batchId || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      // Today keeps the current time; an earlier day is stored at midday so it never slips a day in another time zone
      const when = isSameDay(arrivalDate, new Date())
        ? new Date()
        : new Date(arrivalDate.getFullYear(), arrivalDate.getMonth(), arrivalDate.getDate(), 12);
      await batchImportService.markBatchAsArrived(batchId, when.toISOString());
      onReceived({ totalBaseQty: preview.totalBaseQty, rows: preview.rows });
    } catch (error) {
      console.error('Error marking batch as arrived:', error);
      setSaveError(t('receiveBatch.receiveError'));
    } finally {
      setSaving(false);
    }
  };

  const alreadyReceived = preview?.status === 'completed';
  const isToday = isSameDay(arrivalDate, new Date());
  const purchaseDate = preview?.purchaseDate ? new Date(preview.purchaseDate) : null;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      onDismissed={onDismissed}
      backgroundColor={colors.bg}
      header={
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.text }]}>{t('receiveBatch.markArrived')}</Text>
            {preview && (
              <Text style={[styles.subtitle, { color: colors.subtext }]} numberOfLines={1}>
                {t('receiveBatch.orderOf', { date: shortDate(preview.purchaseDate) })} · {t('receiveBatch.products', { count: preview.rows.length })}
              </Text>
            )}
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeButton} accessibilityLabel="Close">
            <X size={22} color={colors.text} />
          </TouchableOpacity>
        </View>
      }
    >
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        {loadError ? (
          <View style={styles.center}>
            <Text style={[styles.message, { color: colors.subtext }]}>{t('receiveBatch.loadError')}</Text>
            <TouchableOpacity style={[styles.secondaryButton, { borderColor: colors.border }]} onPress={() => batchId && load(batchId)}>
              <Text style={[styles.secondaryButtonText, { color: colors.text }]}>{t('receiveBatch.retry')}</Text>
            </TouchableOpacity>
          </View>
        ) : !preview ? (
          <PreviewSkeleton />
        ) : alreadyReceived ? (
          <View style={styles.center}>
            <Text style={[styles.message, { color: colors.subtext }]}>{t('receiveBatch.alreadyReceived')}</Text>
          </View>
        ) : (
          <>
            {/* Arrival date */}
            <TouchableOpacity
              style={[styles.dateRow, { backgroundColor: colors.field }]}
              onPress={() => setPickingDate(v => !v)}
              accessibilityRole="button"
            >
              <Calendar size={18} color={colors.subtext} />
              <Text style={[styles.dateLabel, { color: colors.subtext }]}>{t('receiveBatch.arrivedOn')}</Text>
              <Text style={[styles.dateValue, { color: colors.text }]}>
                {isToday ? t('receiveBatch.today') : shortDate(arrivalDate.toISOString())}
              </Text>
              {pickingDate ? <ChevronUp size={18} color={colors.subtext} /> : <ChevronDown size={18} color={colors.subtext} />}
            </TouchableOpacity>
            {pickingDate && (
              <View style={[styles.pickerWrap, { borderColor: colors.border }]}>
                <Text style={[styles.pickerTitle, { color: colors.text }]}>{t('receiveBatch.pickDate')}</Text>
                <SingleDatePicker
                  selectedDate={arrivalDate}
                  maxDate={new Date()}
                  onConfirm={date => {
                    // Goods can't arrive before they were bought
                    setArrivalDate(purchaseDate && date < purchaseDate && !isSameDay(date, purchaseDate) ? purchaseDate : date);
                    setPickingDate(false);
                  }}
                  onCancel={() => setPickingDate(false)}
                />
              </View>
            )}

            {/* What changes per product */}
            {preview.rows.map(row => {
              const costChanged = Math.abs(row.costAfter - row.costBefore) >= 0.005;
              return (
                <View key={row.productId} style={[styles.productRow, { borderTopColor: colors.border }]}>
                  <View style={styles.productTop}>
                    <Text style={[styles.productName, { color: colors.text }]} numberOfLines={1}>{row.name}</Text>
                    <Text style={styles.added}>+{formatQty(row.addedBaseQty)}</Text>
                  </View>
                  <View style={styles.productBottom}>
                    <Text style={[styles.detail, { color: colors.subtext }]}>
                      {t('receiveBatch.stockChange', { from: formatQty(row.stockBefore), to: formatQty(row.stockAfter) })}
                    </Text>
                    <Text style={[styles.detail, { color: colors.subtext }]}>
                      {costChanged
                        ? t('receiveBatch.costChange', { from: formatPrice(row.costBefore), to: formatPrice(row.costAfter) })
                        : t('receiveBatch.costSame', { value: formatPrice(row.costAfter) })}
                    </Text>
                  </View>
                  {row.packs.length > 0 && (
                    <Text style={[styles.detail, { color: colors.subtext }]}>
                      {t('receiveBatch.boughtAs', { list: row.packs.map(p => `${formatQty(p.quantity)} ${p.unit}`).join(', ') })}
                    </Text>
                  )}
                </View>
              );
            })}

            <View style={[styles.totalRow, { borderTopColor: colors.border }]}>
              <Text style={[styles.totalLabel, { color: colors.subtext }]}>{t('receiveBatch.paidForOrder')}</Text>
              <Text style={[styles.totalValue, { color: colors.text }]}>{formatPrice(preview.totalCost)}</Text>
            </View>
            <Text style={[styles.note, { color: colors.subtext }]}>{t('receiveBatch.costNote')}</Text>

            {saveError && <Text style={styles.error}>{saveError}</Text>}

            <TouchableOpacity
              style={[styles.confirmButton, saving && { opacity: 0.7 }]}
              onPress={handleConfirm}
              disabled={saving}
              accessibilityRole="button"
            >
              {saving ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.confirmText}>{t('receiveBatch.confirm', { count: preview.totalBaseQty })}</Text>
              )}
            </TouchableOpacity>

            {onEditOrder && (
              <TouchableOpacity onPress={onEditOrder} disabled={saving} style={styles.editLink}>
                <Text style={[styles.editLinkText, { color: '#2563eb' }]}>{t('receiveBatch.editFirst')}</Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12, paddingTop: 4, borderBottomWidth: 1 },
  title: { fontSize: 18, fontWeight: '700' },
  subtitle: { fontSize: 13, marginTop: 2 },
  closeButton: { padding: 6 },
  body: { padding: 16 },
  center: { alignItems: 'center', paddingVertical: 24, gap: 12 },
  message: { fontSize: 14, textAlign: 'center' },
  secondaryButton: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  secondaryButtonText: { fontSize: 14, fontWeight: '600' },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, marginBottom: 8 },
  dateLabel: { fontSize: 14, flex: 1 },
  dateValue: { fontSize: 14, fontWeight: '600' },
  pickerWrap: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 8 },
  pickerTitle: { fontSize: 15, fontWeight: '600', marginBottom: 8 },
  productRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 10, gap: 3 },
  productTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  productName: { fontSize: 15, fontWeight: '600', flex: 1 },
  added: { fontSize: 15, fontWeight: '700', color: '#059669' },
  productBottom: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  detail: { fontSize: 13 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, marginTop: 2 },
  totalLabel: { fontSize: 14 },
  totalValue: { fontSize: 16, fontWeight: '700' },
  note: { fontSize: 12, marginTop: 6, lineHeight: 17 },
  error: { color: '#dc2626', fontSize: 13, marginTop: 12 },
  confirmButton: { backgroundColor: '#059669', borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 16, minHeight: 50, justifyContent: 'center' },
  confirmText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  editLink: { alignItems: 'center', paddingVertical: 12 },
  editLinkText: { fontSize: 14, fontWeight: '500' },
});
