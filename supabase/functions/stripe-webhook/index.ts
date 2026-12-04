// Powiadomienia ze Stripe (punkt końcowy typu Connect, zdarzenia z kont lokali).
// Wydaje voucher po potwierdzonej płatności, anuluje go po pełnym zwrocie i pilnuje stanu konta lokalu.
// Sekrety: STRIPE_WEBHOOK_SECRET (whsec_…), STRIPE_SECRET_KEY nie jest tu potrzebny.
// Wdrożenie bez weryfikacji JWT: supabase functions deploy stripe-webhook --no-verify-jwt
import { rpc } from "../_shared/common.ts";

const enc = new TextEncoder();

async function verify(payload: string, header: string, secret: string) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]).filter((p) => p[0] === "t"));
  const t = parts.t;
  const sigs = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!t || !sigs.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false; // ochrona przed powtórką
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${payload}`)));
  const hex = Array.from(mac).map((x) => x.toString(16).padStart(2, "0")).join("");
  return sigs.some((s) => s.length === hex.length && [...s].reduce((d, c, i) => d | (c.charCodeAt(0) ^ hex.charCodeAt(i)), 0) === 0);
}

Deno.serve(async (req) => {
  const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!secret) return new Response("Brak STRIPE_WEBHOOK_SECRET", { status: 500 });
  const payload = await req.text();
  if (!(await verify(payload, req.headers.get("stripe-signature") || "", secret))) return new Response("Zły podpis", { status: 400 });
  const ev = JSON.parse(payload);
  const obj = ev.data?.object || {};
  try {
    switch (ev.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        // BLIK i karta są zwykle opłacone od razu; przelewy (np. Przelewy24) mogą dojść później
        if (obj.payment_status === "paid") {
          await rpc("srv_fulfill_voucher_order", { p_session: obj.id, p_account: ev.account, p_payment_intent: obj.payment_intent, p_amount_cents: obj.amount_total, p_order: obj.metadata?.order_id || null });
        }
        break;
      case "checkout.session.async_payment_failed":
      case "checkout.session.expired":
        await rpc("srv_fail_voucher_order", { p_session: obj.id });
        break;
      case "charge.refunded":
        if (obj.refunded && obj.payment_intent) await rpc("srv_refund_voucher_order", { p_payment_intent: obj.payment_intent, p_account: ev.account });
        break;
      case "account.updated":
        await rpc("srv_set_stripe_ready", { p_account: obj.id, p_ready: !!obj.charges_enabled });
        break;
    }
  } catch (e) {
    console.error(ev.type, ev.id, (e as Error).message);
    return new Response((e as Error).message, { status: 500 }); // Stripe ponowi wysyłkę
  }
  return new Response("ok");
});
