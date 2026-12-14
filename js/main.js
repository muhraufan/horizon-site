// Horizon's homepage: the app's Now screen on the app's own sky, for the visitor's city, live.
// Scrolling moves the sky through that city's real day, then below the horizon onto the ground.
import { Sky } from './sky.js';
import { blend, compose, canvasWidth } from './look.js';
import { sunArc, drawArc, ARC_W, HORIZON_Y } from './arc.js';
import { placeIcons } from './icons.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mod = (x, n) => ((x % n) + n) % n;
const PRAYERS = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const hhmm = (m) => { m = mod(Math.floor(m), 1440); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const until = (mins) => { mins = Math.max(1, Math.ceil(mins)); return mins < 60 ? `in ${mins} min` : `in ${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`; };

placeIcons();

// ——— The city and its days ———

const state = {
  city: null, cities: [], tokyo: null,
  live: true, heldMinute: null,         // the sun held somewhere on the hero's arc
  hover: null,                          // a moment pointed at in the six rows
  weather: null, chosenWeather: null,   // what the sky shows, and what the visitor picked
  prevWeather: 'clear', weatherMix: 1,
  shown: 0, velocity: 0,                // the minute the sky is drawn at, on a spring
  descent: 0, ink: 0, press: 0,
};

async function json(path) { const r = await fetch(path); if (!r.ok) throw new Error(path); return r.json(); }

/** The visitor's city from their time zone, then any city on the same clock today, then Tokyo. */
function guessCity(cities) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const exact = cities.find((c) => c.zone === zone);
  if (exact) return exact.id;
  const offset = -new Date().getTimezoneOffset();
  const same = cities.find((c) => zoneOffset(c.zone) === offset);
  return same ? same.id : 'tokyo';
}
function zoneOffset(zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
    .formatToParts(new Date()).map((p) => [p.type, p.value]));
  const asUTC = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  return Math.round((asUTC - Date.now()) / 60000);
}

/** Now, in the city: its date, the index into its days, and the minute of the day (with seconds). */
function cityNow(city) {
  const d = new Date();
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: city.zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short' })
    .formatToParts(d).map((p) => [p.type, p.value]));
  const [sy, sm, sd] = city.start.split('-').map(Number);
  const index = Math.round((Date.UTC(+parts.year, +parts.month - 1, +parts.day) - Date.UTC(sy, sm - 1, sd)) / 86400000);
  const minute = +parts.hour * 60 + +parts.minute + +parts.second / 60 + d.getMilliseconds() / 60000;
  return { year: +parts.year, month: +parts.month, day: +parts.day, weekday: parts.weekday, index: clamp(index, 1, city.days.length - 2), minute };
}
const dayOfYear = (y, m, d) => Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86400000);

// ——— The sky ———

const canvas = $('#sky');
let sky = null;
try { sky = new Sky(canvas); } catch { document.documentElement.classList.add('no-webgl'); }

/** The sky input for a minute of the city's day, as the app's SkyTimeline gives it. */
function skyInput(minute, extra = {}) {
  const c = state.city, now = c.now;
  let day = c.days[now.index];
  let m = minute;
  if (m >= 1440) { day = c.days[now.index + 1]; m -= 1440; }
  if (m < 0) { day = c.days[now.index - 1]; m += 1440; }
  const ramadan = c.hijri[now.index].includes('Ramadan') ? 1 : 0;
  const w = state.weather || 'clear';
  return {
    blend: blend(m, day), weather: w, previousWeather: state.prevWeather, weatherMix: state.weatherMix,
    time: performance.now() / 1000, motion: !reduce.matches, drift: 0,
    cloudCover: w === 'clear' ? 0.18 : w === 'cloudy' ? 0.75 : 1,
    ramadan, iftar: 0, descent: state.descent, ...extra,
  };
}

// ——— The hero: the Now screen ———

