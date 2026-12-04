-- ============================================================
--  WartoWracać: program poleceń (plan Pro i okres próbny)
--  Klient udostępnia link do karty lokalu ze swoim kodem (…?l=lokal&p=KOD).
--  Znajomy zakłada kartę z linku (telefon obowiązkowy, nowy w tym lokalu).
--  Nagroda należy się dopiero po PIERWSZEJ PIECZĄTCE znajomego od obsługi:
--  polecający i znajomy dostają pieczątki bonusowe (ile, ustala lokal).
--  Gdy karta jest pełna, bonus czeka i dopisuje się po wydaniu nagrody.
--
--  Uruchom PO schema.sql: Supabase → SQL Editor → wklej całość → Run.
--  Skrypt można uruchomić ponownie (nie kasuje danych).
-- ============================================================

-- ---------- Ustawienia lokalu ----------
alter table public.businesses add column if not exists ref_enabled boolean not null default false;
alter table public.businesses add column if not exists ref_reward_stamps smallint not null default 1;  -- dla polecającego
alter table public.businesses add column if not exists ref_friend_stamps smallint not null default 1;  -- dla znajomego
alter table public.businesses add column if not exists ref_friend_gift text;                          -- np. "−10% na pierwszą wizytę"
do $$ begin
  alter table public.businesses add constraint businesses_ref_stamps_check
    check (ref_reward_stamps between 0 and 3 and ref_friend_stamps between 0 and 3
           and (ref_friend_gift is null or char_length(ref_friend_gift) between 1 and 60));
exception when duplicate_object then null; end $$;

-- ---------- Polecenie zapisane na karcie znajomego ----------
alter table public.cards add column if not exists referred_by uuid references public.cards(id) on delete set null;
alter table public.cards add column if not exists ref_gift_open boolean not null default false;   -- prezent czeka na pierwszą wizytę
alter table public.cards add column if not exists ref_done_at timestamptz;                        -- pierwsza wizyta znajomego
alter table public.cards add column if not exists ref_rewarded boolean not null default false;    -- czy wtedy przyznano pieczątki
alter table public.cards add column if not exists bonus_pending smallint not null default 0;      -- pieczątki bonusowe czekające na miejsce na karcie
create index if not exists cards_referred_by_idx on public.cards(referred_by);

-- nowy rodzaj wpisu w historii: pieczątki za polecenie
do $$
declare r record;
begin
  for r in select conname from pg_constraint
           where conrelid = 'public.visits'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%kind%'
  loop
    execute format('alter table public.visits drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.visits add constraint visits_kind_check
  check (kind in ('stamp', 'reward', 'new_card', 'birthday', 'undo', 'referral'));

-- ---------- Pomocnicze ----------

-- Czy program działa: włączony, plan Pro albo trwający okres próbny, konto nie wstrzymane
create or replace function public.ref_active(b public.businesses) returns boolean
language sql stable as $$
  select b.ref_enabled and b.status <> 'paused'
     and (b.plan = 'pro' or (b.status = 'trial' and b.trial_until >= public.today_pl()));
$$;

-- Ile nagrodzonych poleceń może mieć jedna karta w ciągu 30 dni
create or replace function public.ref_month_limit() returns int language sql immutable as $$ select 5 $$;

create or replace function public.phone9(p text) returns text language sql immutable as $$
  select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 9)
$$;

