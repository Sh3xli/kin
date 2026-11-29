/* Kin — app shell, screens and motion. Reads data only through window.KIN. */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const store = {
    get(k, d) { try { const v = localStorage.getItem('kin-' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('kin-' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : a);
  const has = (x) => x != null && !Number.isNaN(x);
  const val = (x, f = (y) => y) => (has(x) ? f(x) : '–');
  const mean = (a) => { const v = a.filter((x) => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- state ---------- */
  const TABS = ['today', 'sleep', 'trends', 'together'];
  const S = {
    names: store.get('names', { a: '', b: '' }),
    me: store.get('me', 'a'),
    tab: store.get('tab', 'today'),
    off: 0,
    range: 7,
  };
  if (!TABS.includes(S.tab)) S.tab = 'today';
  S.person = S.me;
  const other = (p) => (p === 'a' ? 'b' : 'a');
  const isMe = (p) => p === S.me;
  const nameOf = (p) => S.names[p] || (isMe(p) ? 'You' : 'Sister');

  /* ---------- format ---------- */
  const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmt = (n) => (n == null || isNaN(n) ? '–' : Math.round(n).toLocaleString('en-US'));
  const hm = (m) => { if (!has(m)) return '–'; m = Math.round(m); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };
  const clock = (m) => { if (!has(m)) return '–'; m = ((Math.round(m) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  const signed = (v) => !has(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(1);
  const dateOf = (off) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - off); return d; };
  const dots = (d) => `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
  const dayNo = (d) => String(Math.round((d - new Date(d.getFullYear(), 0, 0)) / 864e5)).padStart(3, '0');
  const greet = () => { const h = new Date().getHours(); return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
  const energyWord = (v) => !has(v) ? 'No reading' : (v >= 75 ? 'High' : v >= 50 ? 'Steady' : v >= 25 ? 'Low' : 'Very low');
  const sleepWord = (s) => !has(s) ? 'Unscored' : (s >= 90 ? 'Excellent' : s >= 80 ? 'Good' : s >= 60 ? 'Fair' : 'Poor');
  const stressWord = (a) => !has(a) ? 'No reading' : (a <= 25 ? 'Resting' : a <= 50 ? 'Low' : a <= 75 ? 'Medium' : 'High');
  const LETTER = 'SMTWTFS';

  const M = {
    energy: { label: 'Energy', c: 'energy' }, steps: { label: 'Steps', c: 'steps' }, heart: { label: 'Heart rate', c: 'heart' },
    sleep: { label: 'Sleep', c: 'sleep' }, stress: { label: 'Stress', c: 'stress' }, im: { label: 'Intensity', c: 'im' },
    hrv: { label: 'HRV', c: 'hrv' }, cal: { label: 'Calories', c: 'cal' }, vitals: { label: 'Vitals', c: 'ox' }, activity: { label: 'Activity', c: 'act' },
  };

  /* ---------- covers: photo + type + cut-out foreground ---------- */
  const COVER = {
    a: { img: 'coast', ink: '#163845', side: 'right', bottom: 37, bg: '#a9b9bb' },
    b: { img: 'desert', ink: '#2b1207', side: 'left', bottom: 39, bg: '#e7a274' },
    night: { img: 'night', ink: '#efe4cc', side: 'right', bottom: 45, bg: '#141b3e' },
    ridge: { img: 'ridge', ink: '#1d2a2f', side: 'center', bottom: 28.5, bg: '#e2d6c6' },
  };
  function cover(cfg, type, cap, metric) {
    const d = dateOf(S.off);
    return `<figure class="cover" ${metric ? `data-metric="${metric}" role="button" tabindex="0" aria-label="${M[metric].label} details"` : ''} style="--ink2:${cfg.ink};--cbg:${cfg.bg}">
      <img class="cv-bg" src="assets/${cfg.img}.webp" alt="" decoding="async">
      <div class="mast"><span>Field notes</span><i></i><span class="m-date">${dots(d)}</span><i></i><span>No. ${dayNo(d)}</span></div>
      <div class="cv-type ${cfg.side}" style="bottom:${cfg.bottom}%">${type}</div>
      <img class="cv-fg" src="assets/${cfg.img}-fg.webp" alt="" decoding="async">
    </figure><div class="cv-cap">${cap}</div>`;
  }
  const coverNum = (v) => `<div class="cv-num${String(v).length > 2 ? ' n3' : ''}">${roll(v)}</div>`;

  /* ---------- odometer numbers ---------- */
  function roll(v) {
    const s = !has(v) ? '–' : typeof v === 'number' ? fmt(v) : String(v);
    let k = 0;
    const digits = [...s].map((ch) => (/\d/.test(ch)
      ? `<span class="dg"><span class="dg-col" style="--d:${ch};--k:${k++}">${'0123456789'.split('').map((x) => `<b>${x}</b>`).join('')}</span></span>`
      : `<span class="sep">${ch}</span>`)).join('');
    return `<span class="roll" data-v="${s}" aria-label="${s}">${digits}</span>`;
  }
  function setRoll(el, v) {
    const s = !has(v) || v === 'null' ? '–' : typeof v === 'number' ? fmt(v) : String(v);
    const cols = $$('.dg-col', el), shape = (x) => x.replace(/\d/g, '0');
    if (shape(el.dataset.v) !== shape(s)) { el.outerHTML = roll(s); return; }
    let i = 0;
    [...s].forEach((ch) => { if (/\d/.test(ch)) cols[i++].style.setProperty('--d', ch); });
    el.dataset.v = s; el.setAttribute('aria-label', s);
  }

  /* ---------- charts (plain SVG; animated by CSS once their container gets .in) ---------- */
  let uid = 0;
  function tickRing(cx, R, len, count, lit) {
    let s = '';
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 - Math.PI / 2, L = i % 4 === 0 ? len * 1.5 : len, c = Math.cos(a), sn = Math.sin(a);
      s += `<line class="tk${i < lit ? ' on' : ''}" style="--k:${i}" x1="${(cx + c * R).toFixed(1)}" y1="${(cx + sn * R).toFixed(1)}" x2="${(cx + c * (R - L)).toFixed(1)}" y2="${(cx + sn * (R - L)).toFixed(1)}"/>`;
    }
    return s;
  }
  function duoDial(p1, p2, c1, c2, size = 200) {
    const cx = size / 2;
    return `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true"><g style="--c:${c1}">${tickRing(cx, cx - 3, size * 0.06, 64, Math.round(clamp(p1, 0, 1) * 64))}</g><g style="--c:${c2}">${tickRing(cx, cx - 3 - size * 0.11, size * 0.06, 52, Math.round(clamp(p2, 0, 1) * 52))}</g></svg>`;
  }
  function ring(p, size = 60, w = 5) {
    const r = (size - w) / 2, cx = size / 2;
    const d = `M${cx} ${cx - r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 1 1 0 ${-2 * r}`;
    return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><path class="ring-track" d="${d}" stroke-width="${w}"/><path class="ring-arc" d="${d}" pathLength="1" stroke-width="${w}" style="--off:${(1 - clamp(p, 0, 1)).toFixed(3)}"/></svg>`;
  }
  function pathOf(pts) {
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 2] || pts[i - 1], p1 = pts[i - 1], p2 = pts[i], p3 = pts[i + 1] || p2;
      d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return d;
  }
  function line(vals, o = {}) {
    const { w = 320, h = 70, fill = true, pad = 6, band = null, dots: withDots = false, nowDot = true } = o;
    const n = o.slots || vals.length;
    const v = vals.filter((x) => x != null);
    if (!v.length) return '';
    let lo = o.min ?? Math.min(...v), hi = o.max ?? Math.max(...v);
    if (band) { lo = Math.min(lo, band[0]); hi = Math.max(hi, band[1]); }
    if (o.min == null && o.max == null) { const mid = (hi + lo) / 2, want = Math.max(hi - lo, Math.abs(mid) * 0.12); lo = Math.min(lo, mid - want / 2); hi = Math.max(hi, mid + want / 2); }
    const span = hi - lo || 1;
    if (o.min == null) lo -= span * 0.15;
    if (o.max == null) hi += span * 0.1;
    const X = (i) => (n === 1 ? w / 2 : (i / (n - 1)) * w);
    const Y = (x) => pad + (1 - (x - lo) / (hi - lo || 1)) * (h - pad * 2);
    const segs = []; let cur = [];
    vals.forEach((x, i) => { if (x == null) { if (cur.length) segs.push(cur); cur = []; } else cur.push([X(i), Y(x)]); });
    if (cur.length) segs.push(cur);
    const id = 'g' + ++uid;
    let s = `<svg class="chart" viewBox="0 0 ${w} ${h}" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--c);stop-opacity:.22"/><stop offset="1" style="stop-color:var(--c);stop-opacity:0"/></linearGradient></defs>`;
    if (band) s += `<rect class="band-r" x="0" y="${Y(band[1]).toFixed(1)}" width="${w}" height="${(Y(band[0]) - Y(band[1])).toFixed(1)}"/>`;
    segs.forEach((seg) => {
      if (seg.length < 2) return;
      const d = pathOf(seg);
      if (fill) s += `<path class="ar" fill="url(#${id})" d="${d}L${seg[seg.length - 1][0].toFixed(1)} ${h}L${seg[0][0].toFixed(1)} ${h}Z"/>`;
      s += `<path class="ln" pathLength="1" d="${d}"/>`;
      if (withDots) seg.forEach((p) => { s += `<circle class="dot-now" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3"/>`; });
    });
    if (nowDot) {
      const last = segs[segs.length - 1], p = last[last.length - 1];
      s += `<circle class="dot-now" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.6"/>`;
    }
    return s + '</svg>';
  }
  // bars: the highlighted day is solid ink, the others are hatched like a printed chart
  function bars(vals, o = {}) {
    const { w = 320, h = 80, gap = 0.4, colors = null, hi = -1, goal = null, minH = 3, stagger = 30, dim = false } = o;
    const n = vals.length, bw = w / n, inner = Math.max(1.4, bw * (1 - gap));
    const top = o.max ?? Math.max(1, goal || 0, ...vals.filter((v) => v != null));
    const id = 'h' + ++uid;
    let s = `<svg class="chart" viewBox="0 0 ${w} ${h}" aria-hidden="true"><defs><pattern id="${id}" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.6" height="4" style="fill:var(--c)"/></pattern></defs>`;
    if (goal) { const gy = (h - (goal / top) * h).toFixed(1); s += `<line class="goal-l" x1="0" x2="${w}" y1="${gy}" y2="${gy}"/>`; }
    vals.forEach((v, i) => {
      const x = (i * bw + (bw - inner) / 2).toFixed(1);
      if (v == null) { s += `<rect class="ghost" x="${x}" y="${h - minH}" width="${inner.toFixed(1)}" height="${minH}"/>`; return; }
      const bh = Math.max(minH, (v / top) * h);
      const hatched = dim && hi >= 0 && i !== hi;
      const f = colors ? colors[i] : hatched ? `url(#${id})` : 'var(--c)';
      s += `<rect class="br" style="--d:${i * stagger}ms;fill:${f}${hatched ? ';stroke:var(--c);stroke-width:1' : ''}" x="${x}" y="${(h - bh).toFixed(1)}" width="${inner.toFixed(1)}" height="${bh.toFixed(1)}"/>`;
    });
    return s + `<line class="goal-l" style="stroke-dasharray:none" x1="0" x2="${w}" y1="${h}" y2="${h}"/></svg>`;
  }
  function duoBars(va, vb, pa, pb, w = 326, h = 96) {
    const n = va.length, bw = w / n, inner = bw * 0.28, gap = 2;
    const top = Math.max(1, ...va.filter((v) => v != null), ...vb.filter((v) => v != null));
    let s = `<svg class="chart" viewBox="0 0 ${w} ${h}" aria-hidden="true">`;
    for (let i = 0; i < n; i++) {
      const cx = i * bw + bw / 2;
      [[va[i], pa, cx - inner - gap / 2], [vb[i], pb, cx + gap / 2]].forEach(([v, p, x], j) => {
        if (v == null) return;
        const bh = Math.max(3, (v / top) * h);
        s += `<rect class="br" style="--d:${(i * 2 + j) * 28}ms;fill:var(--${p}1)" x="${x.toFixed(1)}" y="${(h - bh).toFixed(1)}" width="${inner.toFixed(1)}" height="${bh.toFixed(1)}"/>`;
      });
    }
    return s + `<line class="goal-l" style="stroke-dasharray:none" x1="0" x2="${w}" y1="${h}" y2="${h}"/></svg>`;
  }
  const STAGE = [
    { k: 'awake', n: 'Awake', c: 'var(--awake)' }, { k: 'rem', n: 'REM', c: 'var(--rem)' },
    { k: 'light', n: 'Light', c: 'var(--lite)' }, { k: 'deep', n: 'Deep', c: 'var(--deep)' },
  ];
  function hypno(sl, w = 300, h = 124) {
    if (!sl.segs || !sl.segs.length) return '<p class="sub" style="margin:20px 0">No sleep recorded for this night.</p>';
    const b0 = sl.segs[0].b, tot = sl.segs[sl.segs.length - 1].e - b0, rowH = h / 4, bh = rowH * 0.56;
    const X = (m) => ((m - b0) / tot) * w;
    let s = `<svg class="chart reveal" viewBox="0 0 ${w} ${h}" aria-hidden="true">`;
    for (let r = 0; r < 4; r++) s += `<line x1="0" x2="${w}" y1="${((r + 0.5) * rowH).toFixed(1)}" y2="${((r + 0.5) * rowH).toFixed(1)}" style="stroke:var(--rule)" stroke-width="1" stroke-dasharray="1 3"/>`;
    sl.segs.forEach((g, i) => {
      const x = X(g.b), wd = Math.max(1.6, X(g.e) - x), y = g.s * rowH + (rowH - bh) / 2;
      if (i) { const p = sl.segs[i - 1]; s += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${((p.s + 0.5) * rowH).toFixed(1)}" y2="${((g.s + 0.5) * rowH).toFixed(1)}" style="stroke:var(--rule2)" stroke-width="1"/>`; }
      s += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${wd.toFixed(1)}" height="${bh.toFixed(1)}" style="fill:${STAGE[g.s].c}"/>`;
    });
    return s + '</svg>';
  }
  const stressColor = (v) => (v == null ? 'var(--track)' : v === -2 ? 'var(--rule2)' : v === -1 || v <= 25 ? 'var(--rest)' : v <= 50 ? 'color-mix(in srgb, var(--stress) 55%, transparent)' : v <= 75 ? 'var(--stress)' : 'color-mix(in srgb, var(--stress) 70%, #8a2a10)');
  const stressVals = (series) => series.map((v) => (v == null ? null : v === -1 ? 16 : v === -2 ? 9 : Math.max(8, v)));
  const axis24 = '<div class="axis"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>';

  /* ---------- building blocks ---------- */
  const card = (m, inner, { span = 1, i = 0, flat = false } = {}) =>
    `<div class="card${span === 2 ? ' span2' : ''}${flat ? ' flat' : ''}"${flat ? '' : ` role="button" tabindex="0" data-metric="${m}" aria-label="${M[m].label} details"`} style="--c:var(--${M[m].c});--i:${i}">${inner}</div>`;
  const ch = (m, right = '', { chev = true, label, beat } = {}) =>
    `<div class="ch"><i class="ico" style="--ico:url(assets/icons/${m}.png)" aria-hidden="true"></i><span>${label || M[m].label}</span><span class="ch-r">${beat ? `<i class="beat" style="--beat:${beat}"></i>` : ''}${right}</span></div>`;
  const big = (v, unit = '', cls = '') => `<div class="num ${cls}">${roll(v)}${unit ? `<span class="unit">${unit}</span>` : ''}</div>`;
  const av = (p, cls = '') => `<span class="av ${p} ${cls}" aria-hidden="true"></span>`;

  function weekDays(p, d) {
    const back = (d.getDay() + 6) % 7, mon = KIN.addDays(d, -back);
    return Array.from({ length: 7 }, (_, i) => KIN.day(p, KIN.addDays(mon, i)));
  }
  function dayStrip() {
    let s = '<div class="days" role="group" aria-label="Day"><span class="knob"></span>';
    for (let off = 6; off >= 0; off--) {
      const d = dateOf(off);
      s += `<button type="button" data-off="${off}" class="${off === S.off ? 'on' : ''}${off === 0 ? ' today' : ''}" aria-pressed="${off === S.off}" aria-label="${DOW[d.getDay()]} ${d.getDate()}"><span>${LETTER[d.getDay()]}</span><b>${d.getDate()}</b></button>`;
    }
    return s + '</div>';
  }
  function barcode(seed) {
    let x = 0, r = '';
    for (let i = 0; i < 38; i++) { const w = 1 + ((seed.charCodeAt(i % seed.length) * (i + 7)) % 3); if (i % 2 === 0) r += `<rect x="${x}" y="0" width="${w}" height="30"/>`; x += w + 1; }
    return `<div class="barcode" aria-hidden="true"><svg viewBox="0 0 ${x} 30" width="${Math.round(x * 1.1)}" style="fill:currentColor">${r}</svg><span>${seed}</span></div>`;
  }
  function ago(iso) { if (!iso) return 'never'; const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 2 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; }
  function syncNote() {
    if (KIN.mode !== 'real') return 'Sample pages for now, not your bands yet. <button type="button" data-act="about">How to connect them</button>';
    const st = KIN.status(S.person);
    if (!st || !st.connected) return `${esc(nameOf(S.person))}’s band isn’t connected yet.`;
    if (st.error) return `Synced from Garmin ${ago(st.synced)}. ${esc(st.error)}`;
    // Garmin only has what the band last uploaded through the Garmin Connect app, so say when that was
    const lag = st.sent ? (Date.now() - st.sent) / 60000 : null;
    if (lag == null) return `Synced from Garmin ${ago(st.synced)}.`;
    const sent = `Band last sent data ${ago(new Date(st.sent).toISOString())}`;
    return lag > 60
      ? `${sent}, so newer numbers aren’t here yet. Open Garmin Connect to send them; Kin picks them up at the next half hour.`
      : `${sent} · checked ${ago(st.synced)}.`;
  }
  const foot = () => `<div class="foot"><p>${syncNote()}</p>${barcode('KIN' + dayNo(dateOf(S.off)) + S.person.toUpperCase())}</div>`;

  /* ================= TODAY ================= */
  function coverToday() {
    const p = S.person, D = KIN.day(p, dateOf(S.off)), E = D.energy;
    return cover(COVER[p], coverNum(E.now), `<span>${energyWord(E.now)} reserve, ${D.isToday ? 'right now' : 'at day’s end'}</span><b>Energy / 100</b>`, 'energy');
  }
  function textToday() {
    const p = S.person, d = dateOf(S.off), D = KIN.day(p, d);
    const title = isMe(p)
      ? (S.off === 0 ? greet() + (S.names[p] ? `, ${esc(S.names[p])}.` : '.') : `${DOW[d.getDay()]}.`)
      : `${esc(nameOf(p))}’s ${S.off === 0 ? 'day' : DOW[d.getDay()]}.`;
    const left = has(D.steps.goal) && has(D.steps.total) ? D.steps.goal - D.steps.total : null;
    const steps = !has(left) ? (D.empty ? 'Nothing synced for this day yet' : 'No step goal yet') : left > 0 ? `<b>${fmt(left)}</b> steps ${S.off === 0 ? 'to go' : 'short of the goal'}` : '<b>Step goal reached</b>';
    return `<h1>${title}</h1><p class="lede">${steps}, slept <b>${hm(D.sleep.asleep)}</b>.</p>`;
  }
  function bodyToday() {
    const p = S.person, d = dateOf(S.off), D = KIN.day(p, d);
    const E = D.energy, St = D.steps, H = D.hr, Sl = D.sleep, Sx = D.stress, V = D.hrv;
    let i = 0, h = '<div class="grid">';

    h += card('energy', `${ch('energy', 'Through the day')}
      <dl class="facts"><div><dt>Charged</dt><dd>${val(E.charged, (x) => '+' + x)}</dd></div><div><dt>Drained</dt><dd>${val(E.drained, (x) => '−' + x)}</dd></div><div><dt>Peak</dt><dd>${val(E.high)}</dd></div><div><dt>Low</dt><dd>${val(E.low)}</dd></div></dl>
      <div class="spark">${line(E.series, { w: 326, h: 54, min: 0, max: 100, slots: 96 })}</div>${axis24}`, { span: 2, i: i++ });

    h += card('steps', `${ch('steps')}${big(St.total)}<div class="sub">of ${fmt(St.goal)} · ${St.km} km</div><div class="meter" style="--p:${clamp(St.total / St.goal, 0, 1).toFixed(3)}"><i></i></div>`, { i: i++ });
    h += card('heart', `${ch('heart', '', { beat: D.isToday && (H.now || H.resting) ? `${(60 / (H.now || H.resting)).toFixed(2)}s` : null })}${big(H.resting, 'bpm')}<div class="sub">Resting · ${val(H.min)}–${val(H.max)}</div><div class="spark">${line(H.series, { w: 150, h: 40, slots: 96 })}</div>`, { i: i++ });

    const st = Sl.stages;
    h += card('sleep', `${ch('sleep', `${clock(Sl.bed)} – ${clock(Sl.wake)}`)}
      <div class="row" style="margin-top:14px"><div class="ring-wrap">${ring(Sl.score / 100, 62, 5)}<span>${val(Sl.score)}</span></div>
      <div><div class="num md" style="margin:0">${has(Sl.asleep) ? `${roll(Math.floor(Sl.asleep / 60))}<span class="unit">h</span>${roll(String(Math.round(Sl.asleep % 60)).padStart(2, '0'))}<span class="unit">m</span>` : '–'}</div><div class="sub">${sleepWord(Sl.score)} night</div></div></div>
      <div class="stack reveal">${['deep', 'light', 'rem', 'awake'].map((k) => `<i style="flex:${st[k]};--dot:var(--${k === 'light' ? 'lite' : k})"></i>`).join('')}</div>
      <div class="legend">${['deep', 'light', 'rem', 'awake'].map((k) => `<span style="--dot:var(--${k === 'light' ? 'lite' : k})"><i></i>${STAGE.find((x) => x.k === k).n} ${hm(st[k])}</span>`).join('')}</div>`, { span: 2, i: i++ });

    h += card('stress', `${ch('stress')}${big(Sx.avg, 'avg')}<div class="sub">${stressWord(Sx.avg)}</div><div class="spark">${bars(stressVals(Sx.series), { w: 150, h: 34, max: 100, gap: 0.22, colors: Sx.series.map(stressColor), stagger: 5, minH: 2 })}</div>`, { i: i++ });

    const wk = weekDays(p, d), dIdx = (d.getDay() + 6) % 7;
    h += card('im', `${ch('im')}${big(D.im.week, '/ 150')}<div class="sub">minutes this week</div><div class="spark">${bars(wk.map((x, j) => (x && j <= dIdx ? x.im.today : null)), { w: 150, h: 30, gap: 0.4, hi: dIdx, dim: true })}</div>`, { i: i++ });

    if (D.workout) {
      const W = D.workout;
      h += card('activity', `${ch('activity', clock(W.start))}<div class="row" style="justify-content:space-between;align-items:flex-end;margin-top:12px"><div><div class="num md" style="margin:0;text-transform:uppercase">${W.kind}</div><div class="sub">${W.dur} min · avg ${W.hr.avg} bpm · ${W.cal} kcal</div></div><div style="width:112px;flex:none">${line(W.hr.series, { w: 112, h: 44, nowDot: false })}</div></div>`, { span: 2, i: i++ });
    }

    const lo = V.low - 12, hi = V.high + 12, P = (x) => clamp((x - lo) / (hi - lo), 0, 1) * 100;
    const tone = V.status === 'Balanced' ? 'hrv' : V.status === 'Low' ? 'bad' : 'stress';
    h += card('hrv', `${ch('hrv')}${big(V.night, 'ms')}<div class="sub">${V.status ? `<span class="tag" style="--c:var(--${tone})">${V.status}</span>` : 'No status yet'}</div><div class="band" style="--l:${P(V.low).toFixed(1)}%;--w:${(P(V.high) - P(V.low)).toFixed(1)}%;--x:${P(V.night).toFixed(1)}%"><i></i><b></b></div>`, { i: i++ });
    h += card('cal', `${ch('cal')}${big(D.cal.total, 'kcal')}<div class="sub"><b>${fmt(D.cal.active)}</b> active</div><div class="meter" style="--p:${(D.cal.active / D.cal.total).toFixed(3)}"><i></i></div>`, { i: i++ });
    h += card('vitals', `${ch('vitals', 'Overnight')}<div class="tri">
      <div><span class="mono">Pulse Ox</span><b>${val(D.spo2.avg)}<small>%</small></b></div>
      <div><span class="mono">Breathing</span><b>${val(D.resp.avg)}<small>brpm</small></b></div>
      <div><span class="mono">Skin temp</span><b>${signed(D.skin.dev)}<small>°C</small></b></div></div>`, { span: 2, i: i++ });
    return h + '</div>' + foot();
  }

  /* ================= SLEEP ================= */
  function coverSleep() {
    const Sl = KIN.day(S.person, dateOf(S.off)).sleep;
    return cover(COVER.night, coverNum(Sl.score), `<span>${sleepWord(Sl.score)} night, ${clock(Sl.bed)} to ${clock(Sl.wake)}</span><b>Sleep score</b>`, null);
  }
  function textSleep() {
    const p = S.person, d = dateOf(S.off), Sl = KIN.day(p, d).sleep, prev = KIN.addDays(d, -1);
    return `<h1>${isMe(p) ? 'The night of' : `${esc(nameOf(p))}, the night of`} ${DOW[prev.getDay()]}.</h1><p class="lede"><b>${hm(Sl.asleep)}</b> asleep, ${hm(Sl.stages.awake)} awake.</p>`;
  }
  function bodySleep() {
    const p = S.person, d = dateOf(S.off), D = KIN.day(p, d), Sl = D.sleep, st = Sl.stages;
    let i = 0, h = '<div class="grid">';
    const t = [0, 1 / 3, 2 / 3, 1].map((f) => clock(Sl.bed + Sl.inBed * f));
    h += card('sleep', `${ch('sleep', '', { chev: false, label: 'Stages through the night' })}
      <div class="hy"><div class="hy-lab">${STAGE.map((s) => `<span>${s.n}</span>`).join('')}</div><div>${hypno(Sl)}<div class="axis">${t.map((x) => `<span>${x}</span>`).join('')}</div></div></div>`, { span: 2, i: i++, flat: true });
    h += card('sleep', `${ch('sleep', '', { chev: false, label: 'Time in each stage' })}<div style="margin-top:6px">${['deep', 'light', 'rem', 'awake'].map((k, j) => {
      const pc = has(st[k]) && Sl.inBed ? st[k] / Sl.inBed : 0;
      return `<div class="stg" style="--dot:var(--${k === 'light' ? 'lite' : k});--p:${pc.toFixed(3)};--k:${j}"><span>${STAGE.find((x) => x.k === k).n}</span><div class="tr"><i></i></div><em>${hm(st[k])}<small>${has(st[k]) ? Math.round(pc * 100) + '%' : ''}</small></em></div>`;
    }).join('')}</div>`, { span: 2, i: i++, flat: true });
    h += card('vitals', `${ch('vitals', '', { chev: false, label: 'Overnight' })}
      <div class="tri"><div><span class="mono">Resting HR</span><b>${val(D.hr.resting)}<small>bpm</small></b></div><div><span class="mono">HRV</span><b>${val(D.hrv.night)}<small>ms</small></b></div><div><span class="mono">Pulse Ox</span><b>${val(D.spo2.avg)}<small>%</small></b></div></div>
      <div class="tri" style="margin-top:18px"><div><span class="mono">Breathing</span><b>${val(D.resp.avg)}<small>brpm</small></b></div><div><span class="mono">Skin temp</span><b>${signed(D.skin.dev)}<small>°C</small></b></div><div><span class="mono">Avg HR</span><b>${val(Sl.avgHr)}<small>bpm</small></b></div></div>`, { span: 2, i: i++, flat: true });
    const nights = KIN.range(p, d, 7);
    h += card('sleep', `${ch('sleep', `avg ${hm(mean(nights.map((x) => x.sleep.asleep)))}`, { chev: false, label: 'Last 7 nights' })}
      <div class="spark">${bars(nights.map((x) => x.sleep.asleep), { w: 326, h: 90, gap: 0.45, goal: 480, hi: 6, dim: true })}</div>
      <div class="xrow" style="--n:7">${nights.map((x, j) => `<span class="${j === 6 ? 'on' : ''}">${LETTER[x.date.getDay()]} · ${x.sleep.score}</span>`).join('')}</div>`, { span: 2, i: i++, flat: true });
    return h + '</div>' + foot();
  }

  /* ================= TRENDS ================= */
  function textTrends() {
    const p = S.person, d = dateOf(0);
    return `<div class="vmast"><span>Field notes</span><i></i><span>${dots(d)}</span><i></i><span>No. ${dayNo(d)}</span></div><h1 class="poster">Trends</h1><p class="lede">${isMe(p) ? 'Your' : esc(nameOf(p)) + '’s'} ${S.range === 7 ? 'last seven days' : 'last four weeks'}, against the period before.</p>`;
  }
  const rangeSeg = () => `<div class="seg ranges" role="group" aria-label="Period"><span class="knob"></span><button type="button" data-range="7" class="${S.range === 7 ? 'on' : ''}">Week</button><button type="button" data-range="28" class="${S.range === 28 ? 'on' : ''}">Month</button></div>`;
  function bodyTrends() {
    const p = S.person, n = S.range, end = dateOf(0);
    const cur = KIN.range(p, end, n), prev = KIN.range(p, KIN.addDays(end, -n), n);
    const period = n === 7 ? 'last week' : 'the four weeks before';
    const defs = [
      { m: 'steps', title: 'Steps', get: (d) => d.steps.total, per: 'a day', up: true, pct: true, goal: KIN.mode === 'real' ? cur[n - 1].steps.goal : KIN.profiles[p].goal },
      { m: 'sleep', title: 'Sleep score', get: (d) => d.sleep.score, up: true },
      { m: 'heart', title: 'Resting heart rate', get: (d) => d.hr.resting, unit: 'bpm', up: false, kind: 'line' },
      { m: 'hrv', title: 'Overnight HRV', get: (d) => d.hrv.night, unit: 'ms', up: true, kind: 'line', band: true },
      { m: 'stress', title: 'Average stress', get: (d) => d.stress.avg, up: false },
      { m: 'energy', title: 'Energy peak', get: (d) => d.energy.high, up: true },
      { m: 'im', title: 'Intensity minutes', get: (d) => d.im.today, unit: 'min', up: true, sum: true },
    ];
    let h = '<div class="grid">';
    defs.forEach((t, i) => {
      const vals = cur.map(t.get), pv = prev.map(t.get);
      const a = t.sum ? vals.reduce((x, y) => x + y, 0) : mean(vals), b = t.sum ? pv.reduce((x, y) => x + y, 0) : mean(pv);
      const diff = a - b, rel = b ? (diff / b) * 100 : 0;
      const same = t.pct || t.sum ? Math.abs(rel) < 2 : Math.abs(diff) < 1;
      const good = diff > 0 === t.up;
      const amount = t.pct || t.sum ? `${Math.abs(Math.round(rel))}%` : `${Math.abs(Math.round(diff))}${t.unit ? ' ' + t.unit : ''}`;
      const delta = pv.filter((x) => x != null).length < Math.ceil(n * 0.6) || !vals.some((x) => x != null) ? '<span class="delta">Not enough history to compare yet.</span>' : same ? `<span class="delta">About the same as ${period}.</span>` : `<span class="delta ${good ? 'good' : 'bad'}">${diff > 0 ? 'Up' : 'Down'} ${amount} on ${period}.</span>`;
      const chart = t.kind === 'line'
        ? line(vals, { w: 326, h: 84, dots: n === 7, band: t.band && has(cur[n - 1].hrv.low) && has(cur[n - 1].hrv.high) ? [cur[n - 1].hrv.low, cur[n - 1].hrv.high] : null })
        : bars(vals, { w: 326, h: 84, gap: n === 7 ? 0.45 : 0.3, hi: n - 1, dim: true, stagger: n === 7 ? 40 : 12, goal: t.goal });
      const labels = n === 7
        ? `<div class="xrow" style="--n:7">${cur.map((d, j) => `<span class="${j === 6 ? 'on' : ''}">${LETTER[d.date.getDay()]}</span>`).join('')}</div>`
        : `<div class="axis">${[0, 7, 14, 21, 27].map((j) => `<span>${j === 27 ? 'Today' : cur[j].date.getDate() + ' ' + MON[cur[j].date.getMonth()]}</span>`).join('')}</div>`;
      h += card(t.m, `${ch(t.m, '', { label: t.title })}<div class="tr-head">${big(Math.round(a), t.sum ? `${t.unit} in total` : `${t.unit || ''} ${t.per || 'on average'}`)}</div>${delta}<div class="spark">${chart}</div>${labels}`, { span: 2, i });
    });
    return h + '</div>' + foot();
  }

  /* ================= TOGETHER ================= */
  function coverTogether() {
    return cover(COVER.ridge, '<div class="cv-word">Together</div>', `<span>${esc(nameOf(S.me))} and ${esc(nameOf(other(S.me)))}, side by side</span><b>Today</b>`, null);
  }
  const textTogether = () => '';
  function bodyTogether() {
    const pa = S.me, pb = other(pa), d = dateOf(0);
    const A = KIN.day(pa, d), B = KIN.day(pb, d);
    let i = 0, h = '<div class="grid">';
    const lead = Math.abs(A.energy.now - B.energy.now) <= 4 ? 'Even' : (A.energy.now > B.energy.now ? esc(nameOf(pa)) : esc(nameOf(pb))) + ' ahead';
    h += `<div class="card flat span2" style="--i:${i++};--c:var(--energy)">${ch('energy', lead, { chev: false, label: 'Energy now' })}
      <div class="duo"><div class="dial">${duoDial(A.energy.now / 100, B.energy.now / 100, `var(--${pa}1)`, `var(--${pb}1)`)}</div>
      <div class="who-l">${[[pa, A], [pb, B]].map(([p, X]) => `<div>${av(p, 'lg')}<b>${roll(X.energy.now)}</b><span>${esc(nameOf(p))}, ${energyWord(X.energy.now).toLowerCase()}</span></div>`).join('')}</div></div></div>`;

    const wa = weekDays(pa, d), wb = weekDays(pb, d);
    const ta = wa.reduce((s, x) => s + (x ? x.steps.total : 0), 0), tb = wb.reduce((s, x) => s + (x ? x.steps.total : 0), 0);
    const lim = Math.max(ta, tb) * 1.06 || 1;
    h += `<div class="card flat span2" style="--i:${i++};--c:var(--steps)">${ch('steps', ta === tb ? 'Even' : `${esc(nameOf(ta > tb ? pa : pb))} +${fmt(Math.abs(ta - tb))}`, { chev: false, label: 'Step race, this week' })}
      ${[[pa, ta], [pb, tb]].map(([p, t]) => `<div class="lane"><div class="lane-top"><span>${esc(nameOf(p))}</span><b>${roll(t)}</b></div><div class="track" style="--p:${(t / lim).toFixed(3)}"><i class="fill ${p}"></i>${av(p)}</div></div>`).join('')}</div>`;

    const rows = [
      ['Steps today', A.steps.total, B.steps.total, true, fmt],
      ['Sleep score', A.sleep.score, B.sleep.score, true, (v) => v],
      ['Asleep', A.sleep.asleep, B.sleep.asleep, true, hm],
      ['Resting HR', A.hr.resting, B.hr.resting, false, (v) => `${v}<small>bpm</small>`],
      ['HRV', A.hrv.night, B.hrv.night, true, (v) => `${v}<small>ms</small>`],
      ['Avg stress', A.stress.avg, B.stress.avg, false, (v) => v],
      ['Intensity, week', A.im.week, B.im.week, true, (v) => `${v}<small>min</small>`],
    ];
    h += `<div class="card flat span2" style="--i:${i++}"><div class="cmp cmp-h"><span class="v">${av(pa)}${esc(nameOf(pa))}</span><span class="lab">vs</span><span class="v r">${esc(nameOf(pb))}${av(pb)}</span></div>
      ${rows.map(([lab, a, b, up, f]) => {
        const both = has(a) && has(b), aLead = both && a !== b && (a > b) === up, bLead = both && a !== b && !aLead;
        const fa = has(a) ? f(a) : '–', fb = has(b) ? f(b) : '–';
        let ga = up ? a : b, gb = up ? b : a; ga *= ga; gb *= gb; const s = ga + gb || 1;
        return `<div class="cmp"><span class="v${aLead ? ' lead' : ''}" style="--lc:var(--${pa}1)">${fa}</span><span class="lab">${lab}</span><span class="v r${bLead ? ' lead' : ''}" style="--lc:var(--${pb}1)">${fb}</span><div class="tug"><i style="--g:${((ga / s) * 2).toFixed(3)}"></i><i style="--g:${((gb / s) * 2).toFixed(3)}"></i></div></div>`;
      }).join('')}</div>`;

    const la = KIN.range(pa, d, 7), lb = KIN.range(pb, d, 7);
    h += `<div class="card flat span2" style="--i:${i++};--c:var(--steps)">${ch('steps', '', { chev: false, label: 'Steps, last 7 days' })}
      <div class="spark">${duoBars(la.map((x) => x.steps.total), lb.map((x) => x.steps.total), pa, pb)}</div>
      <div class="xrow" style="--n:7">${la.map((x, j) => `<span class="${j === 6 ? 'on' : ''}">${LETTER[x.date.getDay()]}</span>`).join('')}</div>
      <div class="legend"><span style="--dot:var(--${pa}1)"><i></i>${esc(nameOf(pa))}</span><span style="--dot:var(--${pb}1)"><i></i>${esc(nameOf(pb))}</span></div></div>`;
    h += `<div class="pair span2">${[pa, pb].map((p) => `<button type="button" class="btn" data-open="${p}">${av(p)}${isMe(p) ? 'Your day' : `${esc(nameOf(p))}’s day`}</button>`).join('')}</div>`;
    return h + '</div>' + foot();
  }

  const VIEWS = {
    today: { cover: coverToday, text: textToday, controls: dayStrip, body: bodyToday },
    sleep: { cover: coverSleep, text: textSleep, controls: dayStrip, body: bodySleep },
    trends: { cover: null, text: textTrends, controls: rangeSeg, body: bodyTrends },
    together: { cover: coverTogether, text: textTogether, controls: () => '', body: bodyTogether },
  };

  /* ================= DETAIL SHEETS ================= */
  function last7(title, get, { unit = '', f = fmt, kind = 'bars', goal, band } = {}) {
    const ds = KIN.range(S.person, dateOf(S.off), 7), vals = ds.map(get);
    const chart = kind === 'line' ? line(vals, { w: 320, h: 90, dots: true, band }) : bars(vals, { w: 320, h: 90, gap: 0.45, hi: 6, dim: true, goal });
    return `<section class="sh-card"><h4><span>${title}</span><span>avg ${f(mean(vals))}${unit}</span></h4>${chart}<div class="xrow" style="--n:7">${ds.map((x, j) => `<span class="${j === 6 ? 'on' : ''}">${LETTER[x.date.getDay()]}</span>`).join('')}</div></section>`;
  }
  const list = (rows) => `<dl class="list">${rows.filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  const explain = (t) => `<p class="explain">${t}</p>`;

  function detail(m) {
    const p = S.person, d = dateOf(S.off), D = KIN.day(p, d);
    const head = (value, unit, sub = '') => `<div class="sh-head"><div class="eyebrow">${M[m].label} · ${isMe(p) ? '' : esc(nameOf(p)) + ' · '}${DOW[d.getDay()].slice(0, 3)} ${d.getDate()} ${MON[d.getMonth()]}</div><h2>${!has(value) ? '–' : typeof value === 'number' ? roll(value) : value}${unit ? `<span class="unit">${unit}</span>` : ''}</h2>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
    const E = D.energy, H = D.hr, Sx = D.stress, V = D.hrv;
    switch (m) {
      case 'energy': return head(E.now, 'of 100', `${energyWord(E.now)} reserve ${D.isToday ? 'right now' : 'at the end of the day'}.`)
        + `<section class="sh-card"><h4><span>Through the day</span><span>${E.low}–${E.high}</span></h4>${line(E.series, { w: 320, h: 110, min: 0, max: 100, slots: 96 })}${axis24}</section>`
        + list([['Woke up with', val(E.wake)], ['Charged', val(E.charged, (x) => '+' + x)], ['Drained', val(E.drained, (x) => '−' + x)], ['Highest', val(E.high)], ['Lowest', val(E.low)]])
        + last7('Daily peak', (x) => x.energy.high)
        + explain('Energy is a reserve from 0 to 100. Sleep and calm moments fill it; stress and activity use it up. A good night should leave you waking above 70.');
      case 'steps': return head(D.steps.total, 'steps', `${Math.round((D.steps.total / D.steps.goal) * 100)}% of ${fmt(D.steps.goal)}, ${D.steps.km} km.`)
        + `<section class="sh-card"><h4><span>By hour</span><span>peak ${fmt(Math.max(...D.steps.hourly.filter((v) => v != null)))}</span></h4>${bars(D.steps.hourly, { w: 320, h: 96, gap: 0.3, stagger: 18 })}${axis24}</section>`
        + list([['Goal', fmt(D.steps.goal)], ['Distance', D.steps.km == null ? '–' : D.steps.km + ' km'], ['Calories', fmt(D.cal.total) + ' kcal'], ['From moving', fmt(D.cal.active) + ' kcal']])
        + last7('Last 7 days', (x) => x.steps.total, { goal: D.steps.goal });
      case 'heart': return head(H.resting, 'bpm resting', `${H.min} to ${H.max} bpm across the day.`)
        + `<section class="sh-card"><h4><span>Today</span><span>${D.isToday ? 'now ' + H.now + ' bpm' : ''}</span></h4>${line(H.series, { w: 320, h: 110, slots: 96 })}${axis24}</section>`
        + list([['Resting', H.resting + ' bpm'], ['Lowest', H.min + ' bpm'], ['Highest', H.max + ' bpm'], ['Average asleep', D.sleep.avgHr + ' bpm']])
        + last7('Resting, last 7 days', (x) => x.hr.resting, { unit: ' bpm', kind: 'line' })
        + explain('Resting heart rate is the steadiest sign of how recovered you are. A rise of 5 bpm or more over your usual can mean stress, poor sleep or a cold on the way.');
      case 'stress': return head(Sx.avg, 'average', `${stressWord(Sx.avg)} stress overall.`)
        + `<section class="sh-card"><h4><span>Through the day</span><span>0–100</span></h4>${bars(stressVals(Sx.series), { w: 320, h: 80, max: 100, gap: 0.22, colors: Sx.series.map(stressColor), stagger: 5, minH: 2 })}${axis24}
            <div class="legend"><span style="--dot:var(--rest)"><i></i>Rest ${hm(Sx.buckets.rest)}</span><span style="--dot:color-mix(in srgb, var(--stress) 55%, transparent)"><i></i>Low ${hm(Sx.buckets.low)}</span><span style="--dot:var(--stress)"><i></i>Medium ${hm(Sx.buckets.med)}</span><span style="--dot:color-mix(in srgb, var(--stress) 70%, #8a2a10)"><i></i>High ${hm(Sx.buckets.high)}</span></div></section>`
        + last7('Average, last 7 days', (x) => x.stress.avg)
        + explain('Stress is read from heart rate variability while you are still. It isn’t measured during workouts, and time asleep counts as rest.');
      case 'im': {
        const wk = weekDays(p, d), di = (d.getDay() + 6) % 7;
        return head(D.im.week, 'of 150 min', `This week, ${Math.max(0, 150 - D.im.week)} minutes to go.`)
          + `<section class="sh-card"><h4><span>This week</span><span>Mon–Sun</span></h4>${bars(wk.map((x, j) => (x && j <= di ? x.im.today : null)), { w: 320, h: 90, gap: 0.45, hi: di, dim: true })}<div class="xrow" style="--n:7">${'MTWTFSS'.split('').map((c, j) => `<span class="${j === di ? 'on' : ''}">${c}</span>`).join('')}</div></section>`
          + list([['Moderate today', D.im.moderate + ' min'], ['Vigorous today', D.im.vigorous + ' min'], ['Counted today', D.im.today + ' min'], ['Weekly goal', '150 min']])
          + explain('Vigorous minutes count double. 150 a week is the usual guideline for heart health.');
      }
      case 'hrv': {
        const lo = V.low - 12, hi = V.high + 12, P = (x) => clamp((x - lo) / (hi - lo), 0, 1) * 100;
        return head(V.night, 'ms', `${V.status}, overnight average.`)
          + `<section class="sh-card"><h4><span>Against your normal range</span><span>${V.low}–${V.high} ms</span></h4><div class="band" style="--c:var(--hrv);--l:${P(V.low).toFixed(1)}%;--w:${(P(V.high) - P(V.low)).toFixed(1)}%;--x:${P(V.night).toFixed(1)}%;margin-bottom:8px"><i></i><b></b></div></section>`
          + last7('Last 7 nights', (x) => x.hrv.night, { unit: ' ms', kind: 'line', band: [V.low, V.high] })
          + explain('Heart rate variability is the tiny variation between heartbeats, measured while you sleep. Staying inside your own range matters more than a high number.');
      }
      case 'cal': return head(D.cal.total, 'kcal', `${fmt(D.cal.active)} of them from moving.`)
        + list([['Active', fmt(D.cal.active) + ' kcal'], ['Resting', fmt(D.cal.rest) + ' kcal'], D.workout && ['From ' + D.workout.kind.toLowerCase(), fmt(D.workout.cal) + ' kcal']])
        + last7('Total, last 7 days', (x) => x.cal.total);
      case 'vitals': return head('Overnight', '', 'Measured while you slept.')
        + list([['Pulse Ox average', val(D.spo2.avg, (x) => x + '%')], ['Pulse Ox lowest', val(D.spo2.low, (x) => x + '%')], ['Breathing rate', val(D.resp.avg, (x) => x + ' brpm')], ['Skin temperature', signed(D.skin.dev) + ' °C']])
        + last7('Pulse Ox, last 7 nights', (x) => x.spo2.avg, { unit: '%', kind: 'line' })
        + explain('Pulse Ox is blood oxygen; 95 to 100% is typical. Skin temperature is shown against your own usual, which says more than the raw number.');
      case 'activity': {
        const W = D.workout;
        return head(W.kind, '', `${clock(W.start)}, ${W.dur} minutes.`)
          + `<section class="sh-card"><h4><span>Heart rate</span><span>max ${W.hr.max} bpm</span></h4>${line(W.hr.series, { w: 320, h: 100, nowDot: false })}</section>`
          + list([['Duration', W.dur + ' min'], ['Average heart rate', W.hr.avg + ' bpm'], ['Max heart rate', W.hr.max + ' bpm'], ['Calories', W.cal + ' kcal']]);
      }
      default: return '';
    }
  }

  function settingsHTML(welcome) {
    const fields = `<label class="field"><span class="eyebrow">${welcome ? 'Your name' : 'The coast band'}</span><input id="nA" autocomplete="off" autocapitalize="words" maxlength="20" value="${esc(S.names.a)}" placeholder="Name"></label>
      <label class="field"><span class="eyebrow">${welcome ? 'Your sister’s name' : 'The desert band'}</span><input id="nB" autocomplete="off" autocapitalize="words" maxlength="20" value="${esc(S.names.b)}" placeholder="Name"></label>`;
    if (welcome) {
      return `<div class="welcome"><div class="avs">${av('a')}${av('b')}</div><h2>Kin</h2><p>Field notes for two bands. One of you is the coast, the other the desert.</p></div>
        ${fields}<div style="margin-top:26px"><button type="button" class="btn primary" data-act="save">Begin</button></div>`;
    }
    return `<div class="sh-head"><div class="eyebrow">Kin</div><h2>Settings</h2></div>
      <section class="sh-card"><h4><span>Names</span></h4>${fields}</section>
      <section class="sh-card"><h4><span>This phone belongs to</span></h4><div class="seg" role="group" aria-label="This phone belongs to"><span class="knob"></span>${['a', 'b'].map((p) => `<button type="button" data-me="${p}" class="${S.me === p ? 'on' : ''}" style="flex:1">${av(p)}${esc(S.names[p] || (p === 'a' ? 'Coast' : 'Desert'))}</button>`).join('')}</div></section>
      ${KIN.mode === 'real' ? `<section class="sh-card"><h4><span>Garmin sync</span></h4>${['a', 'b'].map((p) => { const st = KIN.status(p); return `<div class="setrow" style="padding:6px 0"><p>${esc(S.names[p] || (p === 'a' ? 'Coast band' : 'Desert band'))}<small>${!st || !st.connected ? 'Not connected yet' : `Synced ${ago(st.synced)}${st.sent ? ' · band sent data ' + ago(new Date(st.sent).toISOString()) : ''}${st.error ? ' · ' + esc(st.error) : ''}`}</small></p></div>`; }).join('')}<div style="margin-top:12px"><button type="button" class="btn" data-act="lock" style="width:100%">Lock this phone</button></div></section>` : ''}
      <section class="sh-card"><div class="setrow"><p>Night edition<small>Dark paper for evenings</small></p><button class="theme" id="themeBtn" type="button" aria-label="Switch between light and dark"><span class="k"></span></button></div></section>
      <div style="margin-top:18px"><button type="button" class="btn primary" data-act="save">Done</button></div>
      <p class="explain" style="text-align:center">Sample pages for now. <button type="button" data-act="about" style="font:inherit;color:var(--ink);text-decoration:underline;text-underline-offset:3px">About connecting your bands</button></p>`;
  }
  const unlockHTML = (err) => `<div class="welcome"><div class="avs">${av('a')}${av('b')}</div><h2>Kin</h2><p>Enter the passcode you both share to open your bands’ data.</p></div>
    <label class="field"><span class="eyebrow">Passcode</span><input id="pass" type="password" autocomplete="current-password" placeholder="Passcode"></label>
    ${err ? `<p class="explain" style="color:var(--bad)">${err}</p>` : ''}
    <div style="margin-top:24px"><button type="button" class="btn primary" data-act="unlock">Unlock</button></div>`;
  async function tryUnlock() {
    const input = $('#pass', body); if (!input) return;
    try { await KIN.unlock(input.value); closeSheet(true); begin(); }
    catch (e) { body.innerHTML = unlockHTML('That passcode didn’t open it. Check it and try again.'); $('#pass', body).focus(); }
  }
  const aboutHTML = () => KIN.mode === 'real' ? `<div class="sh-head"><div class="eyebrow">Your data</div><h2>Synced</h2></div>
    <p class="explain" style="color:var(--ink)">These pages show your real band data. GitHub pulls it from both Garmin accounts every 30 minutes, locks it with your shared passcode, and this phone unlocks it.</p>
    <p class="explain">If one band stops updating, its Garmin sign-in has probably expired. Run setup_login.py for that band again.</p>` : `<div class="sh-head"><div class="eyebrow">Your data</div><h2>Connecting</h2></div>
    <p class="explain" style="color:var(--ink)">Everything here is realistic sample data, so you can try the whole app now.</p>
    <p class="explain">The sync is ready: once it’s set up (see SETUP.md), GitHub pulls both bands from Garmin every 30 minutes, locks the data with a passcode you both share, and these pages switch to your real numbers.</p>`;

  /* ================= rendering + motion ================= */
  const view = $('#view');
  const stage = $('#stage');

  // a missing reading must never reach the screen as 'null' or 'NaN'
  const clean = (html) => html.replace(/\bnull\b|\bNaN\b|undefined/g, '–');

  function hydrate(el) {
    if (!el) return;
    el.classList.remove('in');
    void el.offsetWidth;
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')));
  }

  function placeKnob(seg, anim = true) {
    const on = seg.querySelector(':scope > button.on'), k = seg.querySelector(':scope > .knob');
    if (!on || !k) { if (k) k.style.width = '0px'; return; }
    if (!anim) k.classList.add('no-anim');
    else if (!calm.matches) { k.classList.remove('travel'); void k.offsetWidth; k.classList.add('travel'); }
    k.style.width = on.offsetWidth + 'px';
    k.style.transform = `translateX(${on.offsetLeft}px)`;
    if (!anim) { void k.offsetWidth; k.classList.remove('no-anim'); }
  }
  const placeKnobs = (root = document, anim = false) => $$('.seg, .days', root).forEach((s) => placeKnob(s, anim));

  function renderView({ rise = true, quiet = false } = {}) {
    const V = VIEWS[S.tab];
    if (quiet) view.classList.add('no-motion');
    const text = V.text(), controls = V.controls();
    view.classList.toggle('no-cover', !V.cover);
    view.innerHTML = clean(`${V.cover ? `<div id="vcover">${V.cover()}</div>` : ''}${text || controls ? `<header class="vhead${rise ? '' : ' still'}"><div class="vtext">${text}</div>${controls}</header>` : '<div style="height:16px"></div>'}<div class="vbody${rise ? ' rise' : ''}" id="vbody">${V.body()}</div>`);
    placeKnobs(view, false);
    const cv = $('.cover', view);
    if (quiet) {
      // a silent refresh: everything lands in its final state, nothing re-animates
      if (cv) cv.classList.add('in');
      $('#vbody').classList.add('in');
      requestAnimationFrame(() => requestAnimationFrame(() => view.classList.remove('no-motion')));
    } else {
      if (cv) { cv.classList.remove('in'); const imgs = $$('img', cv); Promise.all(imgs.map((im) => (im.decode ? im.decode().catch(() => {}) : null))).then(() => hydrate(cv)); }
      hydrate($('#vbody'));
    }
    S.rendered = Date.now();
    S.dayKey = KIN.key(new Date());
    parallax();
  }
  function renderBody() {
    const V = VIEWS[S.tab];
    const vt = $('.vtext', view); if (vt) vt.innerHTML = V.text();
    if (V.cover) {
      const tmp = document.createElement('div'); tmp.innerHTML = V.cover();
      const cv = $('.cover', view), r1 = $('.cv-type .roll', cv), r2 = $('.cv-type .roll', tmp);
      if (r1 && r2) setRoll(r1, r2.dataset.v);
      $('.m-date', cv).innerHTML = $('.m-date', tmp).innerHTML;
      $('.cv-cap', view).innerHTML = $('.cv-cap', tmp).innerHTML;
    }
    const b = $('#vbody');
    b.className = 'vbody rise';
    b.innerHTML = clean(V.body());
    hydrate(b);
  }
  function swap(fn, dir) {
    if (document.startViewTransition && !calm.matches) {
      document.documentElement.dataset.dir = dir;
      document.startViewTransition(() => fn(false));
    } else fn(true);
  }

  // parallax: the photo drifts slower than the page, the number a little faster than the photo.
  // Only the cover gets the value (setting it higher up made every label restyle on every frame),
  // and nothing is written once the cover has scrolled away.
  let ticking = false, lastSy = -1;
  function parallax() {
    const cv = $('.cover', view);
    const y = calm.matches || !cv ? 0 : Math.min(scroller.scrollTop, cv.offsetHeight);
    if (cv && y !== lastSy) { cv.style.setProperty('--sy', String(y)); lastSy = y; }
    if (!cv) lastSy = -1;
    stage.classList.toggle('scrolled', scroller.scrollTop > (VIEWS[S.tab].cover ? 380 : 8));
    ticking = false;
  }

  /* who's stats */
  const who = $('#who');
  function buildWho() {
    who.innerHTML = '<span class="knob"></span>' + [S.me, other(S.me)].map((p) => `<button type="button" data-p="${p}" class="${p === S.person ? 'on' : ''}" aria-pressed="${p === S.person}">${av(p)}${esc(nameOf(p))}</button>`).join('');
    placeKnob(who, false);
  }
  function setPerson(p) {
    if (p === S.person && S.tab !== 'together') return;
    S.person = p;
    document.documentElement.dataset.person = p;
    $$('button', who).forEach((b) => { const on = b.dataset.p === p; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    placeKnob(who, true);
    if (S.tab === 'together') { setTab('today'); return; }
    swap((rise) => renderView({ rise }), isMe(p) ? 'back' : 'fwd');
  }

  /* tabs */
  const tabs = $('#tabs');
  const scroller = $('#scroller');
  function markTab() { $$('button', tabs).forEach((b) => { const on = b.dataset.tab === S.tab; b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'page' : 'false'); }); }
  function setTab(t) {
    if (t === S.tab) { scroller.scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); return; }
    S.tab = t; store.set('tab', t);
    markTab(); placeKnob(tabs, true);
    scroller.scrollTop = 0;
    renderView({ rise: true });
  }

  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    store.set('theme', t);
    $('meta[name="theme-color"]').setAttribute('content', t === 'dark' ? '#15191b' : '#eee6d8');
  }

  /* sheet */
  const layer = $('#layer'), sheet = $('#sheet'), body = $('#sheetBody'), scrim = $('#scrim');
  let sheetKind = null;
  function openSheet(html, kind, color) {
    sheetKind = kind;
    $('#sheetClose').hidden = kind === 'unlock';
    body.innerHTML = clean(html);
    body.style.setProperty('--c', color ? `var(--${color})` : 'var(--acc)');
    body.scrollTop = 0;
    layer.hidden = false;
    void layer.offsetWidth;
    document.body.classList.add('sheet-open');
    placeKnobs(body, false);
    hydrate(body);
  }
  function closeSheet(force) {
    if (!document.body.classList.contains('sheet-open')) return;
    if (sheetKind === 'unlock' && force !== true) return;
    sheet.classList.remove('dragging');
    sheet.style.transform = ''; scrim.style.opacity = '';
    document.body.classList.remove('sheet-open');
    if (sheetKind === 'welcome') store.set('welcomed', true);
    sheetKind = null;
    setTimeout(() => { if (!document.body.classList.contains('sheet-open')) layer.hidden = true; }, 560);
  }
  function openMetric(m) {
    if (m === 'sleep') { setTab('sleep'); return; }
    if (m === 'activity' && !KIN.day(S.person, dateOf(S.off)).workout) return;
    openSheet(detail(m), 'metric', M[m].c);
  }
  function saveSettings() {
    const a = $('#nA', body), b = $('#nB', body);
    if (a && b) { S.names = { a: a.value.trim(), b: b.value.trim() }; store.set('names', S.names); }
    store.set('welcomed', true);
    buildWho();
    closeSheet();
    renderView({ rise: false });
  }

  // drag the sheet down to dismiss
  let drag = null;
  sheet.addEventListener('touchstart', (e) => {
    if (e.target.closest('input')) { drag = null; return; }
    drag = body.scrollTop <= 0 || e.target.closest('.grab') ? { y: e.touches[0].clientY, t: Date.now(), dy: 0, on: false } : null;
  }, { passive: true });
  sheet.addEventListener('touchmove', (e) => {
    if (!drag) return;
    const dy = e.touches[0].clientY - drag.y;
    if (!drag.on && dy <= 0) { drag = null; return; }
    if (!drag.on && dy > 6) { drag.on = true; sheet.classList.add('dragging'); }
    if (!drag.on) return;
    e.preventDefault();
    drag.dy = dy;
    sheet.style.transform = `translateY(${dy}px)`;
    scrim.style.opacity = String(Math.max(0, 1 - dy / 480));
  }, { passive: false });
  sheet.addEventListener('touchend', () => {
    if (!drag || !drag.on) { drag = null; return; }
    const v = drag.dy / Math.max(1, Date.now() - drag.t);
    if (drag.dy > 120 || v > 0.6) closeSheet();
    else { sheet.classList.remove('dragging'); sheet.style.transform = ''; scrim.style.opacity = ''; }
    drag = null;
  });

  /* ---------- events ---------- */
  document.addEventListener('click', (e) => {
    const t = e.target;
    const tab = t.closest('[data-tab]'); if (tab) { setTab(tab.dataset.tab); return; }
    const pb = t.closest('#who [data-p]'); if (pb) { setPerson(pb.dataset.p); return; }
    const day = t.closest('.days [data-off]');
    if (day) {
      const off = +day.dataset.off; if (off === S.off) return;
      S.off = off;
      const strip = day.parentElement;
      $$('button', strip).forEach((b) => { const on = +b.dataset.off === off; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      placeKnob(strip, true);
      renderBody();
      return;
    }
    const rg = t.closest('[data-range]');
    if (rg) {
      const n = +rg.dataset.range; if (n === S.range) return;
      S.range = n;
      $$('button', rg.parentElement).forEach((b) => b.classList.toggle('on', +b.dataset.range === n));
      placeKnob(rg.parentElement, true);
      renderBody();
      return;
    }
    const open = t.closest('[data-open]');
    if (open) { S.off = 0; if (open.dataset.open === S.person) setTab('today'); else setPerson(open.dataset.open); return; }
    const mb = t.closest('[data-me]');
    if (mb) {
      S.me = mb.dataset.me; store.set('me', S.me);
      $$('button', mb.parentElement).forEach((b) => b.classList.toggle('on', b.dataset.me === S.me));
      placeKnob(mb.parentElement, true);
      S.person = S.me; document.documentElement.dataset.person = S.me;
      buildWho();
      return;
    }
    const act = t.closest('[data-act]');
    if (act) {
      if (act.dataset.act === 'save') saveSettings();
      if (act.dataset.act === 'unlock') tryUnlock();
      if (act.dataset.act === 'lock') { KIN.lock(); location.reload(); }
      if (act.dataset.act === 'about') { if (sheetKind) { body.innerHTML = aboutHTML(); sheetKind = 'about'; hydrate(body); } else openSheet(aboutHTML(), 'about'); }
      return;
    }
    if (t.closest('#themeBtn')) { setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); return; }
    if (t.closest('#settingsBtn')) { openSheet(settingsHTML(false), 'settings'); return; }
    if (t.closest('#sheetClose') || t === scrim) { closeSheet(); return; }
    const c = t.closest('[data-metric]'); if (c) openMetric(c.dataset.metric);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSheet();
    if (e.key === 'Enter' && e.target.id === 'pass') tryUnlock();
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"][data-metric]')) { e.preventDefault(); openMetric(e.target.dataset.metric); }
  });
  scroller.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(parallax); } }, { passive: true });
  addEventListener('resize', () => placeKnobs(document, false));
  // coming back to the app: look for a newer sync, and only redraw (quietly) if something changed
  let checking = false, lastCheck = Date.now();
  async function refreshQuietly() {
    if (checking || Date.now() - lastCheck < 60 * 1000 || document.body.classList.contains('sheet-open')) return;
    checking = true; lastCheck = Date.now();
    try {
      const before = KIN.synced;
      await KIN.load();
      if (KIN.mode === 'locked') { openSheet(unlockHTML(), 'unlock'); return; }
      if (KIN.synced !== before || KIN.key(new Date()) !== S.dayKey) renderView({ rise: false, quiet: true });
      else { const f = $('.foot p', view); if (f) f.innerHTML = syncNote(); }
    } catch (e) { /* offline: keep what's on screen */ } finally { checking = false; }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshQuietly(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => { if (store.get('theme', null) == null) document.documentElement.dataset.theme = e.matches ? 'dark' : 'light'; });

  /* ---------- start: load the synced data, ask for the passcode if it's locked ---------- */
  document.documentElement.dataset.person = S.person;
  buildWho();
  markTab();
  placeKnob(tabs, false);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => placeKnobs(document, false));
  function begin() {
    renderView({ rise: true });
    if (!store.get('welcomed', false)) setTimeout(() => openSheet(settingsHTML(true), 'welcome'), 700);
  }
  KIN.load().then((mode) => { if (mode === 'locked') openSheet(unlockHTML(), 'unlock'); else begin(); });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