const clockEl = $('#clock');
let clockText = '';
/** Digits roll as the clock turns, as in the app. */
function setClock(text, direction = 1) {
  if (text === clockText) return;
  const old = clockText;
  clockText = text;
  if (clockEl.children.length !== text.length) {
    clockEl.textContent = '';
    for (const ch of text) {
      const d = document.createElement('span');
      d.className = ch === ':' ? 'colon' : 'd';
      d.innerHTML = `<span>${ch}</span>`;
      clockEl.append(d);
    }
    clockEl.setAttribute('aria-label', text);
    return;
  }
  clockEl.setAttribute('aria-label', text);
  [...text].forEach((ch, i) => {
    if (ch === old[i]) return;
    const slot = clockEl.children[i];
    const before = slot.firstElementChild;
    const next = document.createElement('span');
    next.textContent = ch;
    if (reduce.matches || dragging) { slot.replaceChildren(next); return; }
    before.style.position = 'absolute'; before.style.inset = '0';
    slot.append(next);
    const opts = { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };
    before.animate([{ transform: 'translateY(0)', opacity: 1, filter: 'blur(0)' }, { transform: `translateY(${-38 * direction}%)`, opacity: 0, filter: 'blur(3px)' }], opts).onfinish = () => before.remove();
    next.animate([{ transform: `translateY(${38 * direction}%)`, opacity: 0, filter: 'blur(3px)' }, { transform: 'translateY(0)', opacity: 1, filter: 'blur(0)' }], { ...opts, delay: 40, fill: 'backwards' });
  });
}

/** Where the minute sits among the day's prayers: the period it's in, and the next prayer. */
function readout(minute) {
  const c = state.city, i = c.now.index;
  const today = c.days[i], yesterday = c.days[i - 1], tomorrow = c.days[i + 1];
  let period;
  const [fajr, sunrise, dhuhr, asr, maghrib, isha] = today;
  if (minute < fajr) period = ['Isha', yesterday[5]];
  else if (minute < sunrise) period = ['Fajr', fajr];
  else if (minute < dhuhr) period = ['Morning', sunrise];
  else if (minute < asr) period = ['Dhuhr', dhuhr];
  else if (minute < maghrib) period = ['Asr', asr];
  else if (minute < isha) period = ['Maghrib', maghrib];
  else period = ['Isha', isha];
  let next = [0, 2, 3, 4, 5].find((k) => today[k] > minute);
  const nextMinute = next == null ? tomorrow[0] + 1440 : today[next];
  const nextName = next == null ? 'Fajr' : PRAYERS[next];
  let line;
  // As SceneModel.periodLine: only the prayer's name is inked in full.
  if (period[0] === 'Morning') line = '<b>Morning</b>';
  else if (minute - (period[1] > minute ? period[1] - 1440 : period[1]) < 15) line = `<b>${period[0]}</b> now`;
  else line = `<b>${period[0]}</b> since ${hhmm(period[1])}`;
  return { line, next: next ?? 0, nextName, nextMinute, left: nextMinute - minute };
}

const arcCanvas = $('#arc'), arcBand = $('#arc-band'), arcCtx = arcCanvas.getContext('2d');
const range = $('#sun-range'), hint = $('#drag-hint');
let dragging = false, everDragged = false, arcState = null;

function heroMinute() { return state.live ? state.city.now.minute : state.heldMinute; }

function drawHero() {
  const c = state.city;
  const minute = heroMinute();
  const r = readout(minute);
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = arcBand.clientWidth, h = arcBand.clientHeight;
  if (arcCanvas.width !== Math.round(w * dpr) || arcCanvas.height !== Math.round(h * dpr)) { arcCanvas.width = Math.round(w * dpr); arcCanvas.height = Math.round(h * dpr); }
  arcCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const arc = c.arc;
  const yScale = h / 150, top = 26 * yScale;
  const sunX = arc.x(minute);
  arcState = { w, h, top, yScale };
  const at = drawArc(arcCtx, w, h, {
    arc, sunX, nextIndex: r.next, press: state.press, inkDark: state.ink, moonPhase: c.moon[c.now.index],
    southern: c.lat < 0, nowX: state.live ? null : arc.x(c.now.minute), yScale, top,
  });
  hint.style.left = `${at.cx}px`; hint.style.top = `${at.cy + 18}px`;
  setClock(hhmm(minute), state.heldMinute != null && state.lastHeld != null && minute < state.lastHeld ? -1 : 1);
  state.lastHeld = minute;
  const period = $('#period');
  if (period.innerHTML !== r.line) period.innerHTML = r.line;
  $('#next-name').textContent = `${r.nextName} ${hhmm(r.nextMinute)}`;
  $('#next-left').textContent = until(r.left);
  if (+range.value !== Math.round(minute)) range.value = Math.round(minute);
}