-- Dopisuje czekające pieczątki bonusowe, ile zmieści się na karcie.
-- Wpis w historii ma clock_timestamp(), więc jest nowszy niż pieczątka, która go wywołała
-- (dzięki temu nie da się cofnąć pieczątki, za którą już przyznano nagrodę za polecenie).
create or replace function public.ref_apply_bonus(p_card uuid, p_label text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c public.cards; goal smallint; n int;
begin
  select * into c from public.cards where id = p_card for update;
  if not found or c.bonus_pending <= 0 then return; end if;
  select stamps_goal into goal from public.businesses where id = c.business_id;
  n := least(c.bonus_pending, goal - c.stamps);
  if n <= 0 then return; end if;
  update public.cards set stamps = stamps + n, bonus_pending = bonus_pending - n where id = c.id;
  insert into public.visits (business_id, card_id, kind, stamps, label, created_at)
  values (c.business_id, c.id, 'referral', n, coalesce(p_label, 'Polecenie'), clock_timestamp());
end $$;

-- Pierwsza wizyta znajomego: zamyka polecenie i (jeśli wolno) przyznaje pieczątki obu stronom
create or replace function public.ref_complete(p_card uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare c public.cards; r public.cards; b public.businesses; ok boolean;
begin
  select * into c from public.cards where id = p_card for update;
  if not found or c.referred_by is null or c.ref_done_at is not null then return false; end if;
  select * into b from public.businesses where id = c.business_id;
  select * into r from public.cards where id = c.referred_by for update;
  ok := r.id is not null and public.ref_active(b)
        and (select count(*) from public.cards f
             where f.referred_by = r.id and f.ref_rewarded and f.ref_done_at > now() - interval '30 days') < public.ref_month_limit();
  update public.cards set ref_done_at = now(), ref_rewarded = ok, ref_gift_open = false,
         bonus_pending = bonus_pending + case when ok then b.ref_friend_stamps else 0 end
   where id = c.id;
  if ok then
    update public.cards set bonus_pending = bonus_pending + b.ref_reward_stamps where id = r.id;
    perform public.ref_apply_bonus(r.id, 'Polecenie: ' || split_part(c.name, ' ', 1));
    perform public.ref_apply_bonus(c.id, 'Z polecenia: ' || split_part(r.name, ' ', 1));
  end if;
  return ok;
end $$;

-- Po każdej pieczątce: pierwsza wizyta znajomego zamyka polecenie, a czekający bonus dopisuje się,
-- gdy jest miejsce. Po wydaniu ostatniej nagrody (nowa karta) też dopisujemy czekający bonus.
create or replace function public.visits_ref() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'stamp' then
    perform public.ref_complete(new.card_id);
    perform public.ref_apply_bonus(new.card_id);
  elsif new.kind = 'new_card' then
    perform public.ref_apply_bonus(new.card_id);
  end if;
  return new;
end $$;
drop trigger if exists visits_ref on public.visits;
create trigger visits_ref after insert on public.visits
  for each row execute function public.visits_ref();

-- ---------- Dla klientów (bez logowania) ----------

-- Link polecający otwarty przez znajomego: imię polecającego i co dostanie nowa osoba
create or replace function public.ref_info(p_slug text, p_code text) returns json
language plpgsql stable security definer set search_path = public as $$
declare b public.businesses; r public.cards;
begin
  select * into b from public.businesses where slug = lower(trim(coalesce(p_slug, '')));
  if not found or not public.ref_active(b) then return null; end if;
  select * into r from public.cards where business_id = b.id and code = upper(trim(coalesce(p_code, '')));
  if not found then return null; end if;
  return json_build_object('name', split_part(r.name, ' ', 1), 'friend_stamps', b.ref_friend_stamps, 'gift', b.ref_friend_gift);
end $$;

-- Zakładanie karty z linku polecającego. Gdy kod jest zły albo program nie działa,
-- karta zakłada się normalnie (bez polecenia).
create or replace function public.register_card_ref(p_slug text, p_name text, p_phone text, p_day int, p_month int, p_ref text)
returns json language plpgsql security definer set search_path = public as $$
declare b public.businesses; r public.cards; c public.cards; p9 text := public.phone9(p_phone);
begin
  select * into b from public.businesses where slug = lower(trim(coalesce(p_slug, '')));
  if not found or b.status = 'paused' then raise exception 'Ten lokal nie przyjmuje teraz nowych kart.'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Podaj imię.'; end if;
  if public.ref_active(b) and nullif(trim(coalesce(p_ref, '')), '') is not null then
    select * into r from public.cards where business_id = b.id and code = upper(trim(p_ref));
  end if;
  if r.id is not null then
    if length(p9) < 9 then raise exception 'Podaj numer telefonu, aby skorzystać z polecenia.'; end if;
    if exists (select 1 from public.cards where business_id = b.id and public.phone9(phone) = p9) then
      raise exception 'Ten numer ma już kartę w tym lokalu. Polecenie jest dla nowych klientów.';
    end if;
  end if;
  insert into public.cards (business_id, code, name, phone, bday_day, bday_month, source, referred_by, ref_gift_open)
  values (b.id, public.new_code(), trim(p_name), nullif(trim(coalesce(p_phone, '')), ''), p_day, p_month, 'app',
          r.id, r.id is not null and b.ref_friend_gift is not null)
  returning * into c;
  return json_build_object('card', public.card_json(c, true), 'business', public.business_json(b));
end $$;

-- Dane o poleceniach na karcie klienta
create or replace function public.ref_my(p_token text) returns json
language plpgsql stable security definer set search_path = public as $$
declare c public.cards; b public.businesses;
begin
  select * into c from public.cards where token = p_token;
  if not found then return null; end if;
  select * into b from public.businesses where id = c.business_id;
  return json_build_object(
    'active', public.ref_active(b),
    'reward_stamps', b.ref_reward_stamps, 'friend_stamps', b.ref_friend_stamps, 'gift', b.ref_friend_gift,
    'referred_by_name', (select split_part(r.name, ' ', 1) from public.cards r where r.id = c.referred_by),
    'gift_open', c.ref_gift_open and public.ref_active(b),
    'bonus_pending', c.bonus_pending,
    'invited', (select count(*) from public.cards f where f.referred_by = c.id),
    'rewarded', (select count(*) from public.cards f where f.referred_by = c.id and f.ref_rewarded)
  );
end $$;

-- ---------- Dla lokali (wymagają logowania) ----------

create or replace function public.ref_settings(p_business uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare b public.businesses;
begin
  perform public.member_check(p_business);
  select * into b from public.businesses where id = p_business;
  return json_build_object('enabled', b.ref_enabled, 'active', public.ref_active(b),
    'allowed', b.plan = 'pro' or (b.status = 'trial' and b.trial_until >= public.today_pl()),
    'reward_stamps', b.ref_reward_stamps, 'friend_stamps', b.ref_friend_stamps, 'gift', b.ref_friend_gift,
    'month_limit', public.ref_month_limit());
end $$;

create or replace function public.ref_update_settings(p_business uuid, p_enabled boolean, p_reward int, p_friend int, p_gift text)
returns json language plpgsql security definer set search_path = public as $$
declare b public.businesses;
begin
  perform public.owner_check(p_business);
  select * into b from public.businesses where id = p_business;
  if p_enabled and not (b.plan = 'pro' or (b.status = 'trial' and b.trial_until >= public.today_pl())) then
    raise exception 'Program poleceń jest w planie Pro.';
  end if;
  if coalesce(p_reward, 0) not between 0 and 3 or coalesce(p_friend, 0) not between 0 and 3 then
    raise exception 'Pieczątki za polecenie: od 0 do 3.';
  end if;
  if p_enabled and coalesce(p_reward, 0) = 0 and coalesce(p_friend, 0) = 0 and nullif(trim(coalesce(p_gift, '')), '') is null then
    raise exception 'Ustaw nagrodę: pieczątki dla polecającego, dla nowej osoby albo prezent.';
  end if;
  if char_length(trim(coalesce(p_gift, ''))) > 60 then raise exception 'Prezent: najwyżej 60 znaków.'; end if;
  update public.businesses set ref_enabled = coalesce(p_enabled, false),
    ref_reward_stamps = coalesce(p_reward, 0), ref_friend_stamps = coalesce(p_friend, 0),
    ref_friend_gift = nullif(trim(coalesce(p_gift, '')), '')
  where id = p_business;
  return public.ref_settings(p_business);
end $$;

-- Polecenia na karcie w panelu
create or replace function public.ref_card(p_card uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare c public.cards; b public.businesses;
begin
  select * into c from public.cards where id = p_card;
  if not found then return null; end if;
  perform public.member_check(c.business_id);
  select * into b from public.businesses where id = c.business_id;
  return json_build_object(
    'active', public.ref_active(b), 'gift', b.ref_friend_gift, 'reward_stamps', b.ref_reward_stamps,
    'referred_by_id', c.referred_by,
    'referred_by_name', (select r.name from public.cards r where r.id = c.referred_by),
    'gift_open', c.ref_gift_open and public.ref_active(b),
    'done_at', c.ref_done_at, 'rewarded', c.ref_rewarded, 'bonus_pending', c.bonus_pending,
    'has_stamps', exists (select 1 from public.visits v where v.card_id = c.id and v.kind = 'stamp'),
    'invited', (select count(*) from public.cards f where f.referred_by = c.id),
    'invited_rewarded', (select count(*) from public.cards f where f.referred_by = c.id and f.ref_rewarded)
  );
end $$;

-- Ręczne przypisanie polecenia (karta założona przy ladzie). Tylko przed pierwszą pieczątką
-- albo zaraz po niej: wtedy nagroda przyznaje się od razu.
create or replace function public.ref_attach(p_card uuid, p_ref uuid) returns json
language plpgsql security definer set search_path = public as $$
declare c public.cards; r public.cards; b public.businesses; n int;
begin
  select * into c from public.cards where id = p_card for update;
  if not found then raise exception 'Nie ma takiej karty.'; end if;
  perform public.stamp_check(c.business_id);
  select * into b from public.businesses where id = c.business_id;
  if not public.ref_active(b) then raise exception 'Program poleceń jest wyłączony. Włącz go w Ustawieniach.'; end if;
  select * into r from public.cards where id = p_ref and business_id = c.business_id;
  if not found or r.id = c.id then raise exception 'Wybierz inną osobę jako polecającą.'; end if;
  if c.referred_by is not null then raise exception 'Ta karta ma już zapisane polecenie.'; end if;
  if r.referred_by = c.id then raise exception 'Ta osoba przyszła z polecenia tego klienta. Polecenie nie działa w obie strony.'; end if;
  if c.cards_completed > 0 then raise exception 'To stały klient. Polecenie jest dla nowych osób.'; end if;
  select count(*) into n from public.visits where card_id = c.id and kind = 'stamp';
  if n > 1 then raise exception 'Ten klient ma już kilka wizyt. Polecenie liczy się tylko przed pierwszą wizytą albo zaraz po niej.'; end if;
  update public.cards set referred_by = r.id, ref_gift_open = (n = 0 and b.ref_friend_gift is not null) where id = c.id;
  if n = 1 then perform public.ref_complete(c.id); end if;
  return public.ref_card(c.id);
end $$;

-- Lista poleceń lokalu (najnowsze na górze)
create or replace function public.ref_list(p_business uuid) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.member_check(p_business);
  return json_build_object(
    'total', (select count(*) from public.cards where business_id = p_business and referred_by is not null),
    'came', (select count(*) from public.cards where business_id = p_business and ref_done_at is not null),
    'rows', coalesce((
      select json_agg(x order by x.created_at desc) from (
        select f.id, f.name, f.created_at, f.ref_done_at, f.ref_rewarded, f.ref_gift_open,
               r.id as referrer_id, r.name as referrer_name
        from public.cards f join public.cards r on r.id = f.referred_by
        where f.business_id = p_business
        order by f.created_at desc limit 200
      ) x), '[]'::json));
end $$;

-- ---------- Uprawnienia ----------
revoke all on function public.ref_apply_bonus(uuid, text), public.ref_complete(uuid), public.visits_ref(),
  public.ref_active(public.businesses), public.ref_month_limit(), public.phone9(text) from public, anon, authenticated;
revoke all on function public.ref_info(text, text), public.register_card_ref(text, text, text, int, int, text), public.ref_my(text),
  public.ref_settings(uuid), public.ref_update_settings(uuid, boolean, int, int, text), public.ref_card(uuid),
  public.ref_attach(uuid, uuid), public.ref_list(uuid) from public;
grant execute on function public.ref_info(text, text), public.register_card_ref(text, text, text, int, int, text), public.ref_my(text) to anon, authenticated;
grant execute on function public.ref_settings(uuid), public.ref_update_settings(uuid, boolean, int, int, text),
  public.ref_card(uuid), public.ref_attach(uuid, uuid), public.ref_list(uuid) to authenticated;
