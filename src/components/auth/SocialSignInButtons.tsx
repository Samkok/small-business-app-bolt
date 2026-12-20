import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert, Platform } from 'react-native';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/src/context/AuthContext';
import { useTheme } from '@/src/context/ThemeContext';
import { appleModule, getEnabledProviders, isAppleSignInAvailable, type SocialProvider } from '@/src/services/socialAuth';

const PRIVACY_URL = 'https://bizmanage.xtremon.com/privacy';
const BUTTON_HEIGHT = 50;
const RADIUS = 12;

interface SocialSignInButtonsProps {
  /** Another sign-in (email) is running: keep these disabled. */
  disabled?: boolean;
  /** Tells the screen when Apple/Google is working so it can lock its own form. */
  onBusyChange?: (busy: boolean) => void;
}

function GoogleLogo() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}

interface AppleButtonProps {
  busy: boolean;
  disabled: boolean;
  isDark: boolean;
  label: string;
  onPress: () => void;
}

// Apple's own button (required look), with our spinner laid over it while signing in.
function AppleButton({ busy, disabled, isDark, label, onPress }: AppleButtonProps) {
  const apple = appleModule();
  if (!apple) return null;
  const { AppleAuthenticationButton, AppleAuthenticationButtonType, AppleAuthenticationButtonStyle } = apple;
  const bg = isDark ? '#ffffff' : '#000000';
  const fg = isDark ? '#000000' : '#ffffff';
  return (
    <View style={[styles.buttonBox, disabled && !busy && styles.dim]} pointerEvents={busy || disabled ? 'none' : 'auto'}>
      <AppleAuthenticationButton
        buttonType={AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={isDark ? AppleAuthenticationButtonStyle.WHITE : AppleAuthenticationButtonStyle.BLACK}
        cornerRadius={RADIUS}
        style={styles.appleNative}
        onPress={onPress}
      />
      {busy && (
        <View style={[styles.busyOverlay, { backgroundColor: bg }]}>
          <ActivityIndicator size="small" color={fg} />
          <Text style={[styles.buttonText, { color: fg }]}>{label}</Text>
        </View>
      )}
    </View>
  );
}

export function SocialSignInButtons({ disabled = false, onBusyChange }: SocialSignInButtonsProps) {
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const { signInWithProvider } = useAuth();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [googleAvailable, setGoogleAvailable] = useState(false);
  const [busy, setBusy] = useState<SocialProvider | null>(null);

  useEffect(() => {
    let alive = true;
    // Each button appears on its own, so a slow check for one never hides the other
    getEnabledProviders().then(enabled => {
      if (!alive) return;
      setGoogleAvailable(enabled.google);
      if (!enabled.apple) return;
      isAppleSignInAvailable()
        .then(onDevice => { if (alive) setAppleAvailable(onDevice); })
        .catch(() => {});
    });
    return () => { alive = false; };
  }, []);

  const start = async (provider: SocialProvider) => {
    if (busy || disabled) return;
    setBusy(provider);
    onBusyChange?.(true);
    let keepSpinner = false;
    try {
      const result = await signInWithProvider(provider);
      if (result.status === 'success') {
        // The app moves on by itself once the session is in; keep the spinner until then
        keepSpinner = true;
      } else if (result.status === 'error') {
        Alert.alert(
          provider === 'apple' ? t('auth.social.appleFailedTitle') : t('auth.social.googleFailedTitle'),
          `${t('auth.social.failedMessage')}\n\n${result.message ?? ''}`.trim(),
        );
      }
    } finally {
      if (!keepSpinner) {
        setBusy(null);
        onBusyChange?.(false);
      }
    }
  };

  const googleColors = isDark
    ? { bg: '#131314', border: '#8e918f', text: '#e3e3e3' }
    : { bg: '#ffffff', border: '#747775', text: '#1f1f1f' };
  const anyBusy = busy !== null;
  const muted = isDark ? '#9ca3af' : '#6b7280';
  const showApple = appleAvailable && Platform.OS === 'ios';

  if (!showApple && !googleAvailable) return null;

  return (
    <View style={styles.container}>
      {showApple && (
        <AppleButton
          busy={busy === 'apple'}
          disabled={disabled || (anyBusy && busy !== 'apple')}
          isDark={isDark}
          label={t('auth.social.signingInApple')}
          onPress={() => start('apple')}
        />
      )}

      {googleAvailable && (
        <TouchableOpacity
          style={[
            styles.buttonBox,
            styles.googleButton,
            { backgroundColor: googleColors.bg, borderColor: googleColors.border },
            (disabled || (anyBusy && busy !== 'google')) && styles.dim,
          ]}
          onPress={() => start('google')}
          disabled={disabled || anyBusy}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityState={{ busy: busy === 'google', disabled: disabled || anyBusy }}
        >
          {busy === 'google' ? <ActivityIndicator size="small" color={googleColors.text} /> : <GoogleLogo />}
          <Text style={[styles.buttonText, { color: googleColors.text }]}>
            {busy === 'google' ? t('auth.social.signingInGoogle') : t('auth.social.continueGoogle')}
          </Text>
        </TouchableOpacity>
      )}

      <Text style={[styles.terms, { color: muted }]}>
        {showApple && googleAvailable ? t('auth.social.termsPrefix') : showApple ? t('auth.social.termsPrefixApple') : t('auth.social.termsPrefixGoogle')}{' '}
        <Text style={styles.termsLink} onPress={() => router.push('/(auth)/terms')}>{t('auth.social.terms')}</Text>
        {' '}{t('auth.social.termsAnd')}{' '}
        <Text style={styles.termsLink} onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL).catch(() => {})}>{t('auth.social.privacy')}</Text>
        {t('auth.social.termsSuffix')}
      </Text>

      <View style={styles.dividerRow}>
        <View style={[styles.dividerLine, { backgroundColor: isDark ? '#4b5563' : '#e5e7eb' }]} />
        <Text style={[styles.dividerText, { color: muted }]}>{t('auth.social.orEmail')}</Text>
        <View style={[styles.dividerLine, { backgroundColor: isDark ? '#4b5563' : '#e5e7eb' }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, marginBottom: 4 },
  buttonBox: { height: BUTTON_HEIGHT, borderRadius: RADIUS, overflow: 'hidden' },
  appleNative: { width: '100%', height: BUTTON_HEIGHT },
  busyOverlay: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderRadius: RADIUS,
  },
  googleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 16,
  },
  buttonText: { fontSize: 16, fontWeight: '600' },
  dim: { opacity: 0.5 },
  terms: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
  termsLink: { color: '#2563eb', fontWeight: '600' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4, marginBottom: 4 },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth },
  dividerText: { fontSize: 13 },
});
