import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/src/context/ThemeContext';
import { SkeletonCard, SkeletonLoader } from '@/src/components/ui/SkeletonLoader';
import { useCornerInset } from '@/src/hooks/useCornerInset';

/**
 * Placeholders shaped like the dashboard. Sizes follow the real dashboard
 * styles in app/(app)/(tabs)/index.tsx so nothing jumps when data arrives.
 */

function StatCardSkeleton() {
  return (
    <SkeletonCard style={styles.statCardContainer}>
      <View style={styles.statHeader}>
        <SkeletonLoader height={36} width={36} borderRadius={8} />
        <SkeletonLoader height={14} width={14} borderRadius={7} />
      </View>
      <SkeletonLoader height={20} width="65%" style={{ marginBottom: 6 }} />
      <SkeletonLoader height={11} width="75%" />
    </SkeletonCard>
  );
}

function TopSectionSkeleton() {
  return (
    <SkeletonCard style={styles.topSection}>
      <SkeletonLoader height={18} width="55%" style={{ marginBottom: 16 }} />
      {[0, 1, 2].map(i => (
        <View key={i} style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <SkeletonLoader height={14} width="70%" style={{ marginBottom: 4 }} />
            <SkeletonLoader height={12} width="45%" />
          </View>
          <SkeletonLoader height={14} width="25%" />
        </View>
      ))}
    </SkeletonCard>
  );
}

/** Everything below the dashboard header: the eight stat cards, reports card and top lists. */
export function DashboardStatsSkeleton() {
  return (
    <>
      <View style={styles.statsGrid}>
        {[0, 1, 2, 3, 4, 5].map(i => <StatCardSkeleton key={i} />)}
      </View>
      <View style={styles.statsRow}>
        <StatCardSkeleton />
        <StatCardSkeleton />
      </View>
      <SkeletonCard style={styles.reportsCard}>
        <View style={styles.reportsRow}>
          <SkeletonLoader height={24} width={24} borderRadius={6} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <SkeletonLoader height={16} width="50%" style={{ marginBottom: 6 }} />
            <SkeletonLoader height={12} width="80%" />
          </View>
        </View>
      </SkeletonCard>
      <TopSectionSkeleton />
      <TopSectionSkeleton />
    </>
  );
}

/**
 * The whole dashboard as a placeholder, shown while the app starts (session and
 * business still loading) so the first thing on screen already looks like the app.
 * withTabBar draws the bottom tab bar too, for screens rendered outside the tabs.
 */
export function DashboardSkeleton({ withTabBar = false }: { withTabBar?: boolean }) {
  const { isDark } = useTheme();
  const insets = useSafeAreaInsets();
  // Outside the tabs nothing else keeps clear of the iPhone Duo corner pill
  const cornerInset = useCornerInset();
  return (
    <View style={[styles.screen, { backgroundColor: isDark ? '#111827' : '#f9fafb' }]}>
      <View style={[styles.content, { paddingRight: 16 + cornerInset }]}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <SkeletonLoader height={16} width="45%" />
            <SkeletonLoader height={26} width="70%" style={{ marginTop: 8 }} />
          </View>
          <View style={styles.headerRight}>
            <SkeletonLoader height={28} width={28} borderRadius={14} style={{ marginTop: 8 }} />
            <View style={{ gap: 6 }}>
              <SkeletonLoader height={44} width={120} borderRadius={10} />
              <SkeletonLoader height={44} width={120} borderRadius={10} />
            </View>
          </View>
        </View>
        <SkeletonCard style={styles.menuCard}>
          <View style={styles.reportsRow}>
            <SkeletonLoader height={40} width={40} borderRadius={10} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <SkeletonLoader height={16} width="40%" style={{ marginBottom: 6 }} />
              <SkeletonLoader height={12} width="75%" />
            </View>
          </View>
        </SkeletonCard>
        <DashboardStatsSkeleton />
      </View>

      {withTabBar && (
        <View
          style={[
            styles.tabBar,
            {
              paddingBottom: Math.max(insets.bottom, 8),
              backgroundColor: isDark ? '#374151' : '#ffffff',
              borderTopColor: isDark ? '#4b5563' : '#e5e7eb',
            },
          ]}
        >
          {[0, 1, 2, 3, 4, 5].map(i => (
            <View key={i} style={styles.tabItem}>
              <SkeletonLoader height={22} width={22} borderRadius={6} />
              <SkeletonLoader height={9} width={40} style={{ marginTop: 5 }} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden' },
  content: { flex: 1, padding: 16, paddingTop: 60 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, gap: 12 },
  headerRight: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingTop: 4 },
  menuCard: { padding: 16, marginBottom: 16 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 16, gap: 8 },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16, gap: 8 },
  statCardContainer: { flexBasis: '47%', flexGrow: 1, minWidth: 0, padding: 12, minHeight: 100, marginBottom: 0 },
  statHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  reportsCard: { marginBottom: 16, padding: 16 },
  reportsRow: { flexDirection: 'row', alignItems: 'center' },
  topSection: { padding: 16, marginBottom: 16 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, gap: 12 },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 8 },
  tabItem: { flex: 1, alignItems: 'center' },
});
