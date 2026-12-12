// Horizon's authored skies and how they mix, ported from the Android port of SkyKit
// (SkyLook.kt, SkyComposer.kt, SkyTimeline.kt), itself line for line from SkyLook.swift and SkyMix.swift.
// Every number is authored taste: change it only together with the app.

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const enc = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const linear = (r, g, b) => [enc(r), enc(g), enc(b)];
const mixRGB = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const smooth = (lo, hi, x) => { const t = Math.min(Math.max((x - lo) / (hi - lo), 0), 1); return t * t * (3 - 2 * t); };

export const PHASES = ['night', 'fajr', 'sunrise', 'morning', 'dhuhr', 'asr', 'maghrib'];

const glow = (color, opacity, x, y, width, height, corner, blur, aboveClouds = false) => ({ color, opacity, x, y, width, height, corner, blur, aboveClouds });
const cloud = (fx, fy, channel, gain, bias, color, opacity, softLight = false, mask = null, drift = 1.6) => ({ fx, fy, channel, gain, bias, color, opacity, softLight, mask, drift });
const mask = (y0, y1, y2, a0, a1, a2) => ({ y0, y1, y2, a0, a1, a2 });
const stars = (list, alpha) => list.map(([x, y, radius]) => ({ x, y, radius, alpha }));
const drops = (list) => list.map(([x, headY, radius, runLength, alpha]) => ({ x, headY, radius, runLength, alpha }));

const C = {
  fajrTop: hex(0x141a3d), fajrMid: hex(0x3a3f72), fajrHorizon: hex(0xb88a8f),
  morningTop: hex(0xa9c6de), morningMid: hex(0xe6dec8), morningHorizon: hex(0xf5dfa8),
  dhuhrTop: hex(0x9fc3e3), dhuhrMid: hex(0xdce9f2), dhuhrHorizon: hex(0xfbfbf7),
  asrTop: hex(0x93acb8), asrMid: hex(0xd9b98a), asrHorizon: hex(0xefa95a),
  maghribTop: hex(0x2b2a4c), maghribMid: hex(0xa2483f), maghribHorizon: hex(0xf0803c),
  ishaTop: hex(0x070a17), ishaMid: hex(0x0e1430), ishaHorizon: hex(0x1c2247),
  sunriseZenith: hex(0x7e9cc0), sunriseMid: hex(0xb9c4cc), sunriseLow: hex(0xf0d2ae), sunriseHorizon: hex(0xfbe0a8),
  overcastNoonTop: hex(0xb9c2c8), overcastNoonMid: hex(0xcbd1d3), overcastNoonHorizon: hex(0xe2e3df),
  overcastDuskTop: hex(0x24263a), overcastDuskMid: hex(0x5e4650), overcastDuskHorizon: hex(0xa9664e),
  rainNoonTop: hex(0x3f4a55), rainNoonMid: hex(0x5b6771), rainNoonHorizon: hex(0x7f8b93),
  rainDuskTop: hex(0x1c2030), rainDuskMid: hex(0x333848), rainDuskHorizon: hex(0x6a5654),
  snowNoonTop: hex(0xaeb9c3), snowNoonMid: hex(0xd3d9dd), snowNoonHorizon: hex(0xeef0ee),
  snowDuskTop: hex(0x2a2d44), snowDuskMid: hex(0x5a5870), snowDuskHorizon: hex(0xa88e92),
};
const RIBBON_AMBER = hex(0xf2a245), DEEP_NIGHT = hex(0x03050e);
const RAMADAN_STARS = stars([[96, 120, 0.9], [284, 214, 0.8], [18, 262, 0.7], [372, 402, 0.8], [150, 210, 0.6], [236, 300, 0.7]], 0.85);
const lastStars = stars([[322, 84, 1], [352, 180, 0.8], [244, 66, 0.7], [176, 340, 0.7], [330, 286, 0.8], [52, 346, 0.7]], 0.7);
const nightStars = stars([[322, 96, 1.1], [346, 182, 0.9], [64, 350, 1.2], [212, 378, 0.9], [298, 432, 1.1], [120, 462, 0.8], [356, 318, 1], [168, 330, 0.7], [30, 150, 0.8], [250, 70, 0.7]], 1);
const noonDrops = drops([[337, 390, 3.4, 56, 0.34], [73, 244, 3.8, 64, 0.34], [183, 552, 4.2, 76, 0.34], [280, 610, 3, 46, 0.34], [114, 344, 2.6, 0, 0.3], [228, 410, 2.2, 0, 0.3], [46, 498, 3, 0, 0.3], [356, 190, 2.4, 0, 0.3]]);
const duskDrops = drops([[59, 376, 3.4, 50, 0.34], [325, 218, 3.8, 66, 0.34], [215, 544, 4.2, 78, 0.34], [118, 608, 3, 44, 0.34], [274, 330, 2.6, 0, 0.3], [172, 402, 2.2, 0, 0.3], [348, 488, 3, 0, 0.3], [30, 196, 2.4, 0, 0.3]]);

