/* SHOPCIENTY — THE MOON THAT NIGHT configurator (04.08.2026).
   Sister of starmap.js: same state/controls/checkout grammar, but the preview is a
   photographic moon (NASA GSFC/LRO texture, assets/starmap/moon-texture.jpg) with the
   TRUE phase of the chosen night. Print file is rendered server-side by
   starmap_v3.render_moon_poster from the same MN2 design code. */
(function () {
'use strict';

/* ── astronomy (mirror of starmap_v3) ── */
/* Meeus, гл. 7 — как starmap_v3.julian_date: григорианский календарь с 15.10.1582, раньше — юлианский. */
function julianDate(y, mo, d, utHours) {
  const greg = y > 1582 || (y === 1582 && (mo > 10 || (mo === 10 && d >= 15)));
  if (mo <= 2) { y -= 1; mo += 12; }
  const a = Math.floor(y / 100);
  const b = greg ? 2 - a + Math.floor(a / 4) : 0;
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (mo + 1)) + d + b - 1524.5 + utHours / 24.0;
}
const CYCLE = 29.530588853;
/* Угол от новолуния по Meeus (48.4) — как starmap_v3.moon_phase (сверка с JPL Horizons:
   tools/sky_math_check.py). Средняя фаза ошибалась до ~0.6 сут — до 5–6 п.п. в подписи. */
function phaseAngle(jd) {
  const T = (jd - 2451545.0) / 36525.0, r = Math.PI / 180;
  const D  = 297.8501921 + 445267.1114034 * T - 0.0018819 * T * T + T * T * T / 545868 - T * T * T * T / 113065000;
  const M  = 357.5291092 + 35999.0502909 * T - 0.0001536 * T * T + T * T * T / 24490000;
  const Mp = 134.9633964 + 477198.8675055 * T + 0.0087414 * T * T + T * T * T / 69699 - T * T * T * T / 14712000;
  const a = D + 6.289 * Math.sin(Mp * r) - 2.100 * Math.sin(M * r) + 1.274 * Math.sin((2 * D - Mp) * r)
          + 0.658 * Math.sin(2 * D * r) + 0.214 * Math.sin(2 * Mp * r) + 0.110 * Math.sin(D * r);
  return (a % 360 + 360) % 360;
}
function moonAge(dateStr, timeStr, tzOffset) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const [hh, mm]   = timeStr.split(':').map(Number);
  const jd = julianDate(y, mo, d, hh + mm / 60 - tzOffset);
  return phaseAngle(jd) / 360 * CYCLE;           // «возраст» = угол в сутках: терминатор и подпись согласованы
}
function illumOf(age)  { return (1 - Math.cos(2 * Math.PI * age / CYCLE)) / 2; }
function moonTitle(age) {
  const lit = illumOf(age), wax = age < CYCLE / 2;
  let name;
  if (lit > 0.96) name = 'FULL MOON';
  else if (lit < 0.04) name = 'NEW MOON';
  else if (Math.abs(lit - 0.5) < 0.07) name = (wax ? 'FIRST' : 'LAST') + ' QUARTER';
  else name = (wax ? 'WAXING ' : 'WANING ') + (lit < 0.5 ? 'CRESCENT' : 'GIBBOUS');
  return `${Math.round(lit * 100)}% ILLUMINATED · ${name}`;
}

/* ── themes: то же семейство, что starmap.js/starmap_v3 ── */
const THEMES = {
  midnight: { page:'#0b1733', sky:'#0a1430', ink:'#eaf0ff', sub:'#8fb0e6', faint:'#6f8bc0',
              star:'#ffffff', accent:'#8fb0e6', label:'Midnight' },
  luxegold: { page:'#0b1733', sky:'#0a1430', ink:'#eaf0ff', sub:'#8fb0e6', faint:'#6f8bc0',
              star:'#ffffff', accent:'#c9a961', label:'Luxe · Gold' },
  luxesilver:{ page:'#0b1733', sky:'#0a1430', ink:'#eaf0ff', sub:'#8fb0e6', faint:'#6f8bc0',
              star:'#ffffff', accent:'#c3ccd8', label:'Luxe · Silver' },
  porcelain:{ page:'#f5f2ea', sky:'#f5f2ea', ink:'#0d1830', sub:'#33496e', faint:'#5f7396',
              star:'#0d1830', accent:'#243a63', label:'Porcelain' },
  noir:     { page:'#060608', sky:'#060608', ink:'#e8dcc0', sub:'#c9a961', faint:'#8a7845',
              star:'#f5efe0', accent:'#c9a961', label:'Noir' },
};
function mixThemes(A, B, p) {
  const out = Object.assign({}, B);
  const ch = (h, i) => parseInt(h.slice(i, i + 2), 16);
  for (const k of ['page','sky','ink','sub','faint','star','accent']) {
    out[k] = '#' + [1, 3, 5].map(i =>
      Math.round(ch(A[k], i) + (ch(B[k], i) - ch(A[k], i)) * p).toString(16).padStart(2, '0')).join('');
  }
  return out;
}

const PRINT_SIZES = { '30x40': 4 / 3, '40x50': 5 / 4, '50x70': 7 / 5 };

/* ⛔ПИКСЕЛИ АРТИКУЛОВ — ИЗ fulfil.CATALOG, И ВЫСОТА ХОЛСТА СЧИТАЕТСЯ ИЗ НИХ, КАК В ПЕЧАТИ.
   fulfil.py зовёт движок с `H=round(1200*h/w)`, а не с пропорцией размера. Для пяти артикулов
   это одно и то же, но у CLASSIC3040 файл 3614×4795 — не ровно 3:4: печатный холст 1592, а не
   1600, и вся композиция сдвинута. Меняешь CATALOG в fulfil.py — меняй здесь. */
const PRINT_PX = { PRINT3040: [3600, 4800], PRINT4050: [4800, 6000], PRINT5070: [6000, 8400],
                   CLASSIC3040: [3614, 4795], CLASSIC4050: [4800, 6000], CLASSIC5070: [6000, 8400] };
function canvasH(o, W) {
  const px = PRINT_PX[String(o.frameType || 'print').toUpperCase() + o.size];
  return px ? Math.round(W * px[1] / px[0]) : Math.round(W * PRINT_SIZES[SIZE_CM[o.size] || '30x40']);
}

/* ⛔ШРИФТ ПОСТЕРА — КАК В ПЕЧАТИ (15.09.2026, решение юзера). fulfil.py зовёт движок без
   display_font/body_font, печатный SVG объявляет `Georgia,serif`, и rsvg-convert берёт
   /System/Library/Fonts/Supplemental/Georgia.ttf. Превью объявляло EB Garamond: браузер его
   загружал и рисовал им, а у печатного рендера этого шрифта нет вовсе. Покупатель утверждал
   одну гарнитуру, получал другую — на 0–4% шире. Шрифт интерфейса сайта это не трогает,
   только текст внутри постера. Печатный шрифт не менялся. */
const POSTER_FONT = 'Georgia,serif';
const SIZE_CM = { '3040': '30x40', '4050': '40x50', '5070': '50x70' };
const TEX = 'assets/starmap/moon-texture.jpg';

/* детерминированные звёзды фона (один и тот же узор на всех перерисовках) */
function bgStars(seedCount, W, Hmax, cx, cy, R, color) {
  let s = 0x2F6E2B1;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const out = [];
  for (let i = 0; i < seedCount; i++) {
    const x = 70 + rnd() * (W - 140), y = 70 + rnd() * (Hmax - 70);
    if ((x - cx) ** 2 + (y - cy) ** 2 < (R * 1.15) ** 2) continue;
    out.push(`<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(0.6 + rnd() * 1.1).toFixed(1)}" fill="${color}" opacity="${(0.15 + rnd() * 0.45).toFixed(2)}"/>`);
  }
  return out.join('');
}

