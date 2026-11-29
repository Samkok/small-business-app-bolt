import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { Check, ChevronRight } from 'lucide-react-native';
import { useTranslation } from '@/src/locales';
import { useTheme } from '@/src/context/ThemeContext';
import { supabase } from '@/src/config/supabase';
import { productService } from '@/src/services/products';
import { saleEvents } from '@/src/lib/saleEvents';
import { Card } from '@/src/components/ui/Card';

const hiddenKey = (businessId: string) => `getStarted.hidden.${businessId}`;

// Businesses past this many sales are set up already; the card never shows for them
const SHOW_BELOW_SALES = 3;

export interface GetStartedProgress {
  loaded: boolean;
  productCount: number;
  saleCount: number;
  reload: () => void;
}

/**
 * How far a new business is: products added and sales recorded (voided ones left out).
 * Reloads when the screen regains focus and whenever a sale is recorded.
 */
export function useGetStartedProgress(businessId?: string): GetStartedProgress {
  const [state, setState] = useState({ loaded: false, productCount: 0, saleCount: 0 });

  const reload = useCallback(async () => {
    if (!businessId) return;
    try {
      const [productCount, sales] = await Promise.all([
        productService.getProductsCount(businessId),
        supabase
          .from('sales')
          .select('id', { count: 'exact', head: true })
          .eq('business_id', businessId)
          .neq('status', 'voided'),
      ]);
      if (sales.error) throw sales.error;
      setState({ loaded: true, productCount, saleCount: sales.count || 0 });
    } catch (error) {
      // Offline or a failed read: keep what was shown; the card stays hidden until it loads once
      console.warn('GetStarted: progress load failed', error);
    }
  }, [businessId]);

  useEffect(() => {
    setState({ loaded: false, productCount: 0, saleCount: 0 });
    reload();
  }, [reload]);
  useFocusEffect(useCallback(() => { reload(); }, [reload]));
  useEffect(() => saleEvents.onRecorded(() => { reload(); }), [reload]);

  return { ...state, reload };
}

interface Props {
  businessId: string;
  progress: GetStartedProgress;
  receiptDone: boolean;
  onAddProduct: () => void;
  onRecordSale: () => void;
  onSetUpReceipt: () => void;
}

/**
 * First-run checklist on the dashboard for a new business: add a product, record a sale, set
 * up the receipt. Each step opens the screen that does it. Shown until all three are done or
 * the owner hides it, and never for a business that already has a few sales.
 */
export function GetStartedCard({ businessId, progress, receiptDone, onAddProduct, onRecordSale, onSetUpReceipt }: Props) {
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const [hidden, setHidden] = useState<boolean | null>(null);

  useEffect(() => {
    setHidden(null);
    AsyncStorage.getItem(hiddenKey(businessId))
      .then((v) => setHidden(v === '1'))
      .catch(() => setHidden(false));
  }, [businessId]);

  const productDone = progress.productCount > 0;
  const saleDone = progress.saleCount > 0;
  const allDone = productDone && saleDone && receiptDone;

  if (!progress.loaded || hidden !== false || allDone || progress.saleCount >= SHOW_BELOW_SALES) return null;

  const hide = () => {
    setHidden(true);
    AsyncStorage.setItem(hiddenKey(businessId), '1').catch(() => {});
  };

  const steps = [
    { done: productDone, title: t('getStarted.productTitle'), hint: t('getStarted.productHint'), onPress: onAddProduct },
    { done: saleDone, title: t('getStarted.saleTitle'), hint: t('getStarted.saleHint'), onPress: onRecordSale },
    { done: receiptDone, title: t('getStarted.receiptTitle'), hint: t('getStarted.receiptHint'), onPress: onSetUpReceipt },
  ];
  // The first step not done yet is the one to do now
  const nextIndex = steps.findIndex((s) => !s.done);
  const doneCount = steps.filter((s) => s.done).length;
  const text = isDark ? '#f9fafb' : '#111827';
  const muted = isDark ? '#9ca3af' : '#6b7280';

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: text }]}>{t('getStarted.title')}</Text>
          <Text style={[styles.subtitle, { color: muted }]}>{t('getStarted.progress', { done: doneCount, total: steps.length })}</Text>
        </View>
        <TouchableOpacity onPress={hide} hitSlop={10} accessibilityRole="button">
          <Text style={[styles.hide, { color: muted }]}>{t('getStarted.hide')}</Text>
        </TouchableOpacity>
      </View>
      {steps.map((step, i) => {
        const isNext = i === nextIndex;
        return (
          <TouchableOpacity
            key={i}
            style={[
              styles.step,
              { borderColor: isNext ? '#2563eb' : (isDark ? '#374151' : '#e5e7eb') },
              isNext && { backgroundColor: isDark ? '#1e3a5f' : '#eff6ff' },
            ]}
            onPress={step.onPress}
            disabled={step.done}
            accessibilityRole="button"
            accessibilityState={{ checked: step.done }}
          >
            <View style={[styles.marker, step.done ? styles.markerDone : { borderColor: isNext ? '#2563eb' : muted }]}>
              {step.done ? <Check size={14} color="#ffffff" /> : <Text style={[styles.markerText, { color: isNext ? '#2563eb' : muted }]}>{i + 1}</Text>}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.stepTitle, { color: step.done ? muted : text }, step.done && styles.stepTitleDone]}>{step.title}</Text>
              {!step.done && <Text style={[styles.stepHint, { color: muted }]}>{step.hint}</Text>}
            </View>
            {!step.done && <ChevronRight size={18} color={isNext ? '#2563eb' : muted} />}
          </TouchableOpacity>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, marginBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 10 },
  title: { fontSize: 17, fontWeight: '700' },
  subtitle: { fontSize: 13, marginTop: 2 },
  hide: { fontSize: 13, fontWeight: '600', paddingTop: 2 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 10, padding: 12, marginTop: 8 },
  marker: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  markerDone: { backgroundColor: '#059669', borderColor: '#059669' },
  markerText: { fontSize: 13, fontWeight: '700' },
  stepTitle: { fontSize: 15, fontWeight: '600' },
  stepTitleDone: { textDecorationLine: 'line-through' },
  stepHint: { fontSize: 12.5, marginTop: 2, lineHeight: 17 },
});