function setHeld(minute) {
  state.live = false;
  state.heldMinute = mod(minute, 1440);
  $('#seg-live').setAttribute('aria-pressed', 'false');
  $('#seg-held').setAttribute('aria-pressed', 'true');
  $('#held-label').textContent = hhmm(state.heldMinute);
}
function goLive() {
  if (state.live) return;
  const from = state.heldMinute, to = state.city.now.minute;
  const start = performance.now(), duration = reduce.matches ? 0 : 700;
  const step = (t) => {
    const k = duration ? smooth(0, 1, (t - start) / duration) : 1;
    state.heldMinute = from + (to - from) * k;
    if (k < 1) requestAnimationFrame(step);
    else { state.live = true; state.heldMinute = null; }
  };
  requestAnimationFrame(step);
  $('#seg-live').setAttribute('aria-pressed', 'true');
  $('#seg-held').setAttribute('aria-pressed', 'false');
}

function minuteAtPointer(e) {
  const rect = arcBand.getBoundingClientRect();
  return clamp(state.city.arc.minuteAt(((e.clientX - rect.left) / rect.width) * ARC_W), 0, 1439.9);
}
arcBand.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  // Grabbing works near the sun, or anywhere along the band on a mouse; on touch, near the sun so the page still scrolls.
  const rect = arcBand.getBoundingClientRect();
  const sunPx = (state.city.arc.x(heroMinute()) / ARC_W) * rect.width;
  if (e.pointerType === 'touch' && Math.abs(e.clientX - rect.left - sunPx) > 56) return;
  dragging = true; everDragged = true; hint.classList.remove('show');
  arcBand.classList.add('dragging');
  arcBand.setPointerCapture(e.pointerId);
  setHeld(minuteAtPointer(e));
  e.preventDefault();
});
arcBand.addEventListener('pointermove', (e) => { if (dragging) setHeld(minuteAtPointer(e)); });
const release = () => { dragging = false; arcBand.classList.remove('dragging'); };
arcBand.addEventListener('pointerup', release);
arcBand.addEventListener('pointercancel', release);
range.addEventListener('input', () => { everDragged = true; hint.classList.remove('show'); setHeld(+range.value); });
$('#seg-live').addEventListener('click', () => { if (scrollY > innerHeight * 0.5) scrollTo({ top: 0, behavior: reduce.matches ? 'auto' : 'smooth' }); goLive(); });
$('#seg-held').addEventListener('click', () => {});
setTimeout(() => { if (!everDragged && scrollY < innerHeight * 0.3) hint.classList.add('show'); }, 2600);

// ——— The day, as the page scrolls ———

const anchors = [];
function parseMinute(spec, day) {
  const m = /^(fajr|sunrise|dhuhr|asr|maghrib|isha)([+-]\d+)?$/.exec(spec);
  return day[['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'].indexOf(m[1])] + (m[2] ? +m[2] : 0);
}
function layoutAnchors() {
  anchors.length = 0;
  const day = state.city.days[state.city.now.index];
  for (const el of $$('[data-minute]')) {
    const r = el.getBoundingClientRect();
    anchors.push({ el, y: r.top + scrollY + r.height / 2, minute: parseMinute(el.dataset.minute, day), weather: el.dataset.weather || null });
  }
  const below = $('#below').getBoundingClientRect();
  state.belowTop = below.top + scrollY;
}

