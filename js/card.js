// Karta klienta: dołączenie do programu lokalu, podgląd pieczątek, push, opinie, promocje i voucher podarunkowy (?v=).
(function () {
  const { rpc, fn, esc, fmtMoney, $, $$, applyTheme, logoHtml, ICON, stampGrid, progress, rewardsList, redeemedNow, qrSvg, fmtShort, visitText, bdaySelects, toast, giftHtml, voucherEventText, fmtDate, cardUrl, stampsWord, shareLink, CFG } = window.WW;
  const main = $('#main');
  const STORE = 'ww.cards';   // { slug: token }
  const VSTORE = 'ww.vouchers';
  const RSTORE = 'ww.reviewed'; // { cardId: timestamp }
  const LAST = 'ww.last';

  const store = {
    all() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; } },
    set(slug, token) { const a = store.all(); a[slug] = token; try { localStorage.setItem(STORE, JSON.stringify(a)); localStorage.setItem(LAST, slug); } catch (e) {} },
    remove(slug) { const a = store.all(); delete a[slug]; try { localStorage.setItem(STORE, JSON.stringify(a)); } catch (e) {} },
    last() { try { return localStorage.getItem(LAST); } catch (e) { return null; } }
  };

  const vstore = {
    all() { try { return JSON.parse(localStorage.getItem(VSTORE)) || []; } catch (e) { return []; } },
    add(token) {
      if (!token) return;
      const a = vstore.all();
      if (!a.includes(token)) { a.push(token); try { localStorage.setItem(VSTORE, JSON.stringify(a)); } catch (e) {} }
    }
  };

  const rstore = {
    recently(cardId) {
      try {
        const m = JSON.parse(localStorage.getItem(RSTORE)) || {};
        return m[cardId] && (Date.now() - Number(m[cardId])) < 86400000;
      } catch (e) { return false; }
    },
    mark(cardId) {
      try {
        const m = JSON.parse(localStorage.getItem(RSTORE)) || {};
        m[cardId] = Date.now();
        localStorage.setItem(RSTORE, JSON.stringify(m));
      } catch (e) {}
    }
  };

  let current = null; // { card, business }
  let poll;

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  }

  function getCardToken(b, card) {
    return (card && card.token) || store.all()[b.slug] || null;
  }

  async function getPushSubscription() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
    const reg = await navigator.serviceWorker.ready;
    return reg.pushManager.getSubscription();
  }

  async function syncPushSubscription(b, card, interactive) {
    const vapidKey = CFG && CFG.VAPID_PUBLIC_KEY;
    if (!vapidKey || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      if (interactive) toast('Przeglądarka nie obsługuje powiadomień push.', true);
      return false;
    }
    const cardToken = getCardToken(b, card);
    if (!cardToken) {
      if (interactive) toast('Brak tokenu karty do zapisania powiadomień.', true);
      return false;
    }

    let permission = Notification.permission;
    if (interactive && permission === 'default') {
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') {
      if (interactive) toast('Powiadomienia są zablokowane w przeglądarce.', true);
      return false;
    }

    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub && interactive) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey)
      });
    }
    if (!sub) return false;

    const json = sub.toJSON ? sub.toJSON() : {};
    const endpoint = sub.endpoint || json.endpoint;
    const p256dh = (json.keys && json.keys.p256dh) || '';
    const auth = (json.keys && json.keys.auth) || '';
    if (!endpoint || !p256dh || !auth) return false;

    await rpc('save_push_subscription', {
      p_card_token: cardToken,
      p_endpoint: endpoint,
      p_p256dh: p256dh,
      p_auth: auth,
      p_user_agent: navigator.userAgent || null
    });
    return true;
  }

  async function disablePushSubscription(b, card) {
    const cardToken = getCardToken(b, card);
    const sub = await getPushSubscription();
    const endpoint = sub && sub.endpoint;
    if (sub) {
      await sub.unsubscribe().catch(() => {});
    }
    if (endpoint && cardToken) {
      await rpc('remove_push_subscription', { p_card_token: cardToken, p_endpoint: endpoint }).catch(() => {});
    }
  }

  async function start() {
    const q = new URLSearchParams(location.search);
    const token = q.get('t'), slug = (q.get('l') || '').toLowerCase(), vtoken = q.get('v');
    const ref = (q.get('p') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    try {
      if (q.get('kup')) {
        const res = await rpc('get_voucher_shop', { p_slug: q.get('kup') });
        if (!res) return message('Nie ma takiego lokalu', 'Sprawdź link.');
        return showShop(res);
      }
      if (q.get('zamowienie')) return showOrder(q.get('zamowienie'));
      if (vtoken) {
        const res = await rpc('get_my_voucher', { p_token: vtoken });
        if (!res) return message('Nie znaleziono vouchera', 'Link jest nieaktualny. Poproś lokal o nowy.');
        vstore.add(vtoken);
        return showVoucher(res, vtoken);
      }
      if (token) {
        const res = await rpc('get_my_card', { p_token: token });
        if (!res) return message('Nie znaleziono karty', 'Link jest nieaktualny. Poproś obsługę lokalu o nowy.');
        res.card.token = res.card.token || token;
        store.set(res.business.slug, token);
        history.replaceState(null, '', '?l=' + encodeURIComponent(res.business.slug));
        return showCard(res);
      }
      const target = slug || store.last();
      if (target && store.all()[target]) {
        const savedToken = store.all()[target];
        const res = await rpc('get_my_card', { p_token: savedToken });
        if (res) {
          res.card.token = res.card.token || savedToken;
          if (ref && slug === target) {
            history.replaceState(null, '', '?l=' + encodeURIComponent(slug));
            if (res.card.code !== ref) setTimeout(() => toast('Masz już kartę w tym lokalu. Polecenie jest dla nowych klientów.'), 300);
          }
          return showCard(res);
        }
        store.remove(target);
      }
      if (slug) {
        const b = await rpc('get_business', { p_slug: slug });
        if (!b) return message('Nie ma takiego lokalu', 'Sprawdź link albo zeskanuj kod QR w lokalu jeszcze raz.');
        return showJoin(b, ref);
      }
      return showList();
    } catch (e) {
      message('Coś poszło nie tak', e.message);
    }
  }

  function message(head, sub) {
    main.innerHTML = '<div class="box center" style="margin-top:20vh"><h1>' + esc(head) + '</h1><p class="muted">' + esc(sub) + '</p></div>';
  }

  async function showList() {
    const slugs = Object.keys(store.all());
    const savedVouchers = vstore.all();
    if (!slugs.length) {
      main.innerHTML = '<div class="stack" style="margin-top:12vh"><h1>Twoje karty stałego klienta</h1>' +
        '<p class="muted">Zeskanuj kod QR w lokalu, który korzysta z WartoWracać, a jego karta pojawi się tutaj.</p></div>' + footer();
      return;
    }
    main.innerHTML = '<h1>Twoje karty</h1><div class="list" id="cards"><div class="spinner"></div></div>' +
      (savedVouchers.length ? '<h2>Zapisane vouchery</h2><div class="list" id="savedVouchers"><div class="spinner"></div></div>' : '') + footer();
    const rows = await Promise.all(slugs.map((s) => rpc('get_my_card', { p_token: store.all()[s] }).catch(() => null)));
    $('#cards').innerHTML = rows.filter(Boolean).map((r) =>
      '<a class="item" href="?l=' + esc(r.business.slug) + '">' + logoHtml(r.business, 'item__av') +
      '<div class="grow"><div class="item__name">' + esc(r.business.name) + '</div><div class="item__sub">' + r.card.stamps + ' z ' + r.business.stamps_goal + ' pieczątek</div></div></a>').join('') || '<p class="item muted">Brak kart.</p>';

    if (savedVouchers.length && $('#savedVouchers')) {
      const vrows = await Promise.all(savedVouchers.map((vt) => rpc('get_my_voucher', { p_token: vt }).then((d) => d ? { d, vt } : null).catch(() => null)));
      const validV = vrows.filter(Boolean);
      $('#savedVouchers').innerHTML = validV.length
        ? validV.map(({ d, vt }) => '<a class="item" href="?v=' + esc(encodeURIComponent(vt)) + '">' + logoHtml(d.business, 'item__av') +
            '<div class="grow"><div class="item__name">' + esc(d.voucher.kind === 'amount' ? fmtMoney(d.voucher.balance) : d.voucher.title) + '</div>' +
            '<div class="item__sub">' + esc(d.business.name) + ' · do ' + esc(fmtDate(d.voucher.valid_until)) + '</div></div></a>').join('')
        : '<p class="item muted">Brak zapisanych voucherów.</p>';
    }
  }

  async function showJoin(b, ref) {
    const inv = ref && b.active ? await rpc('ref_info', { p_slug: b.slug, p_code: ref }).catch(() => null) : null;
    applyTheme(b);
    document.title = 'Karta stałego klienta · ' + b.name;
    const rw = window.WW.rewardsOf(b);
    main.innerHTML =
      (b.promo_enabled ? '<div class="box box--accent"><b>⚡ Akcja w lokalu:</b> ' + esc(b.promo_text || 'Podwójne pieczątki!') + '</div>' : '') +
      '<div class="lcard"><div class="lcard__top">' + logoHtml(b, 'lcard__logo') + '<div><div class="lcard__name">' + esc(b.name) + '</div><div class="lcard__who">Karta stałego klienta</div></div></div>' +
      stampGrid(b, 0) +
      '<div class="lcard__msg">' + esc(rw.map((r) => r.at + '. pieczątka: ' + r.label).join(' · ')) +
      '<small>' + (b.stamp_mode === 'amount' ? '1 pieczątka za każde ' + window.WW.fmtMoney(b.amount_per_stamp) + ' zakupów' : '1 pieczątka za każdą wizytę') + (b.bday_reward ? ' · w urodziny: ' + esc(b.bday_reward) : '') + '</small></div></div>' +
      (inv ? inviteBox(inv) : '') +
      (b.active ? '<form class="box" id="join" novalidate><h2>Załóż kartę</h2>' +
        '<label>Imię<input name="name" type="text" autocomplete="given-name" required maxlength="80"></label>' +
        (inv ? '<label>Telefon <span class="hint">Potrzebny do polecenia. Polecenie jest dla nowych klientów tego lokalu.</span><input name="phone" type="tel" autocomplete="tel" maxlength="30" required></label>'
             : '<label>Telefon <span class="hint">Opcjonalnie. Pomoże odzyskać kartę, jeśli zmienisz telefon.</span><input name="phone" type="tel" autocomplete="tel" maxlength="30"></label>') +
        (b.bday_reward ? '<label>Urodziny <span class="hint">Opcjonalnie. W dniu urodzin czeka prezent.</span></label>' + bdaySelects() : '') +
        '<label class="check"><input type="checkbox" name="ok" required><span>Akceptuję <a href="regulamin.html" target="_blank">regulamin</a> i <a href="prywatnosc.html" target="_blank">zasady prywatności</a>.</span></label>' +
        '<p class="err" id="err" role="alert"></p>' +
        '<button class="btn btn--accent btn--big btn--block" type="submit">Załóż kartę</button></form>'
        : '<div class="box"><p>Ten lokal chwilowo nie przyjmuje nowych kart.</p></div>') +
      '<details class="box"><summary class="small"><b>Masz już kartę w tym lokalu? Wpisz kod</b></summary><form class="row" id="recoverForm" style="margin-top:8px"><input class="grow" name="rcode" type="text" placeholder="np. 2EKGD8" autocapitalize="characters" spellcheck="false" style="flex:1"><button class="btn btn--sm">Otwórz</button></form></details>' +
      (b.voucher_shop ? '<a class="btn btn--block" href="?kup=' + esc(encodeURIComponent(b.slug)) + '">Kup voucher na prezent</a>' : '') + footer();

    const rec = $('#recoverForm');
    if (rec) rec.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = String(e.target.rcode.value || '').trim();
      if (!code) return toast('Wpisz kod karty.', true);
      try {
        const res = await rpc('get_my_card', { p_token: code });
        if (res && res.card && res.business && res.business.slug === b.slug) {
          store.set(b.slug, res.card.token || code);
          showCard(res);
        } else {
          toast('Nie znaleziono karty o tym kodzie w tym lokalu.', true);
        }
      } catch (ex) {
        toast(ex.message || 'Nie udało się otworzyć karty.', true);
      }
    });

    const form = $('#join');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(form), err = $('#err');
      err.textContent = '';
      if (String(f.get('name') || '').trim().length < 2) return (err.textContent = 'Podaj imię.');
      if (inv && String(f.get('phone') || '').replace(/\D/g, '').length < 9) return (err.textContent = 'Podaj numer telefonu, aby skorzystać z polecenia.');
      if (!f.get('ok')) return (err.textContent = 'Zaznacz zgodę na regulamin.');
      const btn = form.querySelector('button'); btn.disabled = true;
      try {
        const args = { p_slug: b.slug, p_name: f.get('name'), p_phone: f.get('phone') || '', p_day: +f.get('day') || null, p_month: +f.get('month') || null };
        const res = inv ? await rpc('register_card_ref', Object.assign(args, { p_ref: ref })) : await rpc('register_card', args);
        store.set(b.slug, res.card.token);
        if (inv) history.replaceState(null, '', '?l=' + encodeURIComponent(b.slug));
        showCard(res, true);
      } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
    });
  }

  function nextRewardBanner(b, card) {
    const rw = window.WW.rewardsOf(b);
    const done = redeemedNow(card);
    const upcoming = rw.filter((r) => r.at > card.stamps && !done.includes(r.label));
    if (!upcoming.length) return '';
    const next = upcoming[0];
    const left = Math.max(0, next.at - card.stamps);
    return '<div class="box"><b class="small">Następny próg nagrody</b>' +
      '<p class="small" style="margin:4px 0 0">Brakuje <b>' + esc(stampsWord(left)) + '</b> do: <b>' + esc(next.label) + '</b>.</p></div>';
  }

  function pushBox(b, card, hasSub) {
    if (!CFG || !CFG.VAPID_PUBLIC_KEY || !('PushManager' in window) || !('Notification' in window)) return '';
    const active = Notification.permission === 'granted' && hasSub;
    return '<div class="box"><h3>Powiadomienia z lokalu</h3>' +
      '<p class="small muted">' + (active
        ? 'Powiadomienia są aktywne na tym urządzeniu — dostaniesz info o nowościach, promocjach i nagrodach.'
        : 'Włącz powiadomienia, aby otrzymywać przypomnienia i oferty od ' + esc(b.name) + '.') + '</p>' +
      '<div class="row">' +
      '<button class="btn ' + (active ? '' : 'btn--accent') + ' btn--block" type="button" id="pushBtn">' + (active ? 'Powiadomienia aktywne ✓' : 'Włącz powiadomienia') + '</button>' +
      (active ? '<button class="btn btn--sm btn--ghost" type="button" id="pushOff">Wyłącz</button>' : '') +
      '</div></div>';
  }

  function reviewBox(b, card) {
    const hasActivity = (card.stamps > 0) || (card.cards_completed > 0) || (Array.isArray(card.visits) && card.visits.length > 0);
    if (!hasActivity || rstore.recently(card.id)) return '';
    return '<div class="box" id="reviewBox">' +
      '<h3>Jak oceniasz ostatnią wizytę?</h3>' +
      '<p class="small muted">Twoja opinia pomaga nam dbać o jakość obsługi.</p>' +
      '<div class="row" style="justify-content:space-between;gap:6px;margin:10px 0" id="reviewStars">' +
      [1, 2, 3, 4, 5].map((n) => '<button type="button" class="btn" data-star="' + n + '" aria-label="' + n + ' gwiazdek" style="flex:1;padding:10px 4px;font-size:1.05rem">' + n + ' ★</button>').join('') +
      '</div>' +
      '<div id="reviewStep"></div>' +
      '</div>';
  }

  function bindReview(b, card) {
    const box = $('#reviewBox');
    if (!box) return;
    const token = getCardToken(b, card);
    let selected = 0;

    $$('[data-star]', box).forEach((btn) => {
      btn.addEventListener('click', () => {
        selected = +btn.dataset.star;
        $$('[data-star]', box).forEach((x) => {
          const active = +x.dataset.star <= selected;
          x.classList.toggle('btn--accent', active);
        });

        const step = $('#reviewStep');
        if (!step) return;

        if (selected >= 4) {
          step.innerHTML =
            '<form class="stack" id="reviewForm" style="margin-top:8px">' +
              '<p class="small"><b>Dziękujemy za ' + selected + ' ★!</b> ' +
              (b.google_review_url ? 'Będzie nam ogromnie miło, jeśli zostawisz też krótką opinię w Google:' : 'Możesz dopisać kilka słów dla zespołu (opcjonalnie):') + '</p>' +
              '<textarea name="comment" maxlength="600" rows="2" placeholder="Co najbardziej Ci się podobało? (opcjonalnie)"></textarea>' +
              '<button class="btn btn--accent btn--block" type="submit">' +
              (b.google_review_url ? 'Zapisz i przejdź do Google' : 'Wyślij opinię') +
              '</button>' +
            '</form>';
        } else {
          step.innerHTML =
            '<form class="stack" id="reviewForm" style="margin-top:8px">' +
              '<p class="small"><b>Przykro nam, że wizyta nie była na 5 ★.</b> Napisz bezpośrednio do właściciela lokalu — potraktujemy to jako priorytet:</p>' +
              '<textarea name="comment" maxlength="600" rows="3" required placeholder="Co możemy poprawić?"></textarea>' +
              '<button class="btn btn--primary btn--block" type="submit">Wyślij prywatnie do właściciela</button>' +
            '</form>';
        }

        const form = $('#reviewForm');
        if (!form) return;
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const f = new FormData(form);
          const comment = String(f.get('comment') || '').trim();
          if (selected <= 3 && comment.length < 3) {
            return toast('Napisz kilka słów, co możemy poprawić.', true);
          }
          const subBtn = form.querySelector('button[type=submit]');
          subBtn.disabled = true;
          try {
            const out = await rpc('submit_card_review', {
              p_token: token,
              p_rating: selected,
              p_comment: comment
            });
            rstore.mark(card.id);
            if (out && out.redirect_google && out.google_url) {
              box.innerHTML =
                '<h3>Dziękujemy za ocenę!</h3>' +
                '<p class="small">Kliknij poniżej, aby wkleić swoją opinię w wizytówce Google lokalu <b>' + esc(b.name) + '</b>:</p>' +
                '<a class="btn btn--accent btn--big btn--block" href="' + esc(out.google_url) + '" target="_blank" rel="noopener">Wystaw opinię w Google →</a>';
              window.open(out.google_url, '_blank', 'noopener');
            } else {
              box.innerHTML =
                '<h3>Dziękujemy za wiadomość!</h3>' +
                '<p class="small muted">Twoja uwaga trafiła prywatnie do właściciela lokalu <b>' + esc(b.name) + '</b>.</p>';
            }
          } catch (ex) {
            toast(ex.message || 'Nie udało się wysłać opinii.', true);
            subBtn.disabled = false;
          }
        });
      });
    });
  }

  async function showCard(res, fresh) {
    const prev = current && current.card.id === res.card.id ? current.card.stamps : null;
    current = res;
    const { card, business: b } = res;
    applyTheme(b);
    document.title = b.name + ' · Moja karta';
    const p = progress(b, card.stamps);
    const others = Object.keys(store.all()).filter((s) => s !== b.slug);
    const bdayNow = b.bday_reward && card.bday_today && card.birthday_used_year !== new Date().getFullYear();
    const existingSub = await getPushSubscription().catch(() => null);
    const hasSub = Boolean(existingSub);
    const links = [
      b.voucher_shop && ['Kup voucher', '?kup=' + encodeURIComponent(b.slug), ICON.gift.replace('class="stamp__gift" ', '')],
      b.booking_url && ['Umów wizytę', b.booking_url, ICON.calendar],
      b.phone && ['Zadzwoń', 'tel:' + b.phone.replace(/\s/g, ''), ICON.phone],
      b.instagram_url && ['Instagram', b.instagram_url, ICON.insta],
      b.facebook_url && ['Facebook', b.facebook_url, ICON.fb],
      b.website_url && ['Strona', b.website_url, ICON.web],
      b.address && ['Dojazd', 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(b.address), ICON.pin]
    ].filter(Boolean);

    main.innerHTML =
      (others.length ? '<div class="row row--between"><a class="btn btn--sm btn--ghost" href="./?l=" id="all">← Wszystkie karty</a></div>' : '') +
      (b.promo_enabled ? '<div class="box box--accent"><b>⚡ Akcja w lokalu:</b> ' + esc(b.promo_text || 'Podwójne pieczątki!') + '</div>' : '') +
      (fresh ? '<div class="box box--accent"><b>Karta założona!</b><p class="small muted">Dodaj ją do ekranu głównego telefonu, żeby mieć ją zawsze pod ręką.</p></div>' : '') +
      (bdayNow ? '<div class="box box--accent"><h2>🎂 Wszystkiego najlepszego, ' + esc(card.name) + '!</h2><p>Dziś czeka na Ciebie prezent: <b>' + esc(b.bday_reward) + '</b>. Pokaż kod przy kasie.</p></div>' : '') +
      '<div class="lcard"><div class="lcard__top">' + logoHtml(b, 'lcard__logo') + '<div class="grow"><div class="lcard__name">' + esc(b.name) + '</div><div class="lcard__who">' + esc(card.name) + (card.cards_completed ? ' · pełnych kart: ' + card.cards_completed : '') + '</div></div></div>' +
      stampGrid(b, card.stamps, prev) +
      '<div class="lcard__msg">' + esc(p.head) + '<small>' + esc(p.sub) + '</small></div></div>' +
      nextRewardBanner(b, card) +
      '<div class="box"><h3 class="center">Pokaż ten kod przy kasie</h3><div class="qr">' + qrSvg(card.code) + '</div><div class="code">' + esc(card.code) + '</div></div>' +
      '<div id="gwBox"></div>' +
      reviewBox(b, card) +
      '<div id="refBox"></div>' +
      '<div class="box"><h3>Nagrody</h3>' + rewardsList(b, card, redeemedNow(card)) + '</div>' +
      pushBox(b, card, hasSub) +
      (links.length ? '<div class="links">' + links.map((l) => '<a class="link-tile" href="' + esc(l[1]) + '" target="_blank" rel="noopener">' + l[2] + esc(l[0]) + '</a>').join('') + '</div>' : '') +
      installBox() +
      (card.visits.length ? '<details class="box"><summary><b>Historia</b></summary><div class="stack small">' + card.visits.map((v) => '<div class="row row--between"><span>' + esc(visitText(v)) + '</span><span class="muted">' + fmtShort(v.created_at) + '</span></div>').join('') + '</div></details>' : '') +
      footer();

    const all = $('#all');
    if (all) all.addEventListener('click', (e) => { e.preventDefault(); try { localStorage.removeItem(LAST); } catch (x) {} history.pushState(null, '', './'); showList(); });

    bindReview(b, card);

    const pushBtn = $('#pushBtn');
    if (pushBtn) {
      if (Notification.permission === 'granted' && hasSub) {
        syncPushSubscription(b, card, false).catch(() => {});
      }
      pushBtn.addEventListener('click', async () => {
        pushBtn.disabled = true;
        try {
          const ok = await syncPushSubscription(b, card, true);
          if (ok) {
            toast('Powiadomienia włączone');
            showCard(res);
          }
        } catch (ex) {
          toast(ex.message || 'Nie udało się zapisać powiadomień.', true);
        } finally {
          if ($('#pushBtn')) $('#pushBtn').disabled = false;
        }
      });
    }

    const pushOff = $('#pushOff');
    if (pushOff) {
      pushOff.addEventListener('click', async () => {
        pushOff.disabled = true;
        try {
          await disablePushSubscription(b, card);
          toast('Powiadomienia wyłączone na tym urządzeniu');
          showCard(res);
        } catch (ex) {
          toast(ex.message || 'Nie udało się wyłączyć powiadomień.', true);
          pushOff.disabled = false;
        }
      });
    }

    bindInstall();
    if (prev != null && card.stamps > prev) toast(card.visits[0] && card.visits[0].kind === 'referral' ? 'Pieczątka za polecenie! Dziękujemy 🎉' : 'Nowa pieczątka! 🎉');
    loadRef(res);
    if (prev == null) loadWallet(res);
    clearInterval(poll);
    poll = setInterval(refresh, 15000);
  }

  // ---------- Portfel Google (Android) ----------

  async function loadWallet(res) {
    if (!CFG.GOOGLE_WALLET || /iphone|ipad|ipod/i.test(navigator.userAgent)) return;
    const { card, business: b } = res;
    const token = getCardToken(b, card);
    if (!token) return;
    let st;
    try { st = await rpc('gwallet_status', { p_token: token }); } catch (e) { return; }
    const box = $('#gwBox');
    if (!st || !st.allowed || !box || !current || current.card.id !== card.id) return;
    // karta już w portfelu: odśwież ją po cichu (np. pieczątki z polecenia)
    if (st.saved) fn('google-wallet', { action: 'sync', token }).catch(() => {});
    box.innerHTML = '<div class="box center"><button class="gwallet" id="gwBtn" type="button" aria-label="Dodaj do Portfela Google">' + ICON.gwallet + '<span>Dodaj do Portfela Google</span></button>' +
      '<p class="small muted">' + (st.saved ? 'Karta jest już w Twoim Portfelu Google. Możesz dodać ją ponownie, np. na nowym telefonie.' : 'Karta będzie pod ręką w telefonie, a liczba pieczątek zaktualizuje się sama.') + '</p></div>';
    const btn = $('#gwBtn');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        const out = await fn('google-wallet', { action: 'save', token });
        location.href = out.url;
      } catch (e) {
        toast(e.message || 'Nie udało się przygotować karty do portfela.', true);
      } finally { btn.disabled = false; }
    });
  }

  // ---------- program poleceń ----------

  const stampsAcc = (n) => stampsWord(n).replace(/ka$/, 'kę');

  function friendGets(r) {
    const parts = [];
    if (r.friend_stamps) parts.push('+' + stampsAcc(r.friend_stamps));
    if (r.gift) parts.push(r.gift);
    return parts.join(' i ');
  }

  function inviteBox(inv) {
    const gets = friendGets(inv);
    return '<div class="box box--accent"><b>' + esc(inv.name) + ' poleca Ci to miejsce</b>' +
      '<p class="small">' + (gets ? 'Załóż kartę poniżej. Po pierwszej wizycie dostaniesz <b>' + esc(gets) + '</b>.' : 'Załóż kartę poniżej i zbieraj pieczątki.') +
      ' Polecenie jest dla nowych klientów tego lokalu.</p></div>';
  }

  async function loadRef(res) {
    const box = $('#refBox');
    if (!box) return;
    const { card, business: b } = res;
    let r;
    try { r = await rpc('ref_my', { p_token: card.token || store.all()[b.slug] }); } catch (e) { return; }
    if (!r || !$('#refBox') || !current || current.card.id !== card.id) return;
    let html = '';
    if (r.gift_open && r.gift) {
      html += '<div class="box box--accent"><b>Prezent z polecenia' + (r.referred_by_name ? ' od: ' + esc(r.referred_by_name) : '') + '</b><p class="small">Twój prezent: <b>' + esc(r.gift) + '</b>. Pokaż kod przy kasie podczas pierwszej wizyty.</p></div>';
    }
    if (r.bonus_pending > 0) {
      html += '<div class="box"><b>Czeka na Ciebie +' + esc(stampsWord(r.bonus_pending)) + ' za polecenie</b><p class="small muted">Karta jest pełna. Pieczątki dopiszą się same, gdy odbierzesz nagrodę i zaczniesz nową kartę.</p></div>';
    }
    if (r.active && (r.reward_stamps || friendGets(r))) {
      const gets = friendGets(r);
      const you = r.reward_stamps ? 'dostajesz <b>+' + esc(stampsAcc(r.reward_stamps)) + '</b>' : '';
      html += '<div class="box"><h3>Poleć znajomym</h3><p class="small">Wyślij swój link znajomej osobie. Gdy założy kartę i przyjdzie pierwszy raz, ' +
        [you, gets ? (you ? 'a ona dostaje' : 'ona dostaje') + ' <b>' + esc(gets) + '</b>' : ''].filter(Boolean).join(', ') + '.</p>' +
        (r.invited ? '<p class="small muted">Zaproszone osoby: ' + r.invited + (r.rewarded ? ' · już były: ' + r.rewarded : ' · czekamy na pierwszą wizytę') + '</p>' : '') +
        '<button class="btn btn--accent btn--block" id="refShare">Poleć znajomemu</button></div>';
    }
    box.innerHTML = html;
    const btn = $('#refShare');
    if (btn) btn.addEventListener('click', () => {
      const url = cardUrl(b.slug) + '&p=' + encodeURIComponent(card.code);
      const gets = friendGets(r);
      shareLink(url, 'Polecam ' + b.name + '! Załóż kartę stałego klienta z mojego linku' + (gets ? ', a po pierwszej wizycie dostaniesz ' + gets : '') + ':');
    });
  }

  function showShop(res) {
    const { business: b, offers, terms } = res;
    current = null; clearInterval(poll);
    applyTheme(b);
    document.title = 'Voucher na prezent · ' + b.name;
    if (!offers.length) return message('Vouchery niedostępne', b.name + ' nie sprzedaje teraz voucherów online. Zapytaj w lokalu.');
    let pick = 0;
    const what = (o) => o.kind === 'amount' ? fmtMoney(o.value) : o.title;
    main.innerHTML =
      '<div class="head">' + logoHtml(b, 'head__logo') + '<div><div class="head__name">' + esc(b.name) + '</div><div class="head__sub">Voucher na prezent</div></div></div>' +
      '<div class="offers" role="radiogroup" aria-label="Wybierz voucher">' + offers.map((o, i) => '<button type="button" class="offer" role="radio" data-o="' + i + '" aria-checked="' + (i === 0) + '"><b>' + esc(what(o)) + '</b>' + (o.kind === 'service' ? '<span>' + esc(fmtMoney(o.value)) + '</span>' : '<span>do wykorzystania w częściach</span>') + '</button>').join('') + '</div>' +
      '<form class="box" id="buy" novalidate>' +
      '<label>Dla kogo <span class="hint">Opcjonalnie. Imię pojawi się na voucherze.</span><input name="recipient" type="text" maxlength="80"></label>' +
      '<label>Dedykacja <span class="hint">Opcjonalnie.</span><textarea name="message" maxlength="200"></textarea></label>' +
      '<label>Twoje imię i nazwisko<input name="buyer" type="text" autocomplete="name" required maxlength="80"></label>' +
      '<label>E-mail <span class="hint">Na ten adres przyjdzie potwierdzenie płatności.</span><input name="buyer_email" type="email" autocomplete="email" required maxlength="120"></label>' +
      '<label>Telefon <span class="hint">Opcjonalnie.</span><input name="buyer_phone" type="tel" autocomplete="tel" maxlength="30"></label>' +
      '<p class="small muted">Sprzedawcą vouchera jest ' + esc(b.name) + '. Płatność (BLIK, karta i inne metody) obsługuje Stripe. Voucher jest ważny ' + (b.voucher_months || 12) + ' mies. od zakupu i nie jest rezerwacją: termin ustalasz z lokalem.</p>' +
      (terms ? '<details><summary class="small"><b>Warunki sprzedaży voucherów</b></summary><p class="small" style="white-space:pre-line;margin-top:8px">' + esc(terms) + '</p></details>' : '') +
      '<label class="check"><input type="checkbox" name="ok" required><span>Akceptuję ' + (terms ? 'warunki sprzedaży voucherów lokalu' : 'zasady zakupu powyżej') + ' i <a href="prywatnosc.html" target="_blank">zasady prywatności</a>.</span></label>' +
      '<p class="err" id="err" role="alert"></p>' +
      '<button class="btn btn--accent btn--big btn--block" type="submit" id="pay">Zapłać ' + esc(fmtMoney(offers[0].value)) + '</button></form>' + footer();
    $$('[data-o]').forEach((x) => x.addEventListener('click', () => {
      pick = +x.dataset.o;
      $$('[data-o]').forEach((y) => y.setAttribute('aria-checked', y === x));
      $('#pay').textContent = 'Zapłać ' + fmtMoney(offers[pick].value);
    }));
    const form = $('#buy');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(form), err = $('#err'); err.textContent = '';
      if (String(f.get('buyer') || '').trim().length < 2) return (err.textContent = 'Podaj swoje imię i nazwisko.');
      if (!/^\S+@\S+\.\S+$/.test(String(f.get('buyer_email') || '').trim())) return (err.textContent = 'Podaj poprawny e-mail.');
      if (!f.get('ok')) return (err.textContent = 'Zaznacz akceptację warunków.');
      const btn = $('#pay'); btn.disabled = true;
      try {
        const out = await fn('voucher-checkout', { slug: b.slug, offer: pick, buyer: f.get('buyer'), buyer_email: f.get('buyer_email'), buyer_phone: f.get('buyer_phone'), recipient: f.get('recipient'), message: f.get('message') });
        location.href = out.url;
      } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
    });
  }

  async function showOrder(otoken, tries) {
    tries = tries || 0;
    let o;
    try { o = await rpc('get_voucher_order', { p_token: otoken }); } catch (e) { o = null; }
    if (!o) return message('Nie znaleziono zamówienia', 'Jeśli zapłaciłeś, skontaktuj się z lokalem.');
    applyTheme(o.business);
    if (o.status === 'paid' && o.voucher_token) {
      vstore.add(o.voucher_token);
      location.replace('?v=' + encodeURIComponent(o.voucher_token) + '&nowy=1');
      return;
    }
    if (o.status === 'failed' || o.status === 'refunded') return message('Płatność nieudana', 'Voucher nie został wydany. Możesz spróbować jeszcze raz.');
    main.innerHTML = '<div class="box center" style="margin-top:16vh"><div class="spinner" style="margin:8px auto"></div><h1>Czekamy na potwierdzenie płatności</h1><p class="muted">' +
      (tries > 40 ? 'Płatność przelewem może potrwać dłużej. Zachowaj ten link: voucher pojawi się tutaj po zaksięgowaniu.' : 'To zwykle kilka sekund. Nie zamykaj tej strony.') + '</p></div>';
    setTimeout(() => showOrder(otoken, tries + 1), tries > 40 ? 15000 : 3000);
  }

  function showVoucher(res, vtoken) {
    const { voucher: v, business: b } = res;
    vstore.add(vtoken);
    current = null;
    applyTheme(b);
    document.title = 'Voucher · ' + b.name;
    const hasCard = !!store.all()[b.slug];
    const isNew = new URLSearchParams(location.search).get('nowy');
    main.innerHTML =
      (isNew ? '<div class="box box--accent"><b>Dziękujemy! Voucher opłacony.</b><p class="small">Zapisz ten link albo dodaj stronę do zakładek: to jest Twój voucher. Możesz go wysłać obdarowanemu lub wydrukować.</p><div class="row"><button class="btn btn--primary btn--sm" id="share">Udostępnij link</button></div></div>' : '') +
      giftHtml(b, v) +
      '<div class="box"><h3>Jak wykorzystać</h3><p class="small">' + (v.state === 'active'
        ? 'Pokaż ten kod w lokalu ' + esc(b.name) + '. Obsługa zeskanuje go i odliczy ' + (v.kind === 'amount' ? 'kwotę zakupu. Resztę wykorzystasz następnym razem, do ' + esc(fmtDate(v.valid_until)) + '.' : 'usługę z vouchera.') +
          ' Voucher nie jest rezerwacją: termin ustal bezpośrednio z lokalem.'
        : v.state === 'expired' ? 'Termin ważności minął. Jeśli to pomyłka, skontaktuj się z lokalem.' : 'Ten voucher nie jest już aktywny.') + '</p>' +
      '<div class="row"><button class="btn btn--sm" id="print">Drukuj</button>' + (b.phone ? '<a class="btn btn--sm" href="tel:' + esc(b.phone.replace(/\s/g, '')) + '">Zadzwoń do lokalu</a>' : '') + '</div></div>' +
      (v.events.some((e) => e.kind === 'redeem') ? '<details class="box"><summary><b>Historia</b></summary><div class="stack small">' + v.events.map((e) => '<div class="row row--between"><span>' + esc(voucherEventText(e)) + '</span><span class="muted">' + fmtShort(e.created_at) + '</span></div>').join('') + '</div></details>' : '') +
      (b.active && !hasCard ? '<div class="box"><h3>Wracasz do ' + esc(b.name) + '?</h3><p class="small">Załóż darmową kartę stałego klienta i zbieraj pieczątki.</p><a class="btn btn--accent" href="' + esc(cardUrl(b.slug)) + '">Załóż kartę</a></div>' : '') +
      footer();
    $('#print').addEventListener('click', () => window.print());
    const sh = $('#share');
    if (sh) sh.addEventListener('click', async () => {
      const url = location.origin + location.pathname + '?v=' + encodeURIComponent(vtoken);
      try { if (navigator.share) await navigator.share({ title: 'Voucher ' + b.name, url }); else { await navigator.clipboard.writeText(url); toast('Link skopiowany'); } } catch (e) {}
    });
    clearInterval(poll);
    poll = setInterval(async () => {
      if (document.hidden) return;
      try { const r = await rpc('get_my_voucher', { p_token: vtoken }); if (r && JSON.stringify(r.voucher) !== JSON.stringify(v)) showVoucher(r, vtoken); } catch (e) {}
    }, 15000);
  }

  async function refresh() {
    if (document.hidden || !current) return;
    try {
      const res = await rpc('get_my_card', { p_token: store.all()[current.business.slug] });
      if (res && (res.card.stamps !== current.card.stamps || res.card.visits.length !== current.card.visits.length)) showCard(res);
    } catch (e) {}
  }
  document.addEventListener('visibilitychange', refresh);

  let deferred;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; const b = $('#installBtn'); if (b) b.hidden = false; });
  const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  function installBox() {
    if (standalone()) return '';
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    return '<div class="box"><h3>Miej kartę zawsze pod ręką</h3>' +
      (ios ? '<p class="small">W Safari stuknij <b>Udostępnij</b> (kwadrat ze strzałką), potem <b>Do ekranu początkowego</b>.</p>'
           : '<p class="small">Dodaj kartę do ekranu głównego: menu przeglądarki (⋮) → <b>Dodaj do ekranu głównego</b>.</p><button class="btn btn--primary" id="installBtn" hidden>Dodaj do ekranu głównego</button>') + '</div>';
  }
  function bindInstall() {
    const b = $('#installBtn');
    if (!b) return;
    if (deferred) b.hidden = false;
    b.addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; b.hidden = true; });
  }

  function footer() { return '<p class="foot">Karta działa dzięki <a href="https://wartowracac.pl" target="_blank" rel="noopener">WartoWracać</a></p>'; }

  window.addEventListener('popstate', start);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  start();
})();
