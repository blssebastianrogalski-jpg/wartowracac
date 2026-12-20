# WartoWracać – pierwsza wersja

Osobna aplikacja dla wielu lokali. Nie ma nic wspólnego z bazą studia „Twoje Ciało Twój Dobrostan”.

## Co jest w środku
- `index.html` – karta klienta (adres lokalu: `?l=nazwa-lokalu`).
- `panel.html` – panel lokalu: konto, klienci, skanowanie QR, pieczątki, nagrody, ustawienia karty, zespół, plakat.
- `admin.html` – mój panel: wszystkie lokale, pakiet, status, okres próbny.
- `supabase/schema.sql` – baza danych (wkleja się raz w nowym projekcie Supabase).
- `supabase/polecenia.sql` – program poleceń (plan Pro). Wklej PO `schema.sql`, a także po każdym ponownym uruchomieniu `schema.sql`, bo ono odbiera uprawnienia do funkcji.
- `supabase/google-wallet.sql`: karta w Portfelu Google (plan Pro). Wklej po `schema.sql` i `polecenia.sql`, też po każdym ponownym `schema.sql`. Konfiguracja: sekcja „Portfel Google” niżej.
- `supabase/okres-probny-7-dni.sql`: jednorazowo w istniejącej bazie: okres próbny nowych lokali 7 dni zamiast 30. W nowej bazie niepotrzebny, bo ma to już `schema.sql`.
- `regulamin.html`, `prywatnosc.html` – regulamin i polityka prywatności (wersja z 4.12.2026, obejmuje polecenia i vouchery w lokalu; sprzedaży online nie opisują, przed jej włączeniem trzeba je uzupełnić). Przed startem warto je dać do sprawdzenia prawnikowi.

## Uruchomienie (krok po kroku przeprowadzi Claude)
1. Nowy projekt Supabase (region Europa), SQL Editor → wklej `supabase/schema.sql` → Run, potem tak samo `supabase/polecenia.sql` i `supabase/sugestie.sql`.
2. Adres i klucz projektu wpisać do `config.js`.
3. Wgrać pliki do repozytorium `wartowracac` i włączyć GitHub Pages.
4. Podpiąć domenę wartowracac.pl (plik `CNAME`; u rejestratora rekordy A i AAAA dla samej domeny na adresy GitHub Pages, `www` jako CNAME na `blssebastianrogalski-jpg.github.io`; rekordów MX od poczty nie ruszać). W Supabase: Authentication → URL Configuration → Site URL `https://wartowracac.pl`.
5. Założyć swoje konto w panelu i nadać sobie administratora (polecenie na końcu `schema.sql`).

## Sugestie funkcji
Panel lokalu → Więcej → „Czego Ci brakuje?”: właściciel lub pracownik zaznacza gotowe opcje (vouchery online, Portfel Google/Apple, SMS, opinie Google, coś innego) i może dopisać własne słowa. Zgłoszenia widać w `admin.html` pod listą lokali, razem z rankingiem: ile lokali chce danej funkcji. Status (nowe, przeczytane, zrobione) widzi też lokal przy swoim zgłoszeniu. Baza: `supabase/sugestie.sql` (wklej po `schema.sql`, tak jak polecenia). Listę opcji zmienia się w dwóch miejscach: `SUGGEST_TOPICS` w `js/core.js` i warunek w `sugestie.sql`.

## Portfel Google (Android)
Klient na swojej karcie (Android) widzi przycisk „Dodaj do Portfela Google”. Karta w portfelu ma kod QR do skanowania przy kasie, liczbę pieczątek, następną nagrodę i link do karty w przeglądarce. Po każdej pieczątce, nagrodzie, cofnięciu lub zmianie danych klienta panel odświeża kartę w portfelu; zmiana nazwy, logo lub koloru lokalu odświeża wygląd wszystkich kart lokalu. Pieczątki z polecenia dopiszą się, gdy klient otworzy kartę w przeglądarce. Dostęp: plan Pro i okres próbny (jak vouchery). iPhone nie widzi przycisku.

