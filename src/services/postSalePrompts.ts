import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n from '@/src/locales';
import { pushNotificationService } from '@/src/services/pushNotifications';
import { analytics } from '@/src/services/analytics';

/**
 * The permission questions, asked after the first sale recorded on this device instead of on the
 * first screen: by then the user has seen what the app does. First our own "Get notified?"
 * question (so iOS's one-time prompt is only shown to people who want it), then the iOS tracking
 * question. Each is skipped when already answered. Runs once per device.
 */
const ASKED_KEY = 'postSalePrompts.asked.v1';
// Let the sale's success sheet appear first
const DELAY_MS = 2500;

type Listener = () => void;
const grantedListeners = new Set<Listener>();

/** NotificationContext listens, so the push token is saved as soon as permission is given. */
export const pushPermissionEvents = {
  onGranted(listener: Listener) {
    grantedListeners.add(listener);
    return () => { grantedListeners.delete(listener); };
  },
};

let running = false;

// While the sale's success screen is open the questions wait, so they never cover that moment
let successSheetOpen = false;
export const successSheet = {
  setOpen(open: boolean) { successSheetOpen = open; },
};
async function waitForSuccessSheet(maxMs = 120000) {
  const start = Date.now();
  while (successSheetOpen && Date.now() - start < maxMs) {
    await new Promise((r) => setTimeout(r, 400));
  }
  // A moment after it closes, so the next screen has appeared
  await new Promise((r) => setTimeout(r, 600));
}

function askNotifications(): Promise<void> {
  return new Promise((resolve) => {
    Alert.alert(
      i18n.t('postSalePrompt.title'),
      i18n.t('postSalePrompt.message'),
      [
        { text: i18n.t('postSalePrompt.notNow'), style: 'cancel', onPress: () => resolve() },
        {
          text: i18n.t('postSalePrompt.turnOn'),
          onPress: async () => {
            try {
              if (await pushNotificationService.requestPermissions()) {
                grantedListeners.forEach((l) => { try { l(); } catch {} });
              }
            } finally {
              resolve();
            }
          },
        },
      ],
      { cancelable: true, onDismiss: () => resolve() }
    );
  });
}

/** Call after a sale is recorded online. Does nothing after the first time on this device. */
export function afterSaleRecorded(): void {
  if (running) return;
  running = true;
  (async () => {
    try {
      if ((await AsyncStorage.getItem(ASKED_KEY)) === '1') return;
      await AsyncStorage.setItem(ASKED_KEY, '1');
      await new Promise((r) => setTimeout(r, DELAY_MS));
      await waitForSuccessSheet();
      if ((await pushNotificationService.getPermissionStatus()) === 'undetermined') {
        await askNotifications();
      }
      await analytics.askTracking();
    } catch (error) {
      console.warn('postSalePrompts failed', error);
    } finally {
      running = false;
    }
  })();
}