function renderSvg(o) {
  const t = o._themeMix || THEMES[o.theme] || THEMES.midnight;
  const age = o._age !== undefined ? o._age : moonAge(o.dateStr, o.timeStr, o.tz);
  const W = 1200;
  const H = canvasH(o, W);                        // из пикселей артикула, как в fulfil.py
  const porcelain = o.theme === 'porcelain';

  const brandPad = 58, textBlock = 236, gap = 96;
  const region = H - brandPad - textBlock - gap;
  const R = Math.min(0.317 * W, region * 0.40);
  const cx = W / 2, cy = 118 + region * 0.44;
  const ty0 = cy + R + gap;

  const s = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">`];
  s.push(`<rect width="${W}" height="${H}" fill="${t.page}"/>`);
  s.push(`<rect x="34" y="34" width="${W-68}" height="${H-68}" fill="none" stroke="${t.accent}" stroke-width="1.4" opacity="0.9"/>`);
  s.push(`<rect x="44" y="44" width="${W-88}" height="${H-88}" fill="none" stroke="${t.accent}" stroke-width="0.6" opacity="0.7"/>`);

  if (!porcelain) s.push(bgStars(96, W, cy + R * 0.5, cx, cy, R, t.star));

  const phase = 2 * Math.PI * age / CYCLE;
  const k = Math.cos(phase);
  const wax = age < CYCLE / 2;
  const lit = 1 - (k + 1) / 2;
  const blur = Math.max(2.5, R * 0.025);

  s.push('<defs>');
  s.push(`<clipPath id="mnclip"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath>`);
  s.push(`<filter id="mnterm" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${blur.toFixed(1)}"/></filter>`);
  if (porcelain) {
    const c = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
    const ink = c(t.sub), page = c(t.page);
    const row = (i) => {
      const a = (ink[i] - page[i]).toFixed(4), b = page[i].toFixed(4);
      return i === 0 ? `${a} 0 0 0 ${b}` : i === 1 ? `0 ${a} 0 0 ${b}` : `0 0 ${a} 0 ${b}`;
    };
    s.push(`<filter id="mnduo"><feColorMatrix type="matrix" values="${row(0)} ${row(1)} ${row(2)} 0 0 0 1 0"/></filter>`);
  } else {
    s.push(`<radialGradient id="mngl" cx="50%" cy="50%" r="50%"><stop offset="70%" stop-color="${t.accent}" stop-opacity="0.13"/><stop offset="100%" stop-color="${t.accent}" stop-opacity="0"/></radialGradient>`);
  }
  s.push('</defs>');
  if (!porcelain) s.push(`<circle cx="${cx}" cy="${cy}" r="${(R*1.28).toFixed(0)}" fill="url(#mngl)"/>`);
  s.push(`<g clip-path="url(#mnclip)">`);
  s.push(`<image href="${TEX}" x="${(cx-R*1.005).toFixed(0)}" y="${(cy-R*1.005).toFixed(0)}" width="${(R*2.01).toFixed(0)}" height="${(R*2.01).toFixed(0)}"${porcelain ? ' filter="url(#mnduo)"' : ''}/>`);
  if (lit < 0.985) {
    /* Свипы выверены матрицей фаз 06.08 (экранные координаты, y вниз):
       waxing: внешняя дуга тени слева (sweep 0); waning: справа (sweep 1);
       терминатор повторяет out при k>0 (crescent) и инвертирует при k<0 (gibbous). */
    const big = R * 1.02, rx = Math.abs(k) * big;
    const sweepOut = wax ? 0 : 1;
    const sweepIn = k > 0 ? sweepOut : 1 - sweepOut;
    const shade = porcelain ? t.page : '#04060f';
    s.push(`<path d="M ${cx} ${cy-big} A ${big} ${big} 0 0 ${sweepOut} ${cx} ${cy+big} A ${rx.toFixed(1)} ${big} 0 0 ${sweepIn} ${cx} ${cy-big} Z" fill="${shade}" opacity="${porcelain ? 0.93 : 0.96}" filter="url(#mnterm)"/>`);
  }
  s.push('</g>');
  s.push(`<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${t.accent}" stroke-width="1.2" opacity="${porcelain ? 0.75 : 0.5}"/>`);

  /* типографика — грамматика звёздного постера */
  const esc = x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const ctext = (txt, yy, size, fill, ls) =>
    s.push(`<text x="${cx}" y="${yy}" fill="${fill}" font-family="${POSTER_FONT}" font-size="${size}" letter-spacing="${ls}" text-anchor="middle">${esc(txt)}</text>`);
  const months = ['','JANUARY','FEBRUARY','MARCH','APRIL','MAY','JUNE','JULY','AUGUST','SEPTEMBER','OCTOBER','NOVEMBER','DECEMBER'];
  const [Y, MO, D] = o.dateStr.split('-').map(Number);
  const ded = ((o.dedication || '').trim() ? o.dedication : 'The Moon That Night').toUpperCase();   // пробелы = пусто, как в fulfil.py
  // ⛔`floor`, а не `round`: печать усекает (`int` в starmap_v3), и на 33 символах округление
  //   давало 27px против 26px печатных. Мелочь, но это ровно то расхождение превью и печати,
  //   которое мы и вычищаем.
  const dsize = ded.length <= 26 ? 34 : Math.max(19, Math.floor(34 * 26 / ded.length));
  ctext(ded, ty0, dsize, t.ink, ded.length <= 26 ? '4' : '2');
  const oy = ty0 + 26;
  s.push(`<line x1="${cx-130}" y1="${oy}" x2="${cx-14}" y2="${oy}" stroke="${t.accent}" stroke-width="0.8" opacity="0.7"/>`);
  s.push(`<line x1="${cx+14}" y1="${oy}" x2="${cx+130}" y2="${oy}" stroke="${t.accent}" stroke-width="0.8" opacity="0.7"/>`);
  s.push(`<path d="M ${cx} ${oy-5} L ${cx+4} ${oy} L ${cx} ${oy+5} L ${cx-4} ${oy} Z" fill="${t.accent}"/>`);
  ctext(moonTitle(age), oy + 34, 20, t.sub, '4');
  ctext(((o.placeLabel || '').trim() || o.place || '').toUpperCase(), oy + 66, 21, t.sub, '6');
  ctext(`${months[MO]} ${D}, ${Y}  ·  ${o.timeStr}`, oy + 100, 19,
        porcelain ? t.ink : (o.theme === 'midnight' ? '#c9d6f2' : t.sub), '1');
  const la = `${Math.abs(o.lat).toFixed(4)}°${o.lat >= 0 ? 'N' : 'S'}`;
  const lo = `${Math.abs(o.lon).toFixed(4)}°${o.lon >= 0 ? 'E' : 'W'}`;
  ctext(`${la}   ${lo}`, oy + 132, 16, t.faint, '2');
  ctext('S K Y ,  T H A T  N I G H T', H - 58, 14, t.faint, '3');
  s.push('</svg>');
  return { svg: s.join(''), age };
}

/* ── configurator UI (грамматика starmap.js; цены и линки ОБЩИЕ со звёздным) ── */
const FRAME_TYPES = {
  print:   { label: 'Print only',    note: 'Museum-grade giclée, shipped rolled',  colors: null },
  classic: { label: 'Classic frame', note: 'Gallery classic frame, ready to hang', colors: { black: 'Black', gold: 'Gold', silver: 'Silver' } },
};
const PRICES = {
  print:   { '3040': 34.99, '4050': 39.99, '5070': 44.99 },
  classic: { '3040': 69.99, '4050': 79.99, '5070': 89.99 },
};
/* ⭐ЦИФРОВОЙ ФАЙЛ £19 (11.11.2026, решение владельца D1 в Q4_DECISIONS + «да 9» 11.11; трек S8).
   Файл печатного качества (PNG 300 dpi + PDF) письмом, без печати и доставки — «подарок последней
   минуты». ⛔ОТДЕЛЬНАЯ КНОПКА ПОСЛЕ ВЫБОРА РАЗМЕРА, не третий формат рядом с Print/Classic: так решено,
   чтобы не каннибализировать принт. Размер файла = выбранный размер (DIGITAL3040/4050/5070, одна цена).
   Оплата — только через хранилище дизайна (Worker /api/design, Price из его сетки): Payment Link у цифры
   нет, запасного пути на старую ссылку тоже. Цена = fulfil.DIGITAL_PENCE = design_store.SKN = Worker
   (сверяет site_predeploy_check). ⛔DIGITAL_ON_SALE = true — ТОЛЬКО после боевого Price и выкладки
   Worker с ним (порядок — в отчёте 11.11): без них Worker отвечает not_on_sale, и кнопка вела бы в
   ошибку. Тестовая сборка (tools/test_storefront.py) показывает кнопку всегда. */
const DIGITAL_ON_SALE = true;
const DIGITAL_PRICE = 4.99;   // 12.12.2026 владелец: £4.99 везде (было 19.00)

/* ⛔СВОИ ССЫЛКИ ЛУНЫ (25.09.2026). До этого луна вела на ссылки звёздной карты: цена и
   формат те же, но на странице оплаты стояло «Custom Star Map — Print 30×40 cm». Теперь у
   каждого формата свой Product «Custom Moon Phase Print — …» с той же ценой; настройки
   ссылок клонированы из звёздных (`tools/stripe_moon_links.py`, redirect на thank-you со
   sku SKN-MOON-…). Фулфилмент сверяет оплату по формату из MN2-кода, ссылку не смотрит. */
const PAYMENT_LINKS = {
  PRINT3040: 'https://buy.stripe.com/7sYaEY8R01HT1QvcRW7g40A', PRINT4050: 'https://buy.stripe.com/00w9AU5EOaep8eT6ty7g40B', PRINT5070: 'https://buy.stripe.com/6oU4gA5EOaep1QvbNS7g40C',
  CLASSIC3040: 'https://buy.stripe.com/cNicN69V4cmxan1cRW7g40D', CLASSIC4050: 'https://buy.stripe.com/7sY00kffocmxcv93hm7g40E', CLASSIC5070: 'https://buy.stripe.com/bJe00kgjs0DPeDh4lq7g40F',
};

