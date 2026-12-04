// Zakup vouchera online. Bez logowania. Cena zawsze z bazy (oferty lokalu), nie z przeglądarki.
// Płatność to „direct charge” na koncie Stripe lokalu: sprzedawcą jest lokal.
// Sekrety: STRIPE_SECRET_KEY, opcjonalnie APP_URLS i APP_FEE_PERCENT (prowizja platformy, domyślnie 0).
//
// Body (POST): { slug, offer, buyer, buyer_email, buyer_phone?, recipient?, message? } → { url }
import { cors, json, rpc, stripe, appUrl } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const b = await req.json();
    const o = await rpc("srv_create_voucher_order", {
      p_slug: String(b.slug || ""),
      p_offer: Number.isInteger(b.offer) ? b.offer : -1,
      p: {
        buyer: b.buyer, buyer_email: b.buyer_email, buyer_phone: b.buyer_phone,
        recipient: b.recipient, message: b.message,
      },
    }) as { order_id: string; token: string; price: number; kind: string; title: string | null; value: number; stripe_account: string; business_name: string; buyer_email: string; slug: string };

    const cents = Math.round(Number(o.price) * 100);
    const name = o.kind === "amount"
      ? `Voucher ${Number(o.value).toLocaleString("pl-PL")} zł · ${o.business_name}`
      : `Voucher: ${o.title} · ${o.business_name}`;
    const app = appUrl(req);
    const params: Record<string, string> = {
      mode: "payment",
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "pln",
      "line_items[0][price_data][unit_amount]": String(cents),
      "line_items[0][price_data][product_data][name]": name.slice(0, 250),
      customer_email: o.buyer_email,
      locale: "pl",
      client_reference_id: o.order_id,
      "metadata[order_id]": o.order_id,
      "payment_intent_data[metadata][order_id]": o.order_id,
      success_url: `${app}?zamowienie=${o.token}`,
      cancel_url: `${app}?kup=${encodeURIComponent(o.slug)}`,
    };
    const pct = Number(Deno.env.get("APP_FEE_PERCENT") || "0");
    const fee = Math.round(cents * pct / 100);
    if (fee > 0 && fee < cents) params["payment_intent_data[application_fee_amount]"] = String(fee);

    const session = await stripe("POST", "checkout/sessions", params, o.stripe_account, `order-${o.order_id}`);
    await rpc("srv_set_order_session", { p_order: o.order_id, p_session: session.id });
    return json({ url: session.url });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
