/*
  Kin — data layer.
  Every screen reads only from KIN.day(person, date) and KIN.range(...).
  Right now this generates realistic sample days (deterministic: the same day always
  looks the same). To show real band data, replace `day()` with something that
  returns the same shape from your own source.
*/
(function () {
  'use strict';

  function seedFrom(s) { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Two people with different habits, so the comparison screen has something to say.
  const PROFILES = {
    a: { steps: 9400, goal: 9000, rhr: 56, hrv: 58, sleep: 7.5, bed: 23.25, stress: 28, fit: 0.55, bmr: 1390, stride: 0.00072 },
    b: { steps: 10400, goal: 10000, rhr: 60, hrv: 49, sleep: 7.1, bed: 23.75, stress: 34, fit: 0.65, bmr: 1360, stride: 0.0007 },
  };
  const KINDS = ['Walk', 'Run', 'Strength', 'Cycling', 'Yoga', 'Walk', 'Run'];
  const INTENSITY = { Walk: 0.45, Run: 0.85, Strength: 0.6, Cycling: 0.75, Yoga: 0.3 };

  const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const sod = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const cache = new Map();

  function day(pid, date, now = new Date()) {
    const d0 = sod(date);
    if (d0 > sod(now)) return null;
    const k = key(d0);
    const isToday = k === key(now);
    const nowMin = isToday ? now.getHours() * 60 + now.getMinutes() : 1440;
    const ck = pid + k + (isToday ? ':' + Math.floor(nowMin / 15) : '');
    if (cache.has(ck)) return cache.get(ck);

    const P = PROFILES[pid];
    const r = rng(seedFrom(pid + k));
    const n = (s) => (r() + r() + r() - 1.5) * s * 0.8; // roughly normal
    const dow = d0.getDay();
    const weekend = dow === 0 || dow === 6;

    /* ---------- last night ---------- */
    const bed = Math.round((P.bed + n(0.6) + (weekend ? 0.35 : 0)) * 60) - 1440; // minutes from midnight, negative = evening before
    const inBed = Math.round(clamp(P.sleep * 60 + n(50) + (weekend ? 35 : 0), 320, 580));
    const wake = bed + inBed;
    const segs = [];
    const cycles = Math.max(3, Math.round(inBed / 92));
    const cyc = inBed / cycles;
    let t = bed;
    for (let c = 0; c < cycles; c++) {
      const f = c / (cycles - 1 || 1);
      const deep = cyc * clamp(0.3 - 0.24 * f + n(0.05), 0.02, 0.4);
      const rem = cyc * clamp(0.12 + 0.22 * f + n(0.05), 0.05, 0.4);
      const awk = r() < 0.3 + 0.2 * f ? 2 + r() * 7 : 0;
      const light = Math.max(0, cyc - deep - rem - awk);
      for (const [s, len] of [[2, light * 0.45], [3, deep], [2, light * 0.55], [1, rem], [0, awk]]) {
        if (len < 1.5) continue;
        const e = Math.min(wake, t + len);
        const last = segs[segs.length - 1];
        if (last && last.s === s) last.e = e; else segs.push({ s, b: t, e });
        t = e;
      }
    }
    segs[segs.length - 1].e = wake;
    const st = [0, 0, 0, 0]; // awake, rem, light, deep
    segs.forEach((g) => { st[g.s] += g.e - g.b; });
    const asleep = inBed - st[0];
    const score = Math.round(clamp(52 + (asleep - 360) / 5 + (st[3] / asleep - 0.14) * 140 + (st[1] / asleep - 0.2) * 90 - st[0] / 2.5 + n(4), 38, 97));

    /* ---------- the day ---------- */
    const bedTonight = Math.round((P.bed + n(0.5) + (dow === 5 || dow === 6 ? 0.4 : 0)) * 60);
    const hasWork = r() < P.fit;
    const kind = KINDS[Math.floor(r() * KINDS.length)];
    let wStart = hasWork ? Math.round((weekend ? 9.5 + r() * 2 : (r() < 0.5 ? 6.75 + r() * 0.5 : 17.5 + r() * 1.5)) * 60) : null;
    if (hasWork && wStart < wake + 30) wStart = wake + 45;
    const wDur = hasWork ? Math.round(28 + r() * 45) : 0;
    const wInt = INTENSITY[kind];
    const asleepAt = (m) => m < wake || m >= bedTonight;
    const working = (m) => hasWork && m >= wStart && m < wStart + wDur;

    const rhr = Math.round(P.rhr + n(2.2) + (score < 60 ? 2 : 0));
    const hr = [], stress = [], energy = [];
    const startLvl = Math.round(clamp(18 + r() * 22 - (score < 60 ? 5 : 0), 5, 45));
    const wakeLvl = Math.round(clamp(startLvl + (asleep / 480) * 64 * (score / 80), startLvl + 10, 100));
    let lvl = startLvl, charged = 0, drained = 0;

    for (let i = 0; i < 96; i++) {
      const m = i * 15 + 7;
      const hour = m / 60;
      // heart rate
      let h;
      if (asleepAt(m)) h = rhr + 1 + 3 * Math.sin(m / 97) + Math.abs(n(1.6));
      else if (working(m)) h = rhr + 52 + wInt * 62 + n(8);
      else h = rhr + 16 + 8 * Math.sin((hour - 6) / 3) + n(6) + (hour > 12 && hour < 14 ? 5 : 0);
      // stress: -1 = asleep (rest), -2 = during activity (not measured)
      let s;
      if (asleepAt(m)) s = -1;
      else if (working(m)) s = -2;
      else s = Math.round(clamp(P.stress + (!weekend && hour >= 9 && hour < 17 ? 12 : 0) + 10 * Math.sin(m / 53) + n(14), 3, 96));
      // energy reserve
      const prev = lvl;
      if (m < wake) lvl = startLvl + (wakeLvl - startLvl) * (m / Math.max(1, wake));
      else if (m >= bedTonight) lvl += 1.1;
      else lvl -= 0.55 + (s > 0 ? s / 90 : 0) + (s === -2 ? 2.4 * wInt : 0) - (s >= 0 && s < 20 ? 0.45 : 0);
      lvl = clamp(lvl, 5, 100);

      if (m > nowMin) { hr.push(null); stress.push(null); energy.push(null); continue; }
      if (i > 0) { const dlt = lvl - prev; if (dlt > 0) charged += dlt; else drained -= dlt; }
      hr.push(Math.round(h)); stress.push(s); energy.push(Math.round(lvl));
    }

    // steps by hour
    const wts = [];
    const workHour = hasWork ? Math.floor((wStart + wDur / 2) / 60) : -1;
    for (let hh = 0; hh < 24; hh++) {
      let w = 0;
      if (!asleepAt(hh * 60 + 30)) {
        w = 0.6 + r() * 0.8;
        if (hh === 8 || hh === 12 || hh === 13 || hh === 18) w += 1.2;
        if (weekend && hh >= 10 && hh <= 16) w += 0.8;
      }
      if (hh === workHour && (kind === 'Run' || kind === 'Walk')) w += kind === 'Run' ? 6 : 4;
      wts.push(w);
    }
    const fullSteps = Math.round(P.steps * (0.62 + r() * 0.7) * (weekend ? 1.08 : 1));
    const sumW = wts.reduce((a, b) => a + b, 0) || 1;
    const hourly = wts.map((w, hh) => {
      const v = Math.round((fullSteps * w) / sumW);
      if (hh * 60 >= nowMin) return null;
      if ((hh + 1) * 60 > nowMin) return Math.round((v * (nowMin - hh * 60)) / 60);
      return v;
    });
    const steps = hourly.reduce((a, b) => a + (b || 0), 0);

    const workoutDone = hasWork && wStart + wDur <= nowMin;
    const vig = workoutDone && wInt >= 0.7 ? Math.round(wDur * 0.7) : 0;
    const mod = (workoutDone ? (wInt >= 0.7 ? Math.round(wDur * 0.3) : wDur) : 0) + Math.round(r() * 18 * Math.min(1, nowMin / 1200));

    const valid = (arr) => arr.filter((v) => v != null);
    const hrV = valid(hr), enV = valid(energy), stV = valid(stress).filter((v) => v >= 0);
    const bucket = { rest: 0, low: 0, med: 0, high: 0 };
    valid(stress).forEach((v) => { if (v < 0 || v <= 25) bucket.rest += 15; else if (v <= 50) bucket.low += 15; else if (v <= 75) bucket.med += 15; else bucket.high += 15; });
    const sleepHr = hr.slice(0, Math.max(1, Math.floor(wake / 15))).filter((v) => v != null);
    const hrvNight = Math.round(P.hrv + n(7) + (score - 75) / 6);
    const hrvLow = P.hrv - 8, hrvHigh = P.hrv + 9;
    const stressAvg = stV.length ? Math.round(stV.reduce((a, b) => a + b, 0) / stV.length) : 0;
    const activeCal = Math.round(steps * 0.042 + (workoutDone ? wDur * wInt * 9 : 0));
    const restCal = Math.round((P.bmr * nowMin) / 1440);

    let wHr = null;
    if (workoutDone) { const a = Math.floor(wStart / 15), b = Math.ceil((wStart + wDur) / 15); const sl = hr.slice(a, b).filter((v) => v != null); wHr = { avg: Math.round(sl.reduce((x, y) => x + y, 0) / sl.length), max: Math.max(...sl), series: hr.slice(Math.max(0, a - 2), Math.min(96, b + 2)) }; }

    const D = {
      pid, date: d0, key: k, isToday, nowMin,
      steps: { total: steps, goal: P.goal, hourly, km: +(steps * P.stride).toFixed(1) },
      hr: { series: hr, resting: rhr, min: Math.min(...hrV), max: Math.max(...hrV), now: hrV[hrV.length - 1] },
      stress: { series: stress, avg: stressAvg, buckets: bucket },
      energy: { series: energy, now: enV[enV.length - 1], high: Math.max(...enV), low: Math.min(...enV), charged: Math.round(charged), drained: Math.round(drained), wake: wakeLvl },
      sleep: { score, bed, wake, inBed, asleep, segs, stages: { awake: Math.round(st[0]), rem: Math.round(st[1]), light: Math.round(st[2]), deep: Math.round(st[3]) }, avgHr: Math.round(sleepHr.reduce((a, b) => a + b, 0) / sleepHr.length) },
      hrv: { night: hrvNight, low: hrvLow, high: hrvHigh },
      spo2: { avg: Math.round(clamp(95.6 + n(1.3), 92, 99)), low: 0 },
      resp: { avg: +(14 + n(1.2)).toFixed(1) },
      skin: { dev: +n(0.35).toFixed(1) },
      cal: { active: activeCal, rest: restCal, total: activeCal + restCal },
      im: { today: mod + vig * 2, moderate: mod, vigorous: vig, goal: 150, week: 0 },
      workout: workoutDone ? { kind, start: wStart, dur: wDur, cal: Math.round(wDur * wInt * 9), hr: wHr } : null,
    };
    D.spo2.low = D.spo2.avg - 3 - Math.floor(r() * 4);
    const hv = D.hrv.night;
    D.hrv.status = hv < hrvLow - 5 ? 'Low' : (hv < hrvLow || hv > hrvHigh) ? 'Unbalanced' : 'Balanced';
    cache.set(ck, D);

    // weekly intensity minutes (Monday-start week up to this day)
    const back = (dow + 6) % 7;
    let wk = 0;
    for (let i = back; i >= 1; i--) wk += day(pid, addDays(d0, -i), now).im.today;
    D.im.week = wk + D.im.today;
    return D;
  }

  function range(pid, end, count, now = new Date()) {
    const out = [];
    for (let i = count - 1; i >= 0; i--) out.push(day(pid, addDays(sod(end), -i), now));
    return out;
  }

  /* ---------- real data: data/kin.enc.json, written by sync/kin_sync.py ---------- */
  const REAL = { on: false, box: null, people: null, synced: null };
  const nulls = (n) => Array.from({ length: n }, () => null);
  const emptyDay = () => ({
    steps: { total: null, goal: null, hourly: nulls(24), km: null },
    hr: { series: nulls(96), resting: null, min: null, max: null, now: null },
    stress: { series: nulls(96), avg: null, buckets: { rest: 0, low: 0, med: 0, high: 0 } },
    energy: { series: nulls(96), now: null, high: null, low: null, charged: null, drained: null, wake: null },
    sleep: { score: null, bed: null, wake: null, inBed: null, asleep: null, segs: [], stages: { awake: null, rem: null, light: null, deep: null }, avgHr: null },
    hrv: { night: null, low: null, high: null, status: null },
    spo2: { avg: null, low: null }, resp: { avg: null }, skin: { dev: null },
    cal: { active: null, rest: null, total: null },
    im: { today: null, moderate: null, vigorous: null, goal: 150, week: null },
    workout: null,
  });
  function realDay(pid, date, now = new Date()) {
    const d0 = sod(date);
    if (d0 > sod(now)) return null;
    const k = key(d0), stored = REAL.people && REAL.people[pid] && REAL.people[pid].days[k];
    const D = stored ? JSON.parse(JSON.stringify(stored)) : emptyDay();
    D.pid = pid; D.date = d0; D.key = k; D.isToday = k === key(now);
    D.nowMin = D.isToday ? now.getHours() * 60 + now.getMinutes() : 1440;
    D.empty = !stored;
    return D;
  }

  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function open(box, passcode) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passcode), 'PBKDF2', false, ['deriveKey']);
    const aes = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(box.salt), iterations: box.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(box.iv) }, aes, b64(box.ct));
    return JSON.parse(new TextDecoder().decode(plain));
  }
  function apply(payload) {
    REAL.on = true; REAL.people = payload.people || {}; REAL.synced = payload.synced;
    KIN.mode = 'real';
  }

  // resolves to 'sample' (no data published yet), 'real', or 'locked' (needs the passcode)
  async function load() {
    let res;
    try { res = await fetch('data/kin.enc.json', { cache: 'no-store' }); } catch (e) { return 'sample'; }
    if (!res.ok) return 'sample';
    try { REAL.box = await res.json(); } catch (e) { return 'sample'; }
    let pass = null;
    try { pass = localStorage.getItem('kin-passcode'); } catch (e) { /* private mode */ }
    if (pass) { try { apply(await open(REAL.box, pass)); return 'real'; } catch (e) { /* passcode changed */ } }
    KIN.mode = 'locked';
    return 'locked';
  }
  async function unlock(passcode) {
    const payload = await open(REAL.box, passcode); // throws on a wrong passcode
    apply(payload);
    try { localStorage.setItem('kin-passcode', passcode); } catch (e) { /* private mode */ }
  }
  function lock() { try { localStorage.removeItem('kin-passcode'); } catch (e) { /* ignore */ } }
  const status = (pid) => {
    const p = REAL.people && REAL.people[pid];
    return p ? { synced: p.synced, sent: p.sent, error: p.error, connected: p.connected !== false } : null;
  };

  window.KIN = {
    day: (pid, date, now) => (REAL.on ? realDay(pid, date, now) : day(pid, date, now)),
    range: (pid, end, count, now = new Date()) => { const out = []; for (let i = count - 1; i >= 0; i--) out.push(KIN.day(pid, addDays(sod(end), -i), now)); return out; },
    addDays, sod, key, profiles: PROFILES, mode: 'sample', load, unlock, lock, status,
    get synced() { return REAL.synced; },
  };
})();
