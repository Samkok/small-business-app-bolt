import { useEffect, useRef } from 'react';
import { Alert, AppState } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { useTranslation } from '@/src/locales';

type UpdatesModule = typeof import('expo-updates');

/**
 * expo-updates fails as soon as it is loaded when the build has no native ExpoUpdates module
 * (a native project made before expo-updates was added), and Metro reports that load error as
 * fatal even inside try/catch. So check for the native module first and only then load the
 * package; without it updates are simply off.
 */
function loadUpdates(): UpdatesModule | null {
  if (!requireOptionalNativeModule('ExpoUpdates')) return null;
  try {
    return require('expo-updates') as UpdatesModule;
  } catch (e) {
    console.warn('expo-updates unavailable in this build', e);
    return null;
  }
}

// How often a return to the foreground checks again; the launch check is separate
const FOREGROUND_CHECK_INTERVAL_MS = 30 * 60 * 1000;

/**
 * Over-the-air updates (EAS Update). expo-updates already checks at every launch and applies
 * a downloaded update at the next cold start. This hook also checks when the app comes back to
 * the foreground, and once an update is downloaded asks whether to restart now. "Later" is
 * safe: the update applies the next time the app is fully reopened.
 * Does nothing in development builds and Expo Go, where updates are disabled.
 */
export function useOtaUpdatePrompt() {
  const { t } = useTranslation();
  const busy = useRef(false);
  const prompted = useRef(false);
  const lastCheck = useRef(0);

  useEffect(() => {
    if (__DEV__) return;
    const Updates = loadUpdates();
    if (!Updates?.isEnabled) return;

    const check = async () => {
      if (busy.current || prompted.current) return;
      busy.current = true;
      lastCheck.current = Date.now();
      try {
        const result = await Updates.checkForUpdateAsync();
        if (!result.isAvailable) return;
        const fetched = await Updates.fetchUpdateAsync();
        if (!fetched.isNew) return;
        prompted.current = true;
        Alert.alert(t('appUpdate.readyTitle'), t('appUpdate.readyMessage'), [
          { text: t('appUpdate.later'), style: 'cancel' },
          {
            text: t('appUpdate.restart'),
            onPress: () => {
              Updates.reloadAsync().catch((e) => console.warn('OTA reload failed', e));
            },
          },
        ]);
      } catch (e) {
        // Offline or the update server is unreachable: try again next time
        console.warn('OTA update check failed', e);
      } finally {
        busy.current = false;
      }
    };

    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Date.now() - lastCheck.current > FOREGROUND_CHECK_INTERVAL_MS) check();
    });
    return () => sub.remove();
  }, [t]);
}