/** The minute the page asks for at this scroll, with time only ever moving forward as you go down. */
function scrollTarget() {
  const mid = scrollY + innerHeight / 2;
  const heroMid = innerHeight / 2;
  const base = heroMinute();
  const points = [{ y: heroMid, minute: base }];
  let last = base;
  for (const a of anchors) {
    let m = a.minute;
    while (m < last - 1) m += 1440;
    if (points.length === 1 && m - last > 1440) m -= 1440;
    points.push({ y: a.y, minute: m, weather: a.weather, el: a.el });
    last = m;
  }
  if (mid <= points[0].y) return { minute: base, weather: null };
  for (let i = 1; i < points.length; i++) {
    if (mid <= points[i].y) {
      const k = smooth(points[i - 1].y, points[i].y, mid);
      const weather = (k > 0.5 ? points[i] : points[i - 1]).weather;
      return { minute: points[i - 1].minute + (points[i].minute - points[i - 1].minute) * k, weather, chapter: (k > 0.5 ? points[i] : points[i - 1]).el };
    }
  }
  return { minute: last, weather: null, chapter: points[points.length - 1].el };
}

// ——— Ink: the text crosses between light and dark as the sky does ———

const INK_L = [251, 250, 246], INK_D = [16, 20, 28];
let inkKey = '';
function applyInk(dark) {
  const t = smooth(0.3, 0.7, dark);
  const ink = INK_L.map((v, i) => Math.round(v + (INK_D[i] - v) * t));
  const shade = INK_D.map((v, i) => Math.round(v + (INK_L[i] - v) * t));
  const key = ink.join(' ');
  if (key === inkKey) return;
  inkKey = key;
  const root = document.documentElement.style;
  root.setProperty('--ink-rgb', key);
  root.setProperty('--shade-rgb', shade.join(' '));
  root.setProperty('--glass-a', (0.12 + 0.1 * t).toFixed(3));
}

/** A CSS gradient from the sky's own stops, for the Live Activity and for browsers without WebGL. */
function gradientFrom(stops, from = 0, to = 1) {
  const out = [];
  for (let i = 0; i < stops.length; i += 4) {
    const pos = stops[i + 3];
    if (pos < from - 0.1 || pos > to + 0.1) continue;
    out.push(`rgb(${Math.round(stops[i] * 255)} ${Math.round(stops[i + 1] * 255)} ${Math.round(stops[i + 2] * 255)}) ${(((pos - from) / (to - from)) * 100).toFixed(1)}%`);
  }
  return `linear-gradient(${out.join(', ')})`;
}

// ——— The frame ———

let lastFrame = performance.now(), lastFallback = 0, ready = false;
function frame(t) {
  const dt = Math.min((t - lastFrame) / 1000, 0.05);
  lastFrame = t;
  const c = state.city;
  c.now = cityNow(c);
  if (c.now.index !== c.dayIndex) onNewDay();

  // What the page asks for: the hero's moment, the scroll's moment, or a moment pointed at.
  const target = scrollTarget();
  let goal = state.hover != null ? state.hover : target.minute;
  const wantWeather = state.chosenWeather || target.weather || 'clear';
  if (wantWeather !== state.weather) { state.prevWeather = state.weather || wantWeather; state.weather = wantWeather; state.weatherMix = 0; }
  state.weatherMix = Math.min(1, state.weatherMix + dt / (reduce.matches ? 0.001 : 1.4));

  // A soft spring, so the sky glides between moments instead of snapping.
  if (reduce.matches || dragging || Math.abs(goal - state.shown) > 2000 || !ready) { state.shown = goal; state.velocity = 0; }
  else {
    const k = 60, d = 2 * Math.sqrt(k);
    state.velocity += (k * (goal - state.shown) - d * state.velocity) * dt;
    state.shown += state.velocity * dt;
  }
  // Below the horizon: the view goes down to the ground as the page does.
  const belowProgress = clamp((scrollY + innerHeight - state.belowTop) / (innerHeight * 1.3), 0, 1);
  state.descent = 760 * smooth(0, 1, belowProgress);
  state.press += ((dragging ? 1 : 0) - state.press) * Math.min(1, dt * 12);

  let composed = null;
  if (sky) {
    sky.resize();
    composed = sky.draw(skyInput(state.shown));
  } else if (t - lastFallback > 250) {
    lastFallback = t;
    composed = compose(skyInput(state.shown), canvasWidth(innerWidth, innerHeight));
    document.documentElement.style.setProperty('--fallback', gradientFrom(composed.stops));
  }
  if (composed) state.ink = composed.inkDark * (1 - smooth(120, 420, state.descent));
  applyInk(state.ink);

  if (scrollY < innerHeight * 1.2) drawHero();
  updatePill(target);
  if (!ready) { ready = true; document.body.classList.add('ready'); }
  if (!document.hidden) requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { lastFrame = performance.now(); requestAnimationFrame(frame); } });

