/* Посадка из рекламы цифры + счётчик шагов (14.12.2026, владелец: «да, все три»).
   1) Пришёл по ссылке цифры (#sm-digital или utm_campaign=digital…) — показываем форму с первой строкой
      «Printable digital file · £4.99 — enter the date…», а не цену чужой даты ниже формы.
   2) Шаги: открыл → увидел блок цифры → тронул дату → начал вводить место → нажал «Купить».
      ⛔Ничего личного: без cookie и хранилища, без введённых значений; случайный номер живёт только в памяти вкладки.
      Приёмник — Worker skn-ev (workers/ev), чтение — tools/funnel_steps.py. */
(function () {
  var EV = 'https://skn-ev.shopcienty-uk.workers.dev/ev';
  var P = /moon/.test(location.pathname) ? 'moon' : 'sky';
  var C = '';
  try { C = (new URLSearchParams(location.search).get('utm_campaign') || '').slice(0, 40); } catch (e) {}
  var DIG = location.hash === '#sm-digital' || /^digital/.test(C);
  window.sknLandDate = DIG;                  /* starmap.js / moon.js: не скроллить к цене, если ведём к дате */
  var V = Math.random().toString(36).slice(2, 10);
  var M = (window.matchMedia && matchMedia('(max-width: 700px)').matches) ? 'mob' : 'desk';
  var sent = {};
  function ev(s) {
    if (sent[s]) return;
    sent[s] = 1;
    var b = 's=' + s + '&p=' + P + '&c=' + encodeURIComponent(C) + '&v=' + V + '&m=' + M;
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(EV, new Blob([b], { type: 'application/x-www-form-urlencoded' }))) return;
    } catch (e) {}
    try { fetch(EV, { method: 'POST', body: b, mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }); } catch (e) {}
  }
  function landHint() {
    var date = document.getElementById('sm-date');
    var panel = date && date.closest('.sm-panel');
    var row = date && date.closest('.sm-row2');
    if (!panel || !row || document.querySelector('.sm-land-digital')) return;
    var box = document.createElement('div');
    box.className = 'sm-land-digital';
    box.style.cssText = 'margin:0 0 .8rem;padding:.65rem .9rem;border:1px solid var(--gold,#c9a961);border-radius:3px;' +
      'background:rgba(201,169,97,.08);font-family:var(--sans);line-height:1.45';
    box.innerHTML = '<div style="font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;color:var(--gold,#c9a961);margin-bottom:.25rem">' +
      'Printable digital file · £4.99</div>' +
      '<div style="font-size:.9rem;color:var(--moon-sub,#c8cfdc)">Pick your date and ' + (P === 'moon' ? 'place' : 'town') +
      ' below. The poster above is only an example.</div>' +
      '<div style="font-size:.78rem;color:var(--moon-faint,#9aa5b8);margin-top:.25rem">PNG 300 dpi + PDF · ready in about 10 minutes</div>';
    row.insertAdjacentElement('beforebegin', box);
    blankDate(date);
    /* на телефоне сверху липнут шапка и мини-превью постера: ставим строку под шапку, потом, если её
       накрыла липкая полоса, сдвигаем на величину перекрытия (у Луны превью отлипает у конца блока) */
    function cover() {
      var hb = box.getBoundingClientRect(), worst = 0;
      ['header', '.sm-preview-wrap'].forEach(function (sel) {
        var el = document.querySelector(sel);
        if (!el || !/sticky|fixed/.test(getComputedStyle(el).position)) return;
        var r = el.getBoundingClientRect();
        if (r.top <= hb.top && r.bottom > hb.top - 8) worst = Math.max(worst, r.bottom + 8 - hb.top);
      });
      return worst;
    }
    function go() {
      var hd = document.querySelector('header');
      var hh = hd ? hd.getBoundingClientRect().height : 0;
      window.scrollTo({ top: box.getBoundingClientRect().top + window.pageYOffset - hh - 8 });
      setTimeout(function () {
        var w = cover(); if (w > 0) window.scrollBy(0, -w);
        /* поле даты не должно прятаться под баннером cookie внизу экрана; строку при этом не уводим под шапку */
        var bn = document.getElementById('skn-consent'), d = document.getElementById('sm-date');
        if (!bn || !d || !bn.offsetHeight) return;
        var over = d.getBoundingClientRect().bottom + 10 - bn.getBoundingClientRect().top;
        var room = box.getBoundingClientRect().top - hh - 8;
        if (over > 0) {
          window.scrollBy(0, Math.min(over, Math.max(0, room)));
          var back = cover(); if (back > 0) window.scrollBy(0, -back);   /* липкое превью важнее: строка должна быть видна */
        }
      }, 60);
    }
    var moved = false;                        /* человек сам листнул/коснулся — второй скачок не делаем (Codex 16.12) */
    ['touchstart', 'wheel', 'keydown', 'focusin'].forEach(function (t) {
      window.addEventListener(t, function () { moved = true; }, { once: true, passive: true, capture: true });
    });
    setTimeout(go, 350);
    setTimeout(function () { if (!moved) go(); }, 1200);   /* превью дорисовывается и сдвигает форму */
  }
  /* 16.12 (владелец: «да»): из 49 заходов из рекламы дату не поменял никто — поле открывалось с демо-ночью
     19.06.2021 и выглядело заполненным. При заходе из рекламы поле пустое и подсвечено, пока человек не выберет
     дату. Состояние конструктора не трогаем: нажал «купить», не выбрав дату, — сработает штатное окно
     «Is this your night?» (DEFAULT_NIGHT в starmap.js / moon.js) с датой примера, молча она в оплату не уйдёт. */
  function blankDate(date) {
    if (!document.getElementById('sm-land-css')) {
      var st = document.createElement('style');
      st.id = 'sm-land-css';
      st.textContent = '#sm-date.sm-land-empty{outline:2px solid var(--gold,#c9a961);outline-offset:2px;min-height:2.9rem;' +
        'animation:sm-land-pulse 1.6s ease-in-out 3}' +
        '@keyframes sm-land-pulse{50%{outline-color:rgba(201,169,97,.25)}}' +
        '@media (prefers-reduced-motion:reduce){#sm-date.sm-land-empty{animation:none}}';
      document.head.appendChild(st);
    }
    var tries = 0, touched = false;
    date.addEventListener('change', function () { touched = true; if (date.value) date.classList.remove('sm-land-empty'); });
    /* конструктор ставит дату примера после загрузки каталога — ждём её и только тогда очищаем */
    var t = setInterval(function () {
      if (touched || ++tries > 60) { clearInterval(t); return; }
      if (date.value) { clearInterval(t); date.value = ''; date.classList.add('sm-land-empty'); }
    }, 100);
  }
  function watchDigital() {
    var tries = 0;
    var t = setInterval(function () {
      var box = document.getElementById('sm-digital');
      if (!box && ++tries < 40) return;
      clearInterval(t);
      if (!box || !('IntersectionObserver' in window)) return;
      var io = new IntersectionObserver(function (es) {
        if (es.some(function (x) { return x.isIntersecting; })) { ev('seen_digital'); io.disconnect(); }
      }, { threshold: 0.5 });
      io.observe(box);
    }, 250);
  }
  function start() {
    ev('land');
    if (DIG) landHint();
    watchDigital();
    ['change', 'input'].forEach(function (t) {
      document.addEventListener(t, function (e) {
        if (e.isTrusted && e.target && e.target.id === 'sm-date' && e.target.value) ev('date');
      }, true);
    });
    document.addEventListener('input', function (e) {
      if (e.isTrusted && e.target && e.target.id === 'sm-place') ev('place');
    }, true);
    /* ⛔16.12 (нашёл Codex): при пустом поле даты конструктор всё ещё держит ночь-пример 19.06.2021, а если
       человек поменял только время, окно «Is this your night?» не всплывает (isDefaultNight сравнивает и время) —
       файл ушёл бы в оплату с чужой датой. Пока поле даты пустое, кнопки покупки не работают и просят дату. */
    document.addEventListener('click', function (e) {
      if (!DIG || !e.target || !e.target.closest) return;
      var b = e.target.closest('.sm-digital-buy, #sm-buy');
      var d = document.getElementById('sm-date');
      if (!b || !d || d.value) return;
      e.preventDefault(); e.stopImmediatePropagation();
      var n = document.querySelector('.sm-land-need');
      if (!n) {
        n = document.createElement('div');
        n.className = 'sm-land-need'; n.setAttribute('role', 'alert');
        n.style.cssText = 'margin:.35rem 0 0;font-size:.85rem;color:var(--gold,#c9a961);font-family:var(--sans)';
        n.textContent = 'Choose your date first, then tap again.';
        var row = d.closest('.sm-row2') || d.parentNode;
        row.insertAdjacentElement('afterend', n);
      }
      n.hidden = false;
      d.classList.add('sm-land-empty');
      d.scrollIntoView({ behavior: 'smooth', block: 'center' });
      try { d.focus(); } catch (x) {}
    }, true);
    document.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'sm-date' && e.target.value) {
        var n = document.querySelector('.sm-land-need'); if (n) n.hidden = true;
      }
    }, true);
    document.addEventListener('click', function (e) {
      if (!e.isTrusted || !e.target || !e.target.closest) return;
      if (e.target.closest('.sm-digital-buy')) ev('buy_digital');
      else if (e.target.closest('#sm-buy')) ev('buy_print');
    }, true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
