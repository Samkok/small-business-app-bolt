import React from 'react';
import { TouchableOpacity, View, Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/src/context/AuthContext';
import { OptimizedImage } from '@/src/components/ui/OptimizedImage';

/**
 * The user's picture (or first letter) in the Dashboard header. Opens Settings, which left the
 * tab bar so it has five tabs, the most iPhone apps show. Same place as in Gmail or Instagram.
 */
export function ProfileButton({ size = 36 }: { size?: number }) {
  const router = useRouter();
  const { t } = useTranslation();
  const { userProfile } = useAuth();
  const initial = (userProfile?.full_name?.trim()?.charAt(0) || userProfile?.email?.charAt(0) || 'U').toUpperCase();
  const round = { width: size, height: size, borderRadius: size / 2 };

  return (
    <TouchableOpacity
      onPress={() => router.push('/(app)/(tabs)/settings' as any)}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={t('navigation.settings')}
      style={styles.wrap}
    >
      {userProfile?.avatar_url ? (
        <OptimizedImage source={{ uri: userProfile.avatar_url }} style={round} resizeMode="cover" alt={t('navigation.settings')} />
      ) : (
        <View style={[styles.fallback, round]}>
          <Text style={[styles.initial, { fontSize: size * 0.42 }]}>{initial}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 2 },
  fallback: { backgroundColor: '#2563eb', alignItems: 'center', justifyContent: 'center' },
  initial: { color: '#ffffff', fontWeight: '700' },
});