/** The pill says which moment the sky shows: Live at the top, the chapter's time further down. */
let pillKey = '';
let veil = -1;
function updatePill(target) {
  const v = scrollY > 40 ? 1 : 0;
  if (v !== veil) { veil = v; document.documentElement.style.setProperty('--bar-veil', v); }
  const inHero = scrollY < innerHeight * 0.5;
  const key = inHero ? (state.live ? 'live' : `held${Math.round(state.heldMinute)}`) : `day${Math.round(target.minute / 5)}`;
  if (key === pillKey) return;
  pillKey = key;
  const live = inHero && state.live;
  $('#seg-live').setAttribute('aria-pressed', String(live));
  $('#seg-held').setAttribute('aria-pressed', String(!live));
  if (!inHero) $('#held-label').textContent = state.descent > 200 ? 'Tonight' : hhmm(Math.round(target.minute / 5) * 5);
  else if (!state.live) $('#held-label').textContent = hhmm(state.heldMinute);
}

// ——— Everything that depends on the city ———

function onNewDay() {
  const c = state.city;
  c.dayIndex = c.now.index;
  c.arc = sunArc(c.days[c.now.index], c.lat, dayOfYear(c.now.year, c.now.month, c.now.day));
  fillCity();
  requestAnimationFrame(layoutAnchors);
}

function fillCity() {
  const c = state.city, now = c.now, i = now.index, day = c.days[i];
  const date = new Date(Date.UTC(now.year, now.month - 1, now.day));
  $('#city-name').textContent = c.name;
  $('#dateline').textContent = `${c.name} · ${now.weekday} ${now.day} ${MONTHS[now.month - 1].slice(0, 3)}`;
  $('#hijri').textContent = c.hijri[i];
  $$('.city-ref').forEach((el) => (el.textContent = c.name));
  $$('[data-time]').forEach((el) => { const k = +el.dataset.time; el.textContent = `${PRAYERS[k]} · ${hhmm(day[k])}`; });

  // The six moments.
  const r = readout(now.minute);
  $('#rows').innerHTML = PRAYERS.map((p, k) => {
    const cls = ['row', k === r.next && r.nextMinute < 1440 ? 'is-next' : '', day[k] <= now.minute ? 'is-passed' : ''].join(' ');
    return `<button type="button" role="option" aria-selected="false" class="${cls}" data-k="${k}"><span class="mark"></span><span>${p}</span><time>${hhmm(day[k])}</time></button>`;
  }).join('');

  // The Lock Screen, ten minutes before Maghrib.
  const lockMinute = day[4] - 10;
  $('#lock-date').textContent = `${date.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })} ${now.day} ${MONTHS[now.month - 1]}`;
  $('#lock-time').textContent = hhmm(lockMinute);
  $('#act-time').textContent = hhmm(day[4]);
  $('#act-left').textContent = 'in 10 min';
  $('#act-place').textContent = c.name;
  $('#act-fill').style.width = `${(((lockMinute - day[3]) / (day[4] - day[3])) * 100).toFixed(1)}%`;
  const maghribSky = compose({ blend: blend(day[4], day), weather: 'clear', previousWeather: 'clear', weatherMix: 1, time: 0, motion: false, drift: 0, cloudCover: 0.2, ramadan: 0, iftar: 0, descent: 0 }, 393);
  $('#activity').style.setProperty('--act-sky', gradientFrom(maghribSky.stops, 0.15, 0.85));
  const nightSky = compose({ blend: blend(day[5] + 60, day), weather: 'clear', previousWeather: 'clear', weatherMix: 1, time: 0, motion: false, drift: 0, cloudCover: 0, ramadan: 0, iftar: 0, descent: 0 }, 393);
  $('#lock').style.setProperty('--lock-sky', gradientFrom(nightSky.stops));

  // The method sheet, in the app's own words.
  $('#sheet-eyebrow').textContent = `Prayer times for ${c.countryName}`;
  $('#sheet-title').textContent = c.confidence === 'verified' ? `Times use ${c.method}, which matches ${c.countryName}’s official timetable.`
    : c.confidence === 'common' ? `Times use ${c.method}, which is commonly used in ${c.countryName}.`
    : `Times use ${c.method} as a general default for ${c.countryName}.`;

  // The cities menu.
  $('#cities').innerHTML = state.cities.map((x) => `<button type="button" role="option" data-id="${x.id}" aria-selected="${x.id === c.id}">${x.name}<small data-zone="${x.zone}"></small></button>`).join('');
  seasonsForCity();
}

