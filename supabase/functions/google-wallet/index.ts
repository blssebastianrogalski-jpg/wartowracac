// Karta lojalnościowa w Portfelu Google (Google Wallet API, typ „loyalty”).
// Sekrety: GOOGLE_WALLET_ISSUER_ID (numer wydawcy z Google Pay & Wallet Console)
//          GOOGLE_WALLET_SA (cała zawartość pliku JSON klucza konta usługi)
//          opcjonalnie APP_URLS (adresy aplikacji po przecinku, jak przy voucherach)
//
// Body (POST):
//   { action: "save",  token }        klient, bez logowania → { url } link „Zapisz w Portfelu Google”
//   { action: "sync",  token }        klient, bez logowania → odświeża kartę w portfelu (np. pieczątki z polecenia)
//   { action: "sync",  card_id }      obsługa lokalu (zalogowana) → odświeża kartę po pieczątce lub nagrodzie
//   { action: "class", business_id }  obsługa lokalu (zalogowana) → odświeża nazwę, logo i kolor lokalu
import { cors, json, rpc, appUrl } from "../_shared/common.ts";

const API = "https://walletobjects.googleapis.com/walletobjects/v1";
const FALLBACK_LOGO = "https://wartowracac.pl/img/icon-512.png";

type SA = { client_email: string; private_key: string };
type Biz = { id: string; slug: string; name: string; logo_url: string | null; color_bg: string; stamps_goal: number; rewards: { at: number; label: string }[]; phone: string | null; address: string | null; website_url: string | null };
type Card = { id: string; code: string; name: string; stamps: number; cards_completed: number; token: string; gwallet: boolean };
type Data = { card: Card; business: Biz; allowed: boolean };

function cfg() {
  const issuer = Deno.env.get("GOOGLE_WALLET_ISSUER_ID");
  const raw = Deno.env.get("GOOGLE_WALLET_SA");
  if (!issuer || !raw) throw new Error("Portfel Google nie jest jeszcze skonfigurowany.");
  return { issuer: issuer.trim(), sa: JSON.parse(raw) as SA };
}

// ---------- podpis JWT (RS256) kluczem konta usługi ----------

const b64url = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

let keyCache: { pem: string; key: CryptoKey } | null = null;
async function signingKey(pem: string) {
  if (keyCache?.pem === pem) return keyCache.key;
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  keyCache = { pem, key };
  return key;
}
async function signJwt(sa: SA, claims: Record<string, unknown>) {
  const head = enc({ alg: "RS256", typ: "JWT" }) + "." + enc(claims);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", await signingKey(sa.private_key), new TextEncoder().encode(head));
  return head + "." + b64url(sig);
}

// ---------- dostęp do API Google ----------

