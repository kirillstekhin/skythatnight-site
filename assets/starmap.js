/* SHOPCIENTY star-map configurator — browser port of starmap_v3.py.
   Preview only: the authoritative print file is rendered server-side from the same params. */
(function () {
'use strict';

/* ───────────────────────── astro engine ───────────────────────── */

/* Meeus, гл. 7 — зеркало starmap_v3.julian_date: григорианский календарь с 15.10.1582, раньше —
   юлианский (так записаны исторические даты и так считает JPL Horizons). Прежняя короткая
   формула верна только для 03.1900–02.2100: ночи XIX века уезжали на сутки, 1492 — на 13. */
function julianDate(y, mo, d, utHours) {
  const greg = y > 1582 || (y === 1582 && (mo > 10 || (mo === 10 && d >= 15)));
  if (mo <= 2) { y -= 1; mo += 12; }
  const a = Math.floor(y / 100);
  const b = greg ? 2 - a + Math.floor(a / 4) : 0;
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (mo + 1)) + d + b - 1524.5 + utHours / 24.0;
}
function lstDeg(dateStr, timeStr, lon, tzOffset) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const [hh, mm]   = timeStr.split(':').map(Number);
  const ut = hh + mm / 60 - tzOffset;
  const jd = julianDate(y, mo, d, ut);
  const T  = jd - 2451545.0;
  const gmst = ((280.46061837 + 360.98564736629 * T) % 360 + 360) % 360;
  return { lst: ((gmst + lon) % 360 + 360) % 360, jd };
}
function altAz(raDeg, decDeg, lst, latDeg) {
  const ha   = ((lst - raDeg) % 360 + 360) % 360 * Math.PI / 180;
  const dec  = decDeg * Math.PI / 180;
  const lat  = latDeg * Math.PI / 180;
  const sinA = Math.sin(dec) * Math.sin(lat) + Math.cos(dec) * Math.cos(lat) * Math.cos(ha);
  const alt  = Math.asin(Math.max(-1, Math.min(1, sinA)));
  const cosZ = (Math.sin(dec) - Math.sin(lat) * sinA) / (Math.cos(lat) * Math.cos(alt) + 1e-12);
  let az = Math.acos(Math.max(-1, Math.min(1, cosZ)));
  if (Math.sin(ha) > 0) az = 2 * Math.PI - az;
  return [alt, az];
}
function project(alt, az, cx, cy, R) {
  const r = (Math.PI / 2 - alt) / (Math.PI / 2);
  return [cx + R * r * Math.sin(az), cy - R * r * Math.cos(az)];
}
/* Каталог J2000 → равноденствие даты (Meeus 21.2–21.4) — зеркало starmap_v3.precess_from_j2000.
   Луна и звёздное время уже «даты»: без этого шага звёзды и Луна расходились (0.4° в 2026, 7° в 1492). */
function precessFromJ2000(raDeg, decDeg, jd) {
  const t = (jd - 2451545.0) / 36525.0, r = Math.PI / 180;
  const zeta  = (2306.2181 * t + 0.30188 * t * t + 0.017998 * t * t * t) / 3600 * r;
  const z     = (2306.2181 * t + 1.09468 * t * t + 0.018203 * t * t * t) / 3600 * r;
  const theta = (2004.3109 * t - 0.42665 * t * t - 0.041833 * t * t * t) / 3600 * r;
  const ra0 = raDeg * r + zeta, dec0 = decDeg * r;
  const A = Math.cos(dec0) * Math.sin(ra0);
  const B = Math.cos(theta) * Math.cos(dec0) * Math.cos(ra0) - Math.sin(theta) * Math.sin(dec0);
  const C = Math.sin(theta) * Math.cos(dec0) * Math.cos(ra0) + Math.cos(theta) * Math.sin(dec0);
  return [((Math.atan2(A, B) + z) / r % 360 + 360) % 360, Math.asin(Math.max(-1, Math.min(1, C))) / r];
}
/* Угол от новолуния по Meeus (48.4) — зеркало starmap_v3.moon_phase: средняя фаза ошибалась
   до ~0.6 сут (у четвертей до 5–6 п.п. в подписи), эта сверена с JPL Horizons
   (tools/sky_math_check.py). age — угол в сутках среднего месяца: им рисуется терминатор. */
const SYNODIC = 29.530588853;
function phaseAngle(jd) {
  const T = (jd - 2451545.0) / 36525.0, r = Math.PI / 180;
  const D  = 297.8501921 + 445267.1114034 * T - 0.0018819 * T * T + T * T * T / 545868 - T * T * T * T / 113065000;
  const M  = 357.5291092 + 35999.0502909 * T - 0.0001536 * T * T + T * T * T / 24490000;
  const Mp = 134.9633964 + 477198.8675055 * T + 0.0087414 * T * T + T * T * T / 69699 - T * T * T * T / 14712000;
  const a = D + 6.289 * Math.sin(Mp * r) - 2.100 * Math.sin(M * r) + 1.274 * Math.sin((2 * D - Mp) * r)
          + 0.658 * Math.sin(2 * D * r) + 0.214 * Math.sin(2 * Mp * r) + 0.110 * Math.sin(D * r);
  return (a % 360 + 360) % 360;
}
function moonPhase(jd) {
  const ang = phaseAngle(jd);
  return { age: ang / 360 * SYNODIC, lit: (1 - Math.cos(ang * Math.PI / 180)) / 2, waxing: ang < 180 };
}
function moonName(p) {
  if (p.lit < 0.04)  return 'New moon';
  if (p.lit > 0.96)  return 'Full moon';
  if (Math.abs(p.lit - 0.5) < 0.06) return p.waxing ? 'First quarter' : 'Last quarter';
  if (p.lit < 0.5)   return p.waxing ? 'Waxing crescent' : 'Waning crescent';
  return p.waxing ? 'Waxing gibbous' : 'Waning gibbous';
}

/* ───────────────────────── themes (mirror of starmap_v3.THEMES) ───────────────────────── */

