-- ============================================================
--  WartoWracać: karta w Portfelu Google (Google Wallet), Android
--  Klient stuka „Dodaj do Portfela Google” na swojej karcie. Funkcja
--  google-wallet zakłada kartę w Google i oddaje link do zapisania.
--  Po każdej pieczątce, nagrodzie lub cofnięciu panel prosi funkcję
--  o aktualizację, więc liczba pieczątek w portfelu się zgadza.
--  Dostęp: plan Pro albo okres próbny (tak jak vouchery i polecenia).
--
--  Uruchom PO schema.sql (i po polecenia.sql): Supabase → SQL Editor →
--  wklej całość → Run. Skrypt można uruchomić ponownie (nie kasuje danych).
--  Po każdym ponownym schema.sql wklej go znowu (schema.sql odbiera uprawnienia).
-- ============================================================

-- Kiedy karta trafiła do Portfela Google (puste = nie trafiła, nie ma czego aktualizować)
alter table public.cards add column if not exists gwallet_at timestamptz;

-- Czy lokal może dawać klientom kartę w Portfelu Google
create or replace function public.gwallet_allowed(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.businesses where id = b and status <> 'paused' and (plan = 'pro' or status = 'trial'));
$$;

-- Dla karty klienta (bez logowania, po kluczu karty): czy pokazać przycisk
create or replace function public.gwallet_status(p_token text)
returns json language plpgsql stable security definer set search_path = public as $$
declare c public.cards;
begin
  select * into c from public.cards where token = p_token;
  if not found then return null; end if;
  return json_build_object('allowed', public.gwallet_allowed(c.business_id), 'saved', c.gwallet_at is not null);
end $$;

-- ---------- Tylko dla funkcji serwerowej (klucz serwisowy) ----------

create or replace function public.gwallet_business_json(b public.businesses) returns json
language sql stable as $$
  select json_build_object('id', b.id, 'slug', b.slug, 'name', b.name, 'logo_url', b.logo_url,
    'color_bg', b.color_bg, 'stamps_goal', b.stamps_goal, 'rewards', b.rewards,
    'phone', b.phone, 'address', b.address, 'website_url', b.website_url);
$$;

-- Dane karty i lokalu potrzebne do karty w portfelu: po kluczu karty albo po id
create or replace function public.srv_gwallet_card(p_token text, p_card uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare c public.cards; b public.businesses;
begin
  if p_token is not null then
    select * into c from public.cards where token = p_token;
  else
    select * into c from public.cards where id = p_card;
  end if;
  if not found then return null; end if;
  select * into b from public.businesses where id = c.business_id;
  return json_build_object(
    'card', json_build_object('id', c.id, 'code', c.code, 'name', c.name, 'stamps', c.stamps,
      'cards_completed', c.cards_completed, 'token', c.token, 'gwallet', c.gwallet_at is not null),
    'business', public.gwallet_business_json(b),
    'allowed', public.gwallet_allowed(b.id)
  );
end $$;

-- Sam lokal (odświeżenie nazwy, logo i koloru w portfelu po zmianie ustawień)
create or replace function public.srv_gwallet_business(p_business uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare b public.businesses;
begin
  select * into b from public.businesses where id = p_business;
  if not found then return null; end if;
  return json_build_object('business', public.gwallet_business_json(b), 'allowed', public.gwallet_allowed(b.id));
end $$;

create or replace function public.srv_gwallet_mark(p_card uuid)
returns void language sql security definer set search_path = public as $$
  update public.cards set gwallet_at = coalesce(gwallet_at, now()) where id = p_card;
$$;

-- ---------- Uprawnienia ----------
revoke all on function public.gwallet_allowed(uuid), public.gwallet_status(text), public.gwallet_business_json(public.businesses),
  public.srv_gwallet_card(text, uuid), public.srv_gwallet_business(uuid), public.srv_gwallet_mark(uuid) from public, anon, authenticated;
grant execute on function public.gwallet_status(text) to anon, authenticated;
grant execute on function public.gwallet_allowed(uuid), public.gwallet_business_json(public.businesses),
  public.srv_gwallet_card(text, uuid), public.srv_gwallet_business(uuid), public.srv_gwallet_mark(uuid) to service_role;
