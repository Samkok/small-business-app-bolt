import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { requireOptionalNativeModule } from 'expo';
import { supabase, supabaseUrl, supabaseAnonKey } from '@/src/config/supabase';

/**
 * Sign in with Apple (native sheet, iOS) and Google (system browser sheet, both platforms),
 * both ending in a normal Supabase session.
 *
 * Apple: expo-apple-authentication returns an identity token signed by Apple; Supabase checks
 * it against the hashed nonce we sent and signs the user in (`signInWithIdToken`).
 * Google: Supabase's OAuth flow with PKCE. The browser sheet returns to
 * `<scheme>://auth/callback?code=...`, and the code is exchanged here. The deep-link handler
 * in AuthContext ignores that path so the code is never used twice.
 *
 * Dashboard setup (owner): docs/social-sign-in-setup.md.
 */

export const OAUTH_CALLBACK_PATH = 'auth/callback';

export type SocialProvider = 'apple' | 'google';

export type SocialResult =
  | { status: 'success'; userId: string; fullName: string | null; isNew: boolean }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

// Loaded lazily so a build without the native modules (an older binary on an OTA update) never crashes.
export function appleModule(): typeof import('expo-apple-authentication') | null {
  if (Platform.OS !== 'ios') return null;
  if (!requireOptionalNativeModule('ExpoAppleAuthentication')) return null;
  try {
    return require('expo-apple-authentication');
  } catch {
    return null;
  }
}

let enabledCache: { apple: boolean; google: boolean } | null = null;

/**
 * Which of Apple and Google are switched on in Supabase (public auth settings). A button for a
 * provider that is off would only open Supabase's raw "provider is not enabled" page, so the
 * screen shows only the ones that are on; they appear by themselves once the owner enables them.
 * Unknown (offline) counts as off.
 */
async function fetchEnabledProviders(): Promise<{ apple: boolean; google: boolean } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: supabaseAnonKey },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = await res.json();
    return { apple: !!json?.external?.apple, google: !!json?.external?.google };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getEnabledProviders(): Promise<{ apple: boolean; google: boolean }> {
  if (enabledCache) return enabledCache;
  // One retry: the first request right after launch can fail while the network wakes up
  let result = await fetchEnabledProviders();
  if (!result) {
    await new Promise(resolve => setTimeout(resolve, 1500));
    result = await fetchEnabledProviders();
  }
  if (!result) return { apple: false, google: false };
  enabledCache = result;
  return result;
}

// Sign in with Apple works on every iOS version the app supports (13+; the app needs 15.1), so
// having the native modules is enough. isAvailableAsync is not awaited: a call that never
// settles would keep the button hidden.
export async function isAppleSignInAvailable(): Promise<boolean> {
  return Platform.OS === 'ios' && !!appleModule() && !!cryptoModule();
}

function cryptoModule(): typeof import('expo-crypto') | null {
  if (!requireOptionalNativeModule('ExpoCrypto')) return null;
  try {
    return require('expo-crypto');
  } catch {
    return null;
  }
}