const THEMES = {
  midnight: { page:'#0b1733', sky:'#0a1430', ink:'#eaf0ff', sub:'#8fb0e6', faint:'#6f8bc0',
              star:'#ffffff', ring:'#3a5a9a', grid:'#20345f', lines:'#4f6fa8', lineOp:0.34,
              accent:'#8fb0e6', lineW:0.7, mw:'#a8c4f0', mwOp:0.05, label:'Midnight' },
  luxegold: { page:'#0b1733', sky:'#0a1430', ink:'#eaf0ff', sub:'#8fb0e6', faint:'#6f8bc0',
              star:'#ffffff', ring:'#c9a961', grid:'#20345f', lines:'#4f6fa8', lineOp:0.34,
              accent:'#c9a961', lineW:0.7, mw:'#a8c4f0', mwOp:0.05, label:'Luxe · Gold' },
  luxesilver:{ page:'#0b1733', sky:'#0a1430', ink:'#eaf0ff', sub:'#8fb0e6', faint:'#6f8bc0',
              star:'#ffffff', ring:'#c3ccd8', grid:'#20345f', lines:'#4f6fa8', lineOp:0.34,
              accent:'#c3ccd8', lineW:0.7, mw:'#a8c4f0', mwOp:0.05, label:'Luxe · Silver' },
  porcelain:{ page:'#f5f2ea', sky:'#f5f2ea', ink:'#0d1830', sub:'#33496e', faint:'#5f7396',
              star:'#0d1830', ring:'#0f1b33', grid:'#ccd3e0', lines:'#2c4269', lineOp:0.82,
              accent:'#243a63', lineW:1.6, dotScale:1.8, opMin:0.78, opBase:0.68,
              /* ⛔У Porcelain Млечного Пути НЕТ — так же в печати (`milkyway=False`): на светлой
                 бумаге полоса читается грязью, а не небом. Ноль, а не флаг, чтобы переход между
                 темами гасил её плавно, а не обрывом на первом же кадре. */
              mw:'#1c2a4a', mwOp:0, label:'Porcelain' },
  noir:     { page:'#060608', sky:'#060608', ink:'#e8dcc0', sub:'#c9a961', faint:'#8a7845',
              star:'#f5efe0', ring:'#c9a961', grid:'#1d1a12', lines:'#8a7845', lineOp:0.32,
              accent:'#c9a961', lineW:0.7, mw:'#cfc4a4', mwOp:0.035, label:'Noir' },
};

// Промежуточная палитра для анимации смены темы: hex-цвета и числовые
// параметры лерпятся, отсутствующие числа берут дефолты renderSvg.
function mixThemes(A, B, p) {
  const out = Object.assign({}, B);
  const ch = (h, i) => parseInt(h.slice(i, i + 2), 16);
  for (const k of ['page','sky','ink','sub','faint','star','ring','grid','lines','accent','mw']) {
    out[k] = '#' + [1, 3, 5].map(i =>
      Math.round(ch(A[k], i) + (ch(B[k], i) - ch(A[k], i)) * p).toString(16).padStart(2, '0')).join('');
  }
  const D = { lineOp: 0.34, lineW: 0.7, dotScale: 1, opMin: 0.25, opBase: 0.30, mwOp: 0.05 };
  for (const k in D) {
    const a = A[k] !== undefined ? A[k] : D[k], b = B[k] !== undefined ? B[k] : D[k];
    out[k] = a + (b - a) * p;
  }
  return out;
}

const NAMED = [
  ['Sirius',101.29,-16.72,-1.46],['Canopus',95.99,-52.70,-0.74],['Arcturus',213.92,19.18,-0.05],
  ['Vega',279.23,38.78,0.03],['Capella',79.17,46.00,0.08],['Rigel',78.63,-8.20,0.13],
  ['Procyon',114.83,5.23,0.34],['Betelgeuse',88.79,7.41,0.42],['Altair',297.69,8.87,0.77],
  ['Aldebaran',68.99,16.51,0.85],['Antares',247.35,-26.43,0.96],['Spica',201.30,-11.16,0.98],
  ['Deneb',310.35,45.28,1.25],['Polaris',37.95,89.26,1.98],
];

/* ───────────────────────── SVG renderer ───────────────────────── */

let CATALOG = null; // {stars:[[ra,dec,mag]...], lines:[[[ra,dec],...],...]}
/* Каталог на равноденствие даты: прецессия меняется на 0.14″ в сутки, поэтому пересчёт —
   при смене даты, а не на каждом кадре анимации неба. */
let SKY = null;
function skyOfDate(jd) {
  const key = Math.round(jd);
  if (SKY && SKY.key === key && SKY.src === CATALOG) return SKY;
  const p = (ra, dec) => precessFromJ2000(ra, dec, jd);
  SKY = {
    key, src: CATALOG,
    stars: CATALOG.stars.map(([ra, dec, mag]) => [...p(ra, dec), mag]),
    lines: CATALOG.lines.map(line => line.map(([ra, dec]) => p(ra, dec))),
    milkyway: CATALOG.milkyway ? CATALOG.milkyway.map(feat => feat.map(ring => ring.map(([lon, lat]) => p(lon, lat)))) : null,
    named: NAMED.map(([name, ra, dec, mag]) => [name, ...p(ra, dec), mag]),
  };
  return SKY;
}

