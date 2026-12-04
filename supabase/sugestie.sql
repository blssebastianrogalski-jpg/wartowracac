-- ============================================================
--  WartoWracać: sugestie funkcji od lokali („Czego Ci brakuje?”)
--  Właściciel lub pracownik lokalu zaznacza w panelu, czego mu brakuje
--  (gotowe opcje i pole tekstowe). Zgłoszenia widzi administrator w admin.html.
--  Cel: wiedzieć, co budować dalej.
--
--  Uruchom PO schema.sql: Supabase → SQL Editor → wklej całość → Run.
--  Skrypt można uruchomić ponownie (nie kasuje danych). Po ponownym
--  uruchomieniu schema.sql wklej go jeszcze raz (przywraca uprawnienia).
-- ============================================================

create table if not exists public.suggestions (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id     uuid references auth.users(id) on delete set null,
  topics      text[] not null default '{}',
  message     text,
  status      text not null default 'new' check (status in ('new', 'read', 'done')),
  created_at  timestamptz not null default now(),
  check (message is null or char_length(message) between 1 and 1000),
  check (topics <@ array['vouchery_online', 'portfel', 'sms', 'opinie', 'rezerwacje', 'inne']::text[])
);
create index if not exists suggestions_business_idx on public.suggestions(business_id, created_at desc);
create index if not exists suggestions_user_idx on public.suggestions(user_id, created_at desc);

-- Dostęp tylko przez funkcje poniżej (brak polityk = brak bezpośredniego odczytu i zapisu)
alter table public.suggestions enable row level security;

-- Zgłoszenia tej osoby w tym lokalu (żeby widziała, co już wysłała i czy przeczytane)
create or replace function public.suggest_mine(p_business uuid)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform public.member_check(p_business);
  return coalesce((
    select json_agg(x order by x.created_at desc) from (
      select id, topics, message, status, created_at from public.suggestions
      where business_id = p_business and user_id = auth.uid()
      order by created_at desc limit 20
    ) x), '[]'::json);
end $$;

create or replace function public.suggest_submit(p_business uuid, p_topics text[], p_message text)
returns json language plpgsql security definer set search_path = public as $$
declare
  t text[] := coalesce(p_topics, '{}');
  m text := nullif(btrim(coalesce(p_message, '')), '');
begin
  perform public.member_check(p_business);
  if cardinality(t) = 0 and m is null then raise exception 'Zaznacz coś z listy albo napisz kilka słów.'; end if;
  if not (t <@ array['vouchery_online', 'portfel', 'sms', 'opinie', 'rezerwacje', 'inne']::text[]) then raise exception 'Nieznana opcja.'; end if;
  if m is not null and char_length(m) > 1000 then raise exception 'Wiadomość może mieć najwyżej 1000 znaków.'; end if;
  if (select count(*) from public.suggestions where user_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Dziękujemy! Na dziś wystarczy, kolejne zgłoszenia przyjmiemy jutro.';
  end if;
  insert into public.suggestions (business_id, user_id, topics, message)
  values (p_business, auth.uid(), (select coalesce(array_agg(distinct x), '{}') from unnest(t) x), m);
  return public.suggest_mine(p_business);
end $$;

-- ---------- Dla administratora usługi ----------

create or replace function public.admin_suggestions()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Brak dostępu.'; end if;
  return coalesce((
    select json_agg(x order by x.created_at desc) from (
      select s.id, s.topics, s.message, s.status, s.created_at,
             b.name as business_name, b.slug, b.plan,
             (select u.email from auth.users u where u.id = s.user_id) as email,
             (select m.role from public.members m where m.business_id = s.business_id and m.user_id = s.user_id) as role
      from public.suggestions s join public.businesses b on b.id = s.business_id
      order by s.created_at desc limit 500
    ) x), '[]'::json);
end $$;

create or replace function public.admin_suggestion_set(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Brak dostępu.'; end if;
  if p_status not in ('new', 'read', 'done') then raise exception 'Nieznany status.'; end if;
  update public.suggestions set status = p_status where id = p_id;
end $$;

-- ---------- Uprawnienia ----------
revoke all on function public.suggest_mine(uuid), public.suggest_submit(uuid, text[], text),
  public.admin_suggestions(), public.admin_suggestion_set(uuid, text) from public, anon;
grant execute on function public.suggest_mine(uuid), public.suggest_submit(uuid, text[], text),
  public.admin_suggestions(), public.admin_suggestion_set(uuid, text) to authenticated;