async function setCity(id) {
  const c = await json(`data/times/${id}.json`);
  c.now = cityNow(c);
  state.city = c;
  onNewDay();
}

// ——— The cities menu ———

const cityButton = $('#city-button'), cityList = $('#cities');
function openCities(open) {
  cityList.hidden = !open;
  cityButton.setAttribute('aria-expanded', String(open));
  if (open) {
    const opts = { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' };
    $$('small[data-zone]', cityList).forEach((s) => (s.textContent = new Date().toLocaleTimeString('en-GB', { ...opts, timeZone: s.dataset.zone })));
    ($('[aria-selected="true"]', cityList) || cityList.firstElementChild)?.focus({ preventScroll: false });
  }
}
cityButton.addEventListener('click', () => openCities(cityList.hidden));
cityList.addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-id]');
  if (!b) return;
  openCities(false); cityButton.focus();
  if (b.dataset.id !== state.city.id) { await setCity(b.dataset.id); state.live = true; state.heldMinute = null; }
});
cityList.addEventListener('keydown', (e) => {
  const items = $$('button', cityList), i = items.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { items[Math.min(i + 1, items.length - 1)].focus(); e.preventDefault(); }
  if (e.key === 'ArrowUp') { items[Math.max(i - 1, 0)].focus(); e.preventDefault(); }
  if (e.key === 'Escape') { openCities(false); cityButton.focus(); }
});
document.addEventListener('pointerdown', (e) => { if (!cityList.hidden && !e.target.closest('#cities, #city-button')) openCities(false); });

// ——— Seasons ———