function esc(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function moonIconSvg(cx, cy, r, phase, fill, ring) {
  const k = Math.cos(2 * Math.PI * phase.age / 29.530588853);
  const lit = 1 - (k + 1) / 2;
  let s = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${ring}" stroke-width="0.8" opacity="0.7"/>`;
  if (lit < 0.02) return s;
  const big = r - 0.6;
  if (lit > 0.98) return s + `<circle cx="${cx}" cy="${cy}" r="${big}" fill="${fill}" opacity="0.9"/>`;
  const side = phase.waxing ? 1 : -1;
  const rx = Math.abs(k) * big;
  const sweepOut = side === 1 ? 1 : 0;
  const sweepIn  = side === 1 ? (k < 0 ? 1 : 0) : (k < 0 ? 0 : 1);
  s += `<path d="M ${cx} ${cy - big} A ${big} ${big} 0 0 ${sweepOut} ${cx} ${cy + big} A ${rx.toFixed(2)} ${big} 0 0 ${sweepIn} ${cx} ${cy - big} Z" fill="${fill}" opacity="0.9"/>`;
  return s;
}

/* Аспект = print-area Prodigi (иначе печать обрежет постер):
   30x40 → 3:4 · 40x50 → 4:5 · 50x70 → 5:7. Превью ОБЯЗАНО совпадать с печатью. */
const PRINT_SIZES = { '30x40': 4 / 3, '40x50': 5 / 4, '50x70': 7 / 5 };            // H/W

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

function renderSvg(o) {
  // o: {dateStr,timeStr,lat,lon,tz,place,dedication,theme,size}
  let t = THEMES[o.theme] || THEMES.midnight;
  const W = 1200;
  const H = canvasH(o, W);                        // из пикселей артикула, как в fulfil.py
  /* ⛔РАДИУС ЛУНЫ НАД ПОДПИСЬЮ — 13, КАК В ПЕЧАТИ (сверка координат 15.09.2026). Здесь стояло 16,
     а fulfil.py зовёт движок без `moon_r`, то есть с 13. Радиус входит в высоту типоблока: весь
     диск в превью сидел на 3 px выше печатного, а посвящение, орнамент, место, дата и координаты —
     на 3 px ниже. Кегль и интервал при этом совпадали, поэтому сверка по ним этого не видела. */
  const MOON_R = 13;
  const TEXT_H = 108 + (2 * MOON_R + 9) + 136;   // круг → луна → посвящение/место/дата/координаты
  const region = H - 58;                          // полезная высота над строкой бренда
  const R = Math.min(0.4167 * W, (region - TEXT_H - 180) / 2);
  const top = (region - (2 * R + TEXT_H)) / 2;    // остаток поровну → композиция сбалансирована
  const cx = W / 2, cy = top + R;
  const { lst, jd } = lstDeg(o.dateStr, o.timeStr, o.lon, o.tz);
  // Анимация конфигуратора (см. refresh): промежуточные кадры рендерятся с
  // интерполированными _lst/_lat (небо вращается вокруг полюса) и _themeMix
  // (палитра перетекает между темами).
  const L = o._lst !== undefined ? o._lst : lst;
  const LAT = o._lat !== undefined ? o._lat : o.lat;
  const sky = skyOfDate(jd);
  if (o._themeMix) t = o._themeMix;
  const s = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">`];
  s.push(`<defs><clipPath id="skyclip"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath>`
    /* ⛔ТЕ ЖЕ ЧИСЛА, ЧТО В ПЕЧАТИ (`starmap_v3.py`, фильтр `mwb`). Размытие здесь не украшение:
       полоса — это пять вложенных силуэтов, и без него видны их края, как у топографии. */
    + `<filter id="mwblur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="9"/></filter></defs>`);
  s.push(`<rect width="${W}" height="${H}" fill="${t.page}"/>`);
  // passe-partout border
  s.push(`<rect x="34" y="34" width="${W-68}" height="${H-68}" fill="none" stroke="${t.accent}" stroke-width="1.4" opacity="0.9"/>`);
  s.push(`<rect x="44" y="44" width="${W-88}" height="${H-88}" fill="none" stroke="${t.accent}" stroke-width="0.6" opacity="0.7"/>`);
  s.push(`<circle cx="${cx}" cy="${cy}" r="${R}" fill="${t.sky}"/>`);

  /* ── Млечный Путь ───────────────────────────────────────────────────────────────────
     ⛔ПРЕВЬЮ ОБЯЗАНО ПОКАЗЫВАТЬ ТО, ЧТО НАПЕЧАТАЕТСЯ. Печатный движок рисует полосу с
     14.09, витрина — не рисовала: покупатель платил за небо, которого не видел на экране,
     и получал больше обещанного. Лишнее в подарок — всё равно расхождение.
     Геометрия и порядок слоёв повторяют `starmap_v3.render`: полоса ложится на диск неба
     и ПОД линии созвездий, иначе линии тонут в ней.
     ⚠️Данные — упрощённая копия `starmap/milkyway.json` (8.4% точек), её делает
     `tools/make_milkyway_preview.py`; долготы там уже развёрнуты. */
  if (sky.milkyway && t.mwOp > 0.0005) {
    s.push(`<g clip-path="url(#skyclip)" filter="url(#mwblur)">`);
    for (const feat of sky.milkyway) {
      let d = '';
      for (const ring of feat) {
        let path = '', maxAlt = -9, minR = 9;
        for (const [lon, lat] of ring) {
          const [alt, az] = altAz(lon, lat, L, LAT);
          if (alt > maxAlt) maxAlt = alt;
          const rr = (Math.PI / 2 - alt) / (Math.PI / 2);
          if (rr < minR) minR = rr;
          const [x, y] = project(alt, az, cx, cy, R);
          path += (path ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1);
        }
        // те же отсечки, что в печати: кольцо глубоко под горизонтом или далеко за диском
        if (maxAlt < -0.4363 || minR > 1.75) continue;
        d += path + 'Z';
      }
      if (d) s.push(`<path d="${d}" fill="${t.mw}" fill-opacity="${t.mwOp.toFixed(3)}" fill-rule="evenodd"/>`);
    }
    s.push('</g>');
  }

  // constellation lines
  s.push(`<g clip-path="url(#skyclip)" stroke="${t.lines}" stroke-opacity="${t.lineOp}" stroke-width="${t.lineW}" fill="none" stroke-linecap="round">`);
  for (const line of sky.lines) {
    let path = '', pen = false, below = 0;
    for (const [ra, dec] of line) {
      const [alt, az] = altAz(ra, dec, L, LAT);
      if (alt < -0.14) { below++; }
      const [x, y] = project(alt, az, cx, cy, R);
      path += (pen ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1);
      pen = true;
    }
    if (below < line.length) s.push(`<path d="${path}"/>`);
  }
  s.push('</g>');

  // grid + ring + ticks
  s.push(`<circle cx="${cx}" cy="${cy}" r="${(R/3).toFixed(1)}" fill="none" stroke="${t.grid}" stroke-width="1"/>`);
  s.push(`<circle cx="${cx}" cy="${cy}" r="${(2*R/3).toFixed(1)}" fill="none" stroke="${t.grid}" stroke-width="1"/>`);
  s.push(`<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${t.ring}" stroke-width="1.6"/>`);
  s.push(`<circle cx="${cx}" cy="${cy}" r="${R+13}" fill="none" stroke="${t.ring}" stroke-width="0.6" opacity="0.65"/>`);
  for (let deg = 0; deg < 360; deg += 5) {
    const a = deg * Math.PI / 180;
    const L = deg % 45 === 0 ? 14 : deg % 15 === 0 ? 9 : 5;
    const x1 = cx + (R-2) * Math.sin(a), y1 = cy - (R-2) * Math.cos(a);
    const x2 = cx + (R-2-L) * Math.sin(a), y2 = cy - (R-2-L) * Math.cos(a);
    s.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${t.ring}" stroke-width="${deg%45===0?1.2:0.6}" opacity="${deg%45===0?0.9:0.45}"/>`);
  }

  // stars
  s.push(`<g clip-path="url(#skyclip)">`);
  for (const [ra, dec, mag] of sky.stars) {
    const [alt, az] = altAz(ra, dec, L, LAT);
    if (alt <= 0.01) continue;
    const [x, y] = project(alt, az, cx, cy, R);
    const base = Math.max(7.2 - mag, 0.35);
    const rad = Math.max(0.5, 0.30 * Math.pow(base, 1.25)) * (t.dotScale || 1);
    const op  = Math.max(t.opMin || 0.25, Math.min(1, (t.opBase || 0.30) + (7.0 - mag) * 0.11));
    if (mag < 1.6) s.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(rad*2.2).toFixed(1)}" fill="${t.star}" opacity="0.16"/>`);
    s.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rad.toFixed(2)}" fill="${t.star}" fill-opacity="${op.toFixed(2)}"/>`);
  }
  s.push('</g>');

  // labels
  for (const [name, ra, dec, mag] of sky.named) {
    if (mag > 1.05) continue;
    const [alt, az] = altAz(ra, dec, L, LAT);
    if (alt < 0.07) continue;
    const [x, y] = project(alt, az, cx, cy, R);
    s.push(`<text x="${(x+7).toFixed(1)}" y="${(y+3).toFixed(1)}" fill="${t.sub}" fill-opacity="0.85" font-family="${POSTER_FONT}" font-size="12">${name}</text>`);
  }

  // compass
  for (const [ang, lab] of [[0,'N'],[90,'E'],[180,'S'],[270,'W']]) {
    const a = ang * Math.PI / 180;
    s.push(`<text x="${(cx+(R+28)*Math.sin(a)).toFixed(1)}" y="${(cy-(R+28)*Math.cos(a)+8).toFixed(1)}" fill="${t.accent}" font-family="${POSTER_FONT}" font-size="24" text-anchor="middle">${lab}</text>`);
  }

  // typography block
  const months = ['','January','February','March','April','May','June','July','August','September','October','November','December'];
  const [Y, MO, D] = o.dateStr.split('-').map(Number);
  const phase = moonPhase(jd);
  let ty = cy + R + 108;
  s.push(`<g>${moonIconSvg(cx, ty - MOON_R - 1, MOON_R, phase, o.theme === 'porcelain' ? t.ink : t.star, t.accent)}</g>`);
  ty += 2 * MOON_R + 9;                            // как `ty += 2*moon_r + 9` в starmap_v3
  /* ⛔ПОСВЯЩЕНИЕ РИСУЕТСЯ ТЕМИ ЖЕ ПРАВИЛАМИ, ЧТО В ПЕЧАТИ (15.09.2026). Раньше превью всегда
     рисовало 34-й кегль с интервалом 4, а `starmap_v3` уменьшает длинный текст (34 → вплоть
     до 19) и сжимает интервал, а « | » превращает в ДВЕ строки разного размера и сдвигает
     орнамент. Покупатель с длинным посвящением видел на экране текст крупнее печатного и
     почти вплотную к рамке, а с « | » — одну строку с палкой посередине вместо двух строк.
     Утверждать «смотри своё небо до печати» и показывать другую вёрстку нельзя.
     ⚠️Числа скопированы из `starmap_v3.render` намеренно: меняешь там — меняй здесь. */
  const dedFont = (txt, y, size, fill, ls) =>
    s.push(`<text x="${cx}" y="${y}" fill="${fill}" font-family="${POSTER_FONT}" `
         + `font-size="${size}" letter-spacing="${ls}" text-anchor="middle">${esc(txt)}</text>`);
  const dedRaw = (o.dedication || '').trim() ? o.dedication : 'Sky That Night';   // пробелы = пусто, как в fulfil.py
  const dedLines = dedRaw.replace(' | ', '\n').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 2);
  let oy;
  if (dedLines.length === 2) {
    const [l1, l2] = dedLines;
    const s1 = l1.length <= 26 ? 34 : Math.max(21, Math.floor(34 * 26 / l1.length));
    const s2 = Math.max(17, Math.floor(s1 * 0.62));
    dedFont(l1.toUpperCase(), ty, s1, t.ink, l1.length <= 26 ? 4 : 2);
    dedFont(l2.toUpperCase(), ty + Math.floor(s1 * 0.95), s2, t.sub, 3);
    oy = ty + Math.floor(s1 * 0.95) + 24;
  } else {
    const dlen = dedRaw.length;
    const dsize = dlen <= 26 ? 34 : Math.max(19, Math.floor(34 * 26 / dlen));
    dedFont(dedRaw.toUpperCase(), ty, dsize, t.ink, dlen <= 26 ? 4 : 2);
    oy = ty + 26;
  }
  s.push(`<line x1="${cx-130}" y1="${oy}" x2="${cx-14}" y2="${oy}" stroke="${t.accent}" stroke-width="0.8" opacity="0.7"/>`);
  s.push(`<line x1="${cx+14}" y1="${oy}" x2="${cx+130}" y2="${oy}" stroke="${t.accent}" stroke-width="0.8" opacity="0.7"/>`);
  s.push(`<path d="M ${cx} ${oy-5} L ${cx+4} ${oy} L ${cx} ${oy+5} L ${cx-4} ${oy} Z" fill="${t.accent}"/>`);
  s.push(`<text x="${cx}" y="${oy+34}" fill="${t.sub}" font-family="${POSTER_FONT}" font-size="21" letter-spacing="6" text-anchor="middle">${esc(((o.placeLabel||'').trim()||o.place||'').toUpperCase())}</text>`);
  // ⛔цвет даты как в печати: у luxe и noir это `sub` — noir печатался золотом, превью показывало голубым
  s.push(`<text x="${cx}" y="${oy+68}" fill="${o.theme==='porcelain' ? t.ink : o.theme==='midnight' ? '#c9d6f2' : t.sub}" font-family="${POSTER_FONT}" font-size="19" letter-spacing="1" text-anchor="middle">${months[MO]} ${D}, ${Y}  ·  ${o.timeStr}</text>`);
  const latS = Math.abs(o.lat).toFixed(4) + '°' + (o.lat >= 0 ? 'N' : 'S');
  const lonS = Math.abs(o.lon).toFixed(4) + '°' + (o.lon >= 0 ? 'E' : 'W');
  s.push(`<text x="${cx}" y="${oy+100}" fill="${t.faint}" font-family="${POSTER_FONT}" font-size="16" letter-spacing="2" text-anchor="middle">${latS}   ${lonS}</text>`);
  s.push(`<text x="${cx}" y="${H-58}" fill="${t.faint}" font-family="${POSTER_FONT}" font-size="14" letter-spacing="3" text-anchor="middle">S K Y ,  T H A T  N I G H T</text>`);
  s.push('</svg>');
  return { svg: s.join(''), phase, lst };
}

