import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme } from '@/src/context/ThemeContext';
import { useCurrencyContext } from '@/src/context/CurrencyContext';
import { Card } from '@/src/components/ui/Card';
import { useTranslation } from 'react-i18next';
import { CircleCheck as CheckCircle, Truck, PackageCheck, UserCheck, Paperclip } from 'lucide-react-native';
import { batchTitle, batchStatusLabel, batchBaseQuantity, BATCH_STATUS_COLORS } from '@/src/utils/batchStatus';
import { getUserDisplayName } from '@/src/utils/userDisplayName';

interface BatchHistoryCardProps {
  batch: {
    id: string;
    business_id: string;
    imported_by?: string;
    imported_by_name?: string;
    purchase_date: string;
    arrival_date?: string;
    notes?: string;
    receipt_paths?: string[] | null;
    status: 'pending' | 'completed';
    total_batch_cost: number;
    created_at: string;
    updated_at: string;
    inventory_imports: Array<{
      id: string;
      product_id: string;
      quantity: number;
      units?: { name?: string; conversion_factor_to_base?: number | null } | null;
      base_unit_cost_per_item: number;
      final_unit_cost_per_item: number;
      total_cost_for_item: number;
      products?: {
        name: string;
        barcode?: string;
      };
    }>;
    import_costs: Array<{
      id: string;
      cost_type: string;
      amount: number;
      calculation_type: 'per_unit' | 'per_total';
      description?: string;
    }>;
  };
  onEdit: (batch: any) => void;
  onDelete: (batch: any) => void;
  onMarkAsArrived: (batch: any) => void;
  onViewDetails: (batch: any) => void;
}

export function BatchHistoryCard({ batch, onEdit, onDelete, onMarkAsArrived, onViewDetails }: BatchHistoryCardProps) {
  const { isDark } = useTheme();
  const { formatPrice } = useCurrencyContext();
  const { t } = useTranslation();

  const pending = batch.status === 'pending';
  const tone = pending ? BATCH_STATUS_COLORS.pending : BATCH_STATUS_COLORS.completed;
  const totalQuantity = batchBaseQuantity(batch.inventory_imports);
  const subtext = isDark ? '#9ca3af' : '#6b7280';

  const productNames = (() => {
    const names = batch.inventory_imports.map(item => item.products?.name || 'Unknown product');
    if (names.length <= 3) return names.join(', ');
    return `${names.slice(0, 3).join(', ')} ${t('receiveBatch.andMore', { count: names.length - 3 })}`;
  })();

  const receipts = batch.receipt_paths?.length ?? 0;

  return (
    <Card style={styles.card}>
      <TouchableOpacity activeOpacity={0.7} onPress={() => onViewDetails(batch)}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: isDark ? '#f9fafb' : '#111827' }]} numberOfLines={1}>
            {batchTitle(t, batch)}
          </Text>
          <View style={[styles.statusChip, { backgroundColor: isDark ? tone.bgDark : tone.bgLight }]}>
            {pending ? <Truck size={13} color={tone.fg} /> : <CheckCircle size={13} color={tone.fg} />}
            <Text style={[styles.statusText, { color: tone.fg }]} numberOfLines={1}>
              {batchStatusLabel(t, batch)}
            </Text>
          </View>
        </View>

        <Text style={[styles.productNames, { color: isDark ? '#d1d5db' : '#374151' }]} numberOfLines={2}>
          {productNames}
        </Text>

        <View style={styles.metaRow}>
          <Text style={[styles.metaText, { color: subtext }]}>
            {t('receiveBatch.items', { count: totalQuantity })} · {formatPrice(batch.total_batch_cost)}
          </Text>
          {batch.imported_by_name && (
            <View style={styles.metaItem}>
              <UserCheck size={13} color={subtext} />
              <Text style={[styles.metaText, { color: subtext }]}>{getUserDisplayName(batch.imported_by_name)}</Text>
            </View>
          )}
          {receipts > 0 && (
            <View style={styles.metaItem}>
              <Paperclip size={13} color="#2563eb" />
              <Text style={[styles.metaText, { color: '#2563eb' }]}>{t('receiveBatch.receipts', { count: receipts })}</Text>
            </View>
          )}
        </View>

        {batch.notes ? (
          <Text style={[styles.notesText, { color: subtext }]} numberOfLines={2}>
            {batch.notes}
          </Text>
        ) : null}
      </TouchableOpacity>

      {pending && (
        <TouchableOpacity
          style={styles.arriveButton}
          onPress={() => onMarkAsArrived(batch)}
          accessibilityRole="button"
        >
          <PackageCheck size={18} color="#ffffff" />
          <Text style={styles.arriveButtonText}>{t('receiveBatch.markArrived')}</Text>
        </TouchableOpacity>
      )}

      <View style={[styles.links, { borderTopColor: isDark ? '#374151' : '#e5e7eb' }]}>
        {pending && (
          <TouchableOpacity style={styles.link} onPress={() => onEdit(batch)}>
            <Text style={[styles.linkText, { color: '#2563eb' }]}>{t('receiveBatch.edit')}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={styles.link} onPress={() => onViewDetails(batch)}>
          <Text style={[styles.linkText, { color: '#2563eb' }]}>{t('receiveBatch.details')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.link} onPress={() => onDelete(batch)}>
          <Text style={[styles.linkText, { color: '#dc2626' }]}>{t('receiveBatch.delete')}</Text>
        </TouchableOpacity>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 12, padding: 16 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 },
  title: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  statusChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12, flexShrink: 0 },
  statusText: { fontSize: 12, fontWeight: '600' },
  productNames: { fontSize: 14, marginBottom: 6 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 4 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 13 },
  notesText: { fontSize: 12, fontStyle: 'italic', marginTop: 6 },
  // The one thing a pending order needs, so it is the only filled button on the card
  arriveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#059669',
    borderRadius: 10,
    paddingVertical: 11,
    marginTop: 12,
  },
  arriveButtonText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  links: { flexDirection: 'row', justifyContent: 'center', gap: 8, borderTopWidth: StyleSheet.hairlineWidth, marginTop: 12, paddingTop: 4 },
  link: { paddingHorizontal: 14, paddingVertical: 8 },
  linkText: { fontSize: 14, fontWeight: '500' },
});