/* ⛔НОЧЬ ПО УМОЛЧАНИЮ (09.10.2026) — зеркало starmap.js. 08.10 заказ Луны оплатили с этой нетронутой
   ночью: место покупатель привязал, дату — нет. Пока ночь не менялась, перед оплатой спрашиваем
   «Is this your night?». Значение одно на сайт и конвейер (fulfil.DEFAULT_NIGHT, site_predeploy_check). */
const DEFAULT_NIGHT = ['2021-06-19', '21:45'];
const isDefaultNight = () => state.dateStr === DEFAULT_NIGHT[0] && state.timeStr === DEFAULT_NIGHT[1];

const state = {
  dateStr: DEFAULT_NIGHT[0], timeStr: DEFAULT_NIGHT[1],
  place: 'London, United Kingdom', lat: 51.5074, lon: -0.1278, tz: 1, iana: 'Europe/London',
  dedication: '',
  /* дефолт print, а не framed — цена совпадает с обещанием «from £26.99» (см. starmap.js 10.09) */
  theme: 'midnight', frameType: 'print', size: '3040', frameColor: 'white',
};

function formatToken() { return state.frameType.toUpperCase() + state.size; }

function tzOffsetHours(iana, dateStr, timeStr) {
  try {
    const [y, mo, d] = dateStr.split('-').map(Number);
    const [hh, mm]   = timeStr.split(':').map(Number);
    const probe = new Date(Date.UTC(y, mo - 1, d, hh, mm));
    const part = new Intl.DateTimeFormat('en-US', { timeZone: iana, timeZoneName: 'shortOffset' })
      .formatToParts(probe).find(p => p.type === 'timeZoneName').value;
    const m = part.match(/GMT([+-]\d+)(?::(\d+))?/);
    if (!m) return 0;
    return parseInt(m[1], 10) + (m[2] ? Math.sign(parseInt(m[1],10)) * parseInt(m[2],10) / 60 : 0);
  } catch (e) { return Math.round(state.lon / 15); }
}

/* ── ГЕЙТ МЕСТА ПЕРЕД ЧЕКАУТОМ (25.08.2026) — зеркало starmap.js:
   generic-дефолт (Лондон) не уезжает в оплату молча; подробный разбор в starmap.js. */
let placeConfirmed = false;
let placeGateBox = null, placeGateGo = null;

function hidePlaceGate() { if (placeGateBox) placeGateBox.hidden = true; }

/* ⛔ГЕЙТ СТРОКИ (28.11.2026). Поле строки открывалось со ЗНАЧЕНИЕМ «The Moon That Night», а не подсказкой:
   покупатель принимал его за часть дизайна. 7 из 16 печатных файлов сайта ушли с названием бренда
   вместо своих слов; покупатель написал после превью, что не нашёл, где это менять.
   Теперь поле пустое, пустая строка печатает прежний дефолт (рендер выше и fulfil.default_dedication
   не менялись — превью и печать совпадают), а перед оплатой ОДИН раз спрашиваем. */
const DEFAULT_LINE = 'The Moon That Night';
let lineConfirmed = false;
let lineGateBox = null, lineGateGo = null;

function hideLineGate() { if (lineGateBox) lineGateBox.hidden = true; }
const lineNeedsAsk = () => !lineConfirmed && !(state.dedication || '').trim();

