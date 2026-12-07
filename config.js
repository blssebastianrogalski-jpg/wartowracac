// Ustawienia połączenia z bazą WartoWracać (osobny projekt Supabase, nie studia).
window.APP_CONFIG = {
  SUPABASE_URL: 'https://vfgnivxzgsxkiqawuama.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZmZ25pdnh6Z3N4a2lxYXd1YW1hIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzOTIzNzIsImV4cCI6MjExMTk2ODMyMn0.6Coq1se7mJTaHvBqsJh8BdnuLAZKX0lifo-mnULV5E',
  APP_NAME: 'WartoWracać',
  // adres, pod którym działa karta, np. 'https://wartowracac.pl/karta/'; puste = bieżący adres
  BASE_URL: '',
  CONTACT_EMAIL: 'kontakt@wartowracac.pl',
  // sprzedaż voucherów online przez Stripe Connect; włączyć po konfiguracji Stripe (INSTRUKCJA.md)
  VOUCHERS_ONLINE: false,
  // klucz publiczny VAPID do powiadomień Web Push (klucz prywatny jest tylko w sekretach Supabase)
  VAPID_PUBLIC_KEY: 'BEPS6kTeb3-88s0NG15xbMgR_ghZ7w86cplgdxMuNABkrnSnhriXwArUEFbRjg7ILsCTaGjTuj2USKnGhr3p234'
};
```[cite: 16, 20]

Po zapisaniu kliknij **Commit changes**, a potem odśwież `wartowracac.pl/panel.html` w trybie incognito (`Ctrl + Shift + N`) i sprawdź, czy zakładanie konta przechodzi bez błędu **Invalid API key**[cite: 16]. Daj znać, jak poszło!