/* ───────────────────────── configurator UI ───────────────────────── */

/* Матрица 3×3: размер × формат. Прайс 2026-07-20 (контрибуция ~£9.99/заказ на клетке). */
const SIZES = { '3040': '30×40 cm', '4050': '40×50 cm', '5070': '50×70 cm' };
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
/* ⭐ЦИФРА ПЕРВОЙ (12.12.2026, владелец: «эту кнопку надо сейчас выпятить… поставить выше той золотой,
   потом уберём»). До даты ниже цифровой файл — главная золотая кнопка НАД ценой печати, печать —
   второстепенная кнопка-контур. После даты — прежний вид (кнопка цифры под «Buy»). Убрать раньше —
   поставить прошедшую дату. */
const DIGITAL_FIRST_UNTIL = '2026-12-25T00:00:00Z';
const digitalFirst = () => DIGITAL_ON_SALE && Date.now() < Date.parse(DIGITAL_FIRST_UNTIL);

/* Stripe Payment Links — создать 9 LIVE-линков в Stripe Dashboard (см. STRIPE_SETUP.md)
   и вписать сюда. Каждой ссылке добавляется ?client_reference_id=<design code> автоматически.
   Пустой линк → показываем design-код + email (fallback-блок), деньги не теряем. */
const PAYMENT_LINKS = {
  PRINT3040: 'https://buy.stripe.com/6oUfZiebk4U566LbNS7g40u', PRINT4050: 'https://buy.stripe.com/14A9AU0ku0DP8eT5pu7g40v', PRINT5070: 'https://buy.stripe.com/cNi4gAd7gbit3YDdW07g40w',
  CLASSIC3040: 'https://buy.stripe.com/00w6oI0ku9aldzd19e7g40x', CLASSIC4050: 'https://buy.stripe.com/8x200k2sC5Y9fHl3hm7g40y', CLASSIC5070: 'https://buy.stripe.com/dRm3cwaZ8euFcv99FK7g40z',
};