const seasonCanvas = $('#season-arc'), seasonCtx = seasonCanvas.getContext('2d');
const season = { city: null, month: 12, from: null, to: null, t: 1 };
function monthIndex(c, month) {
  // Mid-month, inside the city's span (December 2026 to January 2028).
  const [sy] = c.start.split('-').map(Number);
  const year = month === 12 ? sy : sy + 1;
  const i = Math.round((Date.UTC(year, month - 1, 15) - Date.UTC(sy, 11, 1)) / 86400000);
  return { i, doy: dayOfYear(year, month, 15) };
}
async function seasonsForCity() {
  const c = state.city;
  const spread = (x) => { const a = x.days[monthIndex(x, 12).i][5], b = x.days[monthIndex(x, 6).i][5]; return Math.abs(b - a); };
  // Near the equator the seasons barely move the times, so the story is told with Tokyo's.
  let s = c;
  if (spread(c) < 60) s = state.tokyo || (state.tokyo = await json('data/times/tokyo.json'));
  season.city = s;
  const around = (m) => hhmm(Math.round(m / 5) * 5);
  const dec = s.days[monthIndex(s, 12).i][5], jun = s.days[monthIndex(s, 6).i][5];
  const lateMonth = jun > dec ? ['December', 'June'] : ['June', 'December'];
  const early = Math.min(dec, jun), late = Math.max(dec, jun);
  const now = c.now.month;
  const nowEarly = (s === c) && (jun > dec ? [11, 12, 1, 2].includes(now) : [5, 6, 7, 8].includes(now));
  $('#seasons-body').textContent = `In ${s.name}, Isha comes around ${around(early)} in ${lateMonth[0]} and ${around(late)} in ${lateMonth[1]}. The day’s arc stretches and shrinks with the year, so you feel ${nowEarly ? 'Isha coming early' : 'when Isha comes'} before you read the time.`;
  $('#months').innerHTML = MONTHS.map((m, k) => `<button type="button" role="radio" aria-checked="false" aria-label="${m}" data-m="${k + 1}">${m.slice(0, 3)}</button>`).join('');
  pickMonth(s === c ? c.now.month : 12, true);
}
function seasonDay(month) {
  const s = season.city, { i, doy } = monthIndex(s, month);
  return { day: s.days[i], doy };
}
function pickMonth(month, instant = false) {
  const prev = season.to;
  season.month = month;
  const next = seasonDay(month);
  season.from = prev && !instant ? interpolated() : next;
  season.to = next;
  season.t = instant || reduce.matches ? 1 : 0;
  $$('#months button').forEach((b) => b.setAttribute('aria-checked', String(+b.dataset.m === month)));
  $('#season-month').textContent = `${MONTHS[month - 1]}, ${season.city.name}`;
  rollText($('#season-isha'), hhmm(next.day[5]));
}
function interpolated() {
  const k = smooth(0, 1, season.t), a = season.from, b = season.to;
  return { day: a.day.map((v, i) => v + (b.day[i] - v) * k), doy: a.doy + (b.doy - a.doy) * k };
}
function drawSeason() {
  if (!season.to) return;
  season.t = Math.min(1, season.t + 1 / 30);
  const { day, doy } = interpolated();
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = seasonCanvas.clientWidth, h = seasonCanvas.clientHeight;
  if (!w) return;
  if (seasonCanvas.width !== Math.round(w * dpr)) { seasonCanvas.width = Math.round(w * dpr); seasonCanvas.height = Math.round(h * dpr); }
  seasonCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const arc = sunArc(day, season.city.lat, doy);
  const yScale = h / 150;
  drawArc(seasonCtx, w, h, { arc, sunX: arc.x(day[2]), nextIndex: 5, press: 0, inkDark: state.ink, moonPhase: 0.5, southern: season.city.lat < 0, yScale, top: 26 * yScale });
}
$('#months').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) pickMonth(+b.dataset.m); });
$('#months').addEventListener('keydown', (e) => {
  const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  if (!d) return;
  e.preventDefault();
  const m = mod(season.month - 1 + d, 12) + 1;
  pickMonth(m);
  $(`#months button[data-m="${m}"]`).focus();
});
// Sliding a finger or the pointer along the months scrubs through the year.
$('#months').addEventListener('pointermove', (e) => {
  if (!(e.buttons & 1)) return;
  const b = document.elementFromPoint(e.clientX, e.clientY)?.closest('#months button');
  if (b && +b.dataset.m !== season.month) pickMonth(+b.dataset.m);
});