let tokenCache: { email: string; token: string; exp: number } | null = null;
async function accessToken(sa: SA) {
  const now = Math.floor(Date.now() / 1000);
  if (tokenCache && tokenCache.email === sa.client_email && tokenCache.exp > now + 60) return tokenCache.token;
  const assertion = await signJwt(sa, {
    iss: sa.client_email, scope: "https://www.googleapis.com/auth/wallet_object.issuer",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json();
  if (!res.ok) throw new Error("Google: brak dostępu konta usługi (" + (data.error_description || data.error || res.status) + ").");
  tokenCache = { email: sa.client_email, token: data.access_token, exp: now + Number(data.expires_in || 3600) };
  return tokenCache.token;
}

async function g(sa: SA, method: string, path: string, body?: unknown) {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: "Bearer " + await accessToken(sa), "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  let data: { error?: { message?: string } } | null = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* zostaje null */ }
  return { status: res.status, ok: res.ok, data, error: data?.error?.message || text.slice(0, 200) };
}

// Wstaw, a jeśli już jest, zaktualizuj
async function upsert(sa: SA, kind: "loyaltyClass" | "loyaltyObject", body: { id: string }) {
  const ins = await g(sa, "POST", "/" + kind, body);
  if (ins.ok) return;
  if (ins.status !== 409) throw new Error("Google: " + ins.error);
  const upd = await g(sa, "PATCH", "/" + kind + "/" + encodeURIComponent(body.id), body);
  if (!upd.ok) throw new Error("Google: " + upd.error);
}

// Tylko aktualizacja (karta mogła nie trafić do portfela: wtedy nic się nie dzieje)
async function patchIfExists(sa: SA, kind: "loyaltyClass" | "loyaltyObject", body: { id: string }) {
  const upd = await g(sa, "PATCH", "/" + kind + "/" + encodeURIComponent(body.id), body);
  if (!upd.ok && upd.status !== 404) throw new Error("Google: " + upd.error);
  return upd.ok;
}

// ---------- wygląd karty ----------

const pl = (value: string) => ({ defaultValue: { language: "pl", value } });
const classId = (issuer: string, b: Biz) => `${issuer}.ww-${b.id}`;
const objectId = (issuer: string, c: Card) => `${issuer}.ww-${c.id}`;

function classBody(issuer: string, b: Biz) {
  // Google przyjmuje logo z publicznego adresu https (PNG lub JPG), bez SVG
  const logo = b.logo_url && /^https:\/\//.test(b.logo_url) && !/\.svg(\?|$)/i.test(b.logo_url) ? b.logo_url : FALLBACK_LOGO;
  return {
    id: classId(issuer, b),
    issuerName: b.name.slice(0, 60),
    programName: "Karta stałego klienta",
    programLogo: { sourceUri: { uri: logo }, contentDescription: pl("Logo " + b.name) },
    hexBackgroundColor: b.color_bg,
    countryCode: "PL",
    reviewStatus: "UNDER_REVIEW",
  };
}

function nextReward(b: Biz, stamps: number) {
  const list = (b.rewards || []).map((r) => ({ at: Number(r.at), label: String(r.label) })).sort((x, y) => x.at - y.at);
  const ready = list.filter((r) => r.at <= stamps);
  const next = list.find((r) => r.at > stamps);
  if (ready.length && (!next || stamps >= b.stamps_goal)) return "Nagroda czeka: " + ready[ready.length - 1].label + ". Pokaż kod przy kasie.";
  if (next) {
    const left = next.at - stamps;
    return `${next.label}: jeszcze ${left} ${left === 1 ? "pieczątka" : left % 10 >= 2 && left % 10 <= 4 && (left % 100 < 12 || left % 100 > 14) ? "pieczątki" : "pieczątek"}`;
  }
  return "Zbieraj pieczątki przy każdej wizycie.";
}

function objectBody(issuer: string, d: Data, app: string) {
  const { card: c, business: b } = d;
  const links = [{ id: "card", uri: `${app}?t=${encodeURIComponent(c.token)}`, description: "Otwórz kartę w telefonie" }];
  if (b.website_url && /^https?:\/\//.test(b.website_url)) links.push({ id: "www", uri: b.website_url, description: "Strona lokalu" });
  if (b.phone) links.push({ id: "tel", uri: "tel:" + b.phone.replace(/\s/g, ""), description: "Zadzwoń" });
  const texts = [{ id: "next", header: "Następna nagroda", body: nextReward(b, c.stamps) }];
  if (c.cards_completed) texts.push({ id: "done", header: "Pełne karty", body: String(c.cards_completed) });
  if (b.address) texts.push({ id: "addr", header: "Adres", body: b.address });
  return {
    id: objectId(issuer, c),
    classId: classId(issuer, b),
    state: "ACTIVE",
    accountId: c.code,
    accountName: c.name,
    loyaltyPoints: { label: "Pieczątki", balance: { string: `${c.stamps} / ${b.stamps_goal}` } },
    barcode: { type: "QR_CODE", value: c.code, alternateText: c.code },
    textModulesData: texts,
    linksModuleData: { uris: links },
  };
}

// ---------- obsługa zapytań ----------

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const b = await req.json();
    const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { issuer, sa } = cfg();
    const app = appUrl(req);

    if (b.action === "class") {
      if (!b.business_id || !(await rpc("is_member", { b: b.business_id }, jwt))) return json({ error: "Zaloguj się." }, 401);
      const d = await rpc("srv_gwallet_business", { p_business: String(b.business_id) }) as { business: Biz; allowed: boolean } | null;
      if (!d) return json({ error: "Nie ma takiego lokalu." }, 404);
      // gdy lokal nie ma jeszcze kart w portfelu, klasy w Google nie ma i nic się nie dzieje
      await patchIfExists(sa, "loyaltyClass", classBody(issuer, d.business));
      return json({ ok: true });
    }

    let d: Data | null;
    if (b.card_id) {
      // obsługa lokalu: get_card sprawdza w bazie, czy osoba należy do lokalu tej karty
      await rpc("get_card", { p_card: String(b.card_id) }, jwt);
      d = await rpc("srv_gwallet_card", { p_token: null, p_card: String(b.card_id) }) as Data | null;
    } else {
      d = await rpc("srv_gwallet_card", { p_token: String(b.token || ""), p_card: null }) as Data | null;
    }
    if (!d) return json({ error: "Nie ma takiej karty." }, 404);

    if (b.action === "save") {
      if (!d.allowed) return json({ error: "Ten lokal nie ma jeszcze karty w Portfelu Google." }, 403);
      await upsert(sa, "loyaltyClass", classBody(issuer, d.business));
      await upsert(sa, "loyaltyObject", objectBody(issuer, d, app));
      await rpc("srv_gwallet_mark", { p_card: d.card.id });
      const origins = (Deno.env.get("APP_URLS") || "https://wartowracac.pl/").split(",").map((s) => new URL(s.trim()).origin);
      const token = await signJwt(sa, {
        iss: sa.client_email, aud: "google", typ: "savetowallet", iat: Math.floor(Date.now() / 1000), origins,
        payload: { loyaltyObjects: [{ id: objectId(issuer, d.card) }] },
      });
      return json({ url: "https://pay.google.com/gp/v/save/" + token });
    }

    if (b.action === "sync") {
      if (!d.card.gwallet) return json({ ok: true, skipped: true });
      await patchIfExists(sa, "loyaltyObject", objectBody(issuer, d, app));
      return json({ ok: true });
    }

    return json({ error: "Nieznane polecenie." }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
