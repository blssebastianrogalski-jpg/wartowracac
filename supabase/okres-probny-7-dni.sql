-- ============================================================
--  WartoWracać: okres próbny 7 dni zamiast 30
--  Uruchom raz w Supabase (SQL Editor). Zmienia tylko lokale
--  zakładane od teraz. Lokale już istniejące zachowują swoją
--  datę "trial_until" (można ją zmienić ręcznie w admin.html).
-- ============================================================
alter table public.businesses
  alter column trial_until set default ((now() at time zone 'Europe/Warsaw')::date + 7);
