/* SKN — рекламная атрибуция на стороне браузера (14.09.2026).
   Схема: platform/ATTRIBUTION_SPEC.md · сервер: Worker `skn-attr-prod` на /api/attr
   Общий модуль: подключается ДО starmap.js и moon.js, обоим нужен один и тот же путь.

   ⛔РЕКЛАМА — УЧЁТ, А НЕ ГЕЙТ. Ни одна ветка не имеет права помешать оплате: не ответил
   сервер, вышел таймаут, отказано в согласии, не влез токен — покупатель уходит платить по
   ПРЕЖНЕЙ ссылке с чистым design-кодом.

   ⛔ДО СОГЛАСИЯ ИДЕНТИФИКАТОР НЕ СОХРАНЯЕТСЯ НИГДЕ: ни в localStorage, ни в cookies, ни в
   sessionStorage, ни на сервере. Он живёт в переменной страницы.

   ⛔ТОКЕН ПРИДУМЫВАЕТ КЛИЕНТ, А НЕ СЕРВЕР (правка по замечанию юзера). Иначе оборванный
   запрос оставлял сервер с сохранённым идентификатором, а клиента — без токена, которым
   его отзывать: `abort` отменяет ОЖИДАНИЕ ответа, но не саму запись. Теперь попытка
   известна заранее, поэтому отозвать можно и то, ответа по чему мы не получили.

   ⛔СРАВНИВАЕМ ВЕРСИЮ СОГЛАСИЯ, А НЕ ТОЛЬКО ТЕКУЩЕЕ ЗНАЧЕНИЕ. «Отозвал → согласился снова»
   во время полёта запроса даёт то же самое `granted`, но это уже ДРУГОЕ согласие: ответ
   относится к старому. Поэтому перед запросом версия фиксируется и сверяется после.

   ⛔В ОЧЕРЕДЬ ОТЗЫВА КЛАДЁМ ТОЛЬКО ТОКЕН И ТЕХНИКУ ПОВТОРА. Никакого рекламного
   идентификатора: очередь живёт в localStorage и переживает отказ согласия. */
