// The day's arc, as the app draws it (SunArcView.swift, via Android's SunArcView.kt): a thread of the day
// with the sun as a bead of light riding it, prayers as hairline graduations, and the next prayer in amber.
// Coordinates follow the artboard: 345 wide, 120 tall, the dashed horizon at y = 52.

export const ARC_W = 345, ARC_H = 120, HORIZON_Y = 52;
const ALTITUDE_SCALE = 67.5;
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

/** The day as a curve: the sun's real altitude across 24 hours, centred on Dhuhr. Minutes are local. */
export function sunArc(day, latitude, dayOfYear) {
  const [fajr, sunrise, dhuhr, asr, maghrib, isha] = day;
  const gamma = (2 * Math.PI / 365) * (dayOfYear - 1);
  const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma) - 0.006758 * Math.cos(2 * gamma)
    + 0.000907 * Math.sin(2 * gamma) - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
  const amplitude = ALTITUDE_SCALE * Math.cos((latitude * Math.PI) / 180) * Math.cos(decl);
  const sunriseCos = Math.cos(((sunrise - dhuhr) / 1440) * 2 * Math.PI);
  const x = (minute) => ARC_W / 2 + ((minute - dhuhr) / 1440) * ARC_W;
  const minuteAt = (px) => dhuhr + ((px - ARC_W / 2) / ARC_W) * 1440;
  const y = (px) => {
    const angle = ((px - ARC_W / 2) / ARC_W) * 2 * Math.PI;
    const raw = HORIZON_Y - amplitude * (Math.cos(angle) - sunriseCos);
    const height = HORIZON_Y - raw;
    if (height <= 0) return raw;
    const r = height / 70;
    return HORIZON_Y - (1.037 * height) / Math.pow(1 + r * r * r * r, 0.25);
  };
  const curve = [];
  for (let i = 0; i <= 172; i++) { const px = (i / 172) * ARC_W; curve.push([px, y(px)]); }
  return { x, y, minuteAt, curve, sunriseX: x(sunrise), sunsetX: x(maghrib), times: day, dhuhr };
}