function askLineConfirm(onKeep) {
  const input = document.getElementById('sm-dedication');
  if (!input) { lineConfirmed = true; onKeep(); return; }   // разметки нет — покупку не запираем
  lineGateGo = onKeep;
  if (!lineGateBox) {
    lineGateBox = document.createElement('div');
    lineGateBox.className = 'sm-line-gate';
    lineGateBox.style.cssText =
      'margin:.55rem 0;padding:.7rem .9rem;border:1px solid #c9a961;border-radius:6px;' +
      'font-size:.9rem;line-height:1.5;';
    lineGateBox.innerHTML =
      'Your print will say <strong></strong> under the moon. Would you like your own words instead, ' +
      'like a name or “The night we met”?' +
      '<div style="margin-top:.55rem;display:flex;gap:.6rem;flex-wrap:wrap">' +
      '<button type="button" class="sm-gate-change" style="background:#c9a961;color:#111;border:0;' +
      'padding:.45rem .95rem;border-radius:4px;cursor:pointer;font:inherit">Add my own line</button>' +
      '<button type="button" class="sm-gate-keep" style="background:transparent;color:inherit;' +
      'border:1px solid currentColor;padding:.45rem .95rem;border-radius:4px;cursor:pointer;' +
      'font:inherit;opacity:.85">Keep it as it is</button></div>';
    input.insertAdjacentElement('afterend', lineGateBox);
    lineGateBox.querySelector('.sm-gate-keep').addEventListener('click', () => {
      lineConfirmed = true; hideLineGate();
      if (lineGateGo) lineGateGo();
    });
    lineGateBox.querySelector('.sm-gate-change').addEventListener('click', () => {
      hideLineGate();
      input.scrollIntoView({ behavior: 'smooth', block: 'center' });
      input.focus();
    });
  }
  lineGateBox.querySelector('strong').textContent = '“' + DEFAULT_LINE + '”';
  lineGateBox.hidden = false;
  lineGateBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ⛔ГЕЙТ ПОДПИСИ МЕСТА (29.11.2026). Подпись написана для одного места, а место потом сменили —
   на постере стояли бы старые слова над другим небом. Спрашиваем один раз на каждое новое место;
   правка подписи — тоже согласие (labelFor ставит поле ввода). */
let labelFor = '', labelGateBox = null, labelGateGo = null;
const placeKey = () => [state.place, state.lat, state.lon].join('|');
const labelNeedsAsk = () => !!(state.placeLabel || '').trim() && labelFor !== placeKey();
function hideLabelGate() { if (labelGateBox) labelGateBox.hidden = true; }

function askLabelConfirm(onKeep) {
  const input = document.getElementById('sm-place-label');
  if (!input) { labelFor = placeKey(); onKeep(); return; }
  labelGateGo = onKeep;
  if (!labelGateBox) {
    labelGateBox = document.createElement('div');
    labelGateBox.className = 'sm-label-gate';
    labelGateBox.style.cssText = 'margin:.55rem 0;padding:.7rem .9rem;border:1px solid #c9a961;border-radius:6px;' +
      'font-size:.9rem;line-height:1.5;';
    labelGateBox.innerHTML =
      'You changed the place to <strong class="g-place"></strong>, but your print still says ' +
      '<strong class="g-label"></strong>. Keep those words?' +
      '<div style="margin-top:.55rem;display:flex;gap:.6rem;flex-wrap:wrap">' +
      '<button type="button" class="sm-gate-keep" style="background:#c9a961;color:#111;border:0;' +
      'padding:.45rem .95rem;border-radius:4px;cursor:pointer;font:inherit">Keep my words</button>' +
      '<button type="button" class="sm-gate-change" style="background:transparent;color:inherit;' +
      'border:1px solid currentColor;padding:.45rem .95rem;border-radius:4px;cursor:pointer;' +
      'font:inherit;opacity:.85">Change them</button></div>';
    input.insertAdjacentElement('afterend', labelGateBox);
    labelGateBox.querySelector('.sm-gate-keep').addEventListener('click', () => {
      labelFor = placeKey(); hideLabelGate();
      if (labelGateGo) labelGateGo();
    });
    labelGateBox.querySelector('.sm-gate-change').addEventListener('click', () => {
      hideLabelGate();
      input.scrollIntoView({ behavior: 'smooth', block: 'center' });
      input.focus();
    });
  }
  labelGateBox.querySelector('.g-place').textContent = state.place;
  labelGateBox.querySelector('.g-label').textContent = '“' + state.placeLabel.trim() + '”';
  labelGateBox.hidden = false;
  labelGateBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* Вопросы перед оплатой — по очереди: ночь (если она по умолчанию/пример), строка, подпись места, место.
   Каждый ждёт человека: кнопка на это время живая (setPend(false)). */
function runBuyGates(go, setPend) {
  if ((isDefaultNight()) && nightKey !== currentNightKey()) {
    setPend(false);
    askNightConfirm(() => { setPend(true); runBuyGates(go, setPend); });
    return;
  }
  if (lineNeedsAsk()) {
    setPend(false);
    askLineConfirm(() => { setPend(true); runBuyGates(go, setPend); });
    return;
  }
  if (labelNeedsAsk()) {
    setPend(false);
    askLabelConfirm(() => { setPend(true); runBuyGates(go, setPend); });
    return;
  }
  if (placeConfirmed) { go(); return; }
  setPend(false);
  askPlaceConfirm(() => { setPend(true); go(); });
}

function askPlaceConfirm(onKeep) {
  const echo = document.getElementById('sm-place-echo');
  const input = document.getElementById('sm-place');
  const anchor = echo || input;
  if (!anchor) { placeConfirmed = true; onKeep(); return; }   // разметки нет — покупку не запираем
  placeGateGo = onKeep;
  if (!placeGateBox) {
    placeGateBox = document.createElement('div');
    placeGateBox.className = 'sm-place-gate';
    placeGateBox.style.cssText =
      'margin:.55rem 0;padding:.7rem .9rem;border:1px solid #c9a961;border-radius:6px;' +
      'font-size:.9rem;line-height:1.5;';
    placeGateBox.innerHTML =
      'One check before payment — the moon is calculated for <strong></strong>. Is that your place?' +
      '<div style="margin-top:.55rem;display:flex;gap:.6rem;flex-wrap:wrap">' +
      '<button type="button" class="sm-gate-keep" style="background:#c9a961;color:#111;border:0;' +
      'padding:.45rem .95rem;border-radius:4px;cursor:pointer;font:inherit">Yes — that’s right</button>' +
      '<button type="button" class="sm-gate-change" style="background:transparent;color:inherit;' +
      'border:1px solid currentColor;padding:.45rem .95rem;border-radius:4px;cursor:pointer;' +
      'font:inherit;opacity:.85">No — let me type it</button></div>';
    anchor.insertAdjacentElement('afterend', placeGateBox);
    placeGateBox.querySelector('.sm-gate-keep').addEventListener('click', () => {
      placeConfirmed = true; hidePlaceGate();
      if (placeGateGo) placeGateGo();
    });
    placeGateBox.querySelector('.sm-gate-change').addEventListener('click', () => {
      hidePlaceGate();
      if (input) { input.focus(); input.select(); }
    });
  }
  placeGateBox.querySelector('strong').textContent = state.place;
  placeGateBox.hidden = false;
  placeGateBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ── ПОДТВЕРЖДЕНИЕ НОЧИ (09.10.2026) — зеркало askNightConfirm из starmap.js: окно у кнопки, дата,
   время и место словами; «да» запоминает ночь, поменяли что-то — спросим снова. */
let nightKey = null;
let nightGateBox = null, nightGateGo = null;
const currentNightKey = () => [state.dateStr, state.timeStr, state.place, state.placeLabel || ''].join('|');

function longDate(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  return isNaN(d) ? dateStr : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

function hideNightGate() { if (nightGateBox) nightGateBox.hidden = true; }

function askNightConfirm(onKeep) {
  const anchor = document.getElementById('sm-buy');
  if (!anchor) { nightKey = currentNightKey(); placeConfirmed = true; onKeep(); return; }
  nightGateGo = onKeep;
  if (!nightGateBox) {
    nightGateBox = document.createElement('div');
    nightGateBox.className = 'sm-night-gate';
    nightGateBox.style.cssText =
      'margin:.55rem 0;padding:.7rem .9rem;border:1px solid #c9a961;border-radius:6px;' +
      'font-size:.9rem;line-height:1.5;';
    nightGateBox.innerHTML =
      '<div>One check before payment — your print will show the Moon on <strong class="g-when"></strong> ' +
      'over <strong class="g-place"></strong>. Is this your night?</div>' +
      '<div style="margin-top:.55rem;display:flex;gap:.6rem;flex-wrap:wrap">' +
      '<button type="button" class="sm-gate-keep" style="background:#c9a961;color:#111;border:0;' +
      'padding:.45rem .95rem;border-radius:4px;cursor:pointer;font:inherit">Yes — that’s our night</button>' +
      '<button type="button" class="sm-gate-change" style="background:transparent;color:inherit;' +
      'border:1px solid currentColor;padding:.45rem .95rem;border-radius:4px;cursor:pointer;' +
      'font:inherit;opacity:.85">No — let me change it</button></div>';
    anchor.insertAdjacentElement('beforebegin', nightGateBox);
    nightGateBox.querySelector('.sm-gate-keep').addEventListener('click', () => {
      nightKey = currentNightKey(); placeConfirmed = true; lineConfirmed = true; hideNightGate();
      if (nightGateGo) nightGateGo();
    });
    nightGateBox.querySelector('.sm-gate-change').addEventListener('click', () => {
      hideNightGate();
      const el = document.getElementById('sm-date');
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.focus(); }
    });
  }
  nightGateBox.querySelector('.g-when').textContent = `${longDate(state.dateStr)}, ${state.timeStr}`;
  nightGateBox.querySelector('.g-place').textContent = state.place || 'the place you chose';
  nightGateBox.hidden = false;
  nightGateBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* MN2 = лунный продукт; остальная грамматика идентична SM2 — их парсит один fulfil.parse_code. */
function designCode() {
  const d = state.dateStr.replace(/-/g, '');
  const t = state.timeStr.replace(':', '');
  const la = (state.lat >= 0 ? 'N' : 'S') + Math.abs(Math.round(state.lat * 10000));
  const lo = (state.lon >= 0 ? 'E' : 'W') + Math.abs(Math.round(state.lon * 10000));
  const z = 'Z' + Math.round(state.tz * 60);
  return `MN2-${d}-${t}-${la}-${lo}-${z}-${state.theme.toUpperCase()}-${formatToken()}-${state.frameColor.toUpperCase()}`;
}

function refresh() {
  state.tz = tzOffsetHours(state.iana, state.dateStr, state.timeStr);
  const { svg, age } = renderSvg(state);
  const pv = document.getElementById('sm-preview');
  /* Анимация: терминатор ПОЛЗЁТ по луне — интерполяция возраста фазы по кратчайшей
     дуге цикла (та же механика данных, что вращение неба в starmap.js). */
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cut = (refresh._key || '|').indexOf('|');
  const prevSize = (refresh._key || '').slice(0, cut);
  const prevTheme = (refresh._key || '').slice(cut + 1);
  const wasAnim = state._age !== undefined;
  const prevAge = wasAnim ? state._age : refresh._age;
  const fromTheme = state._themeMix || (THEMES[prevTheme] ? THEMES[prevTheme] : null);
  delete state._age; delete state._themeMix;
  if (refresh._anim) { cancelAnimationFrame(refresh._anim); refresh._anim = null; }
  if (refresh._xf) refresh._xf();
  let dA = prevAge === undefined ? 0 : age - prevAge;
  dA = ((dA + CYCLE / 2) % CYCLE + CYCLE) % CYCLE - CYCLE / 2;   // кратчайший путь по циклу
  const moonMoves = prevAge !== undefined && Math.abs(dA) > 0.01;
  const themeMoves = fromTheme && prevTheme !== state.theme;

  if (prevSize && prevSize !== state.size && !reduced) {
    const h0 = pv.offsetHeight;
    const oldSvg = pv.querySelector('svg');
    pv.innerHTML = svg;
    const h1 = pv.offsetHeight;
    if (oldSvg && Math.abs(h1 - h0) > 1) {
      pv.style.position = 'relative'; pv.style.overflow = 'hidden';
      pv.style.height = h0 + 'px';
      oldSvg.style.cssText = 'position:absolute;left:0;top:0;width:100%;transition:opacity .45s ease';
      pv.appendChild(oldSvg);
      void pv.offsetWidth;
      pv.style.transition = 'height .55s cubic-bezier(.3,.6,.2,1)';
      pv.style.height = h1 + 'px';
      oldSvg.style.opacity = '0';
      const done = () => { clearTimeout(tm); oldSvg.remove();
        for (const k of ['position','overflow','height','transition']) pv.style.removeProperty(k);
        refresh._xf = null; };
      const tm = setTimeout(done, 660);
      refresh._xf = done;
    }
  } else if ((moonMoves || themeMoves) && !reduced) {
    /* малый сдвиг даты — фаза почти та же; прокатываем терминатор через ближайшую
       выразительную дугу: минимум 6 «дней» фазы, финал всегда честный */
    if (moonMoves && Math.abs(dA) < 6) dA = (dA < 0 ? -1 : 1) * 6;
    const DUR = moonMoves ? 1800 : 900, THEME_DUR = 900, t0 = performance.now();
    const ease = p => p < 0.5 ? 4*p*p*p : 1 - Math.pow(-2*p + 2, 3) / 2;
    const toTheme = THEMES[state.theme] || THEMES.midnight;
    const target = age, from = prevAge;
    const step = now => {
      const p = Math.min(1, (now - t0) / DUR);
      if (p < 1) {
        const e = ease(p);
        if (moonMoves) state._age = ((from + dA * e) % CYCLE + CYCLE) % CYCLE;
        if (themeMoves) state._themeMix = mixThemes(fromTheme, toTheme,
          ease(Math.min(1, (now - t0) / THEME_DUR)));
        pv.innerHTML = renderSvg(state).svg;
        refresh._anim = requestAnimationFrame(step);
      } else {
        delete state._age; delete state._themeMix;
        pv.innerHTML = renderSvg(state).svg;
        refresh._anim = null;
      }
    };
    if (moonMoves) state._age = from;
    if (themeMoves) state._themeMix = mixThemes(fromTheme, toTheme, 0);
    pv.innerHTML = renderSvg(state).svg;
    refresh._anim = requestAnimationFrame(step);
  } else {
    pv.innerHTML = svg;
  }
  refresh._age = age; refresh._key = state.size + '|' + state.theme;

  const chip = document.getElementById('sm-moon');
  if (chip) chip.textContent = `☾ ${moonTitle(age).toLowerCase()} — exactly as it hung that night`;
  const ft = FRAME_TYPES[state.frameType];
  if (ft.colors && !(state.frameColor in ft.colors)) state.frameColor = Object.keys(ft.colors)[0];
  document.getElementById('sm-price').textContent = `£${PRICES[state.frameType][state.size].toFixed(2)}`;
  document.getElementById('sm-price-note').textContent = ft.note + ' · free delivery to the UK and US';
  document.getElementById('sm-code').textContent = designCode();
  document.querySelectorAll('.sm-format').forEach(b => {
    b.querySelector('.f-price').textContent = `£${PRICES[b.dataset.frametype][state.size].toFixed(2)}`;
  });
  renderFrameColors();
  applyPreviewFrame();
  renderDigital();
}

const FRAME_ASSETS = {
  classic: { black: 'frame-classic-black.png', gold: 'frame-classic-gold.png', silver: 'frame-classic-silver.png' },
};
function applyPreviewFrame() {
  const pv = document.getElementById('sm-preview');
  if (!pv) return;
  const asset = (FRAME_ASSETS[state.frameType] || {})[state.frameColor];
  if (asset) {
    const bw = Math.max(12, Math.round((pv.clientWidth || 560) * 0.06));
    pv.style.border = bw + 'px solid transparent';
    pv.style.borderImage = `url(assets/starmap/${asset}) 80 stretch`;
    pv.style.background = '#0b1220';
  } else {
    pv.style.border = 'none';
    pv.style.borderImage = 'none';
    pv.style.background = '';
  }
}
let _rsz = null;
window.addEventListener('resize', () => { clearTimeout(_rsz); _rsz = setTimeout(applyPreviewFrame, 120); });

function renderFrameColors() {
  const field = document.getElementById('sm-frame-colors');
  const row = document.getElementById('sm-frame-color-row');
  const colors = FRAME_TYPES[state.frameType].colors;
  field.style.display = colors ? '' : 'none';
  if (!colors) return;
  if (!(state.frameColor in colors)) state.frameColor = Object.keys(colors)[0];
  row.innerHTML = '';
  for (const [c, label] of Object.entries(colors)) {
    const b = document.createElement('button');
    b.className = 'sm-frame-color' + (c === state.frameColor ? ' active' : '');
    b.dataset.color = c;
    b.textContent = label;
    b.addEventListener('click', () => { state.frameColor = c; refresh(); });
    row.appendChild(b);
  }
}

function attachGeocode() {
  /* ⚠ БАГ (исправлен 14.08.2026). Раньше координаты применялись ТОЛЬКО по клику на подсказку.
     Пример (вымышленный): человек набирает «Boston», подсказку не нажимает и уходит
     дальше — в поле стоит Boston, а state хранит координаты предыдущего места (скажем,
     Санторини из пресета другой страницы). В дизайн-код уходят СТАРЫЕ координаты, и на
     постере под словом BOSTON печатаются координаты Санторини. Поймать это успевает
     только окно тишины.
     Лечение из трёх частей:
       1. под полем ВСЕГДА видно, какое место реально применено (с координатами);
       2. Enter и уход из поля применяют первую подсказку сами — «набрал и ушёл»
          больше не оставляет расхождения;
       3. если текст так и не удалось привязать к точке, поле возвращается к
          подтверждённому месту, а не притворяется, что выбор состоялся. */
  const input = document.getElementById('sm-place');
  const list  = document.getElementById('sm-place-results');
  const echo  = document.getElementById('sm-place-echo');
  let timer = null, lastResults = [], appliedAt = 0;

  function showEcho(warn) {
    if (!echo) return;
    echo.textContent = (warn ? '⚠ ' : '✦ ') + state.place +
      '  ·  ' + Math.abs(state.lat).toFixed(4) + (state.lat >= 0 ? '°N ' : '°S ') +
      Math.abs(state.lon).toFixed(4) + (state.lon >= 0 ? '°E' : '°W');
    echo.className = warn ? 'sm-place-echo warn' : 'sm-place-echo';
  }

  function apply(res) {
    /* 28.11.2026: город-государство печатался дважды («X, X») — покупатель просил убрать повтор. */
    const sameAsCountry = res.country && res.name && res.name.trim().toLowerCase() === res.country.trim().toLowerCase();
    state.place = sameAsCountry ? res.name : [res.name, res.country].filter(Boolean).join(', ');
    state.lat = res.latitude; state.lon = res.longitude;
    state.iana = res.timezone || 'UTC';
    input.value = state.place;
    list.hidden = true;
    appliedAt = Date.now();
    placeConfirmed = true;      // место привязано человеком — гейт перед оплатой пройден
    hidePlaceGate();
    showEcho(false);
    hideLabelGate();
    if (attachPlaceLabel.sync) attachPlaceLabel.sync();
    refresh();
  }

  /* ⚠ Автовыбор БЕЗ клика обязан быть консервативным. Пример (вымышленный, выдача сверена
     15.09.2026): на запрос «Boston» геокодер первым отдаёт Бостон в Массачусетсе, а покупатель
     почти наверняка имеет в виду Boston в Линкольншире — доставка бесплатна только по UK, и все заказы
     до сих пор были британские. Поэтому при АВТОприменении предпочитаем UK-результат,
     если он есть в выдаче. Явный клик по подсказке этим правилом не трогается: человек
     выбрал сам, и спорить с ним нельзя. */
  /* 25.09.2026: сайт открыт для США. Британцам — как было (UK first); посетителю с американским
     часовым поясом первым предлагаем результат из US («Boston» → Massachusetts), остальным — UK.
     Явный клик по подсказке по-прежнему не трогаем. */
  const HOME = (() => { try { const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    return /^America\//.test(tz) ? 'US' : 'GB'; } catch (e) { return 'GB'; } })();
  function preferred(results) {
    return results.find(r => r.country_code === HOME) || results[0];
  }

  /* ⚠ БРИТАНСКИЕ МЕСТА ПЕРВЫМИ (14.08.2026). Пример (вымышленный): на запрос «Boston» геокодер
     отдаёт ТОЛЬКО американские города — британский Boston в общей выдаче не появляется, и
     покупатель физически не может его выбрать. При этом тот же запрос с countryCode=GB
     находит его сразу. Поэтому спрашиваем дважды и склеиваем: сначала UK, затем мир.
     Для не-британских запросов UK-выдача пустая (проверено на «Santorini» — 0), так что
     ничего не ломается. Все заказы до сих пор были британские, доставка бесплатна по UK. */
  async function search(q) {
    const url = extra => `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=en&format=json${extra}`;
    const get = async u => { try { const r = await fetch(u); return (await r.json()).results || []; } catch (e) { return []; } };
    const [uk, world] = await Promise.all([get(url('&countryCode=' + HOME)), get(url(''))]);
    const seen = new Set(), out = [];
    for (const r of uk.concat(world)) {
      const k = r.latitude.toFixed(3) + ',' + r.longitude.toFixed(3);
      if (seen.has(k)) continue;
      seen.add(k); out.push(r);
    }
    return out.slice(0, 6);
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { list.hidden = true; return; }
    /* пока текст не привязан к точке — честно говорим, что применено ещё старое место */
    if (q !== state.place) showEcho(true);
    timer = setTimeout(async () => {
      lastResults = await search(q);
      list.innerHTML = '';
      lastResults.forEach(res => {
        const li = document.createElement('li');
        li.textContent = [res.name, res.admin1, res.country].filter(Boolean).join(', ');
        li.addEventListener('click', () => apply(res));
        list.appendChild(li);
      });
      list.hidden = lastResults.length === 0;
    }, 250);
  });

  /* Enter — выбрать первое совпадение, не заставляя целиться мышью */
  input.addEventListener('keydown', async e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = input.value.trim();
    if (!q || q === state.place) { list.hidden = true; return; }
    const res = lastResults.length ? lastResults : await search(q);
    if (res.length) apply(preferred(res)); else revert();
  });

  /* Ушёл из поля, ничего не выбрав — применяем сами или откатываем.
     ⚠ Нельзя выходить по `list.hidden`: при клике МЫШЬЮ по подсказке blur срабатывает
     РАНЬШЕ click, и список ещё открыт — проверка «список открыт → выйти» глушила
     автоприменение вообще (поймано при проверке фикса 14.08). Поэтому ждём 250 мс и
     смотрим на флаг: успел ли клик применить место за это время. */
  input.addEventListener('blur', () => {
    const left = Date.now();
    setTimeout(async () => {
      if (appliedAt > left) return;           // клик по подсказке уже всё сделал
      const q = input.value.trim();
      if (!q || q === state.place) return;
      const res = lastResults.length ? lastResults : await search(q);
      if (res.length) apply(preferred(res)); else revert();
    }, 250);
  });

  function revert() {
    input.value = state.place;
    list.hidden = true;
    showEcho(false);
  }

  document.addEventListener('click', e => {
    if (!list.contains(e.target) && e.target !== input) list.hidden = true;
  });
  showEcho(false);
}

/* ⛔ПРИЛИПАНИЕ НАДО ЗАМЕТИТЬ, ЧТОБЫ СЖАТЬ. Чистым CSS состояние «прилипло» не выражается,
   поэтому берём приём с наблюдателем: элемент с `top:0` при прилипании выходит на 1 px за
   верх корня, и доля видимости падает ниже единицы. Нет `IntersectionObserver` — остаётся
   прежнее поведение (превью просто липкое), ничего не ломается.
   ⚠️Планку рамы пересчитываем ДВАЖДЫ: сразу и после перехода — `applyPreviewFrame` берёт
   ширину превью, а в середине анимации она промежуточная. */
function watchStickyPreview() {
  const wrap = document.querySelector('.sm-preview-wrap');
  if (!wrap || typeof IntersectionObserver === 'undefined') return;
  /* ⛔ПРОВЕРЯЕМ ПО ПРОКРУТКЕ, А НЕ НАБЛЮДАТЕЛЕМ ПЕРЕСЕЧЕНИЙ. Сначала стояло два варианта
     на `IntersectionObserver`, и оба врали. Первый решал по самой записи наблюдателя —
     при мгновенной прокрутке записи приходят пачкой, и `entries[0]` описывает устаревшее
     положение. Второй читал геометрию, но обратного вызова могло не быть ВОВСЕ: если
     страница прыгает так, что блок уходит из-под экрана целиком, доля видимости остаётся
     нулём до и после, порог не пересекается и наблюдатель молчит. На лунной витрине именно
     это и случилось: превью прилипало, а сжатия не было.
     Слушатель прокрутки с `rAF` грубее, но честнее: он смотрит на положение, а не на
     событие, и работает одинаково при плавной прокрутке, прыжке и якоре. */
  let last = null, ticking = false;
  /* ⛔ЗОНА НЕЧУВСТВИТЕЛЬНОСТИ. Сжатие меняет высоту блока, страница становится короче, и
     при той же прокрутке верх превью уезжает ВНИЗ — то есть само сжатие может отменить
     условие, по которому оно произошло. На 375×812 замер дал ровно один переход, но на
     экране другой высоты это превратилось бы в мигание. Поэтому порог включения и порог
     выключения разные: сжимаем на 0.5 px, разжимаем только на 24 px. */
  const evaluate = () => {
    const top = wrap.getBoundingClientRect().top;
    const stuck = window.innerWidth <= 980 && (last ? top <= 24 : top <= 0.5);
    if (stuck === last) return;
    last = stuck;
    wrap.classList.toggle('is-stuck', stuck);
    applyPreviewFrame();
    setTimeout(applyPreviewFrame, 240);
  };
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; evaluate(); });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', evaluate);
  evaluate();
}

function attachControls() {
  document.getElementById('sm-date').addEventListener('change', e => { if (e.target.value) { state.dateStr = e.target.value; refresh(); } });
  document.getElementById('sm-time').addEventListener('change', e => { if (e.target.value) { state.timeStr = e.target.value; refresh(); } });
  document.getElementById('sm-dedication').addEventListener('input', e => {
    state.dedication = e.target.value.slice(0, 40);
    hideLineGate();
    refresh();
  });
  document.querySelectorAll('.sm-theme').forEach(btn => btn.addEventListener('click', () => {
    state.theme = btn.dataset.theme;
    document.querySelectorAll('.sm-theme').forEach(b => b.classList.toggle('active', b === btn));
    refresh();
  }));
  document.querySelectorAll('.sm-size').forEach(btn => btn.addEventListener('click', () => {
    state.size = btn.dataset.size;
    document.querySelectorAll('.sm-size').forEach(b => b.classList.toggle('active', b === btn));
    refresh();
  }));
  document.querySelectorAll('.sm-format').forEach(btn => btn.addEventListener('click', () => {
    state.frameType = btn.dataset.frametype;
    document.querySelectorAll('.sm-format').forEach(b => b.classList.toggle('active', b === btn));
    refresh();
  }));
  
  // CRO 01.09.2026: сильнейший наш процесс — превью до печати — теперь виден у кнопки
  (() => {
    const btn = document.getElementById('sm-buy');
    if (btn && !document.querySelector('.sm-preview-note')) {
      const n = document.createElement('div');
      n.className = 'sm-preview-note';
      n.textContent = "\u2713\u00a0 Free preview by email before we print \u2014 we'll fix anything";
      btn.insertAdjacentElement('afterend', n);
    }
  })();
  /* ⛔ЗАПУСК АТРИБУЦИИ — НА ЗАГРУЗКЕ. Модуль общий со звёздной витриной. */
  try { window.SknAttr && window.SknAttr.boot(); } catch (e) {}
  watchStickyPreview();

  /* ⛔КНОПКА ОБЯЗАНА ОТВЕЧАТЬ СРАЗУ (15.09.2026). Между кликом и уходом на Stripe проходит
     до 1.5 с: 300 мс паузы на автопривязку места плюс до 1200 мс ожидания токена атрибуции
     (замер на витрине: холодный клик 546 мс, следующие 191–242 мс). Всё это время кнопка
     выглядела нетронутой. На телефоне это читается как «сломано»: человек жмёт второй раз,
     а второй клик не делает НИЧЕГО — `navigateToPayment` уже помечен сработавшим.
     ⚠️Задержка достаётся ровно тем, кто пришёл ПО ОБЪЯВЛЕНИЮ и дал согласие: без согласия
     или без рекламного идентификатора токен не запрашивается вовсе, и клик мгновенный.
     То есть молчала кнопка именно на самом дорогом трафике.
     ⛔ШИРИНА ЗАКРЕПЛЯЕТСЯ ПЕРЕД СМЕНОЙ ТЕКСТА. Кнопка `inline-block` и ширину берёт от
     содержимого; без этого подпись дёргала бы раскладку в момент нажатия. Подпись подобрана
     короче исходной, чтобы поместиться в ту же ширину. */
  const buyBtn = document.getElementById('sm-buy');
  const BUY_LABEL = buyBtn.textContent;
  let buyPending = false;
  const setBuyPending = on => {
    if (on && !buyBtn.style.width) buyBtn.style.width = buyBtn.offsetWidth + 'px';
    buyPending = on;
    buyBtn.setAttribute('aria-busy', on ? 'true' : 'false');
    buyBtn.style.opacity = on ? '0.72' : '';
    buyBtn.style.cursor = on ? 'progress' : '';
    buyBtn.textContent = on ? 'One moment\u2026' : BUY_LABEL;
  };
  /* «Назад» со Stripe восстанавливает страницу из bfcache с кнопкой в «One moment…» —
     оживляем её (05.10.2026, C-2 аудита; парный сброс — в attr.js). */
  window.addEventListener('pageshow', e => { if (e.persisted) setBuyPending(false); });
  /* Сообщение под кнопкой, когда дизайн не сохранился (хранилище дизайна, 11.10.2026).
     Создаётся на лету: в 40+ страницах разметку не трогаем. */
  const showBuyProblem = msg => {
    let p = document.getElementById('sm-buy-problem');
    if (!p) {
      p = document.createElement('p');
      p.id = 'sm-buy-problem';
      p.setAttribute('role', 'alert');
      p.style.cssText = 'margin:.6rem 0 0;font-size:.92rem;line-height:1.45;color:var(--gold,#c9a961);';
      buyBtn.insertAdjacentElement('afterend', p);
    }
    p.textContent = msg;
    p.hidden = false;
  };
  const hideBuyProblem = () => { const p = document.getElementById('sm-buy-problem'); if (p) p.hidden = true; };

  buyBtn.addEventListener('click', () => {
    if (buyPending) return;
    setBuyPending(true);
    const go = async () => {
      /* ⛔ТЕСТОВАЯ СБОРКА НИКОГДА НЕ ПАДАЕТ ОБРАТНО НА БОЕВЫЕ ССЫЛКИ. Локальная копия сайта
         сама по себе Stripe в тестовый режим не переводит — таблица в этом файле боевая.
         Поэтому при `SKN_TEST_BUILD` берётся ТОЛЬКО подменённая таблица, и если её нет или
         в ней не хватает нужного формата, оплата БЛОКИРУЕТСЯ: покупатель тестовой сборки
         уходит на путь «заказ письмом», а не на живую ссылку. Отката к `PAYMENT_LINKS`
         здесь нет ни при каких условиях — иначе проверка однажды заплатит по-настоящему. */
      const testBuild = typeof window !== 'undefined' && window.SKN_TEST_BUILD === true;
      const links = testBuild ? (window.SKN_PAYMENT_LINKS || {}) : PAYMENT_LINKS;
      const link = links[formatToken()];
      if (testBuild && !link) {
        console.warn('[skn] тестовая сборка: ссылки для', formatToken(), 'нет — оплата заблокирована');
      }
      const code = designCode();
      /* ХРАНИЛИЩЕ ДИЗАЙНА (11.10.2026) — тем же путём, что звёздная карта; см. starmap.js. */
      if (window.SknAttr && window.SknAttr.navigateViaDesign && (link || !testBuild)) {
        hideBuyProblem();
        window.SknAttr.navigateViaDesign({
          product: 'moon', design_code: code, format: formatToken(),
          place: placePayload(),
          dedication: state.dedication || '',
          return_path: location.pathname,
        }, link || null).then(r => {
          if (r.ok) return;
          setBuyPending(false);
          if (!r.navigated && r.message) showBuyProblem(r.message);
        });
        return;
      }
      if (link) {
        /* ⛔ЛУННАЯ ВИТРИНА ИДЁТ ТЕМ ЖЕ ПУТЁМ, что и звёздная: один модуль атрибуции на обе.
           Один переход и только один — флаг ставится ДО ожидания токена, поэтому поздний
           ответ не уводит покупателя второй раз. Любая осечка → чистый design-код. */
        if (window.SknAttr) {
          /* ⚠️`false` значит «переход уже был» — тогда эта кнопка ничего не ждёт и обязана ожить */
          window.SknAttr.navigateToPayment(link, code).then(ok => { if (!ok) setBuyPending(false); });
          return;
        }
        window.location.href = `${link}?client_reference_id=${encodeURIComponent(code)}`;
      } else {
        const box = document.getElementById('sm-checkout-note');
        box.hidden = false;
        box.querySelector('code').textContent = code;
        setBuyPending(false);              // перехода не будет — кнопка оживает
      }
    };
    /* 300 мс — даём blur-автоприменению поля места успеть (см. starmap.js) */
    setTimeout(() => {
      /* ⛔ГЕЙТ МЕСТА ЖДЁТ ЧЕЛОВЕКА, А НЕ СЕРВЕР. Пока он открыт, кнопка обязана быть живой:
         иначе «One moment…» висит над вопросом, на который ответить должен покупатель. */
      runBuyGates(go, setBuyPending);
    }, 300);
  });
  attachDigital();
}

/* ── ЦИФРОВОЙ ФАЙЛ: кнопка под основной покупкой (11.11.2026) ──
   Создаётся на лету, как подсказка о превью: разметку 40+ страниц (их собирают генераторы) не трогаем.
   Те же гейты ночи и места, что у «Buy», тот же путь хранилища дизайна (attr.js navigateViaDesign). */
/* до Рождества блок цифры стоит НАД печатной покупкой, как у звёздной карты (12.12.2026, владелец: «делай на луне тоже») */
const DIGITAL_FIRST_UNTIL = '2026-12-25T00:00:00Z';
const digitalFirst = () => DIGITAL_ON_SALE && Date.now() < Date.parse(DIGITAL_FIRST_UNTIL);
function digitalFormat() { return 'DIGITAL' + state.size; }
function digitalCode() { return designCode().replace(/-[A-Z]+\d{4}-[A-Z]+$/, '-' + digitalFormat() + '-NONE'); }
function renderDigital() {
  const s = document.querySelector('#sm-digital .d-size');
  if (s) s.textContent = (SIZE_CM[state.size] || '30x40').replace('x', '\u00d7') + '\u00a0cm';
}
/* ёлка из звёзд, как созвездие на наших картах, в углу блока цифры (12.12.2026, владелец выбрал вариант C:
   «чтобы было понятно, что не успевает к Рождеству») */
function digitalDeco() {
  return '<svg class="d-deco" viewBox="0 0 110 118" aria-hidden="true">' +
    '<g stroke="#c9a961" stroke-opacity=".55" stroke-width=".9" fill="none">' +
    '<path d="M60 22 L44 48 L76 48 Z"/><path d="M60 40 L38 72 L82 72 Z"/><path d="M60 62 L32 98 L88 98 Z"/><path d="M60 98 L60 108"/></g>' +
    '<g fill="#f4e6bd"><circle cx="44" cy="48" r="1.8"/><circle cx="76" cy="48" r="1.8"/><circle cx="38" cy="72" r="2"/>' +
    '<circle cx="82" cy="72" r="2"/><circle cx="32" cy="98" r="2.2"/><circle cx="88" cy="98" r="2.2"/><circle cx="60" cy="40" r="1.4"/>' +
    '<circle cx="60" cy="62" r="1.4"/><circle cx="60" cy="108" r="1.6"/></g>' +
    '<path class="top" d="M60 10 l2.6 7 7.4 .3 -5.8 4.6 2 7.1 -6.2 -4.1 -6.2 4.1 2 -7.1 -5.8 -4.6 7.4 -.3z" fill="#e7c978"/></svg>';
}
function attachDigital() {
  const on = DIGITAL_ON_SALE || (typeof window !== 'undefined' && window.SKN_TEST_BUILD === true);
  const first = digitalFirst() && document.querySelector('.sm-buyrow');
  const anchor = first || document.querySelector('.sm-preview-note') || document.getElementById('sm-buy');
  if (!on || !anchor || document.getElementById('sm-digital')) return;
  const box = document.createElement('div');
  box.id = 'sm-digital';
  if (first) {
    box.className = 'sm-digital-first';
    box.innerHTML =
      digitalDeco() +
      '<div class="d-eyebrow">Too late for Christmas post? Get it by email</div>' +
      '<div class="d-head"><span class="d-price">\u00a3' + DIGITAL_PRICE.toFixed(2) + '</span>' +
      '<span class="d-what">Digital file \u00b7 PNG 300&nbsp;dpi + PDF \u00b7 <span class="d-size"></span></span></div>' +
      '<button type="button" class="sm-cta sm-digital-buy">Get the digital file</button>' +
      '<p class="d-note">Ready in about 10 minutes: download it right after payment, and we email it too. Print it at home or at any photo shop, or forward it as the gift. ' +
      'Want something changed? Reply to the email and we send a corrected file free. By paying you ask us to make the file now and agree that the 14-day right to cancel ends once it is sent.</p>';
    anchor.insertAdjacentElement('beforebegin', box);
    anchor.classList.add('sm-buyrow-second');
    if (!anchor.querySelector('.d-or')) {
      const or = document.createElement('div');
      or.className = 'd-or';
      or.textContent = 'Or the printed poster, delivered';
      anchor.insertAdjacentElement('afterbegin', or);
    }
    if (!document.getElementById('sm-digital-first-css')) {
      const st = document.createElement('style');
      st.id = 'sm-digital-first-css';
      st.textContent =
        '.sm-digital-first{position:relative;overflow:hidden;margin:0 0 1.6rem;padding:1.2rem 1.2rem 1.1rem;border:1px solid var(--gold,#c9a961);border-radius:3px;' +
        'background:rgba(201,169,97,.07);font-family:var(--sans)}' +
        '.sm-digital-first .d-deco{position:absolute;top:0;right:4px;width:110px;height:118px;pointer-events:none}' +
        '.sm-digital-first .d-deco .top{transform-origin:60px 19px;animation:skn-twinkle 3.2s ease-in-out infinite}' +
        '@keyframes skn-twinkle{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.75;transform:scale(.88)}}' +
        '@media (prefers-reduced-motion:reduce){.sm-digital-first .d-deco .top{animation:none}}' +
        '.sm-digital-first .d-head,.sm-digital-first .d-eyebrow{position:relative}' +
        '.sm-digital-first .d-eyebrow{padding-right:6.5rem}' +
        '.sm-digital-first .d-what{flex-basis:100%}' +
        '@media (max-width:480px){.sm-digital-first .d-deco{width:88px;height:95px}.sm-digital-first .d-eyebrow{padding-right:5.2rem}}' +
        '.sm-digital-first .d-eyebrow{font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;color:var(--gold,#c9a961);margin-bottom:.5rem}' +
        '.sm-digital-first .d-head{display:flex;align-items:baseline;gap:.8rem;flex-wrap:wrap;margin-bottom:.9rem}' +
        '.sm-digital-first .d-price{font-family:var(--serif);font-size:2.3rem;color:var(--moon,#f4f1ea);line-height:1}' +
        '.sm-digital-first .d-what{font-size:.82rem;color:var(--moon-sub,#c8cfdc)}' +
        '.sm-digital-first .sm-digital-buy{width:100%}' +
        '.sm-digital-first .d-note{margin:.7rem 0 0;font-size:.8rem;line-height:1.5;color:var(--moon-faint,#9aa5b8)}' +
        '.sm-buyrow-second .d-or{font-family:var(--sans);font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;color:var(--moon-faint,#9aa5b8);margin-bottom:.35rem}' +
        '.sm-buyrow-second #sm-price{font-size:1.6rem}';
  /* 12.12: «Buy this sky» тоже золотая (владелец: «это всё же тоже золотой оставь») */
      document.head.appendChild(st);
    }
  } else {
  box.style.cssText = 'margin-top:1.1rem;padding-top:1rem;border-top:1px dashed rgba(201,169,97,.3);font-family:var(--sans);';
  box.innerHTML =
    '<div style="font-size:.88rem;color:var(--moon-sub,#c8cfdc);margin-bottom:.55rem">Printing it yourself, or need it tonight?</div>' +
    '<button type="button" class="sm-digital-buy" style="width:100%;background:transparent;color:var(--gold,#c9a961);' +
    'border:1px solid var(--gold,#c9a961);border-radius:3px;padding:.75rem 1rem;font:inherit;font-size:.95rem;cursor:pointer">' +
    'Get the digital file \u2014 \u00a3' + DIGITAL_PRICE.toFixed(2) + '</button>' +
    '<p style="margin:.55rem 0 0;font-size:.8rem;line-height:1.5;color:var(--moon-faint,#9aa5b8)">' +
    'A print-ready file of this design, not a printed poster: PNG at 300&nbsp;dpi and PDF, sized ' +
    '<span class="d-size"></span>. Ready in about 10 minutes, by download and by email. Print it at home or at any ' +
    'photo lab or copy shop. Want something changed? Reply to that email and we send a corrected file free. By paying you ask us to make the file now and agree that the 14-day right to cancel ends once it is sent.</p>';
  anchor.insertAdjacentElement('afterend', box);
  }
  renderDigital();
  /* плашка «Too late for Christmas post?» ведёт сюда: на странице с конфигуратором — к этой кнопке, без перехода */
  document.querySelectorAll('.sm-xbar a[data-digital]').forEach(a => a.setAttribute('href', '#sm-digital'));
  if (location.hash === '#sm-digital' && !window.sknLandDate) setTimeout(() => box.scrollIntoView({ block: 'center' }), 300);
  const btn = box.querySelector('.sm-digital-buy');
  const LABEL = btn.textContent;
  let pending = false;
  const setPending = on => {
    if (on && !btn.style.width) btn.style.width = btn.offsetWidth + 'px';
    pending = on;
    btn.setAttribute('aria-busy', on ? 'true' : 'false');
    btn.style.opacity = on ? '0.72' : '';
    btn.style.cursor = on ? 'progress' : 'pointer';
    btn.textContent = on ? 'One moment\u2026' : LABEL;
  };
  window.addEventListener('pageshow', e => { if (e.persisted) setPending(false); });
  const problem = msg => {
    let p = box.querySelector('.d-problem');
    if (!p) {
      p = document.createElement('p');
      p.className = 'd-problem';
      p.setAttribute('role', 'alert');
      p.style.cssText = 'margin:.6rem 0 0;font-size:.9rem;line-height:1.45;color:var(--gold,#c9a961);';
      box.appendChild(p);
    }
    p.textContent = msg || '';
    p.hidden = !msg;
  };
  btn.addEventListener('click', () => {
    if (pending) return;
    setPending(true);
    problem('');
    const go = () => {
      /* ⛔ТОЛЬКО ЧЕРЕЗ ХРАНИЛИЩЕ ДИЗАЙНА: у цифры нет Payment Link, запасной ссылки — null */
      if (!(window.SknAttr && window.SknAttr.navigateViaDesign)) {
        setPending(false);
        problem('The digital file is not available right now \u2014 email admin@shopcienty.com and we will send you a payment link.');
        return;
      }
      window.SknAttr.navigateViaDesign({
        product: 'moon', design_code: digitalCode(), format: digitalFormat(),
        place: placePayload(),
        dedication: state.dedication || '',
        return_path: location.pathname,
      }, null).then(r => {
        if (r.ok) return;
        setPending(false);
        if (!r.navigated && r.message) problem(r.message);
      });
    };
    setTimeout(() => {                         // 300 мс — как у «Buy»: blur-автоприменение места
      runBuyGates(go, setPending);
    }, 300);
  });
}

/* ── СВОЯ ПОДПИСЬ МЕСТА (28.11.2026) ──
   Покупатель хотел напечатать место своими словами, а поле «Place» — поиск города: что набрано,
   то и геокодируется, и печатается найденное название. Теперь отдельное поле: звёзды считаются
   по найденному месту (state.place + координаты), а на постере строка state.placeLabel, если она есть.
   В запись дизайна уходит place.label; fulfil печатает label, а сверку с координатами делает по name.
   Разметку 40+ страниц не трогаем — элемент создаётся на лету под полем места. */
const PLACE_LABEL_MAX = 40;
function attachPlaceLabel() {
  const input = document.getElementById('sm-place');
  const field = input && input.closest('.sm-field');
  if (!field || document.getElementById('sm-place-label')) return;
  const wrap = document.createElement('div');
  wrap.className = 'sm-field sm-place-label-field';
  wrap.innerHTML =
    '<button type="button" class="sm-place-label-toggle" style="background:none;border:0;padding:0;' +
      'color:var(--moon-sub);font-family:var(--sans);font-size:.8rem;text-decoration:underline;cursor:pointer;">' +
      'Write the place your own way</button>' +
    '<div class="sm-place-label-box" hidden>' +
      '<label for="sm-place-label">Place as printed <span style="text-transform:none;letter-spacing:0;">' +
        '(optional, up to ' + PLACE_LABEL_MAX + ' characters)</span></label>' +
      '<input type="text" id="sm-place-label" maxlength="' + PLACE_LABEL_MAX + '" autocomplete="off" ' +
        'placeholder="e.g. Our first flat, Hackney">' +
      '<div class="sm-place-echo sm-place-label-note"></div>' +
    '</div>';
  field.insertAdjacentElement('afterend', wrap);
  const toggle = wrap.querySelector('.sm-place-label-toggle');
  const box = wrap.querySelector('.sm-place-label-box');
  const own = wrap.querySelector('#sm-place-label');
  const note = wrap.querySelector('.sm-place-label-note');
  const show = () => { toggle.hidden = true; box.hidden = false; };
  attachPlaceLabel.sync = () => {
    own.value = state.placeLabel || '';
    if (state.placeLabel) show();
    note.textContent = state.place
      ? 'The sky is still calculated for ' + state.place + '. Leave this empty to print that name.'
      : 'Pick the place above first: the sky is calculated for it.';
  };
  toggle.addEventListener('click', () => { show(); attachPlaceLabel.sync(); own.focus(); });
  own.addEventListener('input', () => {
    state.placeLabel = own.value.replace(/\s+/g, ' ').trimStart().slice(0, PLACE_LABEL_MAX);
    labelFor = placeKey(); hideLabelGate();
    refresh();
  });
  own.addEventListener('blur', () => { state.placeLabel = (state.placeLabel || '').trim(); });
  attachPlaceLabel.sync();
}
/* что уходит в запись дизайна: label только если покупатель его написал */
function placePayload() {
  const label = (state.placeLabel || '').trim();
  return Object.assign({ name: state.place, lat: state.lat, lon: state.lon }, label ? { label } : {});
}

document.addEventListener('DOMContentLoaded', () => {
  if (window.MN_PRESET) {
    Object.assign(state, window.MN_PRESET);
    /* пресет места страницей = осознанный выбор, гейт не нужен */
    if ('place' in window.MN_PRESET || 'lat' in window.MN_PRESET) placeConfirmed = true;
  }
  document.getElementById('sm-date').value = state.dateStr;
  document.getElementById('sm-time').value = state.timeStr;
  document.getElementById('sm-place').value = state.place;
  document.getElementById('sm-dedication').value = state.dedication;
  document.querySelectorAll('.sm-theme').forEach(b => b.classList.toggle('active', b.dataset.theme === state.theme));
  document.querySelectorAll('.sm-size').forEach(b => b.classList.toggle('active', b.dataset.size === state.size));
  document.querySelectorAll('.sm-format').forEach(b => b.classList.toggle('active', b.dataset.frametype === state.frameType));
  attachGeocode();
  attachPlaceLabel();
  attachControls();
  refresh();
});
})();
