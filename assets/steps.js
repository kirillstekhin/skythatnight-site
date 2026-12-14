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
    box.style.cssText = 'margin:0 0 1rem;padding:.8rem 1rem;border:1px solid var(--gold,#c9a961);border-radius:3px;' +
      'background:rgba(201,169,97,.08);font-family:var(--sans);line-height:1.45';
    box.innerHTML = '<div style="font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;color:var(--gold,#c9a961);margin-bottom:.25rem">' +
      'Printable digital file · £4.99</div>' +
      '<div style="font-size:.9rem;color:var(--moon-sub,#c8cfdc)">Enter the date and ' + (P === 'moon' ? 'place' : 'town') +
      ' below, then tap “Get the digital file”. Ready in about 10 minutes.</div>';
    row.insertAdjacentElement('beforebegin', box);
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
      setTimeout(function () { var w = cover(); if (w > 0) window.scrollBy(0, -w); }, 60);
    }
    setTimeout(go, 350);
    setTimeout(go, 1200);                     /* превью дорисовывается и сдвигает форму */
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
    document.addEventListener('change', function (e) {
      if (e.isTrusted && e.target && e.target.id === 'sm-date') ev('date');
    }, true);
    document.addEventListener('input', function (e) {
      if (e.isTrusted && e.target && e.target.id === 'sm-place') ev('place');
    }, true);
    document.addEventListener('click', function (e) {
      if (!e.isTrusted || !e.target || !e.target.closest) return;
      if (e.target.closest('.sm-digital-buy')) ev('buy_digital');
      else if (e.target.closest('#sm-buy')) ev('buy_print');
    }, true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
