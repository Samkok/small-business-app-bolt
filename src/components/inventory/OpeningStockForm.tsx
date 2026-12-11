import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react-native';
import { useTheme } from '@/src/context/ThemeContext';
import { useAuth } from '@/src/context/AuthContext';
import { useCurrencyContext } from '@/src/context/CurrencyContext';
import { Card } from '@/src/components/ui/Card';
import Input from '@/src/components/ui/Input';
import { Button } from '@/src/components/ui/Button';
import { stockAdjustmentService } from '@/src/services/stockAdjustments';
import { productCostService } from '@/src/services/productCost';
import { ADD_PRODUCT_STEPS } from '@/src/components/products/ProductWizardParts';

export type StockSource = 'purchase' | 'have';

/**
 * The switch at the top of "Add stock" (step 2 of adding a product): a new purchase is an
 * import; stock already in the shop is opening stock (OpeningStockForm).
 */
export function StockSourceSwitch({ value, onChange }: { value: StockSource; onChange: (v: StockSource) => void }) {
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const options: Array<{ key: StockSource; label: string; hint: string }> = [
    { key: 'purchase', label: t('productFlow.sourcePurchase'), hint: t('productFlow.sourcePurchaseHint') },
    { key: 'have', label: t('productFlow.sourceHave'), hint: t('productFlow.sourceHaveHint') },
  ];
  return (
    <View style={styles.switchRow} accessibilityRole="radiogroup">
      {options.map(opt => {
        const active = value === opt.key;
        return (
          <TouchableOpacity
            key={opt.key}
            style={[
              styles.switchOption,
              {
                borderColor: active ? '#2563eb' : (isDark ? '#374151' : '#e5e7eb'),
                backgroundColor: active ? (isDark ? '#1e3a5f' : '#eff6ff') : (isDark ? '#1f2937' : '#ffffff'),
              },
            ]}
            onPress={() => onChange(opt.key)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
          >
            <View style={[styles.radio, { borderColor: active ? '#2563eb' : (isDark ? '#6b7280' : '#9ca3af') }]}>
              {active && <View style={styles.radioDot} />}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.switchLabel, { color: isDark ? '#f9fafb' : '#111827' }]}>{opt.label}</Text>
              <Text style={[styles.switchHint, { color: isDark ? '#9ca3af' : '#6b7280' }]}>{opt.hint}</Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

interface OpeningStockFormProps {
  product: any;
  /** The switch, so the owner can go back to "New purchase". */
  topSlot?: React.ReactNode;
  onComplete: () => void;
  onSkip: () => void;
}

/**
 * Stock already in the shop when the product is added: a quantity and what one cost.
 * No purchase is recorded. The cost goes through the cost ledger first (stock is still 0),
 * then the quantity is posted as a stock adjustment noted "Opening stock", which snapshots it.
 */
export default function OpeningStockForm({ product, topSlot, onComplete, onSkip }: OpeningStockFormProps) {
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const { currentBusiness } = useAuth();
  const { formatPrice } = useCurrencyContext();
  const currentCost = Number(product?.cost_per_unit) || 0;
  const [quantity, setQuantity] = useState('');
  const [cost, setCost] = useState(currentCost > 0 ? String(currentCost) : '');
  const [saving, setSaving] = useState(false);
  const multiUnit = Boolean(product?.unit_group_id);

  const qty = parseInt(quantity, 10) || 0;
  const costValue = Math.max(0, parseFloat(cost) || 0);

  const handleSave = async () => {
    if (!currentBusiness?.id || qty <= 0) return;
    setSaving(true);
    try {
      if (costValue > 0 && Math.abs(costValue - currentCost) > 0.00005) {
        await productCostService.correct(product.id, costValue, t('productFlow.openingReason'));
      }
      await stockAdjustmentService.adjust({
        businessId: currentBusiness.id,
        productId: product.id,
        quantity: qty,
        reason: 'count',
        notes: t('productFlow.openingReason'),
      });
      Alert.alert(t('productFlow.openingSavedTitle'), t('productFlow.openingSavedMessage', { name: product.name, count: qty }));
      onComplete();
    } catch (error: any) {
      console.error('Error saving opening stock:', error);
      Alert.alert(t('productFlow.openingErrorTitle'), error?.message || t('productFlow.openingErrorMessage'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: isDark ? '#111827' : '#f9fafb' }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.stepLabel}>{t('productFlow.step', { step: ADD_PRODUCT_STEPS, total: ADD_PRODUCT_STEPS })}</Text>
          <Text style={[styles.title, { color: isDark ? '#f9fafb' : '#111827' }]}>{t('productFlow.addStockTitle')}</Text>
          <Text style={[styles.stepHint, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
            {t('productFlow.addStockHint', { name: product?.name })}
          </Text>
        </View>
        <TouchableOpacity style={styles.closeButton} onPress={onSkip} accessibilityLabel={t('productFlow.skip')}>
          <X size={24} color={isDark ? '#f9fafb' : '#111827'} />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.content} keyboardShouldPersistTaps="handled">
        {topSlot}
        <Card style={styles.section}>
          <Input
            label={multiUnit ? t('productFlow.openingQtySmallest') : t('productFlow.openingQty')}
            value={quantity}
            onChangeText={(v: string) => setQuantity(v.replace(/[^\d]/g, ''))}
            placeholder="0"
            keyboardType="number-pad"
            required
          />
          <Input
            label={t('productFlow.openingCost')}
            value={cost}
            onChangeText={(v: string) => {
              const cleaned = v.replace(/[^\d.]/g, '');
              const dot = cleaned.indexOf('.');
              setCost(dot === -1 ? cleaned : cleaned.slice(0, dot + 1) + cleaned.slice(dot + 1).replace(/\./g, ''));
            }}
            placeholder="0.00"
            keyboardType="decimal-pad"
            hint={t('productFlow.openingCostHint')}
          />
          {qty > 0 && costValue > 0 && (
            <Text style={[styles.total, { color: isDark ? '#f9fafb' : '#111827' }]}>
              {t('productFlow.openingValue', { amount: formatPrice(qty * costValue, product?.currency_id ?? undefined) })}
            </Text>
          )}
        </Card>
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: isDark ? '#374151' : '#e5e7eb' }]}>
        <Button
          title={t('productFlow.openingSave')}
          onPress={handleSave}
          loading={saving}
          disabled={qty <= 0 || saving}
          style={styles.saveButton}
        />
        <TouchableOpacity style={styles.skipButton} onPress={onSkip} disabled={saving} accessibilityRole="button">
          <Text style={styles.skipText}>{t('productFlow.skip')}</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 60, paddingBottom: 16 },
  title: { fontSize: 20, fontWeight: 'bold' },
  closeButton: { padding: 8 },
  stepLabel: { fontSize: 12, fontWeight: '700', color: '#2563eb', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 },
  stepHint: { fontSize: 13, marginTop: 2 },
  content: { flex: 1, paddingHorizontal: 16 },
  section: { padding: 16, marginBottom: 16 },
  total: { fontSize: 15, fontWeight: '600' },
  footer: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 8, borderTopWidth: StyleSheet.hairlineWidth },
  saveButton: { backgroundColor: '#059669' },
  skipButton: { alignItems: 'center', paddingVertical: 6 },
  skipText: { fontSize: 15, fontWeight: '600', color: '#6b7280' },
  switchRow: { gap: 8, marginBottom: 16 },
  switchOption: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderRadius: 12, padding: 14 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#2563eb' },
  switchLabel: { fontSize: 15, fontWeight: '700' },
  switchHint: { fontSize: 12, marginTop: 2 },
});
