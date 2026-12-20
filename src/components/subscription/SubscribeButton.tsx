import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

// When each message shows while the store works (ms after the tap).
const STAGES = [
  { at: 0, key: 'subscription.progress.opening' },
  { at: 4000, key: 'subscription.progress.confirming' },
  { at: 11000, key: 'subscription.progress.activating' },
] as const;

interface SubscribeButtonProps {
  title: string;
  busy: boolean;
  disabled?: boolean;
  onPress: () => void;
  isDark: boolean;
}

/**
 * The paywall's main button. While a purchase runs it stays full blue, shows a
 * spinner with a short message for the current stage, fills a bar along its
 * bottom edge (fast at first, then slowly, never quite full until the store
 * answers) and asks the user to keep the app open.
 */
export function SubscribeButton({ title, busy, disabled, onPress, isDark }: SubscribeButtonProps) {
  const { t } = useTranslation();
  const [stage, setStage] = useState(0);
  const progress = useSharedValue(0);
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (!busy) {
      cancelAnimation(progress);
      cancelAnimation(pulse);
      progress.value = 0;
      pulse.value = 1;
      setStage(0);
      return;
    }
    progress.value = 0;
    progress.value = withTiming(0.92, { duration: 18000, easing: Easing.out(Easing.cubic) });
    pulse.value = withRepeat(
      withSequence(withTiming(0.55, { duration: 700 }), withTiming(1, { duration: 700 })),
      -1,
      false,
    );
    const timers = STAGES.slice(1).map((s, i) => setTimeout(() => setStage(i + 1), s.at));
    return () => timers.forEach(clearTimeout);
  }, [busy, progress, pulse]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <View>
      <TouchableOpacity
        style={[styles.button, !busy && disabled && styles.buttonDisabled]}
        onPress={onPress}
        disabled={busy || disabled}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityState={{ busy, disabled: busy || disabled }}
        accessibilityLabel={busy ? t(STAGES[stage].key) : title}
      >
        {busy ? (
          <View style={styles.row}>
            <ActivityIndicator size="small" color="#ffffff" />
            <Text style={styles.text} numberOfLines={1}>{t(STAGES[stage].key)}</Text>
          </View>
        ) : (
          <Text style={styles.text}>{title}</Text>
        )}

        {busy && (
          <View style={styles.track}>
            <Animated.View style={[styles.fill, fillStyle]}>
              <Animated.View style={[styles.fillTip, glowStyle]} />
            </Animated.View>
          </View>
        )}
      </TouchableOpacity>

      {busy && (
        <Text style={[styles.note, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
          {t('subscription.progress.keepOpen')}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    backgroundColor: '#2563eb',
    borderRadius: 12,
    minHeight: 52,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  buttonDisabled: { opacity: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: '100%' },
  text: { color: '#ffffff', fontSize: 16, fontWeight: '700', flexShrink: 1 },
  track: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  fill: { height: '100%', backgroundColor: 'rgba(255,255,255,0.7)', alignItems: 'flex-end' },
  fillTip: { width: 18, height: '100%', backgroundColor: '#ffffff' },
  note: { fontSize: 13, textAlign: 'center', marginTop: 8 },
});