function randomNonce(Crypto: typeof import('expo-crypto')): string {
  const bytes = Crypto.getRandomBytes(32);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

// Created in the last two minutes: this sign-in made the account
function isNewUser(user: { created_at?: string }): boolean {
  const created = user.created_at ? Date.parse(user.created_at) : NaN;
  return Number.isFinite(created) && Date.now() - created < 2 * 60 * 1000;
}

function isCancel(error: any): boolean {
  return error?.code === 'ERR_REQUEST_CANCELED' || error?.code === 'ERR_CANCELED';
}

export async function signInWithApple(): Promise<SocialResult> {
  const apple = appleModule();
  const Crypto = cryptoModule();
  if (!apple || !Crypto) return { status: 'error', message: 'Sign in with Apple is not available on this device.' };
  try {
    const rawNonce = randomNonce(Crypto);
    const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
    const credential = await apple.signInAsync({
      requestedScopes: [
        apple.AppleAuthenticationScope.FULL_NAME,
        apple.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
    if (!credential.identityToken) {
      return { status: 'error', message: 'Apple did not return a sign-in token. Please try again.' };
    }
    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: credential.identityToken,
      nonce: rawNonce,
    });
    if (error || !data.user) return { status: 'error', message: error?.message || 'Could not sign in with Apple.' };
    // Apple shares the name only the first time someone signs in to the app
    const fullName = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ').trim();
    return { status: 'success', userId: data.user.id, fullName: fullName || null, isNew: isNewUser(data.user) };
  } catch (error: any) {
    if (isCancel(error)) return { status: 'cancelled' };
    return { status: 'error', message: error?.message || 'Could not sign in with Apple.' };
  }
}

/**
 * Asks Apple again (no scopes) for a fresh authorization code. Used before deleting an account
 * that signs in with Apple, so the server can revoke the app's Apple tokens.
 */
export async function getAppleAuthorizationCode(): Promise<{ status: 'success'; code: string } | { status: 'cancelled' } | { status: 'error'; message: string }> {
  const apple = appleModule();
  if (!apple) return { status: 'error', message: 'Sign in with Apple is not available on this device.' };
  try {
    const credential = await apple.signInAsync({ requestedScopes: [] });
    if (!credential.authorizationCode) return { status: 'error', message: 'Apple did not confirm. Please try again.' };
    return { status: 'success', code: credential.authorizationCode };
  } catch (error: any) {
    if (isCancel(error)) return { status: 'cancelled' };
    return { status: 'error', message: error?.message || 'Apple did not confirm. Please try again.' };
  }
}

/**
 * The accounts.google.com URL that Supabase's authorize endpoint redirects to, fetched by the
 * google-auth-url edge function. Opening it directly makes iOS's sign-in prompt name Google
 * instead of the Supabase domain. Falls back to the Supabase URL if the function is slow or fails.
 */
async function directGoogleUrl(authorizeUrl: string): Promise<string> {
  try {
    const timeout = new Promise<null>(resolve => setTimeout(() => resolve(null), 4000));
    const response = await Promise.race([
      supabase.functions.invoke<{ url?: string }>('google-auth-url', { body: { authorizeUrl } }),
      timeout,
    ]);
    const url = response?.data?.url;
    if (typeof url === 'string' && url.startsWith('https://accounts.google.com/')) return url;
  } catch {
    // Use the Supabase URL below
  }
  return authorizeUrl;
}

export async function signInWithGoogle(): Promise<SocialResult> {
  try {
    const redirectTo = Linking.createURL(OAUTH_CALLBACK_PATH);
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error || !data?.url) return { status: 'error', message: error?.message || 'Could not start Google sign-in.' };

    const startUrl = await directGoogleUrl(data.url);
    const result = await WebBrowser.openAuthSessionAsync(startUrl, redirectTo, { preferEphemeralSession: false });
    if (result.type !== 'success' || !result.url) return { status: 'cancelled' };

    const returned = new URL(result.url);
    const params = new URLSearchParams(returned.search);
    // Errors can come back in the query or the fragment
    const fragment = new URLSearchParams(returned.hash.replace(/^#/, ''));
    const failure = params.get('error_description') || fragment.get('error_description') || params.get('error') || fragment.get('error');
    if (failure) return { status: 'error', message: decodeURIComponent(failure.replace(/\+/g, ' ')) };

    const code = params.get('code');
    if (!code) return { status: 'error', message: 'Google did not return a sign-in code. Please try again.' };

    const { data: exchanged, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
    if (exchangeError || !exchanged.user) {
      return { status: 'error', message: exchangeError?.message || 'Could not finish Google sign-in.' };
    }
    const meta = exchanged.user.user_metadata || {};
    const fullName = (meta.full_name || meta.name || '').trim();
    return { status: 'success', userId: exchanged.user.id, fullName: fullName || null, isNew: isNewUser(exchanged.user) };
  } catch (error: any) {
    return { status: 'error', message: error?.message || 'Could not sign in with Google.' };
  } finally {
    if (Platform.OS === 'android') WebBrowser.coolDownAsync().catch(() => {});
  }
}

/** Which sign-in methods this account has: 'email', 'apple', 'google'. */
export async function getSignInProviders(): Promise<string[]> {
  const { data } = await supabase.auth.getUser();
  const identities = data.user?.identities ?? [];
  const providers = identities.map(i => i.provider);
  if (!providers.length && data.user?.app_metadata?.provider) providers.push(String(data.user.app_metadata.provider));
  return providers;
}