const INK_LIGHT = [251, 250, 246], INK_DARK = [16, 20, 28], MOON = [196, 210, 240], ACCENT = [224, 122, 31];
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${Math.max(0, Math.min(1, a))})`;
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/**
 * Draws the arc into a 2D canvas. `s` holds: arc, sunX, nextIndex (which prayer is next), press, inkDark,
 * moonPhase, southern, nowX (where now is, when the sun is held elsewhere), yScale.
 */
export function drawArc(ctx, w, h, s) {
  const { arc } = s;
  const sx = w / ARC_W, sy = s.yScale, top = s.top ?? 0;
  const P = (x, y) => [x * sx, top + y * sy];
  const ink = lerp(INK_LIGHT, INK_DARK, s.inkDark);
  const isDark = s.inkDark > 0.5;
  const sunY = arc.y(s.sunX);
  const night = smooth(HORIZON_Y + 4, HORIZON_Y + 22, sunY);
  const bloom = lerp(isDark ? [242, 162, 69] : [255, 216, 160], MOON, night);
  const press = s.press || 0;
  const edge = (x) => smooth(0, 34, x) * smooth(ARC_W, ARC_W - 34, x);
  const near = (x) => Math.exp(-(((x - s.sunX) / (44 + 22 * press)) ** 2));
  const grad = (alpha) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    for (let i = 0; i <= 40; i++) { const t = i / 40; g.addColorStop(t, rgba(ink, alpha(t * ARC_W))); }
    return g;
  };
  ctx.clearRect(0, 0, w, h);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  // Horizon: fine dots, fading toward the edges.
  ctx.save();
  ctx.strokeStyle = grad((x) => 0.5 * smooth(0, 40, x) * smooth(ARC_W, ARC_W - 40, x));
  ctx.lineWidth = 1.4; ctx.setLineDash([0.01, 6]);
  ctx.beginPath(); const [hx0, hy] = P(0, HORIZON_Y); ctx.moveTo(hx0, hy); ctx.lineTo(w, hy); ctx.stroke();
  ctx.restore();

  const thread = (from = -1, to = 1e9) => {
    ctx.beginPath(); let started = false;
    for (const [x, y] of arc.curve) { if (x < from || x > to) continue; const [a, b] = P(x, y); if (started) ctx.lineTo(a, b); else { ctx.moveTo(a, b); started = true; } }
  };
  // The line: faint at night, present by day, lit where the sun is.
  ctx.strokeStyle = grad((x) => {
    const day = smooth(arc.sunriseX - 8, arc.sunriseX + 8, x) * smooth(arc.sunsetX + 8, arc.sunsetX - 8, x);
    const base = 0.3 + 0.42 * day;
    return (base + (1 - base) * near(x)) * edge(x);
  });
  ctx.lineWidth = 1.2; thread(); ctx.stroke();
  // Light spilling along the line around the sun.
  ctx.save();
  ctx.filter = 'blur(3px)';
  const g = ctx.createLinearGradient(0, 0, w, 0);
  for (let i = 0; i <= 40; i++) { const t = i / 40; g.addColorStop(t, rgba(bloom, (0.45 + 0.3 * press) * near(t * ARC_W) * edge(t * ARC_W))); }
  ctx.strokeStyle = g; ctx.lineWidth = 3.5; thread(); ctx.stroke();
  ctx.restore();

  // Prayers: hairline graduations across the line. Sunrise is a small ring.
  arc.times.forEach((minute, i) => {
    if (i === s.nextIndex) return;
    const x = arc.x(minute);
    if (x < 0 || x > ARC_W) return;
    const [cx, cy] = P(x, arc.y(x));
    ctx.strokeStyle = rgba(ink, 0.9 * edge(x) + 0.1);
    ctx.lineWidth = 1;
    if (i === 1) { ctx.beginPath(); ctx.arc(cx, cy, 2.2, 0, Math.PI * 2); ctx.stroke(); return; }
    const slope = ((arc.y(x + 1.5) - arc.y(x - 1.5)) / 3) * (sy / sx);
    const len = Math.hypot(1, slope);
    const nx = (-slope / len) * 4, ny = (1 / len) * 4;
    ctx.beginPath(); ctx.moveTo(cx + nx, cy + ny); ctx.lineTo(cx - nx, cy - ny); ctx.stroke();
  });

  // Where now is, while the sun is held elsewhere.
  if (s.nowX != null && Math.abs(s.nowX - s.sunX) > 3) {
    const [cx, cy] = P(s.nowX, arc.y(s.nowX));
    ctx.strokeStyle = rgba(ink, 0.65); ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.arc(cx, cy, 2.6, 0, Math.PI * 2); ctx.stroke();
  }

  // The next prayer, in the one accent.
  if (s.nextIndex != null && s.nextIndex >= 0) {
    const x = arc.x(arc.times[s.nextIndex]);
    if (x >= 0 && x <= ARC_W) {
      const [cx, cy] = P(x, arc.y(x));
      const r = 3.4, glow = r + 8;
      const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, glow);
      rg.addColorStop(0, rgba(ACCENT, 0.45)); rg.addColorStop((r * 0.5) / glow, rgba(ACCENT, 0.45)); rg.addColorStop(1, rgba(ACCENT, 0));
      ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(cx, cy, glow, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = rgba(ACCENT, 1); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = rgba(INK_LIGHT, 0.85); ctx.lineWidth = 0.6; ctx.stroke();
    }
  }

  // The sun: a bead of light, waning into tonight's real moon below the horizon.
  const sunX = Math.min(Math.max(s.sunX, 0), ARC_W);
  const [cx, cy] = P(sunX, sunY);
  const core = 4.6 + 2 * press + 1.5 * night;
  const bloomR = (34 + 18 * press) * (1 - 0.25 * night);
  const strength = (isDark ? 0.4 : 0.5) * (1 - 0.45 * night);
  let rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, bloomR);
  [[0, 1], [0.18, 0.72], [0.42, 0.3], [0.7, 0.08], [1, 0]].forEach(([o, a]) => rg.addColorStop(o, rgba(bloom, strength * a)));
  ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(cx, cy, bloomR, 0, Math.PI * 2); ctx.fill();
  const halo = 0.9 * (1 - 0.75 * night), haloR = core + 3;
  rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, haloR);
  rg.addColorStop(0, `rgba(255,255,255,${halo})`); rg.addColorStop(0.6, `rgba(255,255,255,${halo * 0.83})`); rg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(cx, cy, haloR, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = `rgba(32,37,62,${night})`; ctx.beginPath(); ctx.arc(cx, cy, core, 0, Math.PI * 2); ctx.fill();
  const phase = s.moonPhase ?? 0.5;
  const darkness = (1 + Math.cos(2 * Math.PI * phase)) / 2;
  ctx.fillStyle = `rgba(237,242,255,${0.2 * night * darkness})`; ctx.beginPath(); ctx.arc(cx, cy, core, 0, Math.PI * 2); ctx.fill();
  const waxing = phase < 0.5, toward = waxing ? phase : 1 - phase;
  const phaseEdge = Math.min(Math.cos(2 * Math.PI * toward), 0.6);
  const e = -1 + (phaseEdge + 1) * night;
  const side = waxing !== !!s.southern ? 1 : -1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((((s.southern ? 18 : -18) * Math.PI) / 180) * night);
  ctx.beginPath();
  for (let i = 0; i <= 20; i++) { const a = -Math.PI / 2 + (Math.PI * i) / 20; const px = side * core * Math.cos(a), py = core * Math.sin(a); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
  for (let i = 0; i <= 20; i++) { const a = Math.PI / 2 - (Math.PI * i) / 20; ctx.lineTo(side * e * core * Math.cos(a), core * Math.sin(a)); }
  ctx.closePath();
  ctx.fillStyle = rgba(lerp([255, 254, 247], [237, 242, 255], night), 1);
  ctx.fill();
  ctx.restore();
  if (isDark && night < 0.99) { ctx.strokeStyle = `rgba(158,97,31,${0.4 * (1 - night)})`; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.arc(cx, cy, core, 0, Math.PI * 2); ctx.stroke(); }
  return { cx, cy };
}