/* ⛔НОЧЬ ПО УМОЛЧАНИЮ (09.10.2026). Конструктор открывается с этой ночью, и её можно оплатить, не
   тронув дату: 08.10 так ушёл заказ Луны (место покупатель привязал, дату — нет; верную ночь прислал
   потом четырьмя письмами). Пока ночь не менялась, перед оплатой — то же окно «Is this your night?»,
   что и на страницах поводов. Значение — одно на сайт и конвейер: fulfil.DEFAULT_NIGHT держит заказ с
   этой ночью до ответа покупателя, site_predeploy_check сверяет обе стороны. */
const DEFAULT_NIGHT = ['2021-06-19', '21:45'];
const isDefaultNight = () => state.dateStr === DEFAULT_NIGHT[0] && state.timeStr === DEFAULT_NIGHT[1];

const state = {
  dateStr: DEFAULT_NIGHT[0], timeStr: DEFAULT_NIGHT[1],
  place: 'London, United Kingdom', lat: 51.5074, lon: -0.1278, tz: 1, iana: 'Europe/London',
  dedication: '',
  /* ⚠️10.09.2026 дефолт был framed = £44.99, а главная и реклама обещали «from £26.99»:
     человек жал «Buy this sky» и видел цену на 67% выше обещанной (7 из 24 чекаут-сессий
     за 3 недели — ровно £44.99, формат не трогали). Дефолт переведён на print.
     ⚠️11.09.2026 ярус framed СНЯТ С ПРОДАЖИ целиком (Prodigi снимает Budget Frame
     с производства), цены принтов подняты до 34.99/39.99/44.99 — сетка Ortus.
     07.11.2026 (план £500, Задача 4; решение Q4 31.10): дефолт — Classic 30×40 £69.99, Print с ценой
     виден соседней кнопкой. Обещание «from £34.99» остаётся честным: Print в один клик. Откат —
     вернуть 'print'/'white' здесь и в генераторах поводов, если визит→чекаут упадёт вдвое за 2 недели. */
  theme: 'midnight', frameType: 'classic', size: '3040', frameColor: 'black',
};

/* Токен формата в design-коде: FRAMED3040 / CLASSIC5070 … — его же ждёт fulfil.py CATALOG. */
function formatToken() { return state.frameType.toUpperCase() + state.size; }

/* ── ГЕЙТ МЕСТА ПЕРЕД ЧЕКАУТОМ (25.08.2026) ──
   Место вводится ДВАЖДЫ: здесь (координаты → design-код) и отдельным словом на чекауте
   Stripe. Пример (вымышленный): покупатель ушёл в оплату с нетронутым конфигуратором и
   написал место только там — на постере YORK над координатами дефолтного Лондона. Дефолт не
   должен молча уезжать в оплату: пока покупатель не привязал место САМ (или страница не
   пресетит его осознанно — night-страницы ставят место события), кнопка покупки сначала
   спрашивает, а не редиректит. Серверный близнец — place_mismatch() в fulfil.py
   (коммит 3a75e68): этот гейт ловит ДО оплаты, тот — до печати. */
let placeConfirmed = false;
let placeGateBox = null, placeGateGo = null;
/* ── ПОДТВЕРЖДЕНИЕ НОЧИ НА СТРАНИЦАХ ПОВОДОВ (07.10.2026, советчик) ──
   Пресет страницы повода — ПРИМЕР (Santorini, «Ten years of us»), а не выбор покупателя. Раньше
   он считался осознанным местом, и пример мог незаметно уйти в оплату. Теперь при SM_PRESET.sample
   перед оплатой покупатель видит дату, время, место и подпись и подтверждает их явно; меняет что-то
   после подтверждения — спрашиваем снова. Подпись в design-код не входит: с 11.10.2026 она едет в
   запись дизайна (хранилище, attr.js navigateViaDesign) ровно как в превью — окно так и говорит;
   лишь при откате на Payment Link (Function недоступна) её печатает поле «Dedication line» в Stripe. */
let samplePreset = false;
let nightKey = null;
let nightGateBox = null, nightGateGo = null;
const currentNightKey = () => [state.dateStr, state.timeStr, state.place, state.placeLabel || '', state.dedication].join('|');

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
      '<div>One check before payment — your print will show the sky on <strong class="g-when"></strong> ' +
      'over <strong class="g-place"></strong>. Is this your night?</div>' +
      '<div class="g-ded" style="margin-top:.4rem"></div>' +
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
  const ded = (state.dedication || '').trim();
  nightGateBox.querySelector('.g-ded').textContent = ded
    ? `Your line: “${ded}” — that is the text we print.`
    : `No line of your own yet, so the print will say “${DEFAULT_LINE}”. Add “Name or a short message” above to change it.`;
  nightGateBox.hidden = false;
  nightGateBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function hidePlaceGate() { if (placeGateBox) placeGateBox.hidden = true; }

/* ⛔ГЕЙТ СТРОКИ (28.11.2026). Поле строки открывалось со ЗНАЧЕНИЕМ «Sky That Night», а не подсказкой:
   покупатель принимал его за часть дизайна. 7 из 16 печатных файлов сайта ушли с названием бренда
   вместо своих слов; покупатель написал после превью, что не нашёл, где это менять.
   Теперь поле пустое, пустая строка печатает прежний дефолт (рендер выше и fulfil.default_dedication
   не менялись — превью и печать совпадают), а перед оплатой ОДИН раз спрашиваем. */