/** Numbers roll to their new value, as the readouts do in the app. */
function rollText(el, text) {
  if (el.textContent === text) return;
  if (reduce.matches || !el.textContent) { el.textContent = text; return; }
  el.animate([{ opacity: 1, transform: 'none', filter: 'blur(0)' }, { opacity: 0, transform: 'translateY(-14px)', filter: 'blur(3px)' }], { duration: 160, easing: 'ease-in' }).onfinish = () => {
    el.textContent = text;
    el.animate([{ opacity: 0, transform: 'translateY(14px)', filter: 'blur(3px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  };
}

// ——— Weather chips ———

$$('.chips button').forEach((b) => b.addEventListener('click', () => {
  state.chosenWeather = b.dataset.weather;
  $$('.chips button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
}));

// ——— The six moments: pointing at one takes the sky there ———

const rows = $('#rows');
const pointAt = (b) => {
  $$('.row', rows).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', String(x === b)); });
  state.hover = b ? state.city.days[state.city.now.index][+b.dataset.k] + 1 : null;
};
rows.addEventListener('pointerover', (e) => { const b = e.target.closest('.row'); if (b) pointAt(b); });
rows.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'touch') return;
  const b = document.elementFromPoint(e.clientX, e.clientY)?.closest('.row');
  if (b) pointAt(b);
});
rows.addEventListener('pointerleave', () => pointAt(null));
rows.addEventListener('focusin', (e) => { const b = e.target.closest('.row'); if (b) pointAt(b); });
rows.addEventListener('focusout', () => pointAt(null));
rows.addEventListener('click', (e) => { const b = e.target.closest('.row'); if (b) pointAt(b); });

// ——— Chapters arrive as they come into view ———

const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) e.target.classList.add('in'); }), { threshold: 0.25 });
$$('.chapter').forEach((el) => io.observe(el));

// ——— The Android waitlist: one address to Horizon's server, for one email when Horizon is on Google Play ———

(() => {
  const form = $('#android'), note = $('#android-note');
  const input = form.elements.email, button = form.querySelector('button');
  const endpoint = location.hostname === 'horizon.muhraufan.com' ? '/waitlist' : 'https://horizon.muhraufan.com/waitlist';
  const usual = note.innerHTML, label = button.textContent;
  const say = (text, s) => { note.textContent = text; form.dataset.state = s || ''; };
  $$('[data-waitlist]').forEach((link) => link.addEventListener('click', () => setTimeout(() => { if (!$('.field', form).hidden) input.focus({ preventScroll: true }); }, 600)));
  input.addEventListener('input', () => { if (form.dataset.state === 'error') { note.innerHTML = usual; form.dataset.state = ''; } });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { say('Enter an email address, like name@example.com.', 'error'); input.focus(); return; }
    button.disabled = true; button.textContent = 'Sending…';
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, website: form.elements.website.value, language: navigator.language, source: new URLSearchParams(location.search).get('ref') || 'site' }) });
      if (response.status === 429) { button.disabled = false; button.textContent = label; say('Too many tries from this connection. Try again in an hour.', 'error'); return; }
      const result = await response.json();
      if (!result.ok) throw new Error(result.error);
      $('.field', form).hidden = true;
      say(`Thanks. I’ll email ${email} when Horizon is on Google Play, and perhaps once before that, to invite you to test it.`, 'done');
    } catch {
      button.disabled = false; button.textContent = label;
      say('That didn’t send. Check your connection and try again.', 'error');
    }
  });
})();

// ——— Visits: Cloudflare Web Analytics, with no cookies, on the real site only. The app itself has none. ———

if (location.hostname === 'horizon.muhraufan.com') {
  const s = document.createElement('script');
  s.defer = true; s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  s.dataset.cfBeacon = JSON.stringify({ token: '9be67d84eddb4118a91da11cb8d11620' });
  document.head.append(s);
}

// ——— Start ———

(async () => {
  state.cities = (await json('data/cities.json')).sort((a, b) => a.name.localeCompare(b.name));
  await setCity(guessCity(state.cities));
  layoutAnchors();
  addEventListener('resize', layoutAnchors);
  new ResizeObserver(layoutAnchors).observe(document.body);
  requestAnimationFrame(frame);
  const tick = () => { drawSeason(); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
})();
