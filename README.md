# WartoWracać

Elektroniczne karty lojalnościowe dla firm: salony beauty, fryzjerzy, paznokcie, barberzy, bistro i restauracje.

- `index.html` – karta klienta (`?l=adres-lokalu`)
- `index.html?v=…`: voucher podarunkowy u obdarowanego
- `panel.html`: panel lokalu (pieczątki, klienci, nagrody, vouchery, ustawienia, zespół)
- `admin.html` – administracja usługi
- `supabase/schema.sql` – baza danych (Supabase)
- `supabase/polecenia.sql` – program poleceń (plan Pro), uruchamiany po `schema.sql`
- `supabase/google-wallet.sql` i `supabase/functions/google-wallet`: karta w Portfelu Google (Android)
- `supabase/okres-probny-7-dni.sql`: jednorazowa zmiana okresu próbnego z 30 na 7 dni w istniejącej bazie

Szczegóły uruchomienia: `INSTRUKCJA.md`.