const DEFAULT_LINE = 'Sky That Night';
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
      'Your print will say <strong></strong> under the map. Would you like your own words instead, ' +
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
  if ((samplePreset || isDefaultNight()) && nightKey !== currentNightKey()) {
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
      'One check before payment — the stars are calculated for <strong></strong>. Is that your place?' +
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
  placeGateBox.querySelector('strong').textContent = state.place;   // текущее место на момент показа
  placeGateBox.hidden = false;
  placeGateBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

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

/* SM2: включает часовой пояс (Z<минуты, со знаком>). Без него сервер отрендерил бы
   небо другого часа, чем видел клиент — печать не совпала бы с превью. */
function designCode() {
  const d = state.dateStr.replace(/-/g, '');
  const t = state.timeStr.replace(':', '');
  const la = (state.lat >= 0 ? 'N' : 'S') + Math.abs(Math.round(state.lat * 10000));
  const lo = (state.lon >= 0 ? 'E' : 'W') + Math.abs(Math.round(state.lon * 10000));
  const z = 'Z' + Math.round(state.tz * 60);   // смещение в минутах, напр. Z60 / Z-300
  return `SM2-${d}-${t}-${la}-${lo}-${z}-${state.theme.toUpperCase()}-${formatToken()}-${state.frameColor.toUpperCase()}`;
}

function refresh() {
  state.tz = tzOffsetHours(state.iana, state.dateStr, state.timeStr);
  const { svg, phase, lst } = renderSvg(state);
  const pv = document.getElementById('sm-preview');
  // Анимации конфигуратора (04.08, механика thenightsky.com — интерполяция данных,
  // не CSS-повороты). Небо (дата/время/место): rAF-цикл интерполирует LST и широту,
  // купол вращается вокруг НЕБЕСНОГО ПОЛЮСА, малый ΔLST промётывается ±360° («сутки»).
  // Тема: тот же цикл лерпит палитру (mixThemes). Размер: геометрия другая —
  // кроссфейд старого постера + плавная высота контейнера.
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cut = (refresh._key || '|').indexOf('|');
  const prevSize = (refresh._key || '').slice(0, cut);
  const prevTheme = (refresh._key || '').slice(cut + 1);
  const wasAnim = state._lst !== undefined;            // прервали анимацию неба на полпути
  const prevLst = wasAnim ? state._lst : refresh._lst;
  const prevLat = wasAnim ? state._lat : refresh._lat;
  const fromTheme = state._themeMix ||                 // прервали лерп темы — старт с микса
                    (THEMES[prevTheme] ? THEMES[prevTheme] : null);
  delete state._lst; delete state._lat; delete state._themeMix;
  if (refresh._anim) { cancelAnimationFrame(refresh._anim); refresh._anim = null; }
  if (refresh._xf) refresh._xf();                      // добить незавершённый кроссфейд
  let dL = prevLst === undefined ? 0 : lst - prevLst;
  dL = ((dL + 180) % 360 + 360) % 360 - 180;           // кратчайшая дуга, [-180,180)
  const dLat = prevLat === undefined ? 0 : state.lat - prevLat;
  const skyMoves = prevLst !== undefined && (Math.abs(dL) > 0.05 || Math.abs(dLat) > 0.05);
  const themeMoves = fromTheme && prevTheme !== state.theme;

  if (prevSize && prevSize !== state.size && !reduced) {
    // ─ размер: кроссфейд + высота ─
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
  } else if ((skyMoves || themeMoves) && !reduced) {
    // ─ небо и/или тема: покадровый пересчёт ─
    if (skyMoves && Math.abs(dLat) < 0.05 && Math.abs(dL) < 40)
      dL += dL < 0 ? -360 : 360;
    const DUR = skyMoves ? 2400 : 900, THEME_DUR = 900, t0 = performance.now();
    const ease = p => p < 0.5 ? 4*p*p*p : 1 - Math.pow(-2*p + 2, 3) / 2;
    const toTheme = THEMES[state.theme] || THEMES.midnight;
    const step = now => {
      const p = Math.min(1, (now - t0) / DUR);
      if (p < 1) {
        const e = ease(p);
        if (skyMoves) { state._lst = prevLst + dL * e; state._lat = prevLat + dLat * e; }
        if (themeMoves) state._themeMix = mixThemes(fromTheme, toTheme,
          ease(Math.min(1, (now - t0) / THEME_DUR)));
        pv.innerHTML = renderSvg(state).svg;
        refresh._anim = requestAnimationFrame(step);
      } else {
        delete state._lst; delete state._lat; delete state._themeMix;
        pv.innerHTML = renderSvg(state).svg;           // финал — честный рендер
        refresh._anim = null;
      }
    };
    if (skyMoves) { state._lst = prevLst; state._lat = prevLat; }
    if (themeMoves) state._themeMix = mixThemes(fromTheme, toTheme, 0);
    pv.innerHTML = renderSvg(state).svg;               // кадр 0 = прежний вид, без скачка
    refresh._anim = requestAnimationFrame(step);
  } else {
    pv.innerHTML = svg;
  }
  refresh._lst = lst; refresh._lat = state.lat; refresh._key = state.size + '|' + state.theme;
  const chip = document.getElementById('sm-moon');
  chip.textContent = `☾ ${moonName(phase)} — the real moon of your night`;
  const ft = FRAME_TYPES[state.frameType];
  // ⚠️ цвет нормализуем ДО designCode: после смены формата старый цвет может быть
  // невалиден (framed+gold) — иначе Buy в этот момент отправит код, который fulfil.py
  // отбракует уже ПОСЛЕ оплаты.
  if (ft.colors && !(state.frameColor in ft.colors)) state.frameColor = Object.keys(ft.colors)[0];
  document.getElementById('sm-price').textContent = `£${PRICES[state.frameType][state.size].toFixed(2)}`;
  document.getElementById('sm-price-note').textContent = ft.note + ' · free delivery to the UK and US';
  document.getElementById('sm-code').textContent = designCode();
  // цены на кнопках формата — для выбранного размера
  document.querySelectorAll('.sm-format').forEach(b => {
    b.querySelector('.f-price').textContent = `£${PRICES[b.dataset.frametype][state.size].toFixed(2)}`;
  });
  renderFrameColors();
  applyPreviewFrame();
  renderDigital();
  renderXmasBy();
}

/* Живая рама на превью: реальные пиксели Prodigi-шевронов (border-image, прозрачная
   середина, slice 80 = ширина планки в ассете; углы-митры не масштабируются). */
const FRAME_ASSETS = {
  classic: { black: 'frame-classic-black.png', gold: 'frame-classic-gold.png', silver: 'frame-classic-silver.png' },
};
function applyPreviewFrame() {
  const pv = document.getElementById('sm-preview');
  if (!pv) return;
  const asset = (FRAME_ASSETS[state.frameType] || {})[state.frameColor];
  if (asset) {
    // лицо рамы ≈ 20мм на 300мм ширины принта → ~6% ширины превью
    const bw = Math.max(12, Math.round((pv.clientWidth || 560) * 0.06));
    pv.style.border = bw + 'px solid transparent';
    pv.style.borderImage = `url(assets/starmap/${asset}) 80 stretch`;
    pv.style.background = '#0b1220';
  } else {                                     // print only — без рамы
    pv.style.border = 'none';
    pv.style.borderImage = 'none';
    pv.style.background = '';
  }
}
let _rsz = null;
window.addEventListener('resize', () => {
  clearTimeout(_rsz);
  _rsz = setTimeout(applyPreviewFrame, 120);
});

/* Свотчи цвета рамы зависят от формата: framed → white/natural, classic → black/gold/silver. */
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
  async function lookup(q) {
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

  /* ⚠ «CITY, UK» ЛОМАЛ ПРИВЯЗКУ (08.09.2026). open-meteo ищет по имени места: «York, UK»,
     «Bristol, UK» → ПУСТО (при этом «London, England» находит). А плейсхолдер сам подсказывает
     «City, country» — то есть самый естественный британский ввод молча оставлял место
     непривязанным, и покупка упиралась в гейт места. Нет выдачи — повторяем по части до
     запятой; UK-first в lookup сам поставит британский вариант первым. */
  async function search(q) {
    let out = await lookup(q);
    if (!out.length && q.includes(',')) out = await lookup(q.split(',')[0].trim());
    return out;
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
  // мокапы «Framed by hand»: клик → конфигуратор С ЭТОЙ моделью (тема+формат+цвет)
  document.querySelectorAll('.sm-frame-pick').forEach(a => a.addEventListener('click', () => {
    const d = a.dataset;
    if (d.theme) state.theme = d.theme;
    if (d.frametype) state.frameType = d.frametype;
    if (d.color) state.frameColor = d.color;
    document.querySelectorAll('.sm-theme').forEach(b => b.classList.toggle('active', b.dataset.theme === state.theme));
    document.querySelectorAll('.sm-format').forEach(b => b.classList.toggle('active', b.dataset.frametype === state.frameType));
    refresh();                                    // якорь #design сам доскроллит
  }));
  // свотчи цвета рамы динамические — обработчики вешает renderFrameColors()
  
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

  /* ⛔ЗАПУСК АТРИБУЦИИ — НА ЗАГРУЗКЕ, а не при клике: идентификатор приходит в URL и
     исчезнет при первом же переходе, а согласие человек может дать позже. Модуль общий с
     лунной витриной (assets/attr.js) и молчалив: помешать странице он не может. */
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
      /* ХРАНИЛИЩЕ ДИЗАЙНА (11.10.2026): место и подпись уходят в запись ОДИН раз — ровно те,
         что в превью, — и печать берёт их оттуда, а не из полей Stripe. Function недоступна или
         не настроена → attr.js сам уходит по старой ссылке с design-кодом (поля Stripe живы).
         В тестовой сборке без тестовой ссылки — прежний путь «заказ письмом». */
      if (window.SknAttr && window.SknAttr.navigateViaDesign && (link || !testBuild)) {
        hideBuyProblem();
        window.SknAttr.navigateViaDesign({
          product: 'sky', design_code: code, format: formatToken(),
          place: placePayload(),
          dedication: state.dedication || '',
          return_path: location.pathname,
        }, link || null).then(r => {
          if (r.ok) return;
          setBuyPending(false);                 /* перехода не было — кнопка оживает */
          if (!r.navigated && r.message) showBuyProblem(r.message);
        });
        return;
      }
      if (link) {
        /* ⛔ОДИН ПЕРЕХОД И ТОЛЬКО ОДИН. Поздний ответ сервера не имеет права увести
           покупателя второй раз — флаг ставится ДО ожидания токена. */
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
    /* ⚠ 300 мс: клик по кнопке сначала blur-ит поле места, и его автоприменение
       (см. attachGeocode) может успеть привязать набранный текст — не показываем
       гейт человеку, который место только что ввёл, но не нажал Enter. */
    setTimeout(() => {
      /* ⛔ГЕЙТ МЕСТА ЖДЁТ ЧЕЛОВЕКА, А НЕ СЕРВЕР. Пока он открыт, кнопка обязана быть живой:
         иначе «One moment…» висит над вопросом, на который ответить должен покупатель. */
      runBuyGates(go, setBuyPending);
    }, 300);
  });
  attachDigital();
  attachTrust();
  renderXmasBy();   /* после attachDigital: строке «Too late for post?» нужен #sm-digital */
  attachStickyBuy();
}

/* ── ЦИФРОВОЙ ФАЙЛ: кнопка под основной покупкой (11.11.2026) ──
   Создаётся на лету, как подсказка о превью: разметку 40+ страниц (их собирают генераторы) не трогаем.
   Те же гейты ночи и места, что у «Buy», тот же путь хранилища дизайна (attr.js navigateViaDesign). */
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
    '<div style="font-size:.88rem;color:var(--moon-sub,#c8cfdc);margin-bottom:.55rem">Printing it yourself, or short on time?</div>' +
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
        product: 'sky', design_code: digitalCode(), format: digitalFormat(),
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

/* ───────────────────────── boot ───────────────────────── */

document.addEventListener('DOMContentLoaded', async () => {
  if (window.SM_PRESET) {
    const { sample, ...preset } = window.SM_PRESET;
    Object.assign(state, preset);
    samplePreset = !!sample;
    /* night-страницы пресетят место осознанно (место события) — это выбор автора страницы, гейт не
       нужен. Страницы поводов ставят ПРИМЕР (sample: true) — его покупатель подтверждает сам. */
    if (!samplePreset && ('place' in preset || 'lat' in preset)) placeConfirmed = true;
  }
  try {
    /* ⛔ВЕРСИЯ У ДАННЫХ ОБЯЗАТЕЛЬНА, как у скриптов (найдено 15.09.2026 на локальной витрине).
       Скрипты подключаются как `starmap.js?v=NN` и обновляются у вернувшихся посетителей;
       каталог запрашивался БЕЗ версии — и браузер отдавал страницу с новым кодом и старым
       каталогом из кэша. Млечный Путь тогда просто не появлялся, молча: код есть, данных нет.
       ⚠️Меняешь `starmap-data.json` — подними здесь число, иначе увидят изменение только те,
       кто пришёл впервые. */
    const r = await fetch('assets/starmap-data.json?v=2');
    CATALOG = await r.json();
  } catch (e) {
    document.getElementById('sm-preview').innerHTML =
      '<p style="padding:2rem;text-align:center;">Preview unavailable — please refresh.</p>';
    return;
  }
  document.getElementById('sm-date').value = state.dateStr;
  document.getElementById('sm-time').value = state.timeStr;
  document.getElementById('sm-place').value = state.place;
  document.getElementById('sm-dedication').value = state.dedication;
  document.querySelectorAll('.sm-theme').forEach(b => b.classList.toggle('active', b.dataset.theme === state.theme));
  document.querySelectorAll('.sm-size').forEach(b => b.classList.toggle('active', b.dataset.size === state.size));
  document.querySelectorAll('.sm-format').forEach(b => b.classList.toggle('active', b.dataset.frametype === state.frameType));
  // цвета рам отрисует refresh() → renderFrameColors()
  attachGeocode();
  attachPlaceLabel();
  attachControls();
  refresh();
});

/* «Map my own night» (07.09.2026): night-страницы приходят с пресетом исторической ночи и рамой
   Classic — зритель Shorts видел чужое небо за £59.99 и уходил с чекаута (6 брошенных сессий/нед).
   Публичный сброс на «своё небо»: сегодня, без места (гейт места спросит сам), Print 30×40,
   midnight. Живёт ВНУТРИ IIFE — снаружи state/refresh/placeConfirmed недоступны. */
window.SM_RESET_OWN = function () {
  var d = new Date(), p = function (n) { return String(n).padStart(2, '0'); };
  state.dateStr = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  state.timeStr = '21:00';
  state.place = ''; state.placeLabel = ''; state.dedication = ''; lineConfirmed = false;
  state.theme = 'midnight'; state.frameType = 'print'; state.size = '3040'; state.frameColor = 'white';
  placeConfirmed = false;
  var set = function (id, v) { var el = document.getElementById(id); if (el) el.value = v; };
  set('sm-date', state.dateStr); set('sm-time', state.timeStr); set('sm-place', ''); set('sm-dedication', ''); if (attachPlaceLabel.sync) attachPlaceLabel.sync();
  var echo = document.getElementById('sm-place-echo'); if (echo) echo.textContent = '';
  document.querySelectorAll('.sm-theme').forEach(function (b) { b.classList.toggle('active', b.dataset.theme === 'midnight'); });
  document.querySelectorAll('.sm-format').forEach(function (b) { b.classList.toggle('active', b.dataset.frametype === 'print'); });
  document.querySelectorAll('.sm-size').forEach(function (b) { b.classList.toggle('active', b.dataset.size === '3040'); });
  refresh();
  setTimeout(function () { var pl = document.getElementById('sm-place'); if (pl) pl.focus(); }, 600);
};

/* ── СРОК К РОЖДЕСТВУ У КНОПКИ BUY (аудит 25.11) ─────────────────────────────
   Даты — только из плашки .sm-xbar (xmas_bar.py ← gen_christmas_page.DATES): сегмент с data-until
   и «(framed)»/«(prints)». Нет плашки или дата прошла — строки нет. Формулировка «aim to», как в плашке. */
function renderXmasBy() {
  const buy = document.getElementById('sm-buy');
  if (!buy) return;
  const want = state.frameType === 'print' ? 'prints' : 'framed';   /* сегмент может быть «(framed & prints)» */
  let hit = null;
  document.querySelectorAll('.sm-xbar .xb-seg[data-until]').forEach(sg => { if (sg.textContent.indexOf(want) !== -1) hit = sg; });
  let el = document.getElementById('sm-xmas-by');
  const until = hit ? Date.parse(hit.getAttribute('data-until')) : NaN;
  const now = Date.now();
  const bar = document.querySelector('.sm-xbar[data-end]');
  /* после последней даты и до Рождества (data-end плашки) — про цифровой файл, если он есть на странице */
  const late = hit && !(until > now) && bar && now < Date.parse(bar.getAttribute('data-end'))
    && document.getElementById('sm-digital');
  if (!(until > now) && !late) { if (el) el.hidden = true; return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'sm-xmas-by';
    el.className = 'sm-xmas-by';
    buy.parentNode.insertBefore(el, buy);
  }
  if (late) {
    el.textContent = digitalFirst() ? 'Printed posters ordered now will arrive after Christmas.'
      : 'Too late for Christmas post? The digital file below is ready in about 10 minutes.';
    el.hidden = false;
    return;
  }
  const when = (hit.querySelector('strong') || {}).textContent || '';
  const days = Math.ceil((until - now) / 86400000);
  el.textContent = `For UK Christmas, aim to order by ${when}` + (days <= 1 ? ' \u2014 today is the last day' : ` \u2014 ${days} days left`);
  el.hidden = false;
}

/* ── ДОВЕРИЕ У КНОПКИ (аудит 25.11, пакет 2) ──────────────────────────────
   Настоящие фото наших образцов (июль 2026, только кадрирование) и единственный отзыв Etsy (пробелы перед запятыми убраны, слова те же).
   Рейтинг числом не показываем: «5.0 (1 review)» убеждает меньше, чем сам текст. Новые отзывы — сюда руками. */
function attachTrust() {
  const after = (digitalFirst() ? null : document.getElementById('sm-digital')) || document.querySelector('.sm-preview-note') || document.getElementById('sm-buy');
  if (!after || document.getElementById('sm-trust')) return;
  const box = document.createElement('div');
  box.id = 'sm-trust';
  box.className = 'sm-trust';
  const ph = (f, alt) => `<img src="assets/starmap/real/${f}" alt="${alt}" width="480" height="480" loading="lazy">`;
  box.innerHTML =
    '<div class="st-photos">' +
      ph('real-frame-gold.jpg', 'Our gold Classic frame, photographed on a table') +
      ph('real-print-navy.jpg', 'Close-up of a printed navy star map with place, date and coordinates') +
      ph('real-frame-corner.jpg', 'Corner of the gold Classic frame up close') +
    '</div>' +
    '<p class="st-cap">Real photos of our own samples, not mock-ups.</p>' +
    '<blockquote class="st-review"><span class="st-stars" aria-label="5 out of 5 stars">★★★★★</span> ' +
      '“Beautiful engagement gift, well presented, shipped promptly, seller very helpful with any queries, would definitely order again from seller.”' +
      '<footer>Etsy buyer · <a href="https://www.etsy.com/shop/SkyThatNight#reviews" target="_blank" rel="noopener">Read it on Etsy</a></footer>' +
    '</blockquote>';
  after.insertAdjacentElement('afterend', box);
}

/* ── ЗАКРЕПЛЁННАЯ КНОПКА НА ТЕЛЕФОНЕ (аудит 25.11) ──────────────────────────
   На ширине ≤760 Buy стоит на ~3,7 экрана вниз. Пока #sm-buy не виден, внизу — полоса «цена + Buy».
   Нажатие НЕ покупает: прокручивает к настоящей кнопке, чтобы покупатель увидел свой дизайн.
   Баннер cookies (.skn-consent.on) — главнее: пока он виден, полосы нет. */
function attachStickyBuy() {
  const buy = document.getElementById('sm-buy');
  if (!buy || document.getElementById('sm-sticky-buy') || typeof IntersectionObserver === 'undefined') return;
  const bar = document.createElement('div');
  bar.id = 'sm-sticky-buy';
  bar.hidden = true;
  bar.innerHTML = '<span class="ssb-price"></span><button type="button" class="ssb-go">Design &amp; buy</button>';
  document.body.appendChild(bar);
  const mq = window.matchMedia('(max-width: 760px)');
  let buyVisible = true, started = false;
  const update = () => {
    const consentOn = !!document.querySelector('.skn-consent.on');
    const show = mq.matches && started && !buyVisible && !consentOn;
    if (show) {
      const p = document.getElementById('sm-price');
      bar.querySelector('.ssb-price').textContent = p ? p.textContent : '';
    }
    bar.hidden = !show;
    document.body.classList.toggle('sm-has-sticky-buy', show);
  };
  new IntersectionObserver(es => { buyVisible = es[0].isIntersecting; update(); }).observe(buy);
  /* до первой прокрутки полосы нет: первый экран — герой, а не панель покупки */
  window.addEventListener('scroll', () => { if (!started && window.scrollY > 300) { started = true; update(); } }, { passive: true });
  document.addEventListener('click', () => setTimeout(update, 50));   /* баннер cookies закрыли */
  if (mq.addEventListener) mq.addEventListener('change', update);
  bar.querySelector('.ssb-go').addEventListener('click', () => {
    buy.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  setInterval(update, 2000);   /* цена сменилась при выборе формата за пределами экрана */
}

})();

