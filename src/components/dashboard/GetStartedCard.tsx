import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Easing } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { Check, ChevronRight, PartyPopper } from 'lucide-react-native';
import { haptic } from '@/src/lib/haptics';
import { useTranslation } from '@/src/locales';
import { useTheme } from '@/src/context/ThemeContext';
import { supabase } from '@/src/config/supabase';
import { productService } from '@/src/services/products';
import { saleEvents } from '@/src/lib/saleEvents';
import { Card } from '@/src/components/ui/Card';

const hiddenKey = (businessId: string) => `getStarted.hidden.${businessId}`;
const celebratedKey = (businessId: string) => `getStarted.celebrated.${businessId}`;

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
 *
 * Creating the account and the business count as the first two steps, already ticked, so the
 * bar starts 40% full: people push on harder when they are already partway (goal gradient).
 * When the last step is done the card shows a short "all set" win once, then goes away.
 */
export function GetStartedCard({ businessId, progress, receiptDone, onAddProduct, onRecordSale, onSetUpReceipt }: Props) {
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const [hidden, setHidden] = useState<boolean | null>(null);
  // null = not read yet; whether the "all set" win was already shown for this business
  const [celebrated, setCelebrated] = useState<boolean | null>(null);
  // Only celebrate a finish seen happen here, not a business that was finished before this card loaded
  const sawUnfinished = useRef(false);
  const fill = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setHidden(null);
    setCelebrated(null);
    sawUnfinished.current = false;
    AsyncStorage.multiGet([hiddenKey(businessId), celebratedKey(businessId)])
      .then(([h, c]) => {
        setHidden(h[1] === '1');
        setCelebrated(c[1] === '1');
      })
      .catch(() => {
        setHidden(false);
        setCelebrated(true);
      });
  }, [businessId]);

  const productDone = progress.productCount > 0;
  const saleDone = progress.saleCount > 0;
  const allDone = productDone && saleDone && receiptDone;
  // Account and business are done by the time anyone sees this card
  const total = 5;
  const doneCount = 2 + [productDone, saleDone, receiptDone].filter(Boolean).length;

  if (progress.loaded && !allDone) sawUnfinished.current = true;
  const showWin = allDone && celebrated === false && sawUnfinished.current;

  useEffect(() => {
    Animated.timing(fill, {
      toValue: doneCount / total,
      duration: 500,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [doneCount, fill]);

  useEffect(() => {
    if (showWin) haptic.success();
  }, [showWin]);

  if (!progress.loaded || hidden !== false || celebrated === null) return null;
  if (allDone && !showWin) return null;
  if (!allDone && progress.saleCount >= SHOW_BELOW_SALES) return null;

  const text = isDark ? '#f9fafb' : '#111827';
  const muted = isDark ? '#9ca3af' : '#6b7280';
  const bar = (
    <View style={[styles.track, { backgroundColor: isDark ? '#374151' : '#e5e7eb' }]}>
      <Animated.View
        style={[styles.trackFill, { width: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]}
      />
    </View>
  );

  if (showWin) {
    const finish = () => {
      setCelebrated(true);
      AsyncStorage.setItem(celebratedKey(businessId), '1').catch(() => {});
    };
    return (
      <Card style={styles.card}>
        <View style={styles.winRow}>
          <View style={[styles.winIcon, { backgroundColor: isDark ? '#064e3b' : '#d1fae5' }]}>
            <PartyPopper size={24} color="#059669" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: text }]}>{t('getStarted.allSetTitle')}</Text>
            <Text style={[styles.subtitle, { color: muted }]}>{t('getStarted.allSetMessage')}</Text>
          </View>
        </View>
        {bar}
        <TouchableOpacity style={styles.winButton} onPress={finish} accessibilityRole="button">
          <Text style={styles.winButtonText}>{t('getStarted.allSetDone')}</Text>
        </TouchableOpacity>
      </Card>
    );
  }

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

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: text }]}>{t('getStarted.title')}</Text>
          <Text style={[styles.subtitle, { color: muted }]}>{t('getStarted.progress', { done: doneCount, total })}</Text>
        </View>
        <TouchableOpacity onPress={hide} hitSlop={10} accessibilityRole="button">
          <Text style={[styles.hide, { color: muted }]}>{t('getStarted.hide')}</Text>
        </TouchableOpacity>
      </View>
      {bar}
      {/* The two steps everyone has done: one quiet line, so they count without adding choices */}
      <View style={styles.doneRow}>
        {[t('getStarted.accountDone'), t('getStarted.businessDone')].map((label) => (
          <View key={label} style={styles.doneChip}>
            <View style={[styles.markerSmall, styles.markerDone]}>
              <Check size={10} color="#ffffff" />
            </View>
            <Text style={[styles.doneChipText, { color: muted }]}>{label}</Text>
          </View>
        ))}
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
              {step.done ? <Check size={14} color="#ffffff" /> : <Text style={[styles.markerText, { color: isNext ? '#2563eb' : muted }]}>{i + 3}</Text>}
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
  track: { height: 8, borderRadius: 4, overflow: 'hidden', marginBottom: 10 },
  trackFill: { height: '100%', borderRadius: 4, backgroundColor: '#059669' },
  doneRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginBottom: 2 },
  doneChip: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  markerSmall: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  doneChipText: { fontSize: 13, textDecorationLine: 'line-through' },
  winRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  winIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  winButton: { marginTop: 4, backgroundColor: '#059669', borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  winButtonText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
});
