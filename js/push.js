// Obsługa powiadomień Web Push dla klienta (index.html) i panelu lokalu (panel.html)
(function () {
  const WW = window.WW;
  if (!WW) return;

  const VAPID_PUBLIC_KEY = (WW.CFG && WW.CFG.VAPID_PUBLIC_KEY) || '';

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  function findCardToken() {
    const params = new URLSearchParams(location.search);
    const fromUrl = params.get('t') || params.get('token');
    if (fromUrl) return String(fromUrl).trim();

    try {
      const saved = JSON.parse(localStorage.getItem('ww.cards') || '{}');
      const lastSlug = localStorage.getItem('ww.last');
      const orderedKeys = lastSlug && saved[lastSlug]
        ? [lastSlug, ...Object.keys(saved).filter((k) => k !== lastSlug)]
        : Object.keys(saved || {});

      for (const k of orderedKeys) {
        const item = saved[k];
        if (typeof item === 'string' && item.trim()) return item.trim();
        if (item && typeof item === 'object' && item.token) return String(item.token).trim();
      }
    } catch (e) {}
    return '';
  }

  async function subscribeClientPush(swReg) {
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      WW.toast('Ta przeglądarka nie obsługuje powiadomień.', true);
      return false;
    }

    let permission = Notification.permission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') {
      WW.toast('Powiadomienia nie zostały włączone.', true);
      return false;
    }

    const reg = swReg || await navigator.serviceWorker.ready;
    if (!reg.pushManager) {
      WW.toast('Brak obsługi Push w tym urządzeniu.', true);
      return false;
    }

    if (!VAPID_PUBLIC_KEY) {
      WW.toast('Zgoda zapisana. Dodaj VAPID_PUBLIC_KEY w config.js, aby odbierać wysyłki z lokalu.');
      return false;
    }

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
      });
    }

    const json = sub.toJSON ? sub.toJSON() : sub;
    const cardToken = findCardToken();

    try {
      localStorage.setItem('ww.pushSub', JSON.stringify({
        cardToken: cardToken,
        subscription: json,
        updatedAt: new Date().toISOString()
      }));
    } catch (e) {}

    if (!cardToken) {
      WW.toast('Brak tokenu karty w przeglądarce — otwórz kartę z linku z tokenem.', true);
      return false;
    }

    if (json && json.endpoint && json.keys && json.keys.p256dh && json.keys.auth) {
      await WW.rpc('save_push_subscription', {
        p_card_token: cardToken,
        p_endpoint: json.endpoint,
        p_p256dh: json.keys.p256dh,
        p_auth: json.keys.auth,
        p_user_agent: navigator.userAgent || null
      });
      WW.toast('Powiadomienia włączone dla Twojej karty.');
      return true;
    }

    return false;
  }

  function initClientDock() {
    const pushBtn = document.getElementById('wwPushBtn');
    const installBtn = document.getElementById('wwInstallBtn');
    const iosBtn = document.getElementById('wwIosBtn');
    const iosTip = document.getElementById('wwIosTip');
    const descEl = document.getElementById('wwPwaDesc');
    const msgEl = document.getElementById('wwPwaMsg');
    if (!pushBtn && !installBtn && !iosBtn) return;

    const ua = navigator.userAgent || '';
    const isIos = /iphone|ipad|ipod/i.test(ua);
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    let deferredPrompt = null;
    let swReg = null;

    function setMsg(t) {
      if (msgEl) msgEl.textContent = t || '';
    }

    function refreshBtn() {
      if (!pushBtn) return;
      if (!('Notification' in window)) {
        pushBtn.disabled = true;
        pushBtn.textContent = 'Powiadomienia niedostępne';
        return;
      }
      if (Notification.permission === 'granted') {
        pushBtn.disabled = false;
        pushBtn.textContent = 'Powiadomienia aktywne ✓';
      } else if (Notification.permission === 'denied') {
        pushBtn.disabled = true;
        pushBtn.textContent = 'Zablokowane w przeglądarce';
        setMsg('Odblokuj powiadomienia w ustawieniach strony.');
      } else {
        pushBtn.disabled = false;
        pushBtn.textContent = 'Włącz powiadomienia';
      }
    }

    if (isStandalone) {
      if (descEl) descEl.textContent = 'Karta jest dodana na ekran główny jako aplikacja.';
      if (installBtn) installBtn.hidden = true;
      if (iosBtn) iosBtn.hidden = true;
    } else if (isIos && iosBtn) {
      iosBtn.hidden = false;
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      if (!isStandalone && installBtn) installBtn.hidden = false;
    });

    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          setMsg('Dodano skrót karty na ekran główny.');
          installBtn.hidden = true;
        }
        deferredPrompt = null;
      });
    }

    if (iosBtn && iosTip) {
      iosBtn.addEventListener('click', () => {
        iosTip.classList.toggle('is-open');
      });
    }

    if (pushBtn) {
      pushBtn.addEventListener('click', async () => {
        pushBtn.disabled = true;
        setMsg('');
        try {
          const ok = await subscribeClientPush(swReg);
          if (ok) setMsg('Powiadomienia są gotowe.');
        } catch (err) {
          setMsg(err.message || 'Nie udało się włączyć powiadomień.');
        } finally {
          refreshBtn();
        }
      });
    }

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', async () => {
        try {
          swReg = await navigator.serviceWorker.register('./sw.js');
        } catch (e) {}
        refreshBtn();
        if (Notification.permission === 'granted' && findCardToken()) {
          subscribeClientPush(swReg).catch(() => {});
        }
      });
    } else {
      refreshBtn();
    }
  }

  function detectPanelBusinessId() {
    if (window.WW_CURRENT_BUSINESS_ID) return window.WW_CURRENT_BUSINESS_ID;
    const elWithId = document.querySelector('[data-business-id]');
    if (elWithId && elWithId.dataset.businessId) return elWithId.dataset.businessId;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && /business|biz|ww\./i.test(k)) {
          const val = localStorage.getItem(k);
          const m = val && val.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
          if (m) return m[0];
        }
      }
    } catch (e) {}
    return '';
  }

  function ensurePanelNotifyBox() {
    const main = document.getElementById('main');
    if (!main || document.getElementById('wwPanelPushBox')) return;

    const looksLikeMore = /czego ci brakuje|wyloguj|zespół|statystyki/i.test(main.textContent || '');
    if (!looksLikeMore) return;

    const box = document.createElement('section');
    box.id = 'wwPanelPushBox';
    box.style.cssText = 'margin-top:20px;padding:18px;border-radius:16px;background:#fff;border:1px solid #E2DDD3;';
    box.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
        '<div>' +
          '<h3 style="margin:0;font-size:1rem;">Powiadomienia do klientów (Web Push)</h3>' +
          '<p style="margin:4px 0 0;color:#6F695F;font-size:.84rem;">Aktywni odbiorcy: <b id="wwPushSubCount">…</b></p>' +
        '</div>' +
      '</div>' +
      '<form id="wwPushSendForm" style="display:grid;gap:10px;margin-top:12px;">' +
        '<label style="display:grid;gap:4px;font-size:.82rem;font-weight:700;">' +
          'Odbiorcy' +
          '<select id="wwPushAudience" style="padding:9px 11px;border-radius:10px;border:1px solid #D6D0C4;font-family:inherit;">' +
            '<option value="all">Wszyscy z włączonymi powiadomieniami</option>' +
            '<option value="near_reward">Blisko nagrody (brakuje 1–2 pieczątek)</option>' +
            '<option value="reward_ready">Gotowa nagroda do odebrania</option>' +
            '<option value="birthday_today">Mają dziś urodziny</option>' +
          '</select>' +
        '</label>' +
        '<label style="display:grid;gap:4px;font-size:.82rem;font-weight:700;">' +
          'Tytuł' +
          '<input type="text" id="wwPushTitle" maxlength="60" placeholder="np. Brakuje Ci tylko 1 pieczątki do nagrody!" required style="padding:9px 11px;border-radius:10px;border:1px solid #D6D0C4;font-family:inherit;">' +
        '</label>' +
        '<label style="display:grid;gap:4px;font-size:.82rem;font-weight:700;">' +
          'Treść powiadomienia' +
          '<textarea id="wwPushBody" rows="2" maxlength="160" placeholder="Wpadnij w tym tygodniu i odbierz swój rabat." required style="padding:9px 11px;border-radius:10px;border:1px solid #D6D0C4;font-family:inherit;"></textarea>' +
        '</label>' +
        '<button type="submit" id="wwPushSubmitBtn" style="padding:11px 16px;border-radius:11px;border:none;background:#E0B354;color:#1A1407;font-weight:800;cursor:pointer;font-family:inherit;">Wyślij powiadomienie</button>' +
        '<div id="wwPushSendMsg" style="font-size:.82rem;font-weight:700;color:#6F695F;"></div>' +
      '</form>';

    main.appendChild(box);

    const countEl = document.getElementById('wwPushSubCount');
    const formEl = document.getElementById('wwPushSendForm');
    const btnEl = document.getElementById('wwPushSubmitBtn');
    const msgEl = document.getElementById('wwPushSendMsg');

    const bizId = detectPanelBusinessId();
    if (bizId && countEl) {
      WW.rpc('push_subscribers_count', { p_business: bizId })
        .then((n) => { countEl.textContent = String(n ?? 0); })
        .catch(() => { countEl.textContent = '0'; });
    } else if (countEl) {
      countEl.textContent = '0';
    }

    if (formEl) {
      formEl.addEventListener('submit', async (e) => {
        e.preventDefault();
        const currentBizId = detectPanelBusinessId();
        if (!currentBizId) {
          msgEl.textContent = 'Nie wykryto aktywnego lokalu.';
          return;
        }
        btnEl.disabled = true;
        msgEl.textContent = 'Wysyłanie...';
        try {
          const res = await WW.fn('send-push', {
            business_id: currentBizId,
            audience: document.getElementById('wwPushAudience').value,
            title: document.getElementById('wwPushTitle').value.trim(),
            body: document.getElementById('wwPushBody').value.trim()
          });
          msgEl.textContent = 'Wysłano do odbiorców: ' + (res.sent ?? 'OK');
          formEl.reset();
        } catch (err) {
          msgEl.textContent = err.message || 'Błąd wysyłki powiadomienia.';
        } finally {
          btnEl.disabled = false;
        }
      });
    }
  }

  function initPanelObserver() {
    const main = document.getElementById('main');
    if (!main) return;
    ensurePanelNotifyBox();
    const obs = new MutationObserver(() => ensurePanelNotifyBox());
    obs.observe(main, { childList: true, subtree: true });
  }

  initClientDock();
  initPanelObserver();
})();
