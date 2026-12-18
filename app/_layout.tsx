import 'react-native-get-random-values';
import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useFrameworkReady } from '@/hooks/useFrameworkReady';
import { AuthProvider } from '@/src/context/AuthContext';
import { ThemeProvider, useTheme } from '@/src/context/ThemeContext';
import { LanguageProvider } from '@/src/context/LanguageContext';
import { CartProvider } from '@/src/context/CartContext';
import { InstantCheckoutProvider } from '@/src/context/InstantCheckoutContext';
import { NotificationProvider } from '@/src/context/NotificationContext';
import { BusinessSwitchProvider } from '@/src/context/BusinessSwitchContext';
import { SaleDetailsModalProvider } from '@/src/context/SaleDetailsModalContext';
import { SubscriptionProvider } from '@/src/context/SubscriptionContext';
import { NetworkProvider } from '@/src/context/NetworkContext';
import { CurrencyProvider } from '@/src/context/CurrencyContext';
import { ReferralProvider } from '@/src/context/ReferralContext';
import { NetworkBanner } from '@/src/components/ui/NetworkBanner';
import { PendingSalesSyncModal } from '@/src/components/sales/PendingSalesSyncModal';
import { ErrorBoundary } from '@/src/components/ErrorBoundary';
import { useOtaUpdatePrompt } from '@/src/hooks/useOtaUpdatePrompt';
import '@/src/locales';

// The app keeps its own light/dark setting, so the status bar must follow it, not the phone:
// with style="auto" the clock turned white on the light app whenever the phone was dark.
function ThemedStatusBar() {
  const { isDark } = useTheme();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
}

// Checks for over-the-air updates and offers a restart once one is downloaded
function OtaUpdatePrompt() {
  useOtaUpdatePrompt();
  return null;
}

export default function RootLayout() {
  useFrameworkReady();

  useEffect(() => {
    if (Platform.OS !== 'web') {
      const defaultHandler = (ErrorUtils as any).getGlobalHandler();
      (ErrorUtils as any).setGlobalHandler((error: Error, isFatal?: boolean) => {
        console.error(`[GlobalError] ${isFatal ? 'FATAL' : 'non-fatal'}:`, error?.message);
        if (defaultHandler) defaultHandler(error, isFatal);
      });
    }
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ErrorBoundary>
        <ThemeProvider>
          <LanguageProvider>
            <NetworkProvider>
              <AuthProvider>
                <CurrencyProvider>
                <ReferralProvider>
                <SubscriptionProvider>
                  <BusinessSwitchProvider>
                    <SaleDetailsModalProvider>
                      <NotificationProvider>
                        <CartProvider>
                          <InstantCheckoutProvider>
                            <Stack screenOptions={{ headerShown: false }}>
                              <Stack.Screen name="index" />
                              <Stack.Screen name="(auth)" />
                              <Stack.Screen name="(app)" />
                              <Stack.Screen name="refer/[code]" />
                              <Stack.Screen name="auth/callback" />
                              <Stack.Screen name="+not-found" />
                            </Stack>
                            <NetworkBanner />
                            <PendingSalesSyncModal />
                            <ThemedStatusBar />
                            <OtaUpdatePrompt />
                          </InstantCheckoutProvider>
                        </CartProvider>
                      </NotificationProvider>
                    </SaleDetailsModalProvider>
                  </BusinessSwitchProvider>
                </SubscriptionProvider>
                </ReferralProvider>
                </CurrencyProvider>
              </AuthProvider>
            </NetworkProvider>
          </LanguageProvider>
        </ThemeProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}