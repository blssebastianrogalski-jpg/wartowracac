// Podłączenie konta Stripe lokalu (Stripe Connect, konto typu Standard: lokal jest sprzedawcą,
// sam płaci prowizje Stripe i odpowiada za zwroty). Wymaga zalogowanego właściciela lokalu.
// Sekrety: STRIPE_SECRET_KEY, opcjonalnie APP_URLS (adresy aplikacji, po przecinku).
//
// Body (POST): { action: "onboard" | "status", business_id }
//   onboard → { url } link do formularza Stripe (zakłada konto przy pierwszym razie)
//   status  → aktualne ustawienia sklepu po sprawdzeniu konta w Stripe
import { cors, json, rpc, stripe, appUrl } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { action, business_id } = await req.json();
    if (!jwt || !business_id) return json({ error: "Zaloguj się." }, 401);
    // owner_check w bazie, z uprawnieniami zalogowanej osoby
    await rpc("voucher_shop_settings", { p_business: business_id }, jwt);

    let account = (await rpc("srv_stripe_account", { p_business: business_id })) as string | null;

    if (action === "onboard") {
      if (!account) {
        const acc = await stripe("POST", "accounts", {
          type: "standard",
          country: "PL",
          "metadata[business_id]": business_id,
        }, undefined, `acct-${business_id}`);
        account = acc.id as string;
        await rpc("srv_set_stripe_account", { p_business: business_id, p_account: account, p_ready: false });
      }
      const app = appUrl(req);
      const link = await stripe("POST", "account_links", {
        account: account!,
        type: "account_onboarding",
        refresh_url: `${app}panel.html?stripe=odswiez`,
        return_url: `${app}panel.html?stripe=powrot`,
      });
      return json({ url: link.url });
    }

    if (action === "status") {
      if (account) {
        const acc = await stripe("GET", `accounts/${account}`);
        await rpc("srv_set_stripe_account", { p_business: business_id, p_account: account, p_ready: !!acc.charges_enabled });
      }
      return json(await rpc("voucher_shop_settings", { p_business: business_id }, jwt));
    }
    return json({ error: "Nieznana akcja." }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