const hiCloud = (color = linear(1, 1, 0.99), opacity = 0.9) => cloud(0.005, 0.009, 0, 2.8, -1.05, color, opacity);
const loCloud = (color = linear(0.55, 0.6, 0.64), opacity = 0.35) => cloud(0.006, 0.012, 1, 3, -1.6, color, opacity);
const darkCloud = (opacity = 0.6) => cloud(0.005, 0.011, 2, 3, -1.25, linear(0.1, 0.1, 0.16), opacity);
const litEdges = (color = linear(0.95, 0.6, 0.45), opacity = 0.7) => cloud(0.006, 0.014, 0, 3, -1.3, color, opacity, true);
const rainCloud = (color) => cloud(0.005, 0.011, 1, 3, -1.25, color, 0.8, true);

function base(o) {
  return { glows: [], clouds: [], starAmount: 0, starDensity: 0, stars: [], beadAmount: 0, drops: [], flakeAmount: 0, shade: 0, ...o };
}

export function look(phase, weather) {
  const s = (pairs) => pairs.map(([c, p]) => [c, p]);
  if (weather === 'clear') switch (phase) {
    case 'fajr': return base({ stops: s([[C.fajrTop, 0], [C.fajrTop, 0.18], [C.fajrMid, 0.58], [C.fajrHorizon, 0.845]]),
      glows: [glow(C.maghribHorizon, 0.8, -170, 560, 560, 300, 150, 52)],
      clouds: [cloud(0.004, 0.03, 0, 2.6, -1.15, linear(1, 0.78, 0.76), 0.5, true, mask(0.3, 0.85, 1, 0, 1, 1))],
      stars: lastStars, grain: 0.12, inkDark: 0 });
    case 'morning': return base({ stops: s([[C.morningTop, 0], [C.morningMid, 0.58], [C.morningHorizon, 0.845]]),
      glows: [glow(C.morningHorizon, 0.9, -150, 250, 500, 500, 250, 40)],
      clouds: [cloud(0.003, 0.02, 1, 2.4, -1.15, linear(1, 0.97, 0.9), 0.6)], grain: 0.1, inkDark: 1 });
    case 'dhuhr': return base({ stops: s([[C.dhuhrTop, 0], [C.dhuhrMid, 0.52], [C.dhuhrHorizon, 0.845]]),
      glows: [glow(C.dhuhrHorizon, 1, 70, -180, 520, 520, 260, 30)],
      clouds: [cloud(0.002, 0.018, 2, 2.2, -1.1, linear(1, 1, 1), 0.7)], grain: 0.08, inkDark: 1 });
    case 'asr': return base({ stops: s([[C.asrTop, 0], [C.asrMid, 0.56], [C.asrHorizon, 0.845]]),
      glows: [glow(C.asrHorizon, 0.85, 70, 400, 520, 420, 210, 46)],
      clouds: [cloud(0.004, 0.025, 1, 2.4, -1.15, linear(1, 0.9, 0.72), 0.55)], grain: 0.1, inkDark: 1 });
    case 'maghrib': return base({ stops: s([[C.maghribTop, 0], [C.maghribTop, 0.26], [C.maghribMid, 0.66], [C.maghribHorizon, 0.845], [C.asrHorizon, 1]]),
      glows: [glow(C.maghribHorizon, 1, -120, 560, 640, 360, 180, 60)],
      clouds: [cloud(0.004, 0.03, 2, 2.6, -1.1, linear(1, 0.82, 0.68), 0.55, true, mask(0.35, 0.8, 1, 0, 1, 0.4))],
      grain: 0.12, inkDark: 0, shade: 0.62 });
    case 'night': return base({ stops: s([[C.ishaTop, 0], [C.ishaMid, 0.55], [C.ishaHorizon, 0.845]]),
      glows: [glow(C.fajrMid, 0.7, -80, 600, 560, 220, 110, 50)], starAmount: 1, stars: nightStars, grain: 0.1, inkDark: 0 });
    case 'sunrise': return base({ stops: s([[C.sunriseZenith, 0], [C.sunriseMid, 0.42], [C.sunriseLow, 0.7], [C.sunriseHorizon, 0.845]]),
      glows: [glow(C.sunriseHorizon, 0.85, -180, 480, 520, 420, 210, 46)],
      clouds: [cloud(0.003, 0.02, 1, 2.4, -1.15, linear(1, 0.9, 0.74), 0.5)], grain: 0.1, inkDark: 1 });
  }
  if (weather === 'cloudy') switch (phase) {
    case 'dhuhr': return base({ stops: s([[C.overcastNoonTop, 0], [C.overcastNoonMid, 0.55], [C.overcastNoonHorizon, 0.845]]), clouds: [hiCloud(), loCloud()], grain: 0.08, inkDark: 1 });
    case 'maghrib': return base({ stops: s([[C.overcastDuskTop, 0], [C.overcastDuskMid, 0.6], [C.overcastDuskHorizon, 0.845]]),
      glows: [glow(C.maghribHorizon, 0.75, -90, 560, 580, 240, 120, 44)], clouds: [darkCloud(), litEdges()], grain: 0.1, inkDark: 0 });
    case 'fajr': return base({ stops: s([[hex(0x171a33), 0], [hex(0x3d3b5a), 0.58], [hex(0x8a6e76), 0.845]]),
      glows: [glow(C.maghribHorizon, 0.45, -170, 590, 560, 240, 120, 48)], clouds: [darkCloud(0.55), litEdges(linear(0.95, 0.72, 0.72), 0.45)], grain: 0.1, inkDark: 0 });
    case 'sunrise': return base({ stops: s([[hex(0xa9b3bc), 0], [hex(0xcbc9c4), 0.55], [hex(0xeadbc2), 0.845]]), clouds: [hiCloud(linear(1, 0.97, 0.92), 0.8), loCloud()], grain: 0.08, inkDark: 1 });
    case 'morning': return base({ stops: s([[hex(0xb5bfc6), 0], [hex(0xcfd2ce), 0.55], [hex(0xe8e1ce), 0.845]]), clouds: [hiCloud(), loCloud()], grain: 0.08, inkDark: 1 });
    case 'asr': return base({ stops: s([[hex(0xa8afb2), 0], [hex(0xc6bfae), 0.56], [hex(0xdec7a2), 0.845]]), clouds: [hiCloud(linear(1, 0.95, 0.86), 0.8), loCloud()], grain: 0.08, inkDark: 1 });
    case 'night': return base({ stops: s([[hex(0x0a0d18), 0], [hex(0x141829), 0.55], [hex(0x23273d), 0.845]]),
      glows: [glow(C.fajrMid, 0.6, -80, 600, 560, 220, 110, 50)], clouds: [darkCloud(0.7)], grain: 0.1, inkDark: 0 });
  }
  if (weather === 'rain') switch (phase) {
    case 'dhuhr': case 'sunrise': case 'morning': return base({ stops: s([[C.rainNoonTop, 0], [C.rainNoonMid, 0.58], [C.rainNoonHorizon, 0.845]]),
      clouds: [rainCloud(linear(0.86, 0.9, 0.92))], beadAmount: 1, drops: noonDrops, grain: 0.1, inkDark: 0 });
    case 'asr': return { ...look('dhuhr', 'rain'), stops: s([[hex(0x3d444c), 0], [hex(0x5c6066), 0.58], [hex(0x867f75), 0.845]]) };
    case 'maghrib': return base({ stops: s([[C.rainDuskTop, 0], [C.rainDuskMid, 0.58], [C.rainDuskHorizon, 0.845], [C.overcastDuskHorizon, 1]]),
      glows: [glow(C.overcastDuskHorizon, 0.55, -60, 590, 520, 180, 90, 46, true)], clouds: [rainCloud(linear(0.92, 0.84, 0.8))], beadAmount: 1, drops: duskDrops, grain: 0.1, inkDark: 0 });
    case 'fajr': return base({ stops: s([[hex(0x171b30), 0], [hex(0x2f3448), 0.58], [hex(0x5c5560), 0.845]]), clouds: [rainCloud(linear(0.82, 0.8, 0.86))], beadAmount: 1, drops: duskDrops, grain: 0.1, inkDark: 0 });
    case 'night': return base({ stops: s([[hex(0x0a0c16), 0], [hex(0x161a28), 0.58], [hex(0x2a2c3a), 0.845]]), clouds: [rainCloud(linear(0.7, 0.72, 0.8))], beadAmount: 1, drops: duskDrops, grain: 0.1, inkDark: 0 });
  }
  if (weather === 'snow') switch (phase) {
    case 'dhuhr': return base({ stops: s([[C.snowNoonTop, 0], [C.snowNoonMid, 0.55], [C.snowNoonHorizon, 0.845]]), clouds: [hiCloud(linear(1, 1, 1), 0.7), loCloud(linear(0.62, 0.68, 0.74), 0.28)], flakeAmount: 1, grain: 0.09, inkDark: 1 });
    case 'sunrise': case 'morning': return base({ stops: s([[hex(0xb4bcc6), 0], [hex(0xd6d7d6), 0.55], [hex(0xeee6da), 0.845]]), clouds: [hiCloud(linear(1, 0.98, 0.95), 0.7), loCloud(linear(0.62, 0.66, 0.72), 0.26)], flakeAmount: 1, grain: 0.09, inkDark: 1 });
    case 'asr': return base({ stops: s([[hex(0xa9b1b8), 0], [hex(0xcdcbc4), 0.56], [hex(0xe6dacb), 0.845]]), clouds: [hiCloud(linear(1, 0.96, 0.9), 0.7), loCloud(linear(0.6, 0.62, 0.66), 0.28)], flakeAmount: 1, grain: 0.09, inkDark: 1 });
    case 'maghrib': return base({ stops: s([[C.snowDuskTop, 0], [C.snowDuskMid, 0.6], [C.snowDuskHorizon, 0.845]]),
      glows: [glow(hex(0xc79a94), 0.55, -90, 570, 580, 230, 115, 46)], clouds: [darkCloud(0.4), litEdges(linear(0.92, 0.76, 0.78), 0.4)], flakeAmount: 1, grain: 0.1, inkDark: 0 });
    case 'fajr': return base({ stops: s([[hex(0x1c2038), 0], [hex(0x403f5e), 0.58], [hex(0x7f7486), 0.845]]), clouds: [darkCloud(0.45), litEdges(linear(0.85, 0.75, 0.82), 0.35)], flakeAmount: 1, grain: 0.1, inkDark: 0 });
    case 'night': return base({ stops: s([[hex(0x10141f), 0], [hex(0x1c2133), 0.55], [hex(0x3a3f55), 0.845]]),
      glows: [glow(hex(0x5a6080), 0.5, -80, 600, 560, 220, 110, 50)], clouds: [darkCloud(0.5)], flakeAmount: 1, grain: 0.1, inkDark: 0 });
  }
  throw new Error(`No look for ${phase} ${weather}`);
}

