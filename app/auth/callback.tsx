import { Redirect } from 'expo-router';

/**
 * Google sign-in returns to <scheme>://auth/callback?code=... . On Android that link also
 * opens this route; the code is exchanged by signInWithGoogle (src/services/socialAuth.ts),
 * so here we only hand back to the app's start screen, which routes by session.
 */
export default function OAuthCallback() {
  return <Redirect href="/" />;
}
