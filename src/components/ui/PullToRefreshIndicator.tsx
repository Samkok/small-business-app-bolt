import React, { useMemo } from 'react';
import { Animated, View, Text, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { ArrowDown } from 'lucide-react-native';

/**
 * A small "pull to refresh" cue for screens whose content starts at the very top
 * (no navigation header), where iOS draws its refresh spinner under the status bar
 * and it cannot be seen.
 *
 * It sits in the gap that opens above the content as the user pulls: it fades in,
 * the arrow turns as the pull gets longer, and while refreshing it shows a spinner.
 * Everything is driven by the ScrollView's offset on the native thread
 * (Animated.event with useNativeDriver), so it costs nothing in JS while scrolling.
 *
 * iOS only: Android's refresh control is its own overlay and is already visible.
 * Pair it with a RefreshControl whose tintColor is transparent on iOS.
 */
const HEIGHT = 34;

export function PullToRefreshIndicator({
  scrollY,
  refreshing,
  topInset,
  contentTop,
  label,
  refreshingLabel,
  color,
  textColor,
}: {
  scrollY: Animated.Value;
  refreshing: boolean;
  /** status bar / notch height */
  topInset: number;
  /** where the screen's content starts when not pulled (its paddingTop) */
  contentTop: number;
  label: string;
  refreshingLabel: string;
  color: string;
  textColor: string;
}) {
  const { translateY, fade, rotate } = useMemo(() => ({
    // Centre of the free space between the status bar and the content, which grows by
    // the pull distance (-scrollY): y = (topInset + contentTop - scrollY) / 2 - HEIGHT / 2
    translateY: Animated.add(
      new Animated.Value((topInset + contentTop) / 2 - HEIGHT / 2),
      Animated.multiply(scrollY, -0.5)
    ),
    fade: scrollY.interpolate({ inputRange: [-50, -18], outputRange: [1, 0], extrapolate: 'clamp' }),
    rotate: scrollY.interpolate({ inputRange: [-120, -30], outputRange: ['180deg', '0deg'], extrapolate: 'clamp' }),
  }), [scrollY, topInset, contentTop]);

  if (Platform.OS !== 'ios') return null;
  const opacity = refreshing ? 1 : fade;

  return (
    <Animated.View pointerEvents="none" style={[styles.wrap, { opacity, transform: [{ translateY }] }]}>
      <View style={styles.row}>
        {refreshing ? (
          <ActivityIndicator size="small" color={color} />
        ) : (
          <Animated.View style={{ transform: [{ rotate }] }}>
            <ArrowDown size={16} color={color} />
          </Animated.View>
        )}
        <Text style={[styles.text, { color: textColor }]}>{refreshing ? refreshingLabel : label}</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', top: 0, left: 0, right: 0, height: HEIGHT, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  text: { fontSize: 13, fontWeight: '500' },
});
