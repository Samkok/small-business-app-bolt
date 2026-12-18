import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { SignJWT, importPKCS8 } from "npm:jose@5";

/**
 * Sign in with Apple: Apple asks apps to revoke their tokens when an account is deleted.
 * The app sends a fresh authorization code; we swap it for a refresh token and revoke that.
 * Needs the secrets APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (the .p8 key for Sign in
 * with Apple) and APPLE_CLIENT_ID (the bundle id). Without them, or on any error, the account
 * is still deleted; we only log it.
 */
async function revokeAppleTokens(authorizationCode: string): Promise<void> {
  const teamId = Deno.env.get("APPLE_TEAM_ID");
  const keyId = Deno.env.get("APPLE_KEY_ID");
  const privateKey = Deno.env.get("APPLE_PRIVATE_KEY");
  const clientId = Deno.env.get("APPLE_CLIENT_ID") ?? "com.businessmanager.pro";
  if (!teamId || !keyId || !privateKey) {
    console.warn("Apple revoke skipped: APPLE_TEAM_ID / APPLE_KEY_ID / APPLE_PRIVATE_KEY not set");
    return;
  }
  const key = await importPKCS8(privateKey.replace(/\\n/g, "\n"), "ES256");
  const now = Math.floor(Date.now() / 1000);
  const clientSecret = await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: keyId })
    .setIssuer(teamId)
    .setIssuedAt(now)
    .setExpirationTime(now + 300)
    .setAudience("https://appleid.apple.com")
    .setSubject(clientId)
    .sign(key);

  const tokenRes = await fetch("https://appleid.apple.com/auth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code: authorizationCode,
      grant_type: "authorization_code",
    }),
  });
  const tokenJson = await tokenRes.json().catch(() => ({}));
  const token = tokenJson.refresh_token ?? tokenJson.access_token;
  if (!tokenRes.ok || !token) {
    console.error("Apple token exchange failed:", tokenRes.status, tokenJson.error);
    return;
  }
  const revokeRes = await fetch("https://appleid.apple.com/auth/revoke", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      token,
      token_type_hint: tokenJson.refresh_token ? "refresh_token" : "access_token",
    }),
  });
  if (!revokeRes.ok) console.error("Apple revoke failed:", revokeRes.status);
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: corsHeaders,
    });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error("Missing environment variables");
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing authorization header" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);

    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const { userId, appleAuthorizationCode } = await req.json();

    if (!userId) {
      return new Response(
        JSON.stringify({ error: "Missing userId parameter" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (user.id !== userId) {
      return new Response(
        JSON.stringify({ error: "Can only delete your own account" }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Profile image: the app stores it under profiles/<file>, so remove the exact object the
    // profile row names instead of listing a prefix that is never written.
    const { data: profileRow } = await supabaseAdmin
      .from("user_profiles")
      .select("avatar_url")
      .eq("user_id", userId)
      .maybeSingle();
    const avatarMatch = typeof profileRow?.avatar_url === "string"
      ? profileRow.avatar_url.match(/\/profile-images\/([^?#]+)/)
      : null;
    const avatarPath = avatarMatch ? decodeURIComponent(avatarMatch[1]) : null;
    if (avatarPath && /^profiles\/[A-Za-z0-9._-]+$/.test(avatarPath)) {
      const { error: avatarErr } = await supabaseAdmin.storage.from("profile-images").remove([avatarPath]);
      if (avatarErr) console.error("Non-critical: failed to clean profile image:", avatarErr);
    }

    // Clean up orphaned subscription/sales-count rows
    await supabaseAdmin.from("user_subscriptions").delete().eq("user_id", userId).catch(() => {});
    await supabaseAdmin.from("user_sales_counts").delete().eq("user_id", userId).catch(() => {});
    await supabaseAdmin.from("user_credit_balances").delete().eq("user_id", userId).catch(() => {});
    await supabaseAdmin.from("credit_ledger").delete().eq("user_id", userId).catch(() => {});
    await supabaseAdmin.from("referral_codes").delete().eq("user_id", userId).catch(() => {});

    const usesApple = (user.identities ?? []).some((i: { provider: string }) => i.provider === "apple");
    if (usesApple && typeof appleAuthorizationCode === "string" && appleAuthorizationCode.length > 0) {
      try {
        await revokeAppleTokens(appleAuthorizationCode);
      } catch (revokeError) {
        console.error("Non-critical: Apple revoke threw:", revokeError);
      }
    }

    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(userId);

    if (deleteError) {
      console.error("Error deleting auth user:", deleteError);
      return new Response(
        JSON.stringify({ error: "Failed to delete auth user", details: deleteError.message }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    return new Response(
      JSON.stringify({ success: true, message: "Auth user deleted successfully" }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Error in delete-auth-user function:", error);
    return new Response(
      JSON.stringify({ error: "Internal server error", message: error.message }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
