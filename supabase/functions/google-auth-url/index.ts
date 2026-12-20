import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Returns the Google URL that this project's /auth/v1/authorize would redirect to.
// The app opens that URL directly, so iOS's "BizManage wants to use ... to sign in" prompt
// names accounts.google.com instead of the Supabase domain. Supabase Auth still creates the
// PKCE flow state on that request, so the rest of the sign-in is unchanged.
// Only this project's authorize endpoint with provider=google is accepted; redirect_to is
// still checked by Supabase Auth against the project's allow list.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let authorizeUrl: URL;
  try {
    const body = await req.json();
    authorizeUrl = new URL(String(body?.authorizeUrl ?? ""));
  } catch {
    return json({ error: "Bad request" }, 400);
  }

  const expected = new URL("/auth/v1/authorize", SUPABASE_URL);
  if (
    authorizeUrl.origin !== expected.origin ||
    authorizeUrl.pathname !== expected.pathname ||
    authorizeUrl.searchParams.get("provider") !== "google"
  ) {
    return json({ error: "Bad request" }, 400);
  }

  try {
    const res = await fetch(authorizeUrl, { redirect: "manual", headers: { apikey: ANON_KEY } });
    const location = res.headers.get("location");
    await res.body?.cancel();
    if (res.status < 300 || res.status >= 400 || !location) {
      return json({ error: "Could not start Google sign-in" }, 502);
    }
    const google = new URL(location);
    // Anything else (for example an error redirect back to the app) is left to the normal flow.
    if (google.protocol !== "https:" || google.hostname !== "accounts.google.com") {
      return json({ error: "Unexpected redirect" }, 502);
    }
    return json({ url: google.toString() });
  } catch {
    return json({ error: "Could not start Google sign-in" }, 502);
  }
});