function tuned(phase, weather, input) {
  const l = look(phase, weather);
  if (phase === 'night' && input.ramadan > 0.001) {
    const a = input.ramadan;
    l.stops = [[mixRGB(l.stops[0][0], DEEP_NIGHT, 0.7 * a), l.stops[0][1]], ...l.stops.slice(1)];
    if (l.starAmount > 0) { l.starDensity = a; l.stars = [...l.stars, ...RAMADAN_STARS.map((st) => ({ ...st, alpha: st.alpha * a }))]; }
    l.glows = [...l.glows, glow(RIBBON_AMBER, 0.3 * a, -60, 600, 520, 220, 110, 70)];
  }
  if (phase === 'maghrib' && input.iftar > 0.001) l.glows = [...l.glows, glow(hex(0xf7b65a), 0.38 * input.iftar, -100, 590, 600, 300, 150, 64)];
  if (weather !== 'clear' || l.inkDark <= 0.5) return l;
  l.clouds = l.clouds.map((c) => ({ ...c, opacity: c.opacity * 0.4 }));
  return l;
}

const overcastShare = (input) => smooth(0.55, 0.98, input.cloudCover);

export function weighted(input) {
  const phases = (weather, weight) => {
    const a = input.blend.amount, out = [];
    if (a < 0.999) out.push([tuned(input.blend.from, weather, input), weight * (1 - a)]);
    if (a > 0.001) out.push([tuned(input.blend.to, weather, input), weight * a]);
    return out;
  };
  const dry = (weather, weight) => {
    const o = overcastShare(input);
    if (weather !== 'clear' || o <= 0.001) return phases(weather, weight);
    return [...phases('clear', weight * (1 - o)), ...phases('cloudy', weight * o)];
  };
  let items = dry(input.weather, input.weatherMix);
  if (input.weatherMix < 0.999) items = items.concat(dry(input.previousWeather, 1 - input.weatherMix));
  return items;
}

