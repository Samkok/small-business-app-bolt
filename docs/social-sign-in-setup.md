# Sign in with Apple and Google: setup

The app code is done (2.21.0): `src/services/socialAuth.ts`, `src/components/auth/SocialSignInButtons.tsx`,
`AuthContext.signInWithProvider`, the `app/auth/callback.tsx` route and Apple token revocation in
`supabase/functions/delete-auth-user`. These steps are dashboard work for the owner. Nothing here needs a
code change.

Project ref: `tevtbyffttmbttekhejk`. Bundle id / Android package: `com.businessmanager.pro`. App scheme: `businessmanager`.
Supabase callback URL: `https://tevtbyffttmbttekhejk.supabase.co/auth/v1/callback`

## Status (2026-12-18)

- Redirect URLs: already covered, `businessmanager://**` is in the allow list.
- Google Cloud project **BizManage** (`bizmanage-479311`): consent screen published (External, In production, 2026-12-18; homepage and privacy policy on bizmanage.xtremon.com, authorized domain xtremon.com), Web
  client "BizManage Supabase (web)" created with the Supabase callback. Client ID
  `347666961666-4pa5et53c5gnmr6ikq8vg7j2lfgn8f86.apps.googleusercontent.com`.
- Supabase Google provider: on, with the Client ID and secret (authorize redirect checked 2026-12-18).
- `delete-auth-user` redeployed (v18) with the Apple revoke code; it skips the revoke until all four secrets exist.
- Apple: App ID `com.businessmanager.pro` now has Sign In with Apple (primary). This invalidated the old
  provisioning profile, so the next iOS build must run interactively (`eas build -p ios --profile production`)
  and let EAS make a new profile.
- Apple key "BizManage Sign in with Apple", Key ID `7CQ698D749`, Team `J57YQ6F7J9`. Secrets `APPLE_TEAM_ID`,
  `APPLE_KEY_ID`, `APPLE_CLIENT_ID` and `APPLE_PRIVATE_KEY` are all set (2026-12-18).

- iOS prompt: the app asks the `google-auth-url` edge function (deployed 2026-12-20) for the accounts.google.com
  URL that `/auth/v1/authorize` redirects to and opens that, so iOS says "wants to use accounts.google.com".
  If the function fails or takes over 4 s, the app opens the Supabase URL as before.

## 1. Apple

Apple sign-in is native on iOS (`signInWithIdToken`). No Services ID or secret is needed for that.

1. Apple Developer > Certificates, IDs & Profiles > Identifiers > `com.businessmanager.pro`: tick
   **Sign In with Apple** (EAS also turns it on at the next build because `ios.usesAppleSignIn` is true).
2. Supabase > Authentication > Sign In / Providers > **Apple**: enable it. In **Client IDs** enter
   `com.businessmanager.pro`. Leave the secret empty (it is only for web sign-in). Save.
3. A new native build is needed (`expo-apple-authentication` and `expo-crypto` are new native modules).
   An OTA update to older builds is safe: the Apple button just stays hidden there.

### Revoking Apple tokens when an account is deleted (App Store guideline 5.1.1(v))

When an Apple user deletes their account, the app asks Apple for a fresh authorization code and sends it to
`delete-auth-user`, which revokes the app's Apple tokens. It needs four secrets. Without them the account is
still deleted, and only the revoke is skipped (the function logs it).

1. Apple Developer > Keys > **+** > tick **Sign in with Apple** > configure with the primary App ID
   `com.businessmanager.pro` > download the `.p8` file (only once) and note the **Key ID**.
2. Supabase > Edge Functions > Secrets, add:
   - `APPLE_TEAM_ID`: the 10-character Team ID (top right of the developer site)
   - `APPLE_KEY_ID`: the Key ID from step 1
   - `APPLE_PRIVATE_KEY`: the full text of the `.p8` file, including the BEGIN/END lines
   - `APPLE_CLIENT_ID`: `com.businessmanager.pro`
3. Deploy the function: `supabase functions deploy delete-auth-user`.

## 2. Google

Google uses Supabase's web sign-in (system browser sheet, PKCE), so the app needs no Google SDK.

1. Google Cloud Console > create or pick a project > **OAuth consent screen**: app name BizManage, support email,
   scopes `email`, `profile`, `openid`, then publish it (In production).
2. **Credentials > Create credentials > OAuth client ID > Web application**:
   - Authorized redirect URIs: `https://tevtbyffttmbttekhejk.supabase.co/auth/v1/callback`
   - Copy the **Client ID** and **Client secret**.
3. Supabase > Authentication > Sign In / Providers > **Google**: enable it, paste the Client ID and secret. Save.
4. Supabase > Authentication > URL Configuration > **Redirect URLs**: add
   - `businessmanager://auth/callback` (store builds)
   - `exp+business-manager-pro://auth/callback` and `exp://**` only if you test in a development build or Expo Go

## 3. Check

- iOS: "Continue with Apple" (black, white in dark mode) and "Continue with Google" show above the email form
  on Sign in and Sign up. Each shows a spinner and "Signing in with ..." while it works, and locks the other
  buttons.
- Android: only Google shows.
- A first sign-in creates the profile (DB trigger), stores the name Apple or Google shared, records the terms
  (the line under the buttons says continuing means agreeing), and goes to business setup.
- Settings > Delete account on an Apple or Google account asks the user to type DELETE instead of the email
  (Apple's hidden relay addresses are long). An Apple account also gets one more Apple prompt. The progress
  screen lists each step: businesses, memberships, profile, sign-in, sign out.

Errors to expect before the dashboard steps are done: "Unsupported provider: provider is not enabled"
(provider off in Supabase) or "redirect_to not allowed" (step 2.4 missing). Both show in the app's alert.
