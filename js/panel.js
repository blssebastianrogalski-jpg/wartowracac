// Panel lokalu: logowanie, klienci, pieczątki, nagrody, vouchery, ustawienia karty, opinie, promocje, zespół.
(function () {
  const W = window.WW;
  const { sb, rpc, esc, $, $$, applyTheme, logoHtml, stampGrid, progress, rewardsOf, redeemedNow, qrSvg, fmtShort, fmtBday, fmtMoney, visitText, bdaySelects, toast, stampsWord, initials, cardUrl, CFG, fmtDate, VSTATE, voucherWhat, voucherLeft, voucherEventText, giftHtml, voucherUrl } = W;
  const main = $('#main'), nav = $('#nav');
  const BIZ_KEY = 'ww.panel.biz';

  const CATEGORIES = [
    ['paznokcie', 'Paznokcie i pedicure'], ['fryzjer', 'Fryzjer'], ['barber', 'Barber'], ['beauty', 'Kosmetyczka / beauty'],
    ['masaz', 'Masaż / SPA'], ['bistro', 'Bistro / kawiarnia'], ['restauracja', 'Restauracja / pizzeria'], ['inne', 'Inne']
  ];
  const PRESETS = {
    paznokcie: { stamp_mode: 'visit', stamps_goal: 8, rewards: [{ at: 8, label: '−50% na manicure' }] },
    fryzjer: { stamp_mode: 'visit', stamps_goal: 10, rewards: [{ at: 5, label: '−15%' }, { at: 10, label: 'Strzyżenie gratis' }] },
    barber: { stamp_mode: 'visit', stamps_goal: 10, rewards: [{ at: 10, label: 'Strzyżenie gratis' }] },
    beauty: { stamp_mode: 'visit', stamps_goal: 10, rewards: [{ at: 5, label: '−15%' }, { at: 10, label: '−30%' }] },
    masaz: { stamp_mode: 'visit', stamps_goal: 10, rewards: [{ at: 5, label: '−15%' }, { at: 10, label: '−30%' }] },
    bistro: { stamp_mode: 'visit', stamps_goal: 10, rewards: [{ at: 5, label: 'Kawa gratis' }, { at: 10, label: 'Obiad gratis' }] },
    restauracja: { stamp_mode: 'amount', amount_per_stamp: 30, stamps_goal: 10, rewards: [{ at: 10, label: 'Pizza gratis' }] },
    inne: { stamp_mode: 'visit', stamps_goal: 10, rewards: [{ at: 10, label: 'Nagroda' }] }
  };

  const CLIENT_FILTERS = [
    ['all', 'Wszyscy'],
    ['ready', 'Gotowa nagroda'],
    ['near', 'Blisko nagrody'],
    ['bday', 'Dziś urodziny'],
    ['inactive', '30+ dni bez wizyty']
  ];

  const PUSH_AUDIENCES = [
    ['all', 'Wszyscy z powiadomieniami'],
    ['near_reward', 'Blisko nagrody (1–2 pieczątki)'],
    ['reward_ready', 'Gotowa nagroda do odbioru'],
    ['birthday_today', 'Mają dziś urodziny'],
    ['inactive_30d', 'Brak wizyty ponad 30 dni']
  ];

  const PUSH_TEMPLATES = [
    {
      label: 'Wolne terminy',
      audience: 'all',
      title: 'Zwolniły się terminy w tym tygodniu',
      body: 'Mamy kilka wolnych okienek — zapisz się wygodnie i zbieraj kolejne pieczątki.'
    },
    {
      label: 'Blisko nagrody',
      audience: 'near_reward',
      title: 'Już tylko krok do nagrody!',
      body: 'Brakuje Ci niewiele do odebrania nagrody na karcie. Wpadnij i domknij komplet!'
    },
    {
      label: 'Nagroda czeka',
      audience: 'reward_ready',
      title: 'Twoja nagroda czeka na odbiór',
      body: 'Masz już komplet pieczątek uprawniający do nagrody. Pokaż kartę przy kolejnej wizycie!'
    },
    {
      label: 'Urodziny',
      audience: 'birthday_today',
      title: '🎂 Wszystkiego najlepszego z okazji urodzin!',
      body: 'Życzymy pięknego dnia — sprawdź na swojej karcie, czy czeka na Ciebie urodzinowy prezent.'
    },
    {
      label: 'Tęsknimy (30+ dni)',
      audience: 'inactive_30d',
      title: 'Dawno Cię u nas nie było',
      body: 'Zajrzyj do nas na wizytę — Twoja karta lojalnościowa wciąż czeka na kolejne pieczątki.'
    }
  ];

  const AUDIENCE_LABEL = Object.fromEntries(PUSH_AUDIENCES);

  const S = { user: null, list: [], biz: null, role: null, info: null, view: 'clients', query: '', cfilter: 'all', lastClientRows: [] };

  // ---------- start i logowanie ----------

  async function boot() {
    const { data } = await sb.auth.getSession();
    S.user = data.session ? data.session.user : null;
    if (!S.user) return showAuth('login');
    await loadBusinesses();
  }

  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'PASSWORD_RECOVERY') return showNewPassword();
    if (ev === 'SIGNED_OUT') { S.user = null; showAuth('login'); }
  });

  function showAuth(mode, note) {
    nav.hidden = true;
    applyTheme({ color_bg: '#14110F', color_accent: '#E0B354' });
    const T = { login: ['Zaloguj się', 'Zaloguj'], signup: ['Załóż konto lokalu', 'Załóż konto'], reset: ['Nie pamiętasz hasła?', 'Wyślij link'] }[mode];
    main.innerHTML =
      '<div class="stack" style="margin-top:6vh"><div class="head"><div class="head__logo"><img src="img/logo.svg" alt="" style="width:38px;height:38px"></div><div><div class="head__name">' + esc(CFG.APP_NAME || 'WartoWracać') + '</div><div class="head__sub">Panel lokalu</div></div></div>' +
      '<form class="box" id="auth" novalidate><h1>' + T[0] + '</h1>' +
      (mode === 'signup' ? '<p class="muted small">7 dni za darmo. Bez karty płatniczej.</p>' : '') +
      (note ? '<p class="ok">' + esc(note) + '</p>' : '') +
      '<label>E-mail<input name="email" type="email" autocomplete="email" required></label>' +
      (mode !== 'reset' ? '<label>Hasło' + (mode === 'signup' ? ' <span class="hint">Co najmniej 8 znaków.</span>' : '') + '<input name="password" type="password" autocomplete="' + (mode === 'signup' ? 'new-password' : 'current-password') + '" required minlength="8"></label>' : '') +
      (mode === 'signup' ? '<label class="check"><input type="checkbox" name="ok" required><span>Akceptuję <a href="regulamin.html" target="_blank">regulamin usługi</a> i <a href="prywatnosc.html" target="_blank">zasady przetwarzania danych</a>.</span></label>' : '') +
      '<p class="err" id="err" role="alert"></p>' +
      '<button class="btn btn--accent btn--big btn--block" type="submit">' + T[1] + '</button>' +
      '<div class="row row--between small">' +
      (mode === 'login' ? '<a href="#" data-mode="signup">Załóż konto lokalu</a><a href="#" data-mode="reset">Nie pamiętam hasła</a>' : '<a href="#" data-mode="login">← Mam już konto</a>') +
      '</div></form></div>';
    $$('[data-mode]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); showAuth(a.dataset.mode); }));
    const form = $('#auth');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(form), err = $('#err'), btn = form.querySelector('button[type=submit]');
      const email = String(f.get('email') || '').trim(), password = String(f.get('password') || '');
      err.textContent = '';
      if (!/^\S+@\S+\.\S+$/.test(email)) return (err.textContent = 'Wpisz poprawny adres e-mail.');
      if (mode !== 'reset' && password.length < 8) return (err.textContent = 'Hasło musi mieć co najmniej 8 znaków.');
      if (mode === 'signup' && !f.get('ok')) return (err.textContent = 'Zaznacz akceptację regulaminu.');
      btn.disabled = true;
      const back = location.origin + location.pathname;
      let res;
      if (mode === 'login') res = await sb.auth.signInWithPassword({ email, password });
      else if (mode === 'signup') res = await sb.auth.signUp({ email, password, options: { emailRedirectTo: back } });
      else res = await sb.auth.resetPasswordForEmail(email, { redirectTo: back });
      btn.disabled = false;
      if (res.error) return (err.textContent = authError(res.error.message));
      if (mode === 'reset') return showAuth('login', 'Wysłałem link do zmiany hasła. Sprawdź skrzynkę.');
      if (mode === 'signup' && !res.data.session) return showAuth('login', 'Konto założone. Kliknij link w e-mailu, a potem zaloguj się tutaj.');
      S.user = res.data.user || res.data.session.user;
      await loadBusinesses();
    });
  }

  function authError(m) {
    if (/Invalid login/i.test(m)) return 'Zły e-mail albo hasło.';
    if (/already registered/i.test(m)) return 'To konto już istnieje. Zaloguj się.';
    if (/Email not confirmed/i.test(m)) return 'Najpierw kliknij link w e-mailu, który wysłaliśmy przy zakładaniu konta.';
    if (/rate limit/i.test(m)) return 'Za dużo prób. Spróbuj za kilka minut.';
    return m;
  }

  function showNewPassword() {
    nav.hidden = true;
    main.innerHTML = '<form class="box" id="np" style="margin-top:10vh"><h1>Nowe hasło</h1><label>Hasło <span class="hint">Co najmniej 8 znaków.</span><input name="p" type="password" autocomplete="new-password" minlength="8" required></label><p class="err" id="err"></p><button class="btn btn--accent btn--big btn--block">Zapisz hasło</button></form>';
    $('#np').addEventListener('submit', async (e) => {
      e.preventDefault();
      const p = new FormData(e.target).get('p');
      if (String(p).length < 8) return ($('#err').textContent = 'Hasło musi mieć co najmniej 8 znaków.');
      const { error } = await sb.auth.updateUser({ password: p });
      if (error) return ($('#err').textContent = error.message);
      toast('Hasło zmienione');
      boot();
    });
  }

  // ---------- lokale ----------

  async function loadBusinesses(selectId) {
    main.innerHTML = '<div class="spinner"></div>';
    try { S.list = await rpc('my_businesses'); } catch (e) { return fatal(e); }
    if (!S.list.length) return showCreate();
    let want = selectId;
    try { want = want || localStorage.getItem(BIZ_KEY); } catch (e) {}
    const pick = S.list.find((x) => x.business.id === want) || S.list[0];
    selectBusiness(pick);
  }

  function selectBusiness(x) {
    S.biz = x.business; S.role = x.role; S.info = x; S.canStamp = x.can_stamp !== false;
    try { localStorage.setItem(BIZ_KEY, S.biz.id); } catch (e) {}
    applyTheme(S.biz);
    nav.hidden = false;
    const back = new URLSearchParams(location.search).get('stripe');
    if (back && S.role === 'owner' && CFG.VOUCHERS_ONLINE) { history.replaceState(null, '', location.pathname); return go('shop', true); }
    go('clients');
  }

  function fatal(e) { main.innerHTML = '<div class="box"><h2>Coś poszło nie tak</h2><p>' + esc(e.message) + '</p><button class="btn" onclick="location.reload()">Spróbuj ponownie</button></div>'; }

  const slugify = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

  function showCreate(first) {
    nav.hidden = true;
    main.innerHTML = '<form class="box" id="create" style="margin-top:4vh" novalidate><h1>Twój lokal</h1><p class="muted small">Ustawienia karty zmienisz później w każdej chwili.</p>' +
      '<label>Nazwa lokalu<input name="name" type="text" required maxlength="80" placeholder="np. Studio Paznokci Ola"></label>' +
      '<label>Branża<select name="category">' + CATEGORIES.map((c) => '<option value="' + c[0] + '">' + c[1] + '</option>').join('') + '</select></label>' +
      '<label>Adres karty <span class="hint">Pod tym adresem klienci zakładają kartę.</span><input name="slug" type="text" required maxlength="40" autocapitalize="off" spellcheck="false"></label>' +
      '<p class="small muted" id="slugPrev"></p><p class="err" id="err" role="alert"></p>' +
      '<button class="btn btn--accent btn--big btn--block" type="submit">Utwórz kartę lokalu</button>' +
      (S.list.length ? '<button class="btn btn--ghost" type="button" id="cancel">Anuluj</button>' : '<button class="btn btn--ghost" type="button" id="logout">Wyloguj</button>') + '</form>';
    const form = $('#create'), name = form.name, slug = form.slug;
    let touched = false;
    const prev = () => { $('#slugPrev').textContent = cardUrl(slug.value || '…'); };
    name.addEventListener('input', () => { if (!touched) slug.value = slugify(name.value); prev(); });
    slug.addEventListener('input', () => { touched = true; slug.value = slugify(slug.value); prev(); });
    prev();
    const c = $('#cancel'); if (c) c.addEventListener('click', () => selectBusiness(S.info));
    const l = $('#logout'); if (l) l.addEventListener('click', () => sb.auth.signOut());
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = $('#err'); err.textContent = '';
      if (name.value.trim().length < 2) return (err.textContent = 'Podaj nazwę lokalu.');
      const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        const b = await rpc('create_business', { p_name: name.value, p_slug: slug.value, p_category: form.category.value });
        await rpc('update_business', { p_business: b.id, p: PRESETS[form.category.value] || PRESETS.inne }).catch(() => {});
        await loadBusinesses(b.id);
        go('settings');
        toast('Lokal utworzony. Ustaw logo, kolory i nagrody.');
      } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
    });
  }

  // ---------- nawigacja ----------

  function go(view, arg) {
    S.view = view;
    $$('#nav button').forEach((b) => { if (b.dataset.go === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    window.scrollTo(0, 0);
    if (view === 'clients') return showClients();
    if (view === 'scan') return startScan();
    if (view === 'settings') return showSettings();
    if (view === 'more') return showMore();
    if (view === 'card') return showCard(arg);
    if (view === 'team') return showTeam();
    if (view === 'poster') return showPoster();
    if (view === 'newClient') return showNewClient();
    if (view === 'referrals') return showReferrals();
    if (view === 'vouchers') return showVouchers();
    if (view === 'voucher') return showVoucher(arg);
    if (view === 'newVoucher') return showNewVoucher();
    if (view === 'shop') return showShop(arg);
    if (view === 'suggest') return showSuggest();
    if (view === 'push') return showPush();
    if (view === 'reviews') return showReviews();
  }
  nav.addEventListener('click', (e) => { const b = e.target.closest('button[data-go]'); if (b) go(b.dataset.go); });

  function header() {
    const st = S.info.status, days = Math.ceil((new Date(S.info.trial_until) - new Date()) / 86400000);
    return '<div class="head">' + logoHtml(S.biz, 'head__logo') + '<div class="grow"><div class="head__name">' + esc(S.biz.name) + '</div><div class="head__sub">' +
      (S.role === 'owner' ? 'Właściciel' : 'Pracownik') + ' · ' + (S.info.plan === 'pro' ? 'Pro' : 'Start') + '</div></div>' +
      (S.list.length > 1 ? '<button class="btn btn--sm" id="switch">Zmień lokal</button>' : '') + '</div>' +
      (S.biz.promo_enabled ? '<div class="box box--accent"><b>⚡ Akcja w lokalu:</b> ' + esc(S.biz.promo_text || 'Podwójne pieczątki!') + '</div>' : '') +
      (st === 'paused' ? '<div class="box box--accent"><b>Konto wstrzymane.</b><p class="small">Dodawanie pieczątek i wydawanie voucherów jest wyłączone. Sprawdź płatność za abonament. Wydane vouchery nadal możesz realizować.</p></div>' : '') +
      (st === 'trial' ? '<p class="small muted">' + (days > 0 ? 'Okres próbny: jeszcze ' + days + ' ' + W.plural(days, 'dzień', 'dni', 'dni') : 'Okres próbny się skończył') + '</p>' : '');
  }
  function bindHeader() { const s = $('#switch'); if (s) s.addEventListener('click', showSwitch); }

  function showSwitch() {
    main.innerHTML = '<h1>Wybierz lokal</h1><div class="list">' + S.list.map((x, i) => '<button class="item" data-i="' + i + '">' + logoHtml(x.business, 'item__av') + '<div class="grow"><div class="item__name">' + esc(x.business.name) + '</div><div class="item__sub">' + (x.role === 'owner' ? 'Właściciel' : 'Pracownik') + '</div></div></button>').join('') + '</div>' +
      '<button class="btn" id="add">+ Dodaj kolejny lokal</button>';
    $$('[data-i]').forEach((b) => b.addEventListener('click', () => selectBusiness(S.list[+b.dataset.i])));
    $('#add').addEventListener('click', () => showCreate());
  }

  // ---------- klienci ----------

  function matchesClientFilter(r, filterKey) {
    const goal = Number(S.biz?.stamps_goal || 8);
    const stamps = Number(r.stamps || 0);
    if (filterKey === 'ready') return stamps >= goal;
    if (filterKey === 'near') return stamps < goal && (goal - stamps) > 0 && (goal - stamps) <= 2;
    if (filterKey === 'bday') return Boolean(r.bday_today);
    if (filterKey === 'inactive') {
      if (!r.last_visit) return true;
      const diffDays = (Date.now() - new Date(r.last_visit).getTime()) / 86400000;
      return diffDays >= 30;
    }
    return true;
  }

  function exportClientsCsv(rows) {
    if (!Array.isArray(rows) || !rows.length) {
      return toast('Brak klientów do wyeksportowania.', true);
    }
    const qCsv = (val) => '"' + String(val ?? '').replace(/"/g, '""') + '"';
    const lines = [
      ['Imię', 'Telefon', 'Kod karty', 'Pieczątki', 'Cel', 'Ukończone karty', 'Ostatnia wizyta', 'Notatka'].map(qCsv).join(';'),
      ...rows.map((r) => [
        r.name || '',
        r.phone || '',
        r.code || '',
        Number(r.stamps || 0),
        Number(S.biz?.stamps_goal || 8),
        Number(r.cards_completed || 0),
        r.last_visit ? fmtDate(r.last_visit) : '',
        r.notes || ''
      ].map(qCsv).join(';'))
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = S.biz?.slug || 'klienci';
    a.href = url;
    a.download = 'klienci-' + slug + '-' + S.cfilter + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Wyeksportowano ' + rows.length + ' rekordów CSV');
  }

  let searchTimer;
  async function showClients() {
    main.innerHTML = header() +
      '<button class="btn btn--accent btn--big btn--block" id="scanBtn">Skanuj kartę lub voucher</button>' +
      '<form class="row" id="codeForm"><input class="grow" name="code" type="text" placeholder="albo wpisz kod karty lub vouchera" autocapitalize="characters" spellcheck="false" style="flex:1"><button class="btn">Szukaj</button></form>' +
      '<div class="row row--between"><h2>Klienci</h2><div class="row" style="gap:6px"><button class="btn btn--sm" id="exportCsvBtn">Eksport CSV</button><button class="btn btn--sm" id="newBtn">+ Nowy klient</button></div></div>' +
      '<div class="row" style="flex-wrap:wrap;gap:6px" id="cf">' +
      CLIENT_FILTERS.map((f) => '<button type="button" class="btn btn--sm ' + (S.cfilter === f[0] ? 'btn--primary' : '') + '" data-cf="' + f[0] + '">' + f[1] + '</button>').join('') +
      '</div>' +
      '<input type="search" id="q" placeholder="Szukaj po imieniu lub telefonie" value="' + esc(S.query) + '">' +
      '<div id="list"><div class="spinner"></div></div>';
    bindHeader();
    $('#scanBtn').addEventListener('click', () => go('scan'));
    $('#newBtn').addEventListener('click', () => go('newClient'));
    $('#exportCsvBtn').addEventListener('click', () => exportClientsCsv(S.lastClientRows));
    $('#codeForm').addEventListener('submit', (e) => { e.preventDefault(); openByCode(e.target.code.value); });
    $$('[data-cf]').forEach((b) => b.addEventListener('click', () => {
      S.cfilter = b.dataset.cf;
      $$('[data-cf]').forEach((x) => x.classList.toggle('btn--primary', x === b));
      loadList();
    }));
    $('#q').addEventListener('input', (e) => { S.query = e.target.value; clearTimeout(searchTimer); searchTimer = setTimeout(loadList, 250); });
    loadList();
  }

  async function loadList() {
    const box = $('#list');
    if (!box) return;
    try {
      const rawRows = await rpc('list_cards', { p_business: S.biz.id, p_query: S.query });
      const rows = Array.isArray(rawRows) ? rawRows.filter((r) => matchesClientFilter(r, S.cfilter)) : [];
      S.lastClientRows = rows;
      if (!rows.length) {
        box.innerHTML = '<div class="box center muted">' + (S.query || S.cfilter !== 'all' ? 'Brak klientów spełniających wybrane kryteria.' : 'Nie ma jeszcze klientów. Wydrukuj plakat z kodem QR (Więcej → Plakat) i postaw go przy kasie.') + '</div>';
        return;
      }
      const quick = S.biz.stamp_mode === 'visit' && S.canStamp;
      box.innerHTML = '<div class="list">' + rows.map((r) => '<div class="item"><button class="item item--link" data-id="' + r.id + '"><div class="item__av">' + esc(initials(r.name)) + '</div><div class="grow"><div class="item__name">' + esc(r.name) + (r.bday_today ? ' 🎂' : '') + '</div><div class="item__sub">' +
        r.stamps + '/' + S.biz.stamps_goal + (r.phone ? ' · ' + esc(r.phone) : '') + (r.last_visit ? ' · ' + fmtShort(r.last_visit) : '') + '</div></div></button>' +
        (quick && r.stamps < S.biz.stamps_goal ? '<button class="btn btn--sm btn--accent" data-plus="' + r.id + '" aria-label="Dodaj pieczątkę: ' + esc(r.name) + '">+1</button>' : '') + '</div>').join('') + '</div>';
      $$('[data-id]', box).forEach((b) => b.addEventListener('click', () => go('card', b.dataset.id)));
      $$('[data-plus]', box).forEach((b) => b.addEventListener('click', async () => {
        b.disabled = true;
        try { const c = await rpc('add_stamps', { p_card: b.dataset.plus, p_count: 1, p_amount: null }); W.gwalletSync(b.dataset.plus); toast('+1 pieczątka: ' + c.name + ' (' + c.stamps + '/' + S.biz.stamps_goal + ')'); loadList(); }
        catch (e) { toast(e.message, true); b.disabled = false; }
      }));
    } catch (e) { box.innerHTML = '<p class="err">' + esc(e.message) + '</p>'; }
  }

  async function openByCode(code) {
    code = String(code || '').trim();
    if (!code) return;
    try {
      const c = await rpc('find_card', { p_business: S.biz.id, p_code: code });
      if (c) return go('card', c.id);
      const v = await rpc('find_voucher', { p_business: S.biz.id, p_code: code });
      if (v) return go('voucher', v.id);
      toast('Nie ma takiej karty ani vouchera w Twoim lokalu.', true);
    } catch (e) { toast(e.message, true); }
  }

  function showNewClient() {
    main.innerHTML = '<button class="btn btn--sm btn--ghost" id="back">← Klienci</button><form class="box" id="nc" novalidate><h1>Nowy klient</h1><p class="small muted">Dla osoby bez telefonu przy sobie. Potem wyślesz jej link do karty SMS-em.</p>' +
      '<label>Imię<input name="name" type="text" required maxlength="80"></label>' +
      '<label>Telefon<input name="phone" type="tel" maxlength="30"></label>' +
      (S.biz.bday_reward ? '<label>Urodziny <span class="hint">Opcjonalnie.</span></label>' + bdaySelects() : '') +
      '<p class="err" id="err"></p><button class="btn btn--accent btn--big btn--block">Załóż kartę</button></form>';
    $('#back').addEventListener('click', () => go('clients'));
    $('#nc').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      if (String(f.get('name')).trim().length < 2) return ($('#err').textContent = 'Podaj imię.');
      try {
        const c = await rpc('create_card_staff', { p_business: S.biz.id, p_name: f.get('name'), p_phone: f.get('phone') || '', p_day: +f.get('day') || null, p_month: +f.get('month') || null });
        S.newToken = { id: c.id, token: c.token };
        go('card', c.id);
      } catch (ex) { $('#err').textContent = ex.message; }
    });
  }

  // ---------- karta klienta ----------

  async function showCard(id, prevStamps) {
    main.innerHTML = '<div class="spinner"></div>';
    let c;
    try { c = await rpc('get_card', { p_card: id }); } catch (e) { return fatal(e); }
    if (!c) return go('clients');
    const b = S.biz, rw = rewardsOf(b), done = redeemedNow(c), p = progress(b, c.stamps);
    const ready = S.canStamp ? rw.filter((r) => r.at <= c.stamps && !done.includes(r.label)) : [];
    const full = c.stamps >= b.stamps_goal;
    const year = new Date().getFullYear();
    const bday = S.canStamp && b.bday_reward && c.bday_today && c.birthday_used_year !== year;
    const share = S.newToken && S.newToken.id === c.id ? cardUrl(b.slug).replace(/\?l=.*$/, '') + '?t=' + S.newToken.token : null;
    const smsBody = share ? 'Twoja karta stałego klienta w ' + b.name + ': ' + share : '';
    const lastStamp = S.canStamp && c.visits[0] && c.visits[0].kind === 'stamp' && Date.now() - new Date(c.visits[0].created_at) < 86400000;

    main.innerHTML =
      '<button class="btn btn--sm btn--ghost" id="back">← Klienci</button>' +
      (b.promo_enabled ? '<div class="box box--accent"><b>⚡ Aktywna akcja:</b> ' + esc(b.promo_text || 'Podwójne pieczątki!') + '</div>' : '') +
      '<div class="lcard"><div class="lcard__top"><div class="lcard__logo">' + esc(initials(c.name)) + '</div><div class="grow"><div class="lcard__name">' + esc(c.name) + (c.bday_today ? ' 🎂' : '') + '</div><div class="lcard__who">' +
      esc([c.phone, c.bday_day ? 'urodziny ' + fmtBday(c.bday_day, c.bday_month) : '', c.cards_completed ? 'pełnych kart: ' + c.cards_completed : ''].filter(Boolean).join(' · ')) + '</div></div></div>' +
      stampGrid(b, c.stamps, prevStamps) + '<div class="lcard__msg">' + esc(p.head) + '</div></div>' +
      (c.notes ? '<div class="box"><b class="small">Notatka o kliencie</b><p class="small" style="margin:6px 0 0;white-space:pre-line">' + esc(c.notes) + '</p></div>' : '') +
      '<div id="refCard"></div>' +
      (share ? '<div class="box box--accent"><b>Wyślij klientowi link do karty</b><p class="small">Po kliknięciu karta otworzy się w jego telefonie.</p><div class="row"><a class="btn btn--primary" href="sms:' + esc((c.phone || '').replace(/\s/g, '')) + '?&body=' + encodeURIComponent(smsBody) + '">Wyślij SMS</a><button class="btn" id="copy">Kopiuj link</button></div></div>' : '') +
      (bday ? '<div class="box box--accent"><b>🎂 Dziś urodziny!</b><p class="small">Prezent: ' + esc(b.bday_reward) + '</p><button class="btn btn--accent" id="bday">Wydaj prezent urodzinowy</button></div>' : '') +
      (ready.length ? '<div class="box box--accent"><b>Nagroda do wydania</b>' + ready.map((r) => '<button class="btn btn--accent btn--block" data-at="' + r.at + '">Wydaj: ' + esc(r.label) + '</button>').join('') +
        (full ? '<p class="small muted">Po wydaniu ostatniej nagrody karta zacznie się od nowa.</p>' : '') + '</div>' : '') +
      (!S.canStamp ? '<div class="box"><p class="small">Nie masz uprawnień do dodawania pieczątek. Właściciel może je włączyć w zakładce Zespół.</p></div>' : full ? '' : (b.stamp_mode === 'amount'
        ? '<form class="box" id="amount"><label>Kwota zakupu (zł) <span class="hint">1 pieczątka za każde ' + fmtMoney(b.amount_per_stamp) + '</span><input name="a" type="number" inputmode="decimal" min="0" step="0.01" required></label><button class="btn btn--accent btn--big btn--block">Dodaj pieczątki</button><button class="btn btn--sm" type="button" data-add="1">albo +1 pieczątka ręcznie</button></form>'
        : '<div class="box"><button class="btn btn--accent btn--big btn--block" data-add="1">+1 pieczątka</button><div class="row"><button class="btn btn--sm" data-add="2">+2</button><button class="btn btn--sm" data-add="3">+3</button><button class="btn btn--sm" data-add="5">+5</button></div></div>')) +
      (lastStamp ? '<button class="btn btn--sm btn--ghost" id="undo">Cofnij ostatnią pieczątkę</button>' : '') +
      (S.canStamp ? '<details class="box" id="editCardDetails"><summary><b>Edytuj dane i notatkę</b></summary><form class="stack" id="editCardForm" style="margin-top:10px">' +
        '<label>Imię<input name="name" type="text" maxlength="80" required value="' + esc(c.name) + '"></label>' +
        '<label>Telefon<input name="phone" type="tel" maxlength="30" value="' + esc(c.phone || '') + '"></label>' +
        '<label>Urodziny <span class="hint">Opcjonalnie.</span></label>' + bdaySelects(c.bday_day, c.bday_month) +
        '<label>Notatka wewnętrzna <span class="hint">Np. ulubiony kształt paznokci lub uczulenia.</span><textarea name="notes" maxlength="500" rows="2">' + esc(c.notes || '') + '</textarea></label>' +
        '<button class="btn btn--primary btn--sm" type="submit">Zapisz dane klienta</button>' +
        '</form></details>' : '') +
      '<details class="box"><summary><b>Historia</b></summary><div class="stack small">' + (c.visits.length ? c.visits.map((v) => '<div class="row row--between"><span>' + esc(visitText(v)) + '</span><span class="muted">' + fmtShort(v.created_at) + '</span></div>').join('') : '<p class="muted">Brak wpisów.</p>') + '</div></details>' +
      '<p class="small muted">Kod karty: <b>' + esc(c.code) + '</b></p>' +
      (S.role === 'owner' ? '<button class="btn btn--sm btn--danger" id="del">Usuń kartę</button>' : '');

    $('#back').addEventListener('click', () => go('clients'));
    const act = async (fn, args, msg) => {
      $$('button', main).forEach((x) => (x.disabled = true));
      try { await rpc(fn, args); W.gwalletSync(id); toast(msg); showCard(id, c.stamps); }
      catch (e) { toast(e.message, true); $$('button', main).forEach((x) => (x.disabled = false)); }
    };
    $$('[data-add]').forEach((x) => x.addEventListener('click', () => act('add_stamps', { p_card: id, p_count: +x.dataset.add, p_amount: null }, 'Dodano ' + stampsWord(+x.dataset.add))));
    const am = $('#amount');
    if (am) am.addEventListener('submit', (e) => {
      e.preventDefault();
      const a = parseFloat(String(e.target.a.value).replace(',', '.'));
      if (!(a > 0)) return toast('Wpisz kwotę zakupu.', true);
      act('add_stamps', { p_card: id, p_count: null, p_amount: a }, 'Pieczątki dodane');
    });
    $$('[data-at]').forEach((x) => x.addEventListener('click', () => act('redeem_reward', { p_card: id, p_at: +x.dataset.at }, 'Nagroda wydana')));
    const bd = $('#bday'); if (bd) bd.addEventListener('click', () => act('use_birthday', { p_card: id }, 'Prezent urodzinowy wydany'));
    const un = $('#undo'); if (un) un.addEventListener('click', () => act('undo_stamp', { p_card: id }, 'Cofnięto ostatnią pieczątkę'));
    const cp = $('#copy'); if (cp) cp.addEventListener('click', () => navigator.clipboard.writeText(share).then(() => toast('Link skopiowany')));
    const ef = $('#editCardForm');
    if (ef) ef.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(ef);
      const saveBtn = ef.querySelector('button[type=submit]');
      saveBtn.disabled = true;
      try {
        await rpc('update_card_details', {
          p_card: id,
          p_name: String(f.get('name') || '').trim(),
          p_phone: String(f.get('phone') || '').trim(),
          p_day: +f.get('day') || null,
          p_month: +f.get('month') || null,
          p_notes: String(f.get('notes') || '').trim()
        });
        W.gwalletSync(id);
        toast('Dane klienta zapisane');
        showCard(id, c.stamps);
      } catch (ex) {
        toast(ex.message, true);
        saveBtn.disabled = false;
      }
    });
    const del = $('#del');
    if (del) del.addEventListener('click', async () => {
      if (!confirm('Usunąć kartę ' + c.name + ' razem z historią? Tego nie da się cofnąć.')) return;
      try { await rpc('delete_card', { p_card: id }); toast('Karta usunięta'); go('clients'); } catch (e) { toast(e.message, true); }
    });
    loadRefCard(c);
  }

  // ---------- program poleceń ----------

  async function loadRefCard(c) {
    let r;
    try { r = await rpc('ref_card', { p_card: c.id }); } catch (e) { return; }
    const box = $('#refCard');
    if (!r || !box || S.view !== 'card') return;
    const stampVisits = c.visits.filter((v) => v.kind === 'stamp').length;
    let html = '';
    if (r.referred_by_name && !r.done_at) {
      html += '<div class="box box--accent"><b>Nowy klient z polecenia: ' + esc(r.referred_by_name) + '</b>' +
        (r.gift_open && r.gift ? '<p>Prezent z polecenia: <b>' + esc(r.gift) + '</b></p>' : '') +
        '<p class="small">' + (r.active ? 'Nagroda za polecenie przyzna się sama po pierwszej pieczątce.' : 'Program poleceń jest teraz wyłączony, więc pieczątka nie przyzna nagrody.') + '</p></div>';
    }
    const lines = [];
    if (r.referred_by_name && r.done_at) lines.push('Z polecenia: ' + esc(r.referred_by_name) + (r.rewarded ? '' : ' (bez nagrody: limit poleceń albo program był wyłączony)'));
    if (r.invited) lines.push('Polecone osoby: ' + r.invited + (r.invited_rewarded ? ' · już były: ' + r.invited_rewarded : ''));
    if (r.bonus_pending) lines.push('Czeka +' + esc(stampsWord(r.bonus_pending)) + ' za polecenie: dopiszą się po wydaniu nagrody');
    const canAttach = !r.referred_by_id && r.active && S.canStamp && !c.cards_completed && stampVisits <= 1;
    if (lines.length || canAttach) {
      html += '<div class="box">' + lines.map((l) => '<p class="small">' + l + '</p>').join('') +
        (canAttach ? '<button class="btn btn--sm btn--ghost" id="refAttach">Przyszedł z polecenia? Wskaż, kto polecił</button>' +
          '<div id="refPick" class="stack" hidden><input type="search" id="refQ" placeholder="Imię, telefon albo kod karty polecającego" autocomplete="off"><div id="refRes" class="list"></div></div>' : '') + '</div>';
    }
    box.innerHTML = html;
    const btn = $('#refAttach');
    if (!btn) return;
    btn.addEventListener('click', () => { btn.hidden = true; $('#refPick').hidden = false; $('#refQ').focus(); });
    let t;
    $('#refQ').addEventListener('input', (e) => {
      clearTimeout(t);
      const q = e.target.value.trim();
      t = setTimeout(async () => {
        const res = $('#refRes');
        if (q.length < 2) { res.innerHTML = ''; return; }
        try {
          const rows = (await rpc('list_cards', { p_business: S.biz.id, p_query: q })).filter((x) => x.id !== c.id).slice(0, 8);
          res.innerHTML = rows.length ? rows.map((x) => '<button class="item" data-ref="' + x.id + '"><div class="item__av">' + esc(initials(x.name)) + '</div><div class="grow"><div class="item__name">' + esc(x.name) + '</div><div class="item__sub">' + esc(x.phone || x.code) + '</div></div></button>').join('') : '<p class="small muted">Nikogo nie znaleziono.</p>';
          $$('[data-ref]', res).forEach((b) => b.addEventListener('click', async () => {
            b.disabled = true;
            try {
              const out = await rpc('ref_attach', { p_card: c.id, p_ref: b.dataset.ref });
              toast(out.done_at ? (out.rewarded ? 'Polecenie zapisane, nagroda przyznana' : 'Polecenie zapisane bez nagrody (limit poleceń)') : 'Polecenie zapisane');
              showCard(c.id);
            } catch (ex) { toast(ex.message, true); b.disabled = false; }
          }));
        } catch (ex) { res.innerHTML = '<p class="err">' + esc(ex.message) + '</p>'; }
      }, 250);
    });
  }

  async function loadRefSettings() {
    let r;
    try { r = await rpc('ref_settings', { p_business: S.biz.id }); } catch (e) { return; }
    const box = $('#refSet');
    if (!box || S.view !== 'settings') return;
    const can = r.allowed || r.enabled;
    const opt = (v) => [0, 1, 2, 3].map((n) => '<option value="' + n + '"' + (n === v ? ' selected' : '') + '>' + (n ? '+' + stampsWord(n) : 'nic') + '</option>').join('');
    box.innerHTML = '<form class="box" id="refForm" novalidate><h2>Program poleceń <span class="tag tag--accent">Pro</span></h2>' +
      '<p class="small muted">Klient wysyła znajomym link ze swojej karty. Nagroda przyznaje się sama po pierwszej pieczątce nowej osoby, czyli po prawdziwej wizycie. Jedna karta dostanie nagrodę za najwyżej ' + r.month_limit + ' poleceń w ciągu 30 dni.</p>' +
      (r.allowed ? '' : '<p class="small"><b>Dostępne w planie Pro.</b> Napisz do nas, żeby zmienić plan' + (CFG.CONTACT_EMAIL ? ': <a href="mailto:' + esc(CFG.CONTACT_EMAIL) + '">' + esc(CFG.CONTACT_EMAIL) + '</a>' : '') + '.</p>') +
      '<label class="check"><input type="checkbox" name="on"' + (r.enabled ? ' checked' : '') + (can ? '' : ' disabled') + '><span>Włącz program poleceń</span></label>' +
      '<div class="grid2"><label>Polecający dostaje<select name="rw">' + opt(r.reward_stamps) + '</select></label><label>Nowa osoba dostaje<select name="fr">' + opt(r.friend_stamps) + '</select></label></div>' +
      '<label>Prezent dla nowej osoby <span class="hint">Opcjonalnie, np. „−10% na pierwszą wizytę”. Widać go na karcie klienta i w panelu przy skanie.</span><input name="gift" type="text" maxlength="60" value="' + esc(r.gift || '') + '"></label>' +
      '<p class="err" id="refErr" role="alert"></p><button class="btn btn--primary btn--block"' + (can ? '' : ' disabled') + '>Zapisz program poleceń</button></form>';
    $('#refForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      $('#refErr').textContent = '';
      try {
        await rpc('ref_update_settings', { p_business: S.biz.id, p_enabled: f.on.checked, p_reward: +f.rw.value, p_friend: +f.fr.value, p_gift: f.gift.value });
        toast(f.on.checked ? 'Program poleceń włączony' : 'Zapisano');
      } catch (ex) { $('#refErr').textContent = ex.message; }
    });
  }

  async function showReferrals() {
    main.innerHTML = '<button class="btn btn--sm btn--ghost" id="back">← Więcej</button><h1>Program poleceń</h1><div id="refs"><div class="spinner"></div></div>';
    $('#back').addEventListener('click', () => go('more'));
    try {
      const d = await rpc('ref_list', { p_business: S.biz.id });
      const box = $('#refs'); if (!box) return;
      box.innerHTML = '<div class="stats"><div class="stat"><b>' + d.total + '</b><span>Kart z polecenia</span></div><div class="stat"><b>' + d.came + '</b><span>Już były na wizycie</span></div></div>' +
        (d.rows.length ? '<div class="list">' + d.rows.map((x) => '<button class="item" data-id="' + x.id + '"><div class="item__av">' + esc(initials(x.name)) + '</div><div class="grow"><div class="item__name">' + esc(x.name) + '</div><div class="item__sub">poleca: ' + esc(x.referrer_name) + ' · ' + fmtShort(x.created_at) + ' · ' +
          (x.ref_done_at ? (x.ref_rewarded ? 'wizyta była, nagroda przyznana' : 'wizyta była, bez nagrody') : 'czeka na pierwszą wizytę') + '</div></div></button>').join('') + '</div>'
          : '<div class="box center muted">Nie ma jeszcze poleceń. Włącz program w Ustawieniach, a klienci zobaczą na karcie przycisk „Poleć znajomemu”.</div>');
      $$('[data-id]', box).forEach((b) => b.addEventListener('click', () => go('card', b.dataset.id)));
    } catch (e) { const box = $('#refs'); if (box) box.innerHTML = '<p class="err">' + esc(e.message) + '</p>'; }
  }

  // ---------- vouchery ----------

  const PAID = [['gotowka', 'Gotówka'], ['karta', 'Karta'], ['przelew', 'Przelew / BLIK'], ['inne', 'Inne']];
  const canIssue = () => S.canStamp && S.info.status !== 'paused' && (S.info.plan === 'pro' || S.info.status === 'trial');

  async function showVouchers() {
    S.vfilter = S.vfilter || 'active';
    S.vquery = S.vquery || '';
    main.innerHTML = header() +
      '<div class="stats" id="vstats"><div class="spinner"></div></div>' +
      (canIssue() ? '<button class="btn btn--accent btn--big btn--block" id="newV">+ Wydaj voucher</button>'
        : S.info.plan !== 'pro' && S.info.status !== 'trial' ? '<div class="box box--accent"><b>Vouchery są w planie Pro</b><p class="small">Wydane wcześniej vouchery możesz nadal realizować. Żeby wydawać nowe, napisz do nas' + (CFG.CONTACT_EMAIL ? ': <a href="mailto:' + esc(CFG.CONTACT_EMAIL) + '">' + esc(CFG.CONTACT_EMAIL) + '</a>' : '') + '.</p></div>' : '') +
      (S.role === 'owner' && CFG.VOUCHERS_ONLINE ? '<button class="btn btn--block" id="shopBtn">Sprzedaż online' + (S.biz.voucher_shop ? ' (włączona)' : '') + '</button>' : '') +
      '<div class="seg" id="vf">' + [['active', 'Aktywne'], ['used', 'Wykorzystane'], ['expired', 'Po terminie'], ['all', 'Wszystkie']].map((x) => '<button type="button" data-f="' + x[0] + '" aria-pressed="' + (S.vfilter === x[0]) + '">' + x[1] + '</button>').join('') + '</div>' +
      '<input type="search" id="vq" placeholder="Szukaj: dla kogo, kupujący, telefon, kod" value="' + esc(S.vquery) + '">' +
      '<div id="vlist"><div class="spinner"></div></div>';
    bindHeader();
    const nv = $('#newV'); if (nv) nv.addEventListener('click', () => go('newVoucher'));
    const sbn = $('#shopBtn'); if (sbn) sbn.addEventListener('click', () => go('shop'));
    $$('[data-f]').forEach((b) => b.addEventListener('click', () => { S.vfilter = b.dataset.f; $$('[data-f]').forEach((x) => x.setAttribute('aria-pressed', x === b)); loadVouchers(); }));
    $('#vq').addEventListener('input', (e) => { S.vquery = e.target.value; clearTimeout(searchTimer); searchTimer = setTimeout(loadVouchers, 250); });
    loadVouchers();
    try {
      const s = await rpc('voucher_stats', { p_business: S.biz.id });
      const st = $('#vstats'); if (!st) return;
      st.innerHTML = [['Aktywnych voucherów', s.active], ['Do wykorzystania (kwotowe)', fmtMoney(s.open_balance)], ['Usług do wykonania', s.open_services], ['Sprzedaż (30 dni)', fmtMoney(s.sold_30)]].map((x) => '<div class="stat"><b>' + x[1] + '</b><span>' + x[0] + '</span></div>').join('');
    } catch (e) { const st = $('#vstats'); if (st) st.innerHTML = ''; }
  }

  async function loadVouchers() {
    const box = $('#vlist');
    if (!box) return;
    try {
      const rows = await rpc('list_vouchers', { p_business: S.biz.id, p_query: S.vquery, p_filter: S.vfilter });
      if (!rows.length) { box.innerHTML = '<div class="box center muted">' + (S.vquery ? 'Nic nie znaleziono.' : S.vfilter === 'active' ? 'Brak aktywnych voucherów.' : 'Brak voucherów.') + '</div>'; return; }
      box.innerHTML = '<div class="list">' + rows.map((v) => '<button class="item" data-v="' + v.id + '"><div class="grow"><div class="item__name">' + esc(voucherWhat(v)) + (v.recipient ? ' · ' + esc(v.recipient) : '') + '</div><div class="item__sub">' +
        esc(voucherLeft(v)) + ' · do ' + esc(fmtDate(v.valid_until)) + ' · ' + esc(v.code) + '</div></div>' + (v.state !== 'active' ? '<span class="tag">' + esc(VSTATE[v.state]) + '</span>' : v.source === 'online' ? '<span class="tag">online</span>' : '') + '</button>').join('') + '</div>';
      $$('[data-v]', box).forEach((b) => b.addEventListener('click', () => go('voucher', b.dataset.v)));
    } catch (e) { box.innerHTML = '<p class="err">' + esc(e.message) + '</p>'; }
  }

  function addMonths(months) {
    const d = new Date(); d.setMonth(d.getMonth() + months);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function showNewVoucher() {
    const until = addMonths(S.biz.voucher_months || 12);
    main.innerHTML = '<button class="btn btn--sm btn--ghost" id="back">← Vouchery</button><form class="box" id="nv" novalidate><h1>Nowy voucher</h1>' +
      '<p class="small muted">Klient płaci u Ciebie jak zwykle (gotówka, terminal, przelew). Tu wydajesz voucher z kodem.</p>' +
      '<div class="seg" id="kind"><button type="button" data-k="amount" aria-pressed="true">Na kwotę</button><button type="button" data-k="service" aria-pressed="false">Na usługę</button></div>' +
      '<label id="valRow">Kwota vouchera (zł) <span class="hint">Klient może wykorzystać ją w częściach.</span><input name="amount" type="number" inputmode="decimal" min="1" step="0.01"></label>' +
      '<label id="titleRow" hidden>Usługa <span class="hint">Np. „Strzyżenie z modelowaniem”. Voucher wykorzystuje się jednorazowo.</span><input name="title" type="text" maxlength="80"></label>' +
      '<label id="svcValRow" hidden>Wartość usługi (zł) <span class="hint">Opcjonalnie, pokaże się na voucherze.</span><input name="svalue" type="number" inputmode="decimal" min="1" step="0.01"></label>' +
      '<label>Dla kogo <span class="hint">Opcjonalnie.</span><input name="recipient" type="text" maxlength="80"></label>' +
      '<label>Dedykacja <span class="hint">Opcjonalnie, do 200 znaków.</span><textarea name="message" maxlength="200"></textarea></label>' +
      '<label>Ważny do<input name="valid_until" type="date" value="' + until + '"></label>' +
      '<details><summary class="small"><b>Sprzedaż (widzi tylko lokal)</b></summary><div class="stack" style="margin-top:10px">' +
      '<label>Kto kupił<input name="buyer" type="text" maxlength="80"></label>' +
      '<label>Telefon kupującego<input name="buyer_phone" type="tel" maxlength="30"></label>' +
      '<div class="grid2"><label>Zapłacono (zł)<input name="price" type="number" inputmode="decimal" min="0" step="0.01"></label>' +
      '<label>Forma płatności<select name="paid_with"><option value="">wybierz</option>' + PAID.map((x) => '<option value="' + x[0] + '">' + x[1] + '</option>').join('') + '</select></label></div>' +
      '<p class="hint">Paragon lub fakturę wystawiasz jak przy zwykłej sprzedaży. O tym, kiedy nabić paragon za voucher, zdecyduje Twój księgowy.</p></div></details>' +
      '<p class="err" id="err" role="alert"></p><button class="btn btn--accent btn--big btn--block" type="submit">Wydaj voucher</button></form>';
    $('#back').addEventListener('click', () => go('vouchers'));
    const form = $('#nv');
    let kind = 'amount';
    $$('[data-k]').forEach((b) => b.addEventListener('click', () => {
      kind = b.dataset.k;
      $$('[data-k]').forEach((x) => x.setAttribute('aria-pressed', x === b));
      $('#valRow').hidden = kind !== 'amount'; $('#titleRow').hidden = kind !== 'service'; $('#svcValRow').hidden = kind !== 'service';
    }));
    const num = (x) => String(x || '').replace(',', '.').trim();
    form.amount.addEventListener('input', () => { if (!form.price.dataset.touched) form.price.value = form.amount.value; });
    form.price.addEventListener('input', () => { form.price.dataset.touched = '1'; });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(form), err = $('#err'); err.textContent = '';
      const p = { kind, title: kind === 'service' ? f.get('title') : '', value: num(kind === 'amount' ? f.get('amount') : f.get('svalue')),
        recipient: f.get('recipient'), message: f.get('message'), valid_until: f.get('valid_until'), buyer: f.get('buyer'), buyer_phone: f.get('buyer_phone'),
        price: num(f.get('price')), paid_with: f.get('paid_with') };
      if (kind === 'amount' && !(parseFloat(p.value) > 0)) return (err.textContent = 'Podaj kwotę vouchera.');
      if (kind === 'service' && String(p.title).trim().length < 2) return (err.textContent = 'Opisz usługę.');
      const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        const v = await rpc('create_voucher', { p_business: S.biz.id, p });
        S.newVoucher = { id: v.id, token: v.token };
        toast('Voucher wydany');
        go('voucher', v.id);
      } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
    });
  }

  async function showVoucher(id) {
    main.innerHTML = '<div class="spinner"></div>';
    let v;
    try { v = await rpc('get_voucher', { p_voucher: id }); } catch (e) { return fatal(e); }
    if (!v) return go('vouchers');
    const b = S.biz, active = v.state === 'active';
    const fresh = S.newVoucher && S.newVoucher.id === v.id ? S.newVoucher.token : null;
    const lastRedeem = S.canStamp && v.events[0] && v.events[0].kind === 'redeem' && Date.now() - new Date(v.events[0].created_at) < 86400000;
    const owner = S.role === 'owner';
    main.innerHTML =
      '<button class="btn btn--sm btn--ghost" id="back">← Vouchery</button>' +
      giftHtml(b, v) +
      (fresh ? '<div class="box box--accent"><b>Voucher gotowy</b><p class="small">Wyślij link (otworzy voucher w telefonie) albo wydrukuj go jako prezent.</p><div class="row">' +
        (v.buyer_phone ? '<a class="btn btn--primary" href="sms:' + esc(v.buyer_phone.replace(/\s/g, '')) + '?&body=' + encodeURIComponent('Voucher do ' + b.name + ': ' + voucherUrl(fresh)) + '">Wyślij SMS</a>' : '') +
        '<button class="btn" id="copy">Kopiuj link</button><button class="btn" id="print">Drukuj</button></div></div>' : '') +
      (active && S.canStamp ? (v.kind === 'amount'
        ? '<form class="box" id="use"><h2>Wykorzystaj</h2><label>Kwota do odliczenia (zł) <span class="hint">Na voucherze: ' + fmtMoney(v.balance) + '</span><input name="a" type="number" inputmode="decimal" min="0.01" step="0.01" max="' + v.balance + '" placeholder="np. ' + Math.min(100, Number(v.balance)) + '"></label>' +
          '<label>Za co <span class="hint">Opcjonalnie.</span><input name="note" type="text" maxlength="120"></label><button class="btn btn--accent btn--big btn--block">Odlicz z vouchera</button></form>'
        : '<div class="box"><h2>Wykorzystaj</h2><p class="small">Voucher na usługę: ' + esc(v.title) + '. Wykorzystuje się go w całości.</p><button class="btn btn--accent btn--big btn--block" id="useAll">Zrealizuj voucher</button></div>') : '') +
      (!active ? '<div class="box"><p><b>' + esc(VSTATE[v.state]) + '.</b> ' + (v.state === 'expired' ? 'Termin minął ' + esc(fmtDate(v.valid_until)) + '.' + (owner ? ' Możesz przedłużyć ważność poniżej.' : ' Właściciel lokalu może przedłużyć ważność.') : '') + '</p></div>' : '') +
      (lastRedeem ? '<button class="btn btn--sm btn--ghost" id="undo">Cofnij ostatnie wykorzystanie</button>' : '') +
      '<details class="box"><summary><b>Szczegóły i historia</b></summary><div class="stack small">' +
      [v.source === 'online' && 'Kupiony online (Stripe)', v.buyer && 'Kupił(a): ' + v.buyer, v.buyer_email && 'E-mail: ' + v.buyer_email, v.buyer_phone && 'Telefon: ' + v.buyer_phone, v.price != null && 'Zapłacono: ' + fmtMoney(v.price) + (v.paid_with && v.source !== 'online' ? ' (' + (PAID.find((x) => x[0] === v.paid_with) || [, v.paid_with])[1] + ')' : ''), 'Kod: ' + v.code].filter(Boolean).map((x) => '<div>' + esc(x) + '</div>').join('') +
      v.events.map((e) => '<div class="row row--between"><span>' + esc(voucherEventText(e)) + '</span><span class="muted">' + fmtShort(e.created_at) + '</span></div>').join('') + '</div></details>' +
      (!fresh && S.canStamp ? '<div class="row"><button class="btn btn--sm" id="link">Link dla klienta</button><button class="btn btn--sm" id="print">Drukuj</button></div>' : '') +
      (owner && (active || v.state === 'expired') ? '<form class="box" id="ext"><h3>Przedłuż ważność</h3><input name="d" type="date" min="' + v.valid_until + '"><button class="btn btn--sm">Przedłuż</button></form>' : '') +
      (owner && active ? '<button class="btn btn--sm btn--danger" id="cancel">Anuluj voucher (np. zwrot pieniędzy)</button>' : '');

    $('#back').addEventListener('click', () => go('vouchers'));
    const act = async (fn, args, msg) => {
      $$('button', main).forEach((x) => (x.disabled = true));
      try { await rpc(fn, args); toast(msg); showVoucher(id); }
      catch (e) { toast(e.message, true); $$('button', main).forEach((x) => (x.disabled = false)); }
    };
    const copyLink = async (token) => { const url = voucherUrl(token); try { await navigator.clipboard.writeText(url); toast('Link skopiowany'); } catch (e) { prompt('Link do vouchera:', url); } };
    const cp = $('#copy'); if (cp) cp.addEventListener('click', () => copyLink(fresh));
    const ln = $('#link'); if (ln) ln.addEventListener('click', async () => { try { copyLink(await rpc('voucher_link_token', { p_voucher: id })); } catch (e) { toast(e.message, true); } });
    const pr = $('#print'); if (pr) pr.addEventListener('click', () => window.print());
    const use = $('#use');
    if (use) use.addEventListener('submit', (e) => {
      e.preventDefault();
      const a = parseFloat(String(e.target.a.value).replace(',', '.'));
      if (!(a > 0)) return toast('Wpisz kwotę do odliczenia.', true);
      act('redeem_voucher', { p_voucher: id, p_amount: a, p_note: e.target.note.value }, 'Odliczono ' + fmtMoney(a));
    });
    const ua = $('#useAll'); if (ua) ua.addEventListener('click', () => act('redeem_voucher', { p_voucher: id, p_amount: null, p_note: null }, 'Voucher zrealizowany'));
    const un = $('#undo'); if (un) un.addEventListener('click', () => act('undo_voucher', { p_voucher: id }, 'Cofnięto ostatnie wykorzystanie'));
    const ex = $('#ext'); if (ex) ex.addEventListener('submit', (e) => { e.preventDefault(); if (!e.target.d.value) return toast('Wybierz nową datę.', true); act('extend_voucher', { p_voucher: id, p_until: e.target.d.value }, 'Ważność przedłużona'); });
    const cn = $('#cancel');
    if (cn) cn.addEventListener('click', () => {
      const note = prompt('Anulować voucher? Klient nie będzie mógł go wykorzystać. Powód (opcjonalnie):', '');
      if (note === null) return;
      act('cancel_voucher', { p_voucher: id, p_note: note }, 'Voucher anulowany');
    });
  }

  // ---------- sprzedaż voucherów online (Stripe) ----------

  const TERMS_TPL = [
    'Sprzedawca: {NAZWA}, [UZUPEŁNIJ: adres], [UZUPEŁNIJ: NIP, jeśli jest], e-mail: [UZUPEŁNIJ: e-mail], tel. [UZUPEŁNIJ: telefon].',
    'Voucher można wykorzystać w naszym lokalu do daty ważności podanej na voucherze. Voucher na kwotę można wykorzystywać w częściach. Voucher nie jest rezerwacją: termin ustal z nami telefonicznie lub wiadomością.',
    'Voucher działa na okaziciela: kto pokaże jego kod lub link, może go wykorzystać. Chroń link jak gotówkę.',
    'Odstąpienie od umowy: jako konsument możesz odstąpić od umowy bez podania przyczyny w ciągu 14 dni od zakupu. Wystarczy wysłać oświadczenie na adres e-mail podany wyżej (możesz skorzystać ze wzoru formularza z załącznika nr 2 do ustawy o prawach konsumenta). Zwrócimy pieniądze w ciągu 14 dni od otrzymania oświadczenia, tą samą metodą płatności, a voucher zostanie anulowany. Jeśli voucher został już częściowo wykorzystany, zwracamy niewykorzystaną część.',
    'Reklamacje: na adres e-mail podany wyżej. Odpowiadamy w ciągu 14 dni.',
    'Płatność obsługuje Stripe. Dowód zakupu: [UZUPEŁNIJ: np. paragon lub faktura wysyłane e-mailem na prośbę].',
  ].join('\n\n');

  async function showShop(refresh) {
    main.innerHTML = '<button class="btn btn--sm btn--ghost" id="back">← Vouchery</button><h1>Sprzedaż online</h1><div id="shop"><div class="spinner"></div></div>';
    $('#back').addEventListener('click', () => go('vouchers'));
    let st;
    try { st = refresh ? await W.fn('stripe-connect', { action: 'status', business_id: S.biz.id }) : await rpc('voucher_shop_settings', { p_business: S.biz.id }); }
    catch (e) { $('#shop').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; return; }
    const shopUrl = cardUrl(S.biz.slug).replace('?l=', '?kup=');
    const offers = st.offers.length ? st.offers : [{ kind: 'amount', value: 100 }, { kind: 'amount', value: 200 }];
    const row = (o) => '<div class="box" data-row style="gap:8px"><div class="row"><select name="kind" style="flex:1"><option value="amount"' + (o.kind === 'amount' ? ' selected' : '') + '>Na kwotę</option><option value="service"' + (o.kind === 'service' ? ' selected' : '') + '>Na usługę</option></select>' +
      '<input name="value" type="number" min="2" step="1" value="' + esc(o.value || '') + '" placeholder="cena zł" aria-label="Cena w złotych" style="width:96px"><button type="button" class="btn btn--sm btn--ghost" data-del aria-label="Usuń ofertę">✕</button></div>' +
      '<input name="title" type="text" maxlength="80" value="' + esc(o.title || '') + '" placeholder="Opis usługi, np. Strzyżenie z modelowaniem"' + (o.kind === 'service' ? '' : ' hidden') + '></div>';
    $('#shop').innerHTML =
      '<div class="box"><h2>1. Konto Stripe lokalu</h2>' +
      (!st.allowed ? '<p class="small">Sprzedaż voucherów jest w planie Pro.</p>' :
        st.ready ? '<p class="ok">Konto Stripe gotowe do przyjmowania płatności.</p><p class="small muted">Wypłaty, zwroty i potwierdzenia płatności ustawiasz w <a href="https://dashboard.stripe.com" target="_blank" rel="noopener">panelu Stripe</a>.</p>'
        : '<p class="small">Pieniądze z voucherów trafiają prosto na konto Twojego lokalu w Stripe. Ty jesteś sprzedawcą, Stripe pobiera swoją prowizję od płatności. Założenie konta zajmuje kilka minut (dane firmy i rachunek bankowy).</p>' +
          '<button class="btn btn--accent btn--block" id="onboard">' + (st.connected ? 'Dokończ zakładanie konta Stripe' : 'Połącz konto Stripe') + '</button>' +
          (st.connected ? '<button class="btn btn--sm" id="check">Sprawdź stan konta</button>' : '')) + '</div>' +
      '<form class="stack" id="shopForm"><div class="box"><h2>2. Oferta</h2><p class="small muted">Co klient może kupić. Cena to kwota do zapłaty; voucher kwotowy ma wartość równą cenie.</p><div class="stack" id="rows">' + offers.map(row).join('') + '</div>' +
      '<button type="button" class="btn btn--sm" id="addRow">+ Dodaj ofertę</button></div>' +
      '<div class="box"><h2>3. Warunki sprzedaży</h2><p class="small muted">Pokażą się kupującemu przed płatnością. Opisz np. zwroty i odstąpienie od umowy (zakup przez internet), ważność i sposób realizacji. Treść warto sprawdzić z księgowym lub prawnikiem.</p><textarea name="terms" maxlength="2000" rows="6">' + esc(st.terms || '') + '</textarea>' +
        '<button type="button" class="btn btn--sm" id="termsTpl">Wstaw wzór</button><p class="small muted">Wzór to punkt wyjścia, nie porada prawna. Uzupełnij pola w nawiasach kwadratowych.</p></div>' +
      '<div class="box"><label class="check"><input type="checkbox" name="enabled"' + (st.enabled ? ' checked' : '') + (st.ready ? '' : ' disabled') + '><span><b>Sprzedaję vouchery online</b><br><span class="small muted">Na karcie klienta pojawi się przycisk „Kup voucher”.</span></span></label>' +
      (st.live ? '<p class="small">Link do sklepu: <a href="' + esc(shopUrl) + '" target="_blank">' + esc(shopUrl) + '</a></p><button type="button" class="btn btn--sm" id="copyShop">Kopiuj link do sklepu</button>' : '') + '</div>' +
      '<p class="err" id="err" role="alert"></p><button class="btn btn--accent btn--big btn--block">Zapisz</button></form>';

    const ob = $('#onboard');
    if (ob) ob.addEventListener('click', async () => {
      ob.disabled = true;
      try { const r = await W.fn('stripe-connect', { action: 'onboard', business_id: S.biz.id }); location.href = r.url; }
      catch (e) { toast(e.message, true); ob.disabled = false; }
    });
    const ck = $('#check'); if (ck) ck.addEventListener('click', () => showShop(true));
    $('#termsTpl').addEventListener('click', () => {
      const t = $('#shopForm').terms;
      if (t.value.trim() && !confirm('Zastąpić obecne warunki wzorem?')) return;
      t.value = TERMS_TPL.replace('{NAZWA}', () => S.biz.name || '[UZUPEŁNIJ: nazwa firmy]'); t.focus();
    });
    const cs = $('#copyShop'); if (cs) cs.addEventListener('click', () => navigator.clipboard.writeText(shopUrl).then(() => toast('Link skopiowany')));
    const rows = $('#rows');
    const bindRows = () => $$('[data-row]', rows).forEach((r) => {
      r.querySelector('[name=kind]').onchange = (e) => { r.querySelector('[name=title]').hidden = e.target.value !== 'service'; };
      r.querySelector('[data-del]').onclick = () => r.parentNode.removeChild(r);
    });
    bindRows();
    $('#addRow').addEventListener('click', () => {
      if ($$('[data-row]', rows).length >= 8) return toast('Najwyżej 8 ofert.', true);
      rows.insertAdjacentHTML('beforeend', row({ kind: 'amount', value: '' })); bindRows();
    });
    $('#shopForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const list = $$('[data-row]', rows).map((r) => {
        const kind = r.querySelector('[name=kind]').value, value = +String(r.querySelector('[name=value]').value).replace(',', '.');
        return kind === 'service' ? { kind, value, title: r.querySelector('[name=title]').value.trim() } : { kind, value };
      }).filter((o) => o.value);
      if (f.enabled.checked && /\[UZUPEŁNIJ/.test(f.terms.value)) { $('#err').textContent = 'Uzupełnij w warunkach sprzedaży pola oznaczone [UZUPEŁNIJ].'; return; }
      if (f.enabled.checked && !f.terms.value.trim()) { $('#err').textContent = 'Wpisz warunki sprzedaży (możesz zacząć od wzoru).'; return; }
      try {
        await rpc('set_voucher_shop', { p_business: S.biz.id, p: { offers: list, enabled: f.enabled.checked, terms: f.terms.value } });
        const b = (await rpc('my_businesses')).find((x) => x.business.id === S.biz.id);
        if (b) { S.biz = b.business; S.info = b; }
        toast('Zapisano'); showShop();
      } catch (ex) { $('#err').textContent = ex.message; toast(ex.message, true); }
    });
  }

  // ---------- skaner QR ----------

  function loadJsQR() {
    if (window.jsQR) return Promise.resolve();
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/jsQR.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  }

  async function startScan() {
    let stream, stopped = false;
    const ov = document.createElement('div');
    ov.className = 'scanner';
    ov.innerHTML = '<video playsinline muted></video><div class="scanner__frame"><div></div></div><div class="scanner__bar"><button class="btn btn--big">Zamknij</button></div>';
    document.body.appendChild(ov);
    const stop = (code) => {
      stopped = true;
      if (stream) stream.getTracks().forEach((t) => t.stop());
      ov.remove();
      if (code) openByCode(code); else go('clients');
    };
    ov.querySelector('button').addEventListener('click', () => stop());
    try {
      await loadJsQR();
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch (e) {
      stop();
      return toast('Nie mam dostępu do aparatu. Wpisz kod ręcznie albo zezwól na aparat w ustawieniach przeglądarki.', true);
    }
    const video = ov.querySelector('video');
    video.srcObject = stream;
    await video.play().catch(() => {});
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
    const tick = () => {
      if (stopped) return;
      if (video.readyState >= 2) {
        const w = Math.min(640, video.videoWidth), h = Math.round(video.videoHeight * (w / video.videoWidth));
        canvas.width = w; canvas.height = h;
        ctx.drawImage(video, 0, 0, w, h);
        const r = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
        if (r && r.data) { if (navigator.vibrate) navigator.vibrate(80); return stop(r.data); }
      }
      requestAnimationFrame(tick);
    };
    tick();
  }

  // ---------- ustawienia karty ----------

  function showSettings() {
    if (S.role !== 'owner') {
      main.innerHTML = header() + '<div class="box"><p>Ustawienia karty może zmieniać tylko właściciel lokalu.</p></div>';
      return bindHeader();
    }
    const b = S.biz, rw = rewardsOf(b);
    const rewardRow = (r, i) => '<div class="row" data-rw><input type="number" min="1" max="20" value="' + (r ? r.at : '') + '" aria-label="Nagroda ' + (i + 1) + ': numer pieczątki" style="width:80px" name="rat"><input type="text" maxlength="40" value="' + esc(r ? r.label : '') + '" aria-label="Nagroda ' + (i + 1) + ': opis" placeholder="np. Kawa gratis" style="flex:1" name="rlabel"></div>';
    main.innerHTML = header() +
      '<div id="preview"></div>' +
      '<form class="stack" id="set" novalidate>' +
      '<div class="box"><h2>Wygląd</h2>' +
      '<label>Nazwa lokalu<input name="name" type="text" maxlength="80" value="' + esc(b.name) + '"></label>' +
      '<label>Branża<select name="category">' + CATEGORIES.map((c) => '<option value="' + c[0] + '"' + (c[0] === b.category ? ' selected' : '') + '>' + c[1] + '</option>').join('') + '</select></label>' +
      '<div class="stack"><b class="small">Logo</b><div class="row">' + logoHtml(b, 'head__logo') + '<label class="btn btn--sm" style="flex-direction:row">Wgraj logo<input type="file" id="logo" accept="image/png,image/jpeg,image/webp" hidden></label>' + (b.logo_url ? '<button class="btn btn--sm btn--ghost" type="button" id="nologo">Usuń</button>' : '') + '</div><p class="hint">Kwadratowe, PNG lub JPG, do 1 MB.</p></div>' +
      '<div class="grid2"><label>Kolor karty<input name="color_bg" type="color" value="' + b.color_bg + '"></label><label>Kolor pieczątek<input name="color_accent" type="color" value="' + b.color_accent + '"></label></div></div>' +
      '<div class="box"><h2>Pieczątki, promocje i nagrody</h2>' +
      '<label>Za co pieczątka<select name="stamp_mode"><option value="visit"' + (b.stamp_mode === 'visit' ? ' selected' : '') + '>Za każdą wizytę / zakup</option><option value="amount"' + (b.stamp_mode === 'amount' ? ' selected' : '') + '>Za kwotę zakupu</option></select></label>' +
      '<label id="amtRow"' + (b.stamp_mode === 'amount' ? '' : ' hidden') + '>1 pieczątka za każde (zł)<input name="amount_per_stamp" type="number" min="1" step="1" value="' + (b.amount_per_stamp || 30) + '"></label>' +
      '<label>Ile pieczątek na karcie<input name="stamps_goal" type="number" min="3" max="20" value="' + b.stamps_goal + '"></label>' +
      '<div class="stack"><b class="small">Nagrody <span class="hint">(numer pieczątki i co klient dostaje; ostatnia pieczątka musi mieć nagrodę)</span></b>' + [0, 1, 2, 3].map((i) => rewardRow(rw[i], i)).join('') + '</div>' +
      '<label>Prezent urodzinowy <span class="hint">Puste = bez prezentu. Np. „−20% w dniu urodzin”.</span><input name="bday_reward" type="text" maxlength="60" value="' + esc(b.bday_reward || '') + '"></label>' +
      '<label class="check"><input type="checkbox" name="promo_enabled"' + (b.promo_enabled ? ' checked' : '') + '><span><b>Aktywna akcja / podwójne pieczątki w lokalu</b></span></label>' +
      '<label>Opis akcji dla klientów i obsługi<input name="promo_text" type="text" maxlength="160" value="' + esc(b.promo_text || '') + '" placeholder="np. Wtorek–środa: podwójne pieczątki!"></label></div>' +
      '<div class="box"><h2>Vouchery</h2><label>Ważność nowych voucherów (miesiące) <span class="hint">Przy wydawaniu możesz ustawić inną datę.</span><input name="voucher_months" type="number" min="1" max="60" value="' + (b.voucher_months || 12) + '"></label></div>' +
      '<div class="box"><h2>Kontakt i opinie na karcie</h2><p class="hint">Puste pola się nie pokażą.</p>' +
      '<label>Link do opinii w Google <span class="hint">Klienci dający 4–5 ★ zostaną przekierowani tutaj; 1–3 ★ trafi prywatnie do Ciebie.</span><input name="google_review_url" type="url" value="' + esc(b.google_review_url || '') + '" placeholder="https://g.page/r/.../review"></label>' +
      '<label>Rezerwacje (np. link do Booksy)<input name="booking_url" type="url" value="' + esc(b.booking_url || '') + '" placeholder="https://"></label>' +
      '<label>Telefon<input name="phone" type="tel" value="' + esc(b.phone || '') + '"></label>' +
      '<label>Adres<input name="address" type="text" value="' + esc(b.address || '') + '"></label>' +
      '<label>Instagram<input name="instagram_url" type="url" value="' + esc(b.instagram_url || '') + '" placeholder="https://instagram.com/…"></label>' +
      '<label>Facebook<input name="facebook_url" type="url" value="' + esc(b.facebook_url || '') + '" placeholder="https://facebook.com/…"></label>' +
      '<label>Strona www<input name="website_url" type="url" value="' + esc(b.website_url || '') + '" placeholder="https://"></label></div>' +
      '<p class="err" id="err" role="alert"></p><button class="btn btn--accent btn--big btn--block">Zapisz</button></form>' +
      '<div id="refSet"></div>';
    bindHeader();
    loadRefSettings();
    const form = $('#set');

    const collect = () => {
      const f = new FormData(form);
      const rewards = $$('[data-rw]', form).map((r) => ({ at: +r.querySelector('[name=rat]').value, label: r.querySelector('[name=rlabel]').value.trim() })).filter((r) => r.at && r.label);
      const p = {};
      ['name', 'category', 'color_bg', 'color_accent', 'stamp_mode', 'bday_reward', 'booking_url', 'phone', 'address', 'instagram_url', 'facebook_url', 'website_url'].forEach((k) => (p[k] = String(f.get(k) || '').trim()));
      p.stamps_goal = +f.get('stamps_goal');
      p.voucher_months = String(f.get('voucher_months') || '');
      p.amount_per_stamp = p.stamp_mode === 'amount' ? String(f.get('amount_per_stamp') || '') : '';
      p.rewards = rewards;
      return p;
    };
    const preview = () => {
      const p = collect();
      const fake = Object.assign({}, S.biz, p, { stamps_goal: Math.min(20, Math.max(3, p.stamps_goal || 10)), rewards: p.rewards.length ? p.rewards : S.biz.rewards });
      applyTheme(fake);
      const demo = Math.max(0, Math.floor(fake.stamps_goal / 2) - 1);
      $('#preview').innerHTML = '<p class="small muted">Podgląd karty klienta</p><div class="lcard"><div class="lcard__top">' + logoHtml(fake, 'lcard__logo') + '<div><div class="lcard__name">' + esc(fake.name) + '</div><div class="lcard__who">Anna</div></div></div>' + stampGrid(fake, demo) + '<div class="lcard__msg">' + esc(safeProgress(fake, demo)) + '</div></div>';
      $('#amtRow').hidden = p.stamp_mode !== 'amount';
    };
    form.addEventListener('input', preview);
    preview();

    $('#logo').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > 1048576) return toast('Logo jest za duże (maks. 1 MB).', true);
      const ext = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
      const path = S.biz.id + '/logo-' + Date.now() + '.' + ext;
      const { error } = await sb.storage.from('logos').upload(path, file, { upsert: true, contentType: file.type });
      if (error) return toast('Nie udało się wgrać logo: ' + error.message, true);
      const url = sb.storage.from('logos').getPublicUrl(path).data.publicUrl;
      await save({ logo_url: url }, 'Logo zapisane');
    });
    const nl = $('#nologo'); if (nl) nl.addEventListener('click', () => save({ logo_url: '' }, 'Logo usunięte'));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      const gUrl = String(f.get('google_review_url') || '').trim();
      const promoOn = Boolean(f.get('promo_enabled'));
      const promoTxt = String(f.get('promo_text') || '').trim();
      await save(collect(), 'Zapisano', gUrl, { promoOn, promoTxt });
    });

    async function save(p, msg, gUrl, promoObj) {
      $('#err').textContent = '';
      try {
        if (typeof gUrl === 'string') {
          const savedUrl = await rpc('set_google_review_url', { p_business: S.biz.id, p_url: gUrl });
          S.biz.google_review_url = savedUrl;
          S.info.business.google_review_url = savedUrl;
        }
        if (promoObj && typeof promoObj.promoOn === 'boolean') {
          const pr = await rpc('set_business_promo', {
            p_business: S.biz.id,
            p_enabled: promoObj.promoOn,
            p_text: promoObj.promoTxt || ''
          });
          S.biz.promo_enabled = Boolean(pr?.promo_enabled);
          S.biz.promo_text = String(pr?.promo_text || '');
          S.info.business.promo_enabled = S.biz.promo_enabled;
          S.info.business.promo_text = S.biz.promo_text;
        }
        const b2 = await rpc('update_business', { p_business: S.biz.id, p });
        if (typeof gUrl === 'string') b2.google_review_url = S.biz.google_review_url;
        if (promoObj) {
          b2.promo_enabled = S.biz.promo_enabled;
          b2.promo_text = S.biz.promo_text;
        }
        S.biz = b2; S.info.business = b2;
        if (CFG.GOOGLE_WALLET) W.fn('google-wallet', { action: 'class', business_id: b2.id }).catch(() => {});
        toast(msg);
        showSettings();
      } catch (ex) { $('#err').textContent = ex.message; toast(ex.message, true); }
    }
  }
  function safeProgress(b, s) { try { return progress(b, s).head; } catch (e) { return ''; } }

  // ---------- więcej: zespół, plakat, statystyki ----------

  async function showMore() {
    main.innerHTML = header() +
      '<div class="stats" id="stats"><div class="spinner"></div></div>' +
      '<div class="list">' +
      '<button class="item" data-go2="poster"><div class="grow"><div class="item__name">Plakat z kodem QR</div><div class="item__sub">Do wydruku przy kasie i link do karty</div></div></button>' +
      '<button class="item" data-go2="reviews"><div class="grow"><div class="item__name">Opinie klientów</div><div class="item__sub">Oceny wizyt, prywatne uwagi i przekierowania na Google</div></div></button>' +
      '<button class="item" data-go2="referrals"><div class="grow"><div class="item__name">Program poleceń</div><div class="item__sub">Kto kogo polecił i czy już był</div></div></button>' +
      '<button class="item" data-go2="push"><div class="grow"><div class="item__name">Powiadomienia Web Push</div><div class="item__sub">Wyślij wiadomość do klientów z włączonym powiadomieniem</div></div></button>' +
      '<button class="item" data-go2="suggest"><div class="grow"><div class="item__name">Czego Ci brakuje?</div><div class="item__sub">Zaproponuj funkcję. Czytamy każde zgłoszenie</div></div></button>' +
      '<button class="item" data-go2="team"><div class="grow"><div class="item__name">Zespół</div><div class="item__sub">Konta pracowników</div></div></button>' +
      '<button class="item" id="addBiz"><div class="grow"><div class="item__name">Dodaj kolejny lokal</div></div></button>' +
      (S.list.length > 1 ? '<button class="item" id="sw"><div class="grow"><div class="item__name">Zmień lokal</div></div></button>' : '') +
      '<a class="item" href="admin.html" id="adm" hidden><div class="grow"><div class="item__name">Administracja usługi</div></div></a>' +
      '<button class="item" id="out"><div class="grow"><div class="item__name">Wyloguj</div><div class="item__sub">' + esc(S.user ? S.user.email : '') + '</div></div></button>' +
      '</div>' + (CFG.CONTACT_EMAIL ? '<p class="small muted center">Pomoc: <a href="mailto:' + esc(CFG.CONTACT_EMAIL) + '">' + esc(CFG.CONTACT_EMAIL) + '</a></p>' : '');
    bindHeader();
    $$('[data-go2]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go2)));
    $('#addBiz').addEventListener('click', () => showCreate());
    const sw = $('#sw'); if (sw) sw.addEventListener('click', showSwitch);
    $('#out').addEventListener('click', () => sb.auth.signOut());
    rpc('is_admin').then((a) => { if (a) $('#adm').hidden = false; }).catch(() => {});
    try {
      const s = await rpc('business_stats', { p_business: S.biz.id });
      const st = $('#stats'); if (!st) return;
      st.innerHTML = [['Klientów z kartą', s.cards], ['Nowych kart (30 dni)', s.new_30], ['Pieczątek (30 dni)', s.stamps_30], ['Powracających (30 dni)', s.returning_30]].map((x) => '<div class="stat"><b>' + x[1] + '</b><span>' + x[0] + '</span></div>').join('');
    } catch (e) { const st = $('#stats'); if (st) st.innerHTML = ''; }
  }

  // ---------- opinie klientów ----------

  async function showReviews() {
    main.innerHTML =
      '<button class="btn btn--sm btn--ghost" id="back">← Więcej</button>' +
      '<h1>Opinie klientów</h1>' +
      '<p class="small muted">Oceny 4–5 ★ kierują klienta do wizytówki Google (jeśli link jest uzupełniony w zakładce Karta). Oceny 1–3 ★ trafiają tylko tutaj jako prywatna wiadomość.</p>' +
      '<div id="reviewsBox"><div class="spinner"></div></div>';
    $('#back').addEventListener('click', () => go('more'));

    try {
      const rows = await rpc('list_card_reviews', { p_business: S.biz.id, p_limit: 50 });
      const box = $('#reviewsBox');
      if (!box) return;
      if (!Array.isArray(rows) || !rows.length) {
        box.innerHTML = '<div class="box center muted">Brak jeszcze opinii od klientów. Gdy klient zdobędzie pieczątkę, zobaczy na karcie prośbę o ocenę wizyty.</div>';
        return;
      }
      const total = rows.length;
      const avg = (rows.reduce((sum, r) => sum + Number(r.rating || 0), 0) / total).toFixed(1);
      const priv = rows.filter((r) => Number(r.rating) <= 3).length;
      const gCount = rows.filter((r) => r.redirected_google).length;

      box.innerHTML =
        '<div class="stats">' +
          '<div class="stat"><b>' + avg + ' ★</b><span>Średnia ocen</span></div>' +
          '<div class="stat"><b>' + total + '</b><span>Wszystkich ocen</span></div>' +
          '<div class="stat"><b>' + gCount + '</b><span>Przekierowań na Google</span></div>' +
          '<div class="stat"><b>' + priv + '</b><span>Prywatnych uwag (1–3 ★)</span></div>' +
        '</div>' +
        '<div class="list">' +
        rows.map((r) =>
          '<button class="item" data-card="' + r.card_id + '">' +
            '<div class="item__av">' + esc(initials(r.client_name || 'K')) + '</div>' +
            '<div class="grow">' +
              '<div class="item__name">' + esc(r.client_name || 'Klient') + ' · ' + '★'.repeat(Number(r.rating || 0)) + '☆'.repeat(Math.max(0, 5 - Number(r.rating || 0))) + '</div>' +
              '<div class="item__sub">' + fmtShort(r.created_at) + (r.client_phone ? ' · ' + esc(r.client_phone) : '') + (r.redirected_google ? ' · przekierowano do Google' : Number(r.rating) <= 3 ? ' · uwaga prywatna' : '') + '</div>' +
              (r.comment ? '<div class="small" style="margin-top:4px;white-space:pre-line">' + esc(r.comment) + '</div>' : '') +
            '</div>' +
          '</button>'
        ).join('') +
        '</div>';

      $$('[data-card]', box).forEach((b) => b.addEventListener('click', () => go('card', b.dataset.card)));
    } catch (e) {
      const box = $('#reviewsBox');
      if (box) box.innerHTML = '<p class="err">' + esc(e.message) + '</p>';
    }
  }

  // ---------- powiadomienia web push ----------

  function showPush() {
    main.innerHTML =
      '<button class="btn btn--sm btn--ghost" id="back">← Więcej</button>' +
      '<h1>Powiadomienia Web Push</h1>' +
      '<p class="small muted">Wiadomość trafi do klientów <b>' + esc(S.biz.name) + '</b>, którzy włączyli powiadomienia na swojej karcie.</p>' +
      '<div style="margin:12px 0;padding:10px 12px;border-radius:10px;background:#F6F3EC;border:1px solid #E2DDD3;font-size:.86rem;color:#3E3A33;">' +
      'Aktywni odbiorcy w wybranej grupie: <strong id="pushActiveCount">…</strong>' +
      '</div>' +
      '<div class="box stack">' +
      '<b class="small">Szybkie szablony</b>' +
      '<div class="row" style="flex-wrap:wrap;gap:6px" id="pushTemplates">' +
      PUSH_TEMPLATES.map((t, i) => '<button type="button" class="btn btn--sm" data-tpl="' + i + '">' + esc(t.label) + '</button>').join('') +
      '</div>' +
      '</div>' +
      '<form class="box stack" id="pushForm" novalidate>' +
      '<label>Grupa odbiorców<select name="audience" id="pushAudience">' +
      PUSH_AUDIENCES.map((a) => '<option value="' + a[0] + '">' + a[1] + '</option>').join('') +
      '</select></label>' +
      '<label>Tytuł powiadomienia<input name="title" type="text" maxlength="80" required placeholder="np. Wolne terminy na manicure w tym tygodniu"></label>' +
      '<label>Treść wiadomości<textarea name="body" maxlength="240" rows="3" required placeholder="np. Zapisz się teraz i odbierz +1 pieczątkę za wizytę!"></textarea></label>' +
      '<label>Link po kliknięciu (opcjonalnie)<input name="url" type="url" value="' + esc(cardUrl(S.biz.slug)) + '"></label>' +
      '<p class="err" id="pushErr" role="alert"></p>' +
      '<button class="btn btn--accent btn--big btn--block" type="submit">Wyślij powiadomienie</button>' +
      '</form>' +
      '<div class="box stack" id="pushHistoryBox"><h2>Ostatnie wysyłki</h2><div id="pushHistoryList"><div class="spinner"></div></div></div>';

    let audienceCounts = null;

    const renderAudienceCount = () => {
      const el = $('#pushActiveCount');
      const sel = $('#pushAudience');
      if (!el || !sel) return;
      const key = sel.value || 'all';
      if (audienceCounts && typeof audienceCounts[key] === 'number') {
        el.textContent = String(audienceCounts[key]);
      } else if (audienceCounts && typeof audienceCounts.all === 'number' && key === 'all') {
        el.textContent = String(audienceCounts.all);
      } else {
        el.textContent = '0';
      }
    };

    const refreshCounts = async () => {
      const el = $('#pushActiveCount');
      if (!el || !S.biz?.id) return;
      try {
        const res = await rpc('push_audience_counts', { p_business: S.biz.id });
        if (res && typeof res === 'object') {
          audienceCounts = res;
          renderAudienceCount();
          return;
        }
      } catch (e) {}
      try {
        const fallback = await rpc('push_subscribers_count', { p_business: S.biz.id });
        audienceCounts = { all: Number(fallback ?? 0) };
        renderAudienceCount();
      } catch (e) {
        audienceCounts = { all: 0 };
        renderAudienceCount();
      }
    };

    const loadHistory = async () => {
      const box = $('#pushHistoryList');
      if (!box || !S.biz?.id) return;
      try {
        const rows = await rpc('list_push_campaigns', { p_business: S.biz.id, p_limit: 12 });
        if (!Array.isArray(rows) || !rows.length) {
          box.innerHTML = '<p class="small muted">Nie wysłano jeszcze żadnego powiadomienia.</p>';
          return;
        }
        box.innerHTML = '<div class="list">' + rows.map((r) =>
          '<div class="item"><div class="grow">' +
            '<div class="item__name">' + esc(r.title) + '</div>' +
            '<div class="item__sub">' + esc(AUDIENCE_LABEL[r.audience] || r.audience) + ' · ' + fmtShort(r.created_at) + ' · wysłano: ' + Number(r.sent_count || 0) + (Number(r.failed_count || 0) ? ' / błędy: ' + Number(r.failed_count) : '') + '</div>' +
            '<div class="small muted" style="margin-top:4px">' + esc(r.body) + '</div>' +
          '</div></div>'
        ).join('') + '</div>';
      } catch (e) {
        box.innerHTML = '<p class="small muted">Historia wysyłek będzie dostępna po uruchomieniu skryptu SQL dla <code>push_campaigns</code>.</p>';
      }
    };

    refreshCounts();
    loadHistory();

    $$('[data-tpl]').forEach((b) => b.addEventListener('click', () => {
      const tpl = PUSH_TEMPLATES[+b.dataset.tpl];
      const f = $('#pushForm');
      if (!tpl || !f) return;
      if (tpl.audience) f.audience.value = tpl.audience;
      f.title.value = tpl.title;
      f.body.value = tpl.body;
      renderAudienceCount();
      toast('Wstawiono szablon: ' + tpl.label);
    }));

    $('#pushAudience').addEventListener('change', renderAudienceCount);
    $('#back').addEventListener('click', () => go('more'));

    $('#pushForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const err = $('#pushErr');
      const btn = f.querySelector('button[type=submit]');
      const audience = String(f.audience.value || 'all');
      const title = String(f.title.value || '').trim();
      const body = String(f.body.value || '').trim();
      const url = String(f.url.value || '').trim();

      err.textContent = '';
      if (!title) return (err.textContent = 'Wpisz tytuł powiadomienia.');
      if (!body) return (err.textContent = 'Wpisz treść wiadomości.');

      btn.disabled = true;
      try {
        const res = await W.fn('send-push', {
          business_id: S.biz.id,
          audience,
          title,
          body,
          url: url || cardUrl(S.biz.slug)
        });
        const sent = typeof res?.sent === 'number' ? res.sent : 0;
        const failed = typeof res?.failed === 'number' ? res.failed : 0;
        const total = typeof res?.total === 'number' ? res.total : sent;
        await rpc('log_push_campaign', {
          p_business: S.biz.id,
          p_audience: audience,
          p_title: title,
          p_body: body,
          p_url: url || cardUrl(S.biz.slug),
          p_sent: sent,
          p_failed: failed,
          p_total: total
        }).catch(() => {});
        toast('Powiadomienie wysłane (wysłano: ' + sent + ')');
        f.reset();
        f.audience.value = audience;
        f.url.value = cardUrl(S.biz.slug);
        refreshCounts();
        loadHistory();
      } catch (ex) {
        err.textContent = ex.message || 'Nie udało się wysłać powiadomienia.';
      } finally {
        btn.disabled = false;
      }
    });
  }

  function showPoster() {
    const url = cardUrl(S.biz.slug), b = S.biz;
    const rw = rewardsOf(b);
    main.innerHTML = '<button class="btn btn--sm btn--ghost" id="back">← Więcej</button>' +
      '<div class="poster">' + logoHtml(b, 'head__logo') + '<div class="poster__title">' + esc(b.name) + '</div><div><b>Zbieraj pieczątki w telefonie</b></div>' + qrSvg(url) +
      '<div>' + esc(rw.map((r) => r.at + '. pieczątka: ' + r.label).join(' · ')) + '</div><div class="small">Zeskanuj aparatem telefonu i załóż kartę w 20 sekund.<br>Bez instalowania aplikacji.</div></div>' +
      '<div class="row"><button class="btn btn--primary" id="print">Drukuj plakat</button><button class="btn" id="copy">Kopiuj link</button></div>' +
      '<p class="small muted">Link do karty: <a href="' + esc(url) + '" target="_blank">' + esc(url) + '</a>. Wklej go na Instagram, Facebook i do Booksy.</p>';
    $('#back').addEventListener('click', () => go('more'));
    $('#print').addEventListener('click', () => window.print());
    $('#copy').addEventListener('click', () => navigator.clipboard.writeText(url).then(() => toast('Link skopiowany')));
  }

  async function showTeam() {
    main.innerHTML = '<button class="btn btn--sm btn--ghost" id="back">← Więcej</button><h1>Zespół</h1><div id="team"><div class="spinner"></div></div>' +
      (S.role === 'owner' ? '<form class="box" id="add"><h3>Dodaj pracownika</h3><p class="small muted">Pracownik najpierw zakłada konto w tym panelu („Załóż konto lokalu”, bez tworzenia lokalu), a potem wpisujesz tu jego e-mail.</p><input name="email" type="email" placeholder="e-mail pracownika" required><button class="btn btn--accent">Dodaj</button></form>' : '');
    $('#back').addEventListener('click', () => go('more'));
    const render = (rows) => {
      $('#team').innerHTML = '<div class="list">' + rows.map((r) => '<div class="item"><div class="grow"><div class="item__name">' + esc(r.email) + (r.me ? ' (Ty)' : '') + '</div><div class="item__sub">' + (r.role === 'owner' ? 'Właściciel · dodaje pieczątki' : 'Pracownik' + (r.can_stamp ? ' · dodaje pieczątki' : ' · tylko podgląd')) + '</div>' +
        (S.role === 'owner' && r.role === 'staff' ? '<label class="check small"><input type="checkbox" data-can="' + r.user_id + '"' + (r.can_stamp ? ' checked' : '') + '><span>Może dodawać pieczątki i wydawać nagrody</span></label>' : '') + '</div>' +
        (S.role === 'owner' && r.role === 'staff' ? '<button class="btn btn--sm btn--danger" data-rm="' + r.user_id + '">Usuń</button>' : '') + '</div>').join('') + '</div>';
      $$('[data-can]', box).forEach((b) => b.addEventListener('change', async () => {
        try { render(await rpc('set_staff_stamp', { p_business: S.biz.id, p_user: b.dataset.can, p_can: b.checked })); toast(b.checked ? 'Pracownik może dodawać pieczątki' : 'Pracownik ma tylko podgląd'); } catch (e) { toast(e.message, true); }
      }));
      $$('[data-rm]', box).forEach((b) => b.addEventListener('click', async () => {
        if (!confirm('Odebrać dostęp do panelu?')) return;
        try { render(await rpc('remove_staff', { p_business: S.biz.id, p_user: b.dataset.rm })); } catch (e) { toast(e.message, true); }
      }));
    };
    try { render(await rpc('list_team', { p_business: S.biz.id })); } catch (e) { $('#team').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; }
    const add = $('#add');
    if (add) add.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { render(await rpc('add_staff', { p_business: S.biz.id, p_email: e.target.email.value })); e.target.reset(); toast('Pracownik dodany'); } catch (ex) { toast(ex.message, true); }
    });
  }

  // ---------- sugestie funkcji ----------

  const SUG_STATUS = { new: 'wysłane', read: 'przeczytane', done: 'zrobione' };
  const sugLabel = (k) => (W.SUGGEST_TOPICS.find((t) => t[0] === k) || [k, k])[1];

  async function showSuggest() {
    main.innerHTML = '<button class="btn btn--sm btn--ghost" id="back">← Więcej</button><h1>Czego Ci brakuje?</h1>' +
      '<p class="muted">Zaznacz, co by Ci się przydało, albo napisz własnymi słowami. Na tej podstawie decydujemy, co dodać w pierwszej kolejności.</p>' +
      '<form class="box stack" id="sug">' +
      W.SUGGEST_TOPICS.map((t) => '<label class="check"><input type="checkbox" name="t" value="' + t[0] + '"><span><b>' + esc(t[1]) + '</b><br><span class="small muted">' + esc(t[2]) + '</span></span></label>').join('') +
      '<label>Twoja propozycja lub uwagi (opcjonalnie)<textarea name="msg" maxlength="1000" rows="4" placeholder="Np. czego używasz dziś zamiast tego, co jest niewygodne"></textarea></label>' +
      '<p class="err" id="sugErr" role="alert"></p><button class="btn btn--accent btn--big btn--block">Wyślij</button></form>' +
      '<div id="mine"></div>';
    $('#back').addEventListener('click', () => go('more'));
    const renderMine = (rows) => {
      const box = $('#mine'); if (!box) return;
      box.innerHTML = rows.length ? '<h3>Twoje zgłoszenia</h3><div class="list">' + rows.map((r) => '<div class="item"><div class="grow"><div class="item__name">' +
        esc(r.topics.map(sugLabel).join(', ') || 'Własna propozycja') + '</div>' + (r.message ? '<div class="item__sub">' + esc(r.message) + '</div>' : '') +
        '<div class="item__sub">' + fmtShort(r.created_at) + '</div></div><span class="tag' + (r.status === 'new' ? '' : ' tag--accent') + '">' + SUG_STATUS[r.status] + '</span></div>').join('') + '</div>' : '';
    };
    rpc('suggest_mine', { p_business: S.biz.id }).then(renderMine).catch(() => {});
    $('#sug').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target, btn = f.querySelector('button');
      const topics = $$('[name=t]:checked', f).map((x) => x.value);
      if (!topics.length && !f.msg.value.trim()) { $('#sugErr').textContent = 'Zaznacz coś z listy albo napisz kilka słów.'; return; }
      btn.disabled = true; $('#sugErr').textContent = '';
      try {
        renderMine(await rpc('suggest_submit', { p_business: S.biz.id, p_topics: topics, p_message: f.msg.value }));
        f.reset(); toast('Dziękujemy! Zgłoszenie wysłane');
      } catch (ex) { $('#sugErr').textContent = ex.message; }
      btn.disabled = false;
    });
  }

  const _showCreate = showCreate;
  showCreate = function () {
    if (!S.list.length && !S._askedCreate) {
      S._askedCreate = true;
      nav.hidden = true;
      main.innerHTML = '<div class="box" style="margin-top:8vh"><h1>Witaj!</h1><p>Zakładasz kartę dla swojego lokalu, czy pracujesz w lokalu, który już ją ma?</p>' +
        '<button class="btn btn--accent btn--big btn--block" id="own">Zakładam kartę dla mojego lokalu</button>' +
        '<button class="btn btn--block" id="emp">Jestem pracownikiem</button></div>';
      $('#own').addEventListener('click', () => _showCreate());
      $('#emp').addEventListener('click', () => {
        main.innerHTML = '<div class="box" style="margin-top:8vh"><h1>Prawie gotowe</h1><p>Poproś właściciela lokalu, żeby dodał Cię w panelu (Więcej → Zespół) po adresie <b>' + esc(S.user.email) + '</b>. Potem odśwież tę stronę.</p><button class="btn btn--accent" onclick="location.reload()">Odśwież</button><button class="btn btn--ghost" id="lo">Wyloguj</button></div>';
        $('#lo').addEventListener('click', () => sb.auth.signOut());
      });
      return;
    }
    _showCreate();
  };

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  boot();
})();