function patchClouds(input) {
  const o = overcastShare(input);
  const amount = smooth(0.04, 0.3, input.cloudCover) * (1 - o);
  if (amount <= 0.001) return [];
  const clearShare = input.weather === 'clear' ? input.weatherMix : 0;
  const previousShare = input.previousWeather === 'clear' ? 1 - input.weatherMix : 0;
  const share = (clearShare + previousShare) * amount;
  if (share <= 0.001) return [];
  const thinning = (1 - Math.min(input.cloudCover / 0.75, 1)) * 0.62;
  const out = [];
  for (const [phase, weight] of [[input.blend.from, 1 - input.blend.amount], [input.blend.to, input.blend.amount]]) {
    if (weight <= 0.001) continue;
    const overcast = look(phase, 'cloudy');
    const pale = overcast.inkDark > 0.5;
    const b = overcast.clouds[0];
    if (!b) continue;
    const threshold = -b.bias / b.gain + thinning / b.gain;
    const gain = b.gain * 2.2;
    const c = { ...b, gain, bias: -threshold * gain };
    if (pale) out.push([{ ...c, bias: c.bias + 0.34, color: linear(0.46, 0.53, 0.62), opacity: 0.5 }, weight * share]);
    out.push([{ ...c, opacity: Math.max(c.opacity, 0.9) }, weight * share]);
  }
  return out;
}