Uruchomienie (raz):
1. Google Pay & Wallet Console (pay.google.com/business/console): załóż profil firmy, wejdź w „Google Wallet API” i załóż konto wydawcy. Zapisz numer wydawcy (Issuer ID). Konto Google Play nie jest do tego potrzebne.
2. Google Cloud Console (console.cloud.google.com): nowy projekt, włącz „Google Wallet API”, potem IAM → Konta usługi → utwórz konto usługi (bez ról) → Klucze → Dodaj klucz → JSON. Pobrany plik trzymaj w tajemnicy.
3. Wróć do Wallet Console → Użytkownicy → zaproś adres e-mail konta usługi (…@….iam.gserviceaccount.com) z dostępem „Deweloper”.
4. Supabase → Project Settings → Edge Functions → Secrets: `GOOGLE_WALLET_ISSUER_ID` (numer z kroku 1) i `GOOGLE_WALLET_SA` (cała zawartość pliku JSON z kroku 2). `APP_URLS` jak przy voucherach, domyślnie `https://wartowracac.pl/`.
5. SQL Editor: wklej `supabase/google-wallet.sql` → Run (po `schema.sql` i `polecenia.sql`).
6. Wdrożenie funkcji: `supabase functions deploy google-wallet --no-verify-jwt`.
7. W `config.js` ustaw `GOOGLE_WALLET: true`.
8. Tryb demo: dopóki Google nie zatwierdzi konta, karty da się zapisać tylko na kontach Google dodanych jako testowe (w Wallet Console, w ustawieniach Google Wallet API). Po teście złóż w konsoli prośbę o dostęp produkcyjny („Request publishing access”), z dobrym zrzutem karty.

## Vouchery
- Etap 1 (działa po uruchomieniu `schema.sql`): lokal wydaje vouchery w panelu (zakładka Vouchery), sprzedaje je u siebie, a obsługa realizuje je skanem kodu.
- Etap 2, sprzedaż online przez Stripe Connect. Sprzedawcą jest lokal: pieniądze idą prosto na jego konto Stripe, my nie pośredniczymy w płatnościach.

### Uruchomienie sprzedaży online
Stan 4.12.2026: odłożone do czasu, aż będą lokale na kartach. Kod zostaje, sklep jest ukryty (`VOUCHERS_ONLINE: false`). Przed włączeniem: dopisać sprzedaż online i Stripe do regulaminu i prywatności (wersja z tymi zapisami jest w historii PR 6), sprawdzić, czy Stripe przyjmuje działalność nierejestrowaną, dodać wysyłkę vouchera e-mailem.

1. Konto Stripe platformy (moje) z włączonym Connect: dashboard.stripe.com → Connect → rozpocznij jako platforma. Najpierw tryb testowy.
2. Sekrety w Supabase (Project Settings → Edge Functions → Secrets):
   - `STRIPE_SECRET_KEY`: klucz tajny Stripe (`sk_test_…`, potem `sk_live_…`),
   - `STRIPE_WEBHOOK_SECRET`: z kroku 4,
   - `APP_URLS`: `https://wartowracac.pl/` (adresy aplikacji po przecinku),
   - `APP_FEE_PERCENT`: opcjonalnie prowizja platformy w procentach (domyślnie 0).
3. Wdrożenie funkcji (Supabase CLI, w katalogu repozytorium):
   `supabase functions deploy stripe-connect --no-verify-jwt`
   `supabase functions deploy voucher-checkout --no-verify-jwt`
   `supabase functions deploy stripe-webhook --no-verify-jwt`
   (`--no-verify-jwt`, bo aplikacja używa nowego klucza publicznego; stripe-connect sprawdza właściciela lokalu sam, przez bazę).
4. Webhook w Stripe: Developers → Webhooks → dodaj punkt końcowy typu **Connected accounts** pod adresem
   `https://vfgnivxzgsxkiqawuama.supabase.co/functions/v1/stripe-webhook` ze zdarzeniami:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`,
   `checkout.session.expired`, `charge.refunded`, `account.updated`. Sekret podpisu (`whsec_…`) wpisać jako `STRIPE_WEBHOOK_SECRET`.
5. W `config.js` ustawić `VOUCHERS_ONLINE: true`. Wtedy właściciel lokalu widzi w zakładce Vouchery przycisk „Sprzedaż online”.
6. Lokal: Vouchery → Sprzedaż online → Połącz konto Stripe (formularz Stripe), potem oferta, warunki sprzedaży (przycisk „Wstaw wzór” podpowiada treść do uzupełnienia) i włączenie sklepu.
   W panelu Stripe lokal powinien włączyć e-maile z potwierdzeniem udanej płatności (Settings → Customer emails), bo aplikacja sama jeszcze nie wysyła maili.
   Metody płatności (BLIK, karta, Przelewy24) lokal włącza w swoim panelu Stripe.

Uwaga: kupujący dostaje link do vouchera na stronie po płatności (i może go zapisać). Wysyłki vouchera e-mailem na razie nie ma; lokal znajdzie voucher w panelu po e-mailu kupującego i wyśle link ponownie.

Kolejność skryptów SQL: najpierw `schema.sql`, a po nim zawsze `polecenia.sql` (gdy jest w repozytorium), bo `schema.sql` na końcu odbiera uprawnienia do funkcji, które `polecenia.sql` nadaje ponownie.
