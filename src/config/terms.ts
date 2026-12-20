/**
 * The version of the Terms of Service the app currently shows (app/(auth)/terms.tsx and
 * settings/terms.tsx print the same number). Raise it together with the terms text: users
 * whose profile records an older accepted version are asked to read and accept again on
 * their next launch (src/components/TermsUpdatePrompt.tsx).
 */
export const TERMS_VERSION = '1.5.1';
export const TERMS_UPDATED_ON = 'December 20, 2026';
/** The Privacy Policy version that goes with these terms (settings/privacy.tsx prints it). */
export const PRIVACY_VERSION = '2.0.1';

/** What changed since the previous version, shown in the prompt. Keep it to a few lines. */
export const TERMS_CHANGE_SUMMARY = [
  'Corrections only: data export is described as it works today (sales, reports and products as CSV files).',
  'The Privacy Policy link now opens bizmanage.xtremon.com/privacy, the current policy.',
  'Questions about the Terms or your privacy now go to our support email.',
];
