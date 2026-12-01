import React, { useEffect, useRef } from 'react';
import { Redirect, Stack, useRouter, useSegments } from 'expo-router';
import { Alert, AppState } from 'react-native';
import { useAuth } from '@/src/context/AuthContext';
import { DashboardSkeleton } from '@/src/components/dashboard/DashboardSkeleton';
import { TermsUpdatePrompt } from '@/src/components/TermsUpdatePrompt';
import { InstantCheckoutModal } from '@/src/components/checkout/InstantCheckoutModal';
import { analytics } from '@/src/services/analytics';
import { useCart } from '@/src/context/CartContext';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from '@/src/locales';
import { useNetwork } from '@/src/context/NetworkContext';
import { useTheme } from '@/src/context/ThemeContext';
import { useCornerInset } from '@/src/hooks/useCornerInset';

export default function AppLayout() {
  const { session, loading, initialDataLoaded, signedOutDueToInactivity, resetInactivitySignOutFlag, userBusinesses, currentBusiness, user } = useAuth();

  // Outside tools (Meta ads measurement; PostHog later) start once the user is in. On iOS this
  // is where the tracking question appears, and only when Meta is configured.
  useEffect(() => {
    if (!loading && session && initialDataLoaded && user?.id) {
      analytics.start(user.id).catch(err => console.warn('[Analytics] start failed:', err));
    }
  }, [loading, session, initialDataLoaded, user?.id]);
  const { refreshCarts } = useCart();
  const { isConnected } = useNetwork();
  const router = useRouter();
  const segments = useSegments();
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const cornerInset = useCornerInset();
  const alertShownRef = useRef(false);
  const hadBusinessRef = useRef(false);

  const currentRoute = segments[segments.length - 1];
  const isInAppGroup = segments.includes('(app)');

  useEffect(() => {
    if (userBusinesses.length > 0) {
      hadBusinessRef.current = true;
    }
  }, [userBusinesses]);

  useEffect(() => {
    if (!loading && !session && signedOutDueToInactivity && !alertShownRef.current) {
      alertShownRef.current = true;

      Alert.alert(
        t('alerts.sessionExpired'),
        t('alerts.sessionExpiredMessage'),
        [
          {
            text: 'OK',
            onPress: () => {
              resetInactivitySignOutFlag();
              alertShownRef.current = false;
            }
          }
        ]
      );
    }

    if (session) {
      alertShownRef.current = false;
    }
  }, [loading, session, signedOutDueToInactivity, resetInactivitySignOutFlag]);

  useEffect(() => {
    if (loading || !session || !initialDataLoaded) return;
    if (!isInAppGroup) return;

    if (!isConnected && hadBusinessRef.current && userBusinesses.length === 0) {
      console.log('AppLayout: Offline with previously known businesses, skipping redirect');
      return;
    }

    if (userBusinesses.length === 0 && currentRoute !== 'business-onboarding') {
      router.replace('/(app)/business-onboarding');
      return;
    }

    if (userBusinesses.length > 0 && !currentBusiness &&
        currentRoute !== 'business-selection' && currentRoute !== 'business-onboarding') {
      router.replace('/(app)/business-selection');
      return;
    }

    if (userBusinesses.length > 0 && currentBusiness) {
      if (currentRoute === 'business-onboarding' ||
          currentRoute === '(app)' || !currentRoute) {
        router.replace('/(app)/(tabs)');
        return;
      }
    }
  }, [loading, session, initialDataLoaded, userBusinesses, currentBusiness, currentRoute, isInAppGroup, router, isConnected]);

  if (loading || (session && !initialDataLoaded)) {
    // Startup and sign-in land on the dashboard: show its shape while the account loads
    return <DashboardSkeleton withTabBar />;
  }

  if (!session) {
    return <Redirect href="/(auth)/signin" />;
  }

  console.log('AppLayout: Rendering stack layout');
  return (
    <>
      {/* Screens outside the tabs keep clear of the iPhone Duo corner pill; the tabs pad their own scenes. */}
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { paddingRight: cornerInset, backgroundColor: isDark ? '#111827' : '#f9fafb' },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ contentStyle: { paddingRight: 0 } }} />
        <Stack.Screen name="business-onboarding" />
        <Stack.Screen name="business-selection" />
        <Stack.Screen name="top-customers" />
        <Stack.Screen name="top-products" />
        <Stack.Screen name="customer-orders/[customerId]" />
      </Stack>
      {/* Asks once to accept a newer version of the terms (src/config/terms.ts) */}
      <TermsUpdatePrompt />
      {/* The one Quick Checkout sheet. It used to be mounted inside the Sales and the
          Inventory tabs; tabs stay mounted, so after visiting both a sale opened two sheets,
          and finishing the sale in one left the other on screen with the same items. */}
      <InstantCheckoutModal />
    </>
  );
}