export function inkDark(items) { return items.reduce((sum, [l, w]) => sum + l.inkDark * w, 0); }

// OKLab, so indigo to gold never passes through mud.
function toLab(c) {
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const r = lin(c[0]), g = lin(c[1]), b = lin(c[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromLab(lab) {
  const l = lab[0] + 0.3963377774 * lab[1] + 0.2158037573 * lab[2];
  const m = lab[0] - 0.1055613458 * lab[1] - 0.0638541728 * lab[2];
  const s = lab[0] - 0.0894841775 * lab[1] - 1.291485548 * lab[2];
  const L = l * l * l, M = m * m * m, S = s * s * s;
  return [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S]
    .map((v) => enc(Math.min(Math.max(v, 0), 1)));
}

export function sample(stops, position) {
  if (position <= stops[0][1]) return stops[0][0];
  for (let i = 1; i < stops.length; i++) {
    if (position <= stops[i][1]) {
      const [ca, pa] = stops[i - 1], [cb, pb] = stops[i];
      return mixRGB(ca, cb, pb > pa ? (position - pa) / (pb - pa) : 1);
    }
  }
  return stops[stops.length - 1][0];
}

/** The sky's colour at a height, blended across the looks: for tinting glass and the page around the sky. */
export function skyColor(items, position) {
  const lab = [0, 0, 0];
  for (const [l, w] of items) { const c = toLab(sample(l.stops, position)); lab[0] += c[0] * w; lab[1] += c[1] * w; lab[2] += c[2] * w; }
  return fromLab(lab);
}

const GRID = [0, 0.18, 0.26, 0.42, 0.52, 0.55, 0.56, 0.58, 0.6, 0.66, 0.7, 0.845, 1];
const HAZE_DARK = [0x0a / 255, 0x0a / 255, 0x16 / 255, 0xb8 / 255], HAZE_PALE = [0xfb / 255, 0xfa / 255, 0xf6 / 255, 0x9e / 255];
const GROUND_DARK = [0x07 / 255, 0x07 / 255, 0x10 / 255], GROUND_PALE = [0xdc / 255, 0xcb / 255, 0xb2 / 255];

export const canvasWidth = (w, h) => (w <= 0 || h <= 0 ? 393 : Math.max(393, (852 * w) / h));
const wrap = (x, drift, depth) => { const v = (x - drift * depth) % 393; return v < 0 ? v + 393 : v; };

/** One frame's GPU data, laid out the way the shaders read it. */
export function compose(input, cw = 393) {
  const items = weighted(input);
  const stops = new Float32Array(GRID.length * 4);
  GRID.forEach((position, i) => {
    const lab = [0, 0, 0];
    for (const [l, w] of items) { const c = toLab(sample(l.stops, position)); lab[0] += c[0] * w; lab[1] += c[1] * w; lab[2] += c[2] * w; }
    const c = fromLab(lab);
    stops.set([c[0], c[1], c[2], position], i * 4);
  });

  const glows = [], clouds = [], sprites = [];
  let glowCount = 0, cloudCount = 0;
  const sprite = (cx, cy, hw, hh, r, g, b, a, kind, softness) => sprites.push(cx, cy, hw, hh, r, g, b, a, kind, softness, 0, 0);
  const addCloud = (c, weight) => {
    const m = c.mask;
    clouds.push(c.color[0], c.color[1], c.color[2], c.opacity * weight, c.fx, c.fy, c.channel, c.softLight ? 1 : 0,
      c.gain, c.bias, input.motion ? c.drift : 0, m ? 1 : 0, m?.y0 ?? 0, m?.y1 ?? 0, m?.y2 ?? 0, 0, m?.a0 ?? 0, m?.a1 ?? 0, m?.a2 ?? 0, 0);
    cloudCount++;
  };
  const haze = [0, 0, 0], ground = [0, 0, 0];
  let hazeAlpha = 0, starAmount = 0, starDensity = 0, beadAmount = 0, flakeAmount = 0, grain = 0, shade = 0;
  const glowShift = ((input.glowCentre ?? 0.5) - 0.5) * cw;
  const t = input.time;

  for (const [l, weight] of items) {
    for (const g of l.glows) {
      glows.push(g.color[0], g.color[1], g.color[2], g.opacity * weight, g.x + g.width / 2 + glowShift, g.y + g.height / 2, g.width, g.height, g.corner, g.blur, g.aboveClouds ? 1 : 0, 0);
      glowCount++;
    }
    for (const c of l.clouds) addCloud(c, weight);
    const hz = l.inkDark > 0.5 ? HAZE_PALE : HAZE_DARK;
    for (let i = 0; i < 3; i++) haze[i] += hz[i] * hz[3] * weight;
    hazeAlpha += hz[3] * weight;
    const gr = l.inkDark > 0.5 ? GROUND_PALE : GROUND_DARK;
    for (let i = 0; i < 3; i++) ground[i] += gr[i] * weight;
    starAmount += l.starAmount * weight; starDensity += l.starDensity * weight; beadAmount += l.beadAmount * weight;
    flakeAmount += l.flakeAmount * weight; grain += l.grain * weight; shade += l.shade * weight;

    for (const st of l.stars) {
      const twinkle = input.motion ? 0.82 + 0.18 * Math.sin(t * 0.7 + st.x) : 1;
      sprite(wrap(st.x, input.drift, 0.35), st.y - input.descent, st.radius, st.radius, 0.984, 0.98, 0.965, st.alpha * weight * twinkle, 0, 0.35);
    }
    l.drops.forEach((d, index) => {
      let y = d.headY, trail = d.runLength, alpha = d.alpha * weight;
      if (input.motion && d.runLength > 0) {
        const period = 13 + index * 3.7;
        const phase = ((t + index * 5.3) % period) / period;
        const slip = smooth(0.25, 0.42, phase) * 0.4 + smooth(0.6, 0.9, phase) * 0.6;
        y = d.headY - 40 + slip * 150;
        trail = d.runLength * (0.5 + slip);
        alpha *= smooth(0, 0.08, phase) * (1 - smooth(0.92, 1, phase));
      }
      if (trail > 0) sprite(wrap(d.x, input.drift, 0.9), y - trail / 2 - d.radius * 0.4, 1.1, trail / 2, 0.984, 0.98, 0.965, 0.24 * (alpha / Math.max(d.alpha, 0.001)), 1, 0.6);
      sprite(wrap(d.x, input.drift, 0.9), y, d.radius, d.radius, 0.984, 0.98, 0.965, alpha, 0, 0.5);
    });
  }

  if (flakeAmount > 0.001) {
    const random = (i, salt) => { const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.547; return x - Math.floor(x); };
    const radius = [0.9, 1.4, 2.3], speed = [14, 24, 38], sway = [5, 9, 15], alpha = [0.5, 0.72, 0.85], softness = [0.4, 0.6, 1.1];
    const fall = 852 + 24, pale = Math.min(Math.max(inkDark(items), 0), 1);
    const tint = [0.99 * (1 - pale) + 0.5 * pale, 0.99 * (1 - pale) + 0.56 * pale, 1 * (1 - pale) + 0.65 * pale];
    const strength = 1 - 0.3 * pale;
    for (let i = 0; i < 64; i++) {
      const depth = i % 3;
      let x = random(i, 1) * 393, y = random(i, 2) * fall;
      if (input.motion) {
        y = (y + t * speed[depth] * (0.8 + 0.4 * random(i, 3))) % fall;
        x += Math.sin(t * (0.35 + 0.3 * random(i, 4)) + random(i, 5) * 6.28) * sway[depth];
      }
      sprite(wrap(x, input.drift, 0.4 + 0.25 * depth), y - 12, radius[depth], radius[depth], tint[0], tint[1], tint[2], alpha[depth] * strength * flakeAmount * (0.75 + 0.25 * random(i, 6)), 0, softness[depth]);
    }
  }

  for (const [c, w] of patchClouds(input)) addCloud(c, w);

  let spriteArray = sprites;
  if (cw > 394) spriteArray = tiled(sprites, cw);
  const hazeColor = hazeAlpha > 0 ? haze.map((v) => v / hazeAlpha) : [0, 0, 0];
  const lift = input.groundLift ?? 0;
  const uniforms = new Float32Array([
    t, 0, input.drift, cw,
    GRID.length, glowCount, cloudCount, starDensity,
    hazeColor[0], hazeColor[1], hazeColor[2], hazeAlpha,
    shade * (input.shade ?? 1), 580 - lift, 116, lift,
    starAmount, beadAmount, grain * 0.75, input.motion ? 1 : 0,
    0, 148, 250, 0,
    ground[0], ground[1], ground[2], input.descent,
  ]);
  return { uniforms, stops, layers: new Float32Array(glows.concat(clouds)), glowCount, cloudCount, sprites: new Float32Array(spriteArray), spriteCount: spriteArray.length / 12, inkDark: inkDark(items), items };
}

function tiled(sprites, cw) {
  const left = 196.5 - cw / 2, right = 196.5 + cw / 2;
  const first = Math.floor(left / 393), last = Math.floor(right / 393);
  const out = [];
  for (let tile = first; tile <= last; tile++) {
    for (let i = 0; i < sprites.length / 12; i++) {
      const b = i * 12;
      const x = tile % 2 === 0 ? sprites[b] : 393 - sprites[b];
      const nx = tile * 393 + x;
      if (nx + sprites[b + 2] > left && nx - sprites[b + 2] < right) {
        out.push(nx); for (let k = 1; k < 12; k++) out.push(sprites[b + k]);
      }
    }
  }
  return out;
}

/** Places the lights on the clock from the day's own prayer times (minutes since midnight), as SkyTimeline does. */
export function blend(minute, day) {
  const [fajr, sunrise, dhuhr, asr, maghrib, isha] = day;
  const keys = [[fajr - 30, 'night'], [fajr + 15, 'fajr'], [sunrise - 20, 'fajr'], [sunrise + 5, 'sunrise'], [sunrise + 70, 'morning'],
    [dhuhr - 60, 'morning'], [dhuhr - 10, 'dhuhr'], [asr - 40, 'dhuhr'], [asr + 15, 'asr'], [maghrib - 45, 'asr'],
    [maghrib - 2, 'maghrib'], [maghrib + 25, 'maghrib'], [isha + 15, 'night']];
  for (let i = 1; i < keys.length; i++) if (keys[i][0] < keys[i - 1][0]) keys[i][0] = keys[i - 1][0];
  const none = { from: 'night', to: 'night', amount: 0 };
  if (minute <= keys[0][0] || minute >= keys[keys.length - 1][0]) return none;
  for (let i = 1; i < keys.length; i++) {
    if (minute > keys[i][0]) continue;
    const [a, from] = keys[i - 1], [b, to] = keys[i];
    if (b - a <= 0) continue;
    const x = (minute - a) / (b - a);
    return { from, to, amount: x * x * (3 - 2 * x) };
  }
  return none;
}