(function () {
  'use strict';

  /* ⛔ПО УМОЛЧАНИЮ — ОТНОСИТЕЛЬНЫЙ АДРЕС, то есть тот же хост, где находится покупатель
     (`www.skythatnight.com`). Переопределяется ТОЛЬКО в тестовом окружении, где витрина и
     Worker живут на разных адресах; в бою переопределения нет и CORS не нужен. */
  var ENDPOINT = (typeof window !== 'undefined' && window.SKN_ATTR_ENDPOINT) || '/api/attr';
  var TIMEOUT_MS = 1200;              /* верхняя граница задержки перед оплатой */
  var REVOKE_TIMEOUT_MS = 4000;
  var SESSION_ID_KEY = 'skn_attr_id';        /* идентификатор — ТОЛЬКО после согласия */
  var SESSION_TOKEN_KEY = 'skn_attr_token';
  var PENDING_KEY = 'skn_attr_pending_revoke';
  var LINKED_KEY = 'skn_attr_linked';        /* токены, уже привязанные к оплате */
  var CONSENT_VER_KEY = 'skn_consent_ver';
  var CONSENT_KEY = 'skn_consent';
  var ID_PARAMS = [['gclid', 'gclid'], ['wbraid', 'wbraid'], ['gbraid', 'gbraid']];
  var ID_RE = /^[A-Za-z0-9_.-]{10,200}$/;
  /* ⛔27 СИМВОЛОВ: `t` + 26 base32 = 128 бит (замечание юзера 14.09). Было 12 — я взял
     8 байт и обрезал их до 11 символов, то есть выбрасывал 9 бит из 64 и писал в описании
     несуществующие «8 байт → 11 символов». Токен даёт право ОТОЗВАТЬ запись, поэтому
     случайность тут не место экономить. */
  var TOKEN_RE = /^t[a-z2-7]{26}$/;
  var CLIENT_REF_MAX = 200;           /* предел Stripe — тот же, что в fulfil.py */

  var mem = { id_type: null, id_value: null };

  function get(store, k) { try { return store.getItem(k); } catch (e) { return null; } }
  function set(store, k, v) {
    try { v === null ? store.removeItem(k) : store.setItem(k, v); } catch (e) {}
  }
  function parse(raw, dflt) { try { return JSON.parse(raw); } catch (e) { return dflt; } }

  /* ── согласие ─────────────────────────────────────────────────────────── */
  function consent() {
    var g = get(localStorage, CONSENT_KEY) === 'granted';
    return {
      granted: g,
      ad_storage: g ? 'granted' : 'denied',
      ad_user_data: g ? 'granted' : 'denied',
      /* Версия растёт при каждой СМЕНЕ решения. Одинаковое `granted` до и после отзыва
         различается именно ею. */
      ver: Number(get(localStorage, CONSENT_VER_KEY) || 0),
    };
  }

  function bumpConsentVer() {
    set(localStorage, CONSENT_VER_KEY, String(Number(get(localStorage, CONSENT_VER_KEY) || 0) + 1));
  }

  /* ── идентификатор ────────────────────────────────────────────────────── */
  function capture(search) {
    /* ⛔ТЕСТОВАЯ ВИТРИНА НЕ БЕРЁТ ИДЕНТИФИКАТОРЫ ИЗ URL (замечание юзера 14.09). Префикс
       `TEST` на сервере — фильтр, а не доказательство вымышленности: реальный gclid можно
       подставить в адрес и случайно прогнать по тестовому пути. Поэтому когда задана
       фикстура, URL не читается ВООБЩЕ — источник данных ровно один и он заранее известен. */
    var fx = (typeof window !== 'undefined') && window.SKN_ATTR_FIXTURE;
    if (fx && fx.id_value && ID_RE.test(fx.id_value) && ID_PARAMS.some(function (p) { return p[1] === fx.id_type; })) {
      mem.id_type = fx.id_type; mem.id_value = fx.id_value;
      if (consent().granted) persist();
      return;
    }
    if (fx) return;                      /* фикстура задана, но негодная — молчим, URL не читаем */
    var q = new URLSearchParams(search === undefined ? location.search : search);
    for (var i = 0; i < ID_PARAMS.length; i++) {
      var v = q.get(ID_PARAMS[i][0]);
      if (v && ID_RE.test(v)) { mem.id_type = ID_PARAMS[i][1]; mem.id_value = v; break; }
    }
    if (consent().granted) persist();
  }

  function persist() {
    if (!mem.id_value) return;
    set(sessionStorage, SESSION_ID_KEY, JSON.stringify(mem));
  }

  function identifier() {
    if (mem.id_value) return { id_type: mem.id_type, id_value: mem.id_value };
    var d = parse(get(sessionStorage, SESSION_ID_KEY), null);
    return d && d.id_value && ID_RE.test(d.id_value) ? d : null;
  }

  function forget() {
    mem.id_type = mem.id_value = null;
    set(sessionStorage, SESSION_ID_KEY, null);
  }

  /* ── сеть ─────────────────────────────────────────────────────────────── */
  function post(body, timeoutMs) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, timeoutMs);
    return fetch(ENDPOINT, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: ctrl.signal, keepalive: true,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        return { ok: r.ok, status: r.status, data: d };
      });
    }).catch(function () {
      return { ok: false, status: 0, data: {} };
    }).then(function (res) { clearTimeout(timer); return res; });
  }

  /* ── очередь отзыва ───────────────────────────────────────────────────── */
  function queue() { var l = parse(get(localStorage, PENDING_KEY), []); return Array.isArray(l) ? l : []; }

  function queueAdd(token) {
    if (!TOKEN_RE.test(token || '')) return;
    var l = queue();
    for (var i = 0; i < l.length; i++) if (l[i].token === token) return;
    /* ⛔ТОЛЬКО ТОКЕН И ТЕХНИКА ПОВТОРА. Рекламного идентификатора здесь нет и быть не может:
       человек отозвал согласие, значит хранить его нам больше не на чем. */
    l.push({ token: token, tries: 0, queued_at: Date.now() });
    set(localStorage, PENDING_KEY, JSON.stringify(l.slice(-20)));
  }

  function queueDrop(token) {
    var left = queue().filter(function (e) { return e.token !== token; });
    set(localStorage, PENDING_KEY, left.length ? JSON.stringify(left) : null);
  }

  function queueBump(token) {
    var l = queue();
    for (var i = 0; i < l.length; i++) if (l[i].token === token) l[i].tries = (l[i].tries || 0) + 1;
    set(localStorage, PENDING_KEY, JSON.stringify(l));
  }

  function revoke(token) {
    if (!TOKEN_RE.test(token || '')) return Promise.resolve(false);
    queueAdd(token);                         /* сначала в очередь, потом попытка */
    return post({ revoke: token }, REVOKE_TIMEOUT_MS).then(function (res) {
      if (res.ok || res.status === 404) {
        queueDrop(token);                    /* ⛔подтверждён — запись очереди удаляется */
        unlink(token);                       /* и привязка снимается: записи больше нет */
        if (get(sessionStorage, SESSION_TOKEN_KEY) === token) set(sessionStorage, SESSION_TOKEN_KEY, null);
        return true;
      }
      queueBump(token);
      return false;
    });
  }

  /* ⛔ПРИВЯЗАННЫЕ К ОПЛАТЕ ТОКЕНЫ АВТОМАТИЧЕСКОЙ ОЧИСТКОЙ НЕ ТРОГАЕМ (замечание юзера
     14.09). Предварительная запись в очередь нужна на случай потерянного ответа — но если
     токен всё-таки доехал до оплаты, автоповтор при следующем заходе стёр бы атрибуцию
     НАСТОЯЩЕЙ покупки. Хранится только сам токен: ни идентификатора, ни заказа.
     ⚠️При НАСТОЯЩЕМ отзыве согласия `revoke()` вызывается явно и работает всё равно —
     привязка не делает запись неудаляемой, она лишь запрещает удалять её МОЛЧА. */
  function linked() { var l = parse(get(localStorage, LINKED_KEY), []); return Array.isArray(l) ? l : []; }

  function markLinked(token) {
    if (!TOKEN_RE.test(token || '')) return;
    var l = linked();
    if (l.indexOf(token) === -1) l.push(token);
    set(localStorage, LINKED_KEY, JSON.stringify(l.slice(-20)));
    queueDrop(token);
  }

  function unlink(token) {
    var l = linked().filter(function (t) { return t !== token; });
    set(localStorage, LINKED_KEY, l.length ? JSON.stringify(l) : null);
  }

  function flushPending() {
    var link = linked();
    var l = queue().filter(function (e) { return link.indexOf(e.token) === -1; }).slice(0, 5);
    return l.reduce(function (p, e) { return p.then(function () { return revoke(e.token); }); },
                    Promise.resolve());
  }

  /* ── канал визита (05.10.2026, R3 аудита AUDIT_2026-10-05) ──────────────
     С 13.09 ни один заказ не был связан с каналом. Канал — КАТЕГОРИЯ без идентификаторов:
     gads / gads-<utm_medium> (в адресе был gclid/gbraid/wbraid; gads-shopping — платный Shopping), gshop (бесплатные товарные листинги Google,
     srsltid), <utm_source>[-<utm_medium>], домен-реферер по списку (google, bing, pinterest,
     etsy, instagram, facebook, youtube, tiktok…), direct, int (переход внутри сайта), other.
     ⛔ДО СОГЛАСИЯ НЕ СОХРАНЯЕТСЯ НИГДЕ — считается из адреса и реферера этой страницы и
     живёт в переменной. После согласия — в sessionStorage, чтобы переход на другую страницу
     сайта не превращал источник входа в «int». К оплате едет суффиксом `_c1_<канал>` ПЕРЕД
     токеном; fulfil.split_client_reference отрезает его всегда — печати метка не мешает. */
  var CHANNEL_KEY = 'skn_channel';
  var CHANNEL_RE = /^[a-z0-9-]{1,24}$/;
  /* ИИ-ассистенты (10.10.2026) — ПЕРВЫМИ: gemini.google.com иначе ушёл бы в «google», copilot — в «other».
     ChatGPT по рефереру метится так же, как по своему utm_source=chatgpt.com («chatgptcom»): один канал. */
  var REF_HOSTS = [['chatgpt', 'chatgptcom'], ['openai', 'chatgptcom'], ['perplexity', 'perplexity'],
    ['claude.ai', 'claude'], ['gemini', 'gemini'], ['bard.google', 'gemini'], ['copilot', 'copilot'],
    ['google', 'google'], ['bing', 'bing'], ['pinterest', 'pinterest'],
    ['etsy', 'etsy'], ['instagram', 'instagram'], ['facebook', 'facebook'], ['youtube', 'youtube'],
    ['tiktok', 'tiktok'], ['duckduckgo', 'ddg'], ['ecosia', 'ecosia'], ['yahoo', 'yahoo'],
    ['stripe', 'stripe']];
  var chanMem = null;

  function channelOf(search, referrer, host) {
    var q = new URLSearchParams(search || '');
    var clean = function (v, n) { return String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, n); };
    var src = clean(q.get('utm_source'), 12), med = clean(q.get('utm_medium'), 10);
    /* Платный клик Google (gclid/gbraid/wbraid) + utm из фида → gads-shopping; без utm (поиск) → gads.
       Бесплатный товарный листинг несёт utm фида без gclid → google-shopping. */
    if (q.get('gclid') || q.get('gbraid') || q.get('wbraid')) return med ? 'gads-' + med : 'gads';
    if (src) return med ? src + '-' + med : src;
    if (q.get('srsltid')) return 'gshop';
    if (!referrer) return 'direct';
    var m = /^[a-z][a-z0-9+.-]*:\/\/([^\/?#:]+)/i.exec(String(referrer));
    if (!m) return 'other';
    var bare = function (h) { return String(h || '').toLowerCase().replace(/^www\./, ''); };
    var rh = bare(m[1]);
    if (host && rh === bare(host)) return 'int';
    for (var i = 0; i < REF_HOSTS.length; i++) if (rh.indexOf(REF_HOSTS[i][0]) !== -1) return REF_HOSTS[i][1];
    return 'other';
  }

  function captureChannel(search, referrer, host) {
    var c = channelOf(search === undefined ? location.search : search,
                      referrer === undefined ? (typeof document !== 'undefined' ? document.referrer : '') : referrer,
                      host === undefined ? (location.hostname || '') : host);
    if (!CHANNEL_RE.test(c)) c = 'other';
    var stored = get(sessionStorage, CHANNEL_KEY);
    if (c === 'int' && stored && CHANNEL_RE.test(stored)) c = stored;   /* источник входа, если было согласие */
    chanMem = c;
    if (consent().granted && c !== 'int') set(sessionStorage, CHANNEL_KEY, c);
    return c;
  }

  function channel() { return chanMem; }

  /* ── токен ────────────────────────────────────────────────────────────── */
  function newToken() {
    var a = new Uint8Array(16);                 /* 128 бит, и все они доезжают до токена */
    crypto.getRandomValues(a);
    var A = 'abcdefghijklmnopqrstuvwxyz234567', bits = 0, acc = 0, out = '';
    for (var i = 0; i < a.length; i++) {
      acc = ((acc << 8) | a[i]) & 0xfff; bits += 8;
      while (bits >= 5) { out += A[(acc >>> (bits - 5)) & 31]; bits -= 5; }
    }
    if (bits > 0) out += A[(acc << (5 - bits)) & 31];   /* хвост, а не отбрасывание */
    return 't' + out;                                   /* 1 + 26 = 27 символов */
  }

  function token() {
    var c = consent();
    if (!c.granted) return Promise.resolve(null);      /* отказ: на сервер не ходим вовсе */
    var id = identifier();
    if (!id) return Promise.resolve(null);
    var have = get(sessionStorage, SESSION_TOKEN_KEY);
    if (have) return Promise.resolve(have);

    /* ⛔ПОПЫТКА ИЗВЕСТНА ЗАРАНЕЕ. Токен придумываем здесь и кладём в очередь отзыва ДО
       запроса: если ответ потеряется, а сервер запись сделает, нам всё равно будет чем
       её отозвать. Успешный ответ уберёт запись из очереди. */
    var t = newToken();
    queueAdd(t);
    var verAtStart = c.ver;
    return post({ attempt: t, id_type: id.id_type, id_value: id.id_value,
                  consent: { ad_storage: c.ad_storage, ad_user_data: c.ad_user_data } }, TIMEOUT_MS)
      .then(function (res) {
        var got = res.ok && res.data && res.data.token;
        var now = consent();
        /* ⛔СВЕРЯЕМ И ЗНАЧЕНИЕ, И ВЕРСИЮ. «Отозвал и согласился снова» даёт то же самое
           `granted`, но это другое согласие — ответ относится к прежнему. */
        if (!now.granted || now.ver !== verAtStart) {
          revoke(t);
          return null;
        }
        if (!got) return null;                 /* очередь оставляем: вдруг запись всё же есть */
        queueDrop(t);
        set(sessionStorage, SESSION_TOKEN_KEY, got);
        return got;
      });
  }

  function buildRef(code, tok, chan) {
    /* Канал (05.10) — перед токеном и только годный; не влезает — теряем канал, а не заказ. */
    var base = code;
    if (chan && CHANNEL_RE.test(chan) && (code + '_c1_' + chan).length <= CLIENT_REF_MAX) base = code + '_c1_' + chan;
    if (!tok) return base;
    var candidate = base + '_a1_' + tok;
    return candidate.length > CLIENT_REF_MAX ? base : candidate;   /* не влез — теряем ТОКЕН */
  }

  /* ── наблюдение за согласием ──────────────────────────────────────────── */
  function watch() {
    var last = consent().granted;
    var tick = function () {
      var now = consent().granted;
      if (now === last) return;
      last = now;
      bumpConsentVer();
      if (now) { persist(); if (chanMem && chanMem !== 'int') set(sessionStorage, CHANNEL_KEY, chanMem); return; }
      forget();
      set(sessionStorage, CHANNEL_KEY, null);
      var tok = get(sessionStorage, SESSION_TOKEN_KEY);
      if (tok) revoke(tok);
    };
    window.addEventListener('storage', tick);
    var iv = setInterval(tick, 500);
    setTimeout(function () { clearInterval(iv); }, 120000);
    return tick;                                  /* возвращаем для проверок */
  }

  /* ⛔ПЕРЕХОД К ОПЛАТЕ — ЗДЕСЬ, А НЕ В КАЖДОЙ ВИТРИНЕ. Обе (звёздная и лунная) зовут одну
     функцию, поэтому «один переход и только один» проверяется один раз и работает в обеих.
     Флаг ставится ДО ожидания токена: поздний ответ не имеет права увести второй раз. */
  var navigated = false;
  /* ⛔«НАЗАД» СО STRIPE (05.10.2026, C-2 аудита): браузер восстанавливает страницу из bfcache
     вместе с `navigated = true`, и кнопка оплаты больше не уводила — покупатель, вернувшийся
     сменить размер или раму, терялся. Восстановленная страница — новый визит к оплате. */
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pageshow', function (e) { if (e && e.persisted) navigated = false; });
  }
  function navigateToPayment(link, code) {
    if (navigated) return Promise.resolve(false);
    navigated = true;
    return token().catch(function () { return null; }).then(function (tok) {
      var ref = buildRef(code, tok, chanMem);
      /* Привязываем ТОЛЬКО если токен реально уехал в ссылку: не влез по длине — значит
         он никуда не привязан, и автоочистка вправе его убрать. (С каналом ref ≠ code и без
         токена, поэтому проверяем сам суффикс токена.) */
      if (tok && ref.indexOf('_a1_' + tok) !== -1) markLinked(tok);
      location.href = link + '?client_reference_id=' + encodeURIComponent(ref);
      return true;
    });
  }

  /* ── ХРАНИЛИЩЕ ДИЗАЙНА (11.10.2026, решение владельца) ─────────────────────────
     Место и подпись сохраняются ОДИН раз — ровно те, что в превью, — и печать берёт их из
     записи, а не из необязательных полей Stripe (6 из 12 оплат сайта на 10.10 пришли с
     пустой подписью → печаталось «Sky That Night»). Переход живёт здесь, рядом с
     navigateToPayment: «один переход и только один» проверяется в одном месте на обеих витринах.
     ⛔ОТКАТ НА СТАРЫЙ ПУТЬ только когда Function НЕДОСТУПНА или НЕ НАСТРОЕНА (сеть, 5xx,
       404/405/501 — её нет на сервере). Тогда покупатель уходит по Payment Link с design-кодом,
       и поля Stripe работают как раньше. Отказы по СОДЕРЖИМОМУ (400/409/410/429) — не откат:
       показываем, что поправить, кнопка оживает, данные целы.
     ⚠️ПОПЫТКА ПРИВЯЗАНА К СОДЕРЖИМОМУ и живёт в sessionStorage: повтор того же дизайна после
       потерянного ответа или F5 идёт с той же попыткой — сервер вернёт ТУ ЖЕ сессию, а не
       создаст вторую. Изменился дизайн — попытка новая. */
  /* В бою — свой origin по маршруту Worker-а; тестовая сборка подставляет адрес тестового Worker-а на workers.dev */
  var DESIGN_ENDPOINT = (typeof window !== 'undefined' && window.SKN_DESIGN_ENDPOINT) || '/api/design';
  var DESIGN_TIMEOUT_MS = 15000;
  var DESIGN_ATTEMPT_KEY = 'skn_design_attempt';
  var DESIGN_ATTEMPT_TTL_MS = 7 * 24 * 3600 * 1000;      /* = срок попытки на сервере */
  var DESIGN_MSG = {
    design_expired: 'Your checkout window has closed. Everything you chose is still here — press the button again and we will open a fresh checkout.',
    attempt_expired: 'Your checkout window has closed. Everything you chose is still here — press the button again and we will open a fresh checkout.',
    checkout_expired: 'Your checkout window has closed. Everything you chose is still here — press the button again and we will open a fresh checkout.',
    already_paid: 'This order has already been paid. Check your inbox for the confirmation — if it is not there, email admin@shopcienty.com and we will sort it out.',
    attempt_content_changed: 'Something changed while we were saving your design. Check the details and press the button again.',
    too_many_requests: 'Too many attempts in a row — please wait a minute and press the button again.',
    invalid: 'We could not save your design. Please check the place and your dedication line, then press the button again.',
    _default: 'We could not save your design, so we have not sent you to payment. Please press the button again.'
  };

  function newAttempt() {
    var t = Math.floor(Date.now() / 1000).toString(36);
    while (t.length < 8) t = '0' + t;
    var r = new Uint8Array(10);
    crypto.getRandomValues(r);
    var tail = '';
    for (var i = 0; i < r.length; i++) { var x = r[i].toString(36); tail += x.length < 2 ? '0' + x : x; }
    return 'a_' + t + tail;
  }
  function designFp(c) {
    var pl = c.place || {};
    var fp = [c.product, c.design_code, c.format, c.dedication || '', pl.name || '', pl.lat, pl.lon];
    if (pl.label) fp.push(pl.label);   /* своя подпись места (28.11.2026): другая подпись — другая попытка */
    return JSON.stringify(fp);
  }
  function designAttempt(content) {
    var fp = designFp(content);
    var d = parse(get(sessionStorage, DESIGN_ATTEMPT_KEY), null);
    if (d && d.a && d.fp === fp && d._at && Date.now() - d._at < DESIGN_ATTEMPT_TTL_MS) return d.a;
    var a = newAttempt();
    set(sessionStorage, DESIGN_ATTEMPT_KEY, JSON.stringify({ a: a, fp: fp, _at: Date.now() }));
    return a;
  }
  function designAttemptDrop() { set(sessionStorage, DESIGN_ATTEMPT_KEY, null); }

  /* content: {product, design_code, format, place:{name,lat,lon[,label]}, dedication, return_path}.
     fallbackLink — Payment Link этого формата (в тестовой сборке — ТОЛЬКО тестовая) или null.
     → Promise<{ok, fallback?, navigated?, message?}>; `navigated` = переход уже был. */
  function navigateViaDesign(content, fallbackLink) {
    if (navigated) return Promise.resolve({ ok: false, navigated: true });
    navigated = true;
    var attempt = designAttempt(content);
    return token().catch(function () { return null; }).then(function (tok) {
      var body = {};
      for (var k in content) if (Object.prototype.hasOwnProperty.call(content, k)) body[k] = content[k];
      body.attempt = attempt;
      if (chanMem && CHANNEL_RE.test(chanMem)) body.channel = chanMem;
      if (tok) body.token = tok;
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, DESIGN_TIMEOUT_MS);
      return fetch(DESIGN_ENDPOINT, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body), signal: ctrl.signal,
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, data: d }; });
      }).catch(function () {
        return { status: 0, data: {} };
      }).then(function (res) {
        clearTimeout(timer);
        var d = res.data || {};
        if (res.status === 200 && d.id && d.payment_link) {
          /* токен в client_reference_id сессии (28 + 28 + 31 символ — всегда влезает) */
          if (tok) markLinked(tok);
          /* «в корзину» для Pinterest (25.11.2026): только если тег уже загружен — а он грузится
             лишь после согласия на cookies. Дизайн сохранён, ссылка на оплату есть. Даём маячку
             300 мс уйти до перехода; без тега переход сразу, как раньше. */
          var pinGo = false;
          try {
            if (window.pintrk) {
              var fm = /^(PRINT|CLASSIC|DIGITAL)(\d{4})$/.exec(content.format || '');
              var pid = fm ? 'SKN-' + (content.product === 'moon' ? 'MOON-' : '') +
                        (fm[1] === 'DIGITAL' ? 'DIGITAL' : fm[1] + '-' + fm[2]) : '';
              window.pintrk('track', 'addtocart', {
                event_id: 'atc_' + d.id, currency: 'GBP', order_quantity: 1,
                line_items: pid ? [{ product_id: pid, product_quantity: 1 }] : []
              });
              pinGo = true;
            }
          } catch (e) {}
          var link = d.payment_link;                      /* ⛔ничего к ссылке не дописываем: у неё #фрагмент */
          if (pinGo) setTimeout(function () { location.href = link; }, 300);
          else location.href = link;
          return { ok: true };
        }
        var unreachable = res.status === 0 || res.status >= 500 || res.status === 404 ||
                          res.status === 405 || res.status === 501;
        if (unreachable && fallbackLink) {
          var ref = buildRef(content.design_code, tok, chanMem);
          if (tok && ref.indexOf('_a1_' + tok) !== -1) markLinked(tok);
          location.href = fallbackLink + '?client_reference_id=' + encodeURIComponent(ref);
          return { ok: true, fallback: true };
        }
        if (res.status === 409 || res.status === 410) designAttemptDrop();   /* новая попытка — по новому нажатию */
        navigated = false;                                   /* перехода не было — кнопка вправе ожить */
        try { if (d.problems) console.warn('[skn] design refused:', d.error, d.problems); } catch (e) {}
        return { ok: false, status: res.status, error: d.error || null,
                 message: DESIGN_MSG[d.error] || DESIGN_MSG._default };
      });
    });
  }

  function boot() {
    try { capture(); watch(); flushPending(); } catch (e) {}
    try { captureChannel(); } catch (e) {}          /* канал — отдельно: его сбой не трогает атрибуцию */
  }

  window.SknAttr = {
    boot: boot, capture: capture, token: token, buildRef: buildRef, revoke: revoke,
    navigateToPayment: navigateToPayment, channelOf: channelOf, captureChannel: captureChannel, channel: channel,
    navigateViaDesign: navigateViaDesign, designAttempt: designAttempt, designAttemptDrop: designAttemptDrop,
    consent: consent, bumpConsentVer: bumpConsentVer, queue: queue, flushPending: flushPending,
    forget: forget, identifier: identifier, watch: watch, linked: linked, markLinked: markLinked,
    _mem: mem, ENDPOINT: ENDPOINT, TIMEOUT_MS: TIMEOUT_MS, CLIENT_REF_MAX: CLIENT_REF_MAX,
  };
})();
