import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

/**
 * Small taps that confirm an action the moment it is pressed, before any network reply
 * (anything under ~0.4 s feels instant). Never throws: no haptics on web or simulators.
 */
const run = (fn: () => Promise<void>) => {
  if (Platform.OS === 'web') return;
  fn().catch(() => {});
};

export const haptic = {
  /** A light tap: added to cart, a toggle, a selection */
  tap: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** A firmer tap for the main button of a screen */
  press: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** Something finished well: a sale completed, setup finished */
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Something was refused: out of stock, a limit reached */
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
