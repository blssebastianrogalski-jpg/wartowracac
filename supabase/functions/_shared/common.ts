// Wspólne narzędzia funkcji: CORS, wywołania bazy (service role) i API Stripe bez dodatkowych bibliotek.
export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });

const base = Deno.env.get("SUPABASE_URL")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const anon = Deno.env.get("SUPABASE_ANON_KEY")!;

// Funkcja w bazie: z kluczem serwisowym albo z tokenem zalogowanej osoby (wtedy działają jej uprawnienia)
export async function rpc(name: string, args: Record<string, unknown>, userJwt?: string) {
  const res = await fetch(`${base}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: userJwt ? anon : service,
      Authorization: `Bearer ${userJwt || service}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw new Error((data as { message?: string })?.message || `Błąd bazy ${res.status}`);
  return data;
}

// Wywołanie API Stripe. account = konto lokalu (nagłówek Stripe-Account, płatność bezpośrednio u lokalu).
export async function stripe(method: string, path: string, params?: Record<string, string>, account?: string, idem?: string) {
  const key = Deno.env.get("STRIPE_SECRET_KEY");
  if (!key) throw new Error("Brak sekretu STRIPE_SECRET_KEY w Supabase.");
  const headers: Record<string, string> = { Authorization: `Bearer ${key}` };
  if (account) headers["Stripe-Account"] = account;
  if (idem) headers["Idempotency-Key"] = idem;
  let url = `${Deno.env.get("STRIPE_API_BASE") || "https://api.stripe.com"}/v1/${path}`;
  let body: string | undefined;
  if (params) {
    const q = new URLSearchParams(params).toString();
    if (method === "GET") url += "?" + q; else { body = q; headers["Content-Type"] = "application/x-www-form-urlencoded"; }
  }
  const res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(20000) });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || `Stripe ${res.status}`);
  return data;
}

// Adres aplikacji (karta i panel). Domyślnie z nagłówka Origin, jeśli jest na liście dozwolonych.
export function appUrl(req: Request) {
  const allowed = (Deno.env.get("APP_URLS") || "https://app.wartowracac.pl/").split(",").map((s) => s.trim().replace(/\/?$/, "/"));
  const origin = req.headers.get("origin");
  const hit = origin && allowed.find((u) => u.startsWith(origin + "/"));
  return hit || allowed[0];
}
