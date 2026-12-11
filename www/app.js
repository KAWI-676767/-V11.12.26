/* ตรวจเขต: บันทึกการตรวจความสะอาดประจำวัน ออฟไลน์ ข้อมูลเก็บในเครื่องเท่านั้น */
(function () {
  'use strict';

  const KEY = 'inspect.v1';
  const VERSION = '1.1';
  const DEFAULT_ITEMS = ['ลานกีฬาเปตอง', 'โต๊ะหินอ่อน', 'ม้านั่งใต้ต้นจามจุรี'];
  const REASONS = ['มีขยะ', 'ใบไม้/ฝุ่นเยอะ', 'เปียก/ลื่น', 'มีคราบสกปรก', 'ชำรุด/เสียหาย'];
  const LIM = { name: 60, note: 200, daynote: 300, title: 40 };
  const PAGE_DAYS = 45;
  const THEMES = [
    { k: 'ocean', n: 'ฟ้า-น้ำเงิน', a: '#4cc3ff', b: '#1f6bff', bg: '#d9ebff' },
    { k: 'indigo', n: 'น้ำเงิน-ม่วง', a: '#4a7dff', b: '#9b4dff', bg: '#ddd8ff' },
    { k: 'violet', n: 'ม่วง-เหลือง', a: '#8b3df5', b: '#ffd23f', bg: '#f0e1ff' },
    { k: 'xmas', n: 'แดง-เขียว', a: '#e03a50', b: '#1c9a5c', bg: '#ffe6e9' },
    { k: 'sunset', n: 'ชมพู-ส้ม', a: '#f0457a', b: '#ffa15c', bg: '#ffe1e8' },
    { k: 'mint', n: 'เขียวมิ้นต์-ฟ้า', a: '#2ed3b7', b: '#1a8fd6', bg: '#d2f4ff' },
    { k: 'night', n: 'กลางคืน', a: '#2b3a9e', b: '#0b1030', bg: '#0d1238', dark: true },
  ];
  const EPOCH = '1970-01-01';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const esc = s => String(s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  /* ---------- เสียง + สั่น (สังเคราะห์เอง ไม่ต้องมีไฟล์เสียง) ---------- */
  let actx = null, master = null;
  function audio() {
    try {
      if (!actx) {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return null;
        actx = new C();
        master = actx.createGain(); master.gain.value = 1; master.connect(actx.destination);
      }
      if (actx.state === 'suspended') actx.resume();
      return actx;
    } catch (e) { return null; }
  }
  function tone(f, t, dur, vol, type, to) {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + .012);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + .03);
  }
  const SND = {
    tap: t => tone(1300, t, .05, .06, 'sine', 800),
    clean: t => { tone(880, t, .16, .2); tone(1318.5, t + .08, .3, .17); tone(2637, t + .08, .12, .03); },
    dirty: t => { tone(466, t, .26, .24, 'triangle', 294); tone(932, t, .2, .05, 'sine', 588); },
    done: t => [659, 784, 988, 1318].forEach((f, k) => tone(f, t + k * .075, .26, .16)),
    off: t => { tone(523, t, .2, .14); tone(392, t + .1, .3, .13); },
  };
  // มอเตอร์สั่นแบบ ERM (A07) สั่นสั้นกว่า ~30 มิลลิวินาทีจะแทบไม่รู้สึก จึงตั้งให้นานขึ้น
  const BUZZ = { dirty: [45, 60, 45], clean: 35, done: [40, 60, 40, 60, 80], off: 40 };
  function play(name) {
    if (state.haptic && BUZZ[name] && navigator.vibrate) { try { navigator.vibrate(BUZZ[name]); } catch (e) { /* ไม่เป็นไร */ } }
    if (!state.sound) return;
    const c = audio();
    if (c) SND[name] ? SND[name](c.currentTime + .005) : SND.tap(c.currentTime + .005);
  }

  /* ---------- อัปเดตหน้าจอแบบแทนที่เฉพาะส่วนที่เปลี่ยน (ลื่น ไม่กระพริบ ไม่เด้งกลับขึ้นบน) ---------- */
  function morphKids(a, b) {
    const keyed = new Map(), plain = [];
    Array.from(a.childNodes).forEach(n => { const k = n.nodeType === 1 && n.dataset.key; if (k) keyed.set(k, n); else plain.push(n); });
    let pi = 0;
    const out = Array.from(b.childNodes).map(bn => {
      const k = bn.nodeType === 1 && bn.dataset.key;
      let an;
      if (k) { an = keyed.get(k); keyed.delete(k); } else an = plain[pi++];
      return an ? morph(an, bn) : bn;
    });
    out.forEach((n, i) => { if (a.childNodes[i] !== n) a.insertBefore(n, a.childNodes[i] || null); });
    while (a.childNodes.length > out.length) a.removeChild(a.lastChild);
  }
  function morph(a, b) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.replaceWith(b); return b; }
    if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return a; }
    Array.from(b.attributes).forEach(x => { if (a.getAttribute(x.name) !== x.value) a.setAttribute(x.name, x.value); });
    Array.from(a.attributes).forEach(x => { if (!b.hasAttribute(x.name)) a.removeAttribute(x.name); });
    if (a.nodeName === 'TEXTAREA') return a;                    // ไม่แตะข้อความที่กำลังพิมพ์
    if (a.nodeName === 'INPUT') { if ((a.type === 'date' || a.type === 'range') && a.value !== b.value) a.value = b.value; return a; }
    morphKids(a, b);
    return a;
  }
  function paint(html, anim) {
    const app = $('#app');
    if (anim || !app.firstElementChild) { app.innerHTML = html; return; }
    const t = document.createElement('template');
    t.innerHTML = html;
    morphKids(app, t.content);
  }

  /* ---------- วันที่ (เวลาท้องถิ่น เก็บเป็น YYYY-MM-DD) ---------- */
  const DAY = 86400000;
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => ymd(new Date());
  function parseYmd(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : '');
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
  }
  function shift(s, n) { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); }
  const diff = (a, b) => Math.round((parseYmd(a) - parseYmd(b)) / DAY);

  const fWeekday = new Intl.DateTimeFormat('th-TH', { weekday: 'long' });
  const fWeekdayS = new Intl.DateTimeFormat('th-TH', { weekday: 'short' });
  const fMonthL = new Intl.DateTimeFormat('th-TH', { month: 'long' });
  const fMonthS = new Intl.DateTimeFormat('th-TH', { month: 'short' });
  const fDayMonth = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short' });
  const be = d => d.getFullYear() + 543;
  const nf = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 0 });

  // สัปดาห์ที่ของเดือน: สัปดาห์ที่ 1 คือสัปดาห์ที่มีวันที่ 1 ของเดือน
  function weekOfMonth(d, ws) {
    const off = (new Date(d.getFullYear(), d.getMonth(), 1).getDay() - ws + 7) % 7;
    return Math.floor((d.getDate() - 1 + off) / 7) + 1;
  }
  // สัปดาห์ที่ของปี: สัปดาห์ที่ 1 คือสัปดาห์ที่มีวันที่ 1 ม.ค.
  function weekOfYear(d, ws) {
    const jan1 = new Date(d.getFullYear(), 0, 1);
    const off = (jan1.getDay() - ws + 7) % 7;
    const doy = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - jan1) / DAY);
    return Math.floor((doy + off) / 7) + 1;
  }
  const weekKey = (d, ws) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${weekOfMonth(d, ws)}`;

  /* ---------- ข้อมูล ---------- */
  const str = (v, max) => (typeof v === 'string' || typeof v === 'number') ? String(v).trim().slice(0, max) : '';
  function blank() {
    return {
      v: 1, title: '', theme: 'ocean', sound: true, haptic: true, fx: 'lite', term1: '05-16', term2: '11-01', weekStart: 1, remind: '07:45', remindAsked: false, startDate: today(),
      items: DEFAULT_ITEMS.map(name => ({ id: uid(), name, since: EPOCH, until: '', max: 10 })),
      days: {},
    };
  }

  function sanitize(raw) {
    const out = { v: 1, title: '', theme: 'ocean', sound: true, haptic: true, fx: 'lite', term1: '05-16', term2: '11-01', weekStart: 1, remind: '07:45', remindAsked: false, startDate: today(), items: [], days: {} };
    if (!raw || typeof raw !== 'object') return out;
    out.title = str(raw.title, LIM.title);
    out.theme = THEMES.some(t => t.k === raw.theme) ? raw.theme : 'ocean';
    out.sound = raw.sound !== false;
    out.haptic = raw.haptic !== false;
    out.fx = raw.fx === 'full' ? 'full' : 'lite';
    const md = (v, def) => /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v) ? v : def;
    out.term1 = md(raw.term1, '05-16'); out.term2 = md(raw.term2, '11-01');
    out.weekStart = raw.weekStart === 0 ? 0 : 1;
    out.remindAsked = raw.remindAsked === true;
    // ค่าเริ่มต้น: เตือนทุกวัน 07:45 (ถ้าเคยปิดเองแล้วให้คงปิดไว้)
    out.remind = /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.remind) ? raw.remind : (out.remindAsked ? '' : '07:45');
    out.startDate = parseYmd(raw.startDate) ? raw.startDate : today();
    const ids = new Set();
    (Array.isArray(raw.items) ? raw.items : []).slice(0, 50).forEach(i => {
      if (!i || typeof i !== 'object') return;
      const name = str(i.name, LIM.name);
      if (!name) return;
      let id = str(i.id, 40) || uid();
      if (ids.has(id)) id = uid();
      ids.add(id);
      out.items.push({
        id, name,
        since: parseYmd(i.since) ? i.since : EPOCH,
        until: parseYmd(i.until) ? i.until : '',
        max: Math.min(1000, Math.max(1, Math.round(Number(i.max)) || 10)),
      });
    });
    let n = 0;
    const src = raw.days && typeof raw.days === 'object' ? raw.days : {};
    Object.keys(src).sort().forEach(k => {
      if (!parseYmd(k) || n >= 5000) return;
      const day = src[k];
      if (!day || typeof day !== 'object') return;
      const r = {};
      const sr = day.r && typeof day.r === 'object' ? day.r : {};
      Object.keys(sr).forEach(id => {
        const x = sr[id];
        if (!ids.has(id) || !x || typeof x !== 'object' || (x.s !== 'c' && x.s !== 'd')) return;
        r[id] = { s: x.s, t: Number(x.t) || 0, n: x.s === 'd' ? str(x.n, LIM.note) : '' };
        if (typeof x.p === 'number' && x.p >= 0 && x.p <= 100) r[id].p = Math.round(x.p);
      });
      const note = str(day.note, LIM.daynote);
      const off = day.off === true && !Object.keys(r).length;
      if (Object.keys(r).length || note || off) { out.days[k] = off ? { r, note, off: true } : { r, note }; n++; }
    });
    return out;
  }

  function load() {
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { /* ใช้ในหน่วยความจำ */ }
    if (!raw) return blank();
    try { return sanitize(JSON.parse(raw)); }
    catch (e) {
      try { localStorage.setItem(KEY + '.bad', raw); } catch (e2) { /* ไม่เป็นไร */ }
      return blank();
    }
  }
  let saveWarned = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) {
      if (!saveWarned) { saveWarned = true; toast('บันทึกลงเครื่องไม่ได้ ข้อมูลอาจหายเมื่อปิดแอป'); }
    }
  }
  let state = load();
  save();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* ไม่เป็นไร */ }

  /* ---------- ตัวช่วยอ่านข้อมูล ---------- */
  const item = id => state.items.find(i => i.id === id);
  function itemsForDay(d) {
    const rec = state.days[d];
    return state.items.filter(i => (i.since <= d && (!i.until || d <= i.until)) || (rec && rec.r[i.id]));
  }
  function ensureDay(d) { return state.days[d] || (state.days[d] = { r: {}, note: '' }); }
  function tidyDay(d) {
    const x = state.days[d];
    if (x && !Object.keys(x.r).length && !x.note && !x.off) delete state.days[d];
  }

  // kind: none | missed | pending | partial | issue | clean
  function dayInfo(d) {
    const L = itemsForDay(d), rec = state.days[d];
    let c = 0, bad = 0;
    L.forEach(i => { const x = rec && rec.r[i.id]; if (x) { if (x.s === 'c') c++; else bad++; } });
    const u = L.length - c - bad;
    let kind;
    if (!L.length) kind = 'none';
    else if (c + bad === 0 && rec && rec.off) kind = 'off';
    else if (c + bad === 0) kind = d === today() ? 'pending' : 'missed';
    else if (u > 0) kind = 'partial';
    else kind = bad ? 'issue' : 'clean';
    return { L, c, bad, u, kind };
  }
  const complete = k => k === 'clean' || k === 'issue';

  function firstDate() {
    const ks = Object.keys(state.days).sort();
    return ks.length && ks[0] < state.startDate ? ks[0] : state.startDate;
  }

  function streak() {
    // วันหยุดไม่ตัดสถิติ และไม่นับเพิ่ม
    let d = today(), n = 0, guard = 0;
    const k0 = dayInfo(d).kind;
    if (k0 !== 'off' && !complete(k0)) d = shift(d, -1);
    while (guard++ < 3650) {
      const k = dayInfo(d).kind;
      if (k === 'off') { d = shift(d, -1); continue; }
      if (!complete(k)) break;
      n++; d = shift(d, -1);
    }
    return n;
  }

  /* ---------- ระบบคะแนน ----------
     เก็บเป็น "เปอร์เซ็นต์" ต่อเขตต่อวัน (p: 0-100) คะแนนที่ได้ = p% x คะแนนเต็มของเขตนั้น
     ถ้ายังไม่ได้กรอก ใช้ค่าเริ่มต้น: สะอาด = 100%, ไม่สะอาด = 0% */
  const maxOf = i => i.max || 10;
  const pctOf = x => !x ? 0 : typeof x.p === 'number' ? x.p : (x.s === 'c' ? 100 : 0);
  const fnum = n => (Math.round(n * 10) / 10).toLocaleString('th-TH', { maximumFractionDigits: 1 });
  function dayScore(d) {
    const t = today();
    if (d > t) return null;
    const info = dayInfo(d), rec = state.days[d];
    if (info.kind === 'none' || info.kind === 'off' || (d === t && info.kind === 'pending')) return null;
    let got = 0, max = 0;
    info.L.forEach(i => {
      const x = rec && rec.r[i.id];
      if (!x && d === t) return;                 // วันนี้นับเฉพาะจุดที่ตรวจแล้ว วันก่อนๆ จุดที่ลืม = 0 คะแนน
      max += maxOf(i);
      if (x) got += pctOf(x) / 100 * maxOf(i);
    });
    return max ? { got, max } : null;
  }
  function scoreRange(from, to) {
    let got = 0, max = 0, n = 0;
    const end = to < today() ? to : today();
    for (let d = from; d <= end; d = shift(d, 1)) { const s = dayScore(d); if (s) { got += s.got; max += s.max; n++; } }
    return { got, max, n, pct: max ? got / max * 100 : null };
  }
  function weekRange(d) {
    const ws = state.weekStart, k = weekKey(parseYmd(d), ws);
    let a = d;
    while (weekKey(parseYmd(shift(a, -1)), ws) === k) a = shift(a, -1);
    let b = d;
    while (weekKey(parseYmd(shift(b, 1)), ws) === k) b = shift(b, 1);
    return { from: a, to: b };
  }
  function monthRange(d) {
    const x = parseYmd(d);
    return { from: ymd(new Date(x.getFullYear(), x.getMonth(), 1)), to: ymd(new Date(x.getFullYear(), x.getMonth() + 1, 0)) };
  }
  function termRange(d) {
    const y = parseYmd(d).getFullYear(), c = [];
    [y - 1, y, y + 1].forEach(yy => [[1, state.term1], [2, state.term2]].forEach(([n, s]) => {
      const m = +s.slice(0, 2), dd = Math.min(+s.slice(3), new Date(yy, m, 0).getDate());
      c.push({ n, from: ymd(new Date(yy, m - 1, dd)) });
    }));
    c.sort((a, b) => a.from < b.from ? -1 : 1);
    let k = 0;
    c.forEach((x, i) => { if (x.from <= d) k = i; });
    return { n: c[k].n, from: c[k].from, to: shift(c[k + 1].from, -1) };
  }
  function rangeFor(kind, d) { return kind === 'week' ? weekRange(d) : kind === 'month' ? monthRange(d) : termRange(d); }
  function rangeLabel(kind, r) {
    const a = parseYmd(r.from), b = parseYmd(r.to);
    if (kind === 'week') return r.from === r.to ? `${a.getDate()} ${fMonthS.format(a)}` : a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${fMonthS.format(b)}` : `${a.getDate()} ${fMonthS.format(a)} – ${b.getDate()} ${fMonthS.format(b)}`;
    if (kind === 'month') return `${fMonthL.format(a)} ${be(a)}`;
    return `เทอม ${r.n} · ${a.getDate()} ${fMonthS.format(a)} ${be(a)} – ${b.getDate()} ${fMonthS.format(b)} ${be(b)}`;
  }
  function pastRanges(kind, count) {
    const out = [], first = firstDate();
    let r = rangeFor(kind, today());
    for (let k = 0; k < count && r.to >= first; k++) {
      out.push(r);
      r = rangeFor(kind, shift(r.from, -1));
    }
    return out;
  }

  function periodStats(from) {
    const t = today();
    let days = 0, full = 0, missed = 0, bad = 0, off = 0;
    const per = {};
    state.items.filter(i => !i.until || i.until >= t).forEach(i => { per[i.id] = { c: 0, d: 0 }; });
    for (let d = from; d <= t; d = shift(d, 1)) {
      const info = dayInfo(d);
      if (info.kind === 'none') continue;
      if (info.kind === 'off') { off++; continue; }
      if (d === t && info.kind === 'pending') continue;
      days++;
      if (complete(info.kind)) full++;
      if (info.kind === 'missed') missed++;
      const rec = state.days[d];
      info.L.forEach(i => {
        const x = rec && rec.r[i.id];
        if (!x) return;
        if (x.s === 'd') bad++;
        if (per[i.id]) per[i.id][x.s]++;
      });
    }
    return { days, full, missed, bad, off, per };
  }

  /* ---------- สถานะหน้าจอ ---------- */
  let tab = 'today';
  let sel = null;                 // วันที่กำลังดู (null = วันนี้)
  let hist = PAGE_DAYS;           // จำนวนวันที่แสดงในประวัติ
  let sview = 'week';             // คะแนน: week | month | term
  let speriod = 'month';          // สรุป: month | all
  let view = null;
  let sheetOpen = false, sheetPushed = false, ignorePop = 0;
  const curDate = () => sel || today();

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('plain', 'show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }
  function arm(btn, text) {
    if (btn.dataset.armed) return true;
    btn.dataset.armed = '1';
    btn.dataset.orig = btn.textContent;
    btn.textContent = text;
    setTimeout(() => {
      if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = btn.dataset.orig; }
    }, 3000);
    return false;
  }

  /* ---------- ไอคอน ---------- */
  const I = {
    gear: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/></svg>',
    prev: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    next: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
    cal: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
    moon: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    no: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };

  /* ---------- หน้าวันนี้ ---------- */
  function topBar() {
    return `<header class="top">
      <div class="top-l">${state.title ? '<span class="hello">ตรวจเขตประจำวัน</span>' : ''}<h1>${esc(state.title || 'ตรวจเขต')}</h1></div>
      <div class="top-r"><button class="round glass" data-action="settings" aria-label="ตั้งค่า">${I.gear}</button></div>
    </header>`;
  }

  function weekChips(dt) {
    const ws = state.weekStart;
    return `<span class="badge">สัปดาห์ที่ ${weekOfMonth(dt, ws)} ของเดือน</span><span class="badge soft">สัปดาห์ที่ ${weekOfYear(dt, ws)} ของปี</span>`;
  }

  function itemCard(i, n, rec, d) {
    const x = rec && rec.r[i.id];
    const s = x ? x.s : '';
    let when = '';
    if (x) when = x.t && ymd(new Date(x.t)) === d ? 'ตรวจ ' + new Date(x.t).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false }) + ' น.' : 'บันทึกย้อนหลัง';
    const why = s === 'd' ? `<div class="why">
        <div class="pick">${REASONS.map(r => `<button type="button" class="chip" data-action="reason" data-id="${esc(i.id)}" data-v="${esc(r)}">${esc(r)}</button>`).join('')}</div>
        <input class="input" data-note="${esc(i.id)}" maxlength="${LIM.note}" autocomplete="off" placeholder="สิ่งที่พบ (ไม่ใส่ก็ได้)" value="${esc(x.n || '')}">
      </div>` : '';
    const pv = pctOf(x), mx = maxOf(i);
    const score = x ? `<div class="score">
        <div class="score-h"><span class="lab">คะแนนเขตนี้</span><b class="pv" data-pv="${esc(i.id)}">${pv}%</b><span class="pts" data-pts="${esc(i.id)}">${fnum(pv / 100 * mx)} / ${fnum(mx)} คะแนน</span></div>
        <input type="range" class="range" min="0" max="100" step="5" value="${pv}" style="--v:${pv}%" data-score="${esc(i.id)}" aria-label="คะแนน ${esc(i.name)} เป็นเปอร์เซ็นต์">
        <div class="pick wrap-chips">${[100, 80, 60, 40, 20, 0].map(v => `<button type="button" class="chip ${pv === v ? 'on' : ''}" data-action="pct" data-id="${esc(i.id)}" data-v="${v}">${v}%</button>`).join('')}</div>
      </div>` : '';
    return `<section data-key="i-${esc(i.id)}" class="item glass ${s === 'c' ? 'ok' : s === 'd' ? 'bad' : ''}">
      <div class="item-h"><span class="n">${n}</span><h3>${esc(i.name)}</h3><span class="when">${when}</span></div>
      <div class="judge" role="radiogroup" aria-label="${esc(i.name)}">
        <button class="j clean ${s === 'c' ? 'on' : ''}" data-action="mark" data-id="${esc(i.id)}" data-v="c" role="radio" aria-checked="${s === 'c'}">${I.ok}สะอาด</button>
        <button class="j dirty ${s === 'd' ? 'on' : ''}" data-action="mark" data-id="${esc(i.id)}" data-v="d" role="radio" aria-checked="${s === 'd'}">${I.no}ไม่สะอาด</button>
      </div>
      ${why}
      ${score}
    </section>`;
  }

  function todayPage(anim) {
    const d = curDate(), isToday = d === today(), dt = parseYmd(d);
    const info = dayInfo(d), rec = state.days[d];
    const marked = info.c + info.bad;
    const pct = info.L.length ? marked / info.L.length : 0;
    const isOff = info.kind === 'off';
    const dscore = dayScore(d);
    const noteField = `<div data-key="note" class="field"><label for="day-note">${isOff ? 'เหตุผล/โน้ต (ไม่ใส่ก็ได้)' : 'โน้ตของวันนี้ (ไม่ใส่ก็ได้)'}</label>
        <textarea class="input" id="day-note" maxlength="${LIM.daynote}" placeholder="${isOff ? 'เช่น วันหยุดนักขัตฤกษ์ ฝนตกหนัก' : 'เช่น ฝนตกช่วงเช้า'}">${esc(rec ? rec.note : '')}</textarea></div>`;
    let body;
    if (!info.L.length) {
      body = `<div class="empty glass"><div class="mark">${I.cal.replace('width="18" height="18"', 'width="40" height="40"')}</div>
        <h2>ยังไม่มีรายการที่ต้องตรวจ</h2><p>เพิ่มจุดที่ต้องตรวจได้ที่ตั้งค่า เช่น ลานกีฬา โต๊ะ ม้านั่ง</p>
        <button class="btn primary" data-action="settings">ไปที่ตั้งค่า</button></div>`;
    } else if (isOff) {
      body = `<div data-key="offcard" class="off-card glass"><div class="mark">${I.moon.replace('width="22" height="22"', 'width="30" height="30"')}</div>
        <h2>${isToday ? 'วันนี้' : 'วันนั้น'}หยุด ไม่ได้ตรวจ</h2><p>ไม่นับเป็น "ลืมตรวจ" และไม่ตัดสถิติตรวจติดต่อกัน</p>
        <button class="btn soft" data-action="offtoggle">ยกเลิกวันหยุด</button></div>` + noteField;
    } else {
      body = info.L.map((i, k) => itemCard(i, k + 1, rec, d)).join('');
      if (complete(info.kind)) {
        body += info.bad
          ? `<div data-key="done" class="done-banner issue">ตรวจครบแล้ว พบจุดไม่สะอาด ${info.bad} จุด</div>`
          : '<div data-key="done" class="done-banner">ตรวจครบแล้ว สะอาดทุกจุด</div>';
      }
      body += noteField;
    }
    return `<div class="wrap${anim ? ' enter' : ''}">
      ${topBar()}
      <section class="today-card glass deep">
        <div class="lbl">${esc(fWeekday.format(dt))}${isToday ? ' · วันนี้' : ''}</div>
        <div class="num">${dt.getDate()} ${esc(fMonthS.format(dt))}<small>${be(dt)}</small></div>
        <div class="chips-row">${weekChips(dt)}${isOff ? '<span class="badge late">หยุด ไม่ได้ตรวจ</span>' : ''}</div>
        ${info.L.length && !isOff ? `<div class="prog"><span>ตรวจแล้ว ${marked}/${info.L.length} จุด</span>${info.bad ? `<span>ไม่สะอาด ${info.bad}</span>` : ''}</div>
        <div class="bar"><i style="width:${(pct * 100).toFixed(1)}%"></i></div>
        ${dscore ? `<div class="hero-score"><span>คะแนน${isToday ? 'วันนี้' : 'วันนั้น'}</span><b>${fnum(dscore.got)}<small> / ${fnum(dscore.max)}</small></b><em>${Math.round(dscore.got / dscore.max * 100)}%</em></div>` : ''}` : ''}
      </section>
      <div class="datebar">
        <button class="round glass" data-action="prevday" aria-label="วันก่อนหน้า">${I.prev}</button>
        <button class="datechip glass" data-action="calopen" aria-label="เลือกวันที่">${I.cal}<span>เลือกวันที่</span></button>
        <button class="round glass" data-action="nextday" aria-label="วันถัดไป" ${isToday ? 'disabled' : ''}>${I.next}</button>
      </div>
      ${isToday ? '' : `<p class="past-note">กำลังดูย้อนหลัง · กรอกวันที่ลืมได้เลย</p>
        <button class="btn soft back-today" data-action="gotoday">กลับมาวันนี้</button>`}
      ${info.L.length && !isOff && !marked ? `<button data-key="off" class="off-btn glass" data-action="offtoggle">${I.moon}${isToday ? 'วันนี้' : 'วันนั้น'}หยุด ไม่ได้ตรวจ</button>` : ''}
      ${body}
    </div>`;
  }

  /* ---------- หน้าประวัติ ---------- */
  function dayRow(d) {
    const dt = parseYmd(d), info = dayInfo(d);
    let sub;
    switch (info.kind) {
      case 'clean': sub = '<span class="dsub clean">สะอาดทุกจุด</span>'; break;
      case 'issue': sub = `<span class="dsub issue">ไม่สะอาด ${info.bad} จุด</span>`; break;
      case 'partial': sub = `<span class="dsub">ตรวจแล้ว ${info.c + info.bad}/${info.L.length} จุด</span>`; break;
      case 'off': sub = '<span class="dsub off">หยุด ไม่ได้ตรวจ</span>'; break;
      case 'missed': sub = '<span class="dsub missed">ลืมตรวจ</span>'; break;
      case 'pending': sub = '<span class="dsub">ยังไม่ได้ตรวจ</span>'; break;
      default: sub = '<span class="dsub">ไม่มีจุดตรวจ</span>';
    }
    const rec = state.days[d];
    const dots = info.kind === 'off' ? '' : info.L.map(i => { const x = rec && rec.r[i.id]; return `<i class="${x ? x.s : ''}"></i>`; }).join('');
    const sc = dayScore(d);
    if (sc && (info.kind === 'clean' || info.kind === 'issue' || info.kind === 'partial')) sub += `<span class="dpts">${fnum(sc.got)}/${fnum(sc.max)} คะแนน</span>`;
    return `<button class="day glass" data-action="goday" data-d="${d}">
      <span class="dnum ${info.kind}"><b>${dt.getDate()}</b><small>${esc(fWeekdayS.format(dt))}</small></span>
      <span class="dinfo"><span class="dname">${esc(fWeekday.format(dt))}ที่ ${esc(fDayMonth.format(dt))}</span>${sub}</span>
      <span class="dots" aria-hidden="true">${dots}</span>
    </button>`;
  }

  function historyPage(anim) {
    const t = today(), first = firstDate();
    const all = [];
    for (let d = t; d >= first && all.length < 5000; d = shift(d, -1)) all.push(d);
    const shown = all.slice(0, hist);
    const groups = [];
    shown.forEach(d => {
      const dt = parseYmd(d), k = weekKey(dt, state.weekStart);
      let g = groups[groups.length - 1];
      if (!g || g.k !== k) groups.push(g = { k, dt, days: [] });
      g.days.push(d);
    });
    const body = groups.map(g => {
      const rows = g.days.filter(d => { const k = dayInfo(d).kind; return k !== 'none' && k !== 'off'; });
      const full = rows.filter(d => complete(dayInfo(d).kind)).length;
      const wr = weekRange(g.days[0]), wsc = scoreRange(wr.from, wr.to).max ? scoreRange(wr.from, wr.to) : null;
      return `<div class="group-h"><span>สัปดาห์ที่ ${weekOfMonth(g.dt, state.weekStart)} · ${esc(fMonthL.format(g.dt))} ${be(g.dt)}${wsc ? `<small class="gsc">รวม ${fnum(wsc.got)}/${fnum(wsc.max)} คะแนน (${Math.round(wsc.got / wsc.max * 100)}%)</small>` : ''}</span>
        <span class="gr">ครบ ${full}/${rows.length} วัน<button class="copy" data-action="copyweek" data-d="${g.days[0]}">คัดลอก</button></span></div>
        <div class="list">${g.days.map(dayRow).join('')}</div>`;
    }).join('');
    return `<div class="wrap${anim ? ' enter' : ''}">
      <header class="top"><div class="top-l"><h1>ประวัติ</h1></div>
        <div class="top-r"><button class="round glass" data-action="settings" aria-label="ตั้งค่า">${I.gear}</button></div></header>
      <p class="note">แตะวันที่เพื่อดูหรือกรอกย้อนหลัง · กด "คัดลอก" เพื่อเอารายงานสัปดาห์ไปวางใน LINE</p>
      ${body}
      ${all.length > hist ? '<button class="btn soft more" data-action="more">ดูย้อนหลังเพิ่ม</button>' : ''}
    </div>`;
  }

  /* ---------- หน้าสรุป ---------- */
  function scoreSection() {
    const kinds = [['week', 'สัปดาห์'], ['month', 'เดือน'], ['term', 'เทอม']];
    const list = pastRanges(sview, sview === 'week' ? 8 : sview === 'month' ? 12 : 6);
    const cur = list[0] || rangeFor(sview, today()), cs = scoreRange(cur.from, cur.to);
    const pc = cs.pct === null ? null : Math.round(cs.pct);
    const rows = list.slice(1).map(r => ({ r, s: scoreRange(r.from, r.to) })).filter(x => x.s.max).map(({ r, s }) => {
      const pp = Math.round(s.pct);
      return `<div class="sc-row glass"><div class="sc-l"><b>${esc(rangeLabel(sview, r))}</b><span>${fnum(s.got)} / ${fnum(s.max)} คะแนน</span></div>
        <div class="sc-r"><b>${pp}%</b><div class="bar"><i style="width:${pp}%"></i></div></div></div>`;
    }).join('');
    const per = state.items.filter(i => !i.until || i.until >= today()).map(i => {
      let got = 0, max = 0;
      for (let d = cur.from; d <= (cur.to < today() ? cur.to : today()); d = shift(d, 1)) {
        const info = dayInfo(d), rec = state.days[d];
        if (info.kind === 'none' || info.kind === 'off' || d > today() || (d === today() && info.kind === 'pending') || !info.L.some(z => z.id === i.id)) continue;
        const x = rec && rec.r[i.id];
        if (!x && d === today()) continue;
        max += maxOf(i); if (x) got += pctOf(x) / 100 * maxOf(i);
      }
      return { i, got, max };
    }).filter(x => x.max).map(({ i, got, max }) => `<div class="sc-z"><span>${esc(i.name)}</span><b>${fnum(got)}/${fnum(max)}</b><em>${Math.round(got / max * 100)}%</em></div>`).join('');
    return `<h2 class="cap-title">คะแนนรวม</h2>
      <div class="seg three" style="--i:${kinds.findIndex(k => k[0] === sview)}" role="tablist"><i></i>
        ${kinds.map(([k, n]) => `<button class="${sview === k ? 'on' : ''}" data-action="sv" data-v="${k}" role="tab" aria-selected="${sview === k}">${n}</button>`).join('')}</div>
      <div class="sc-hero glass deep">
        <div class="lbl">${esc(rangeLabel(sview, cur))}${sview === 'week' ? ' · สัปดาห์นี้' : sview === 'month' ? ' · เดือนนี้' : ' · เทอมนี้'}</div>
        <div class="big">${cs.max ? fnum(cs.got) : '-'}<small> / ${fnum(cs.max)} คะแนน</small></div>
        <div class="bar"><i style="width:${pc === null ? 0 : pc}%"></i></div>
        <div class="sc-pct">${pc === null ? 'ยังไม่มีคะแนนในช่วงนี้' : pc + '%'}</div>
      </div>
      ${per ? `<div class="sc-zones glass">${per}</div>` : ''}
      ${rows ? `<h2 class="cap-title">ช่วงก่อนหน้า</h2>${rows}` : ''}
      <p class="note">วันที่ลืมตรวจนับเป็น 0 คะแนน วันหยุดไม่นับ</p>`;
  }

  function statsPage(anim) {
    const t = today(), dt = parseYmd(t);
    const from = speriod === 'month' ? ymd(new Date(dt.getFullYear(), dt.getMonth(), 1)) : firstDate();
    const st = periodStats(from);
    const sk = streak();
    const rows = state.items.filter(i => !i.until || i.until >= t).map(i => {
      const p = st.per[i.id] || { c: 0, d: 0 }, n = p.c + p.d;
      const pct = n ? Math.round(p.c / n * 100) : null;
      return `<div class="rate glass">
        <div class="rate-h"><h3>${esc(i.name)}</h3><b>${pct === null ? '-' : pct + '%'}</b></div>
        <div class="bar"><i style="width:${pct === null ? 0 : pct}%"></i></div>
        <span class="note">${n ? `สะอาด ${p.c} ครั้ง · ไม่สะอาด ${p.d} ครั้ง` : 'ยังไม่มีข้อมูล'}</span>
      </div>`;
    }).join('');
    const label = speriod === 'month' ? `เดือน${fMonthL.format(dt)}` : 'ทั้งหมด';
    return `<div class="wrap${anim ? ' enter' : ''}">
      <header class="top"><div class="top-l"><h1>สรุป</h1></div>
        <div class="top-r"><button class="round glass" data-action="settings" aria-label="ตั้งค่า">${I.gear}</button></div></header>
      ${scoreSection()}
      <div class="seg two" style="--i:${speriod === 'all' ? 1 : 0}" role="tablist">
        <i></i>
        <button class="${speriod === 'month' ? 'on' : ''}" data-action="sp" data-v="month" role="tab" aria-selected="${speriod === 'month'}">เดือนนี้</button>
        <button class="${speriod === 'all' ? 'on' : ''}" data-action="sp" data-v="all" role="tab" aria-selected="${speriod === 'all'}">ทั้งหมด</button>
      </div>
      <div class="stat-grid">
        <div class="stat good glass"><b>${sk}<small>วัน</small></b><span>ตรวจครบติดต่อกัน</span></div>
        <div class="stat glass"><b>${st.full}<small>/${st.days} วัน</small></b><span>ตรวจครบ (${esc(label)})</span></div>
        <div class="stat ${st.missed ? 'bad' : ''} glass"><b>${st.missed}<small>วัน</small></b><span>ลืมตรวจ</span></div>
        <div class="stat ${st.bad ? 'bad' : ''} glass"><b>${st.bad}<small>ครั้ง</small></b><span>พบไม่สะอาด</span></div>
        <div class="stat wide glass"><b>${st.off}<small>วัน</small></b><span>วันหยุด (ไม่นับ)</span></div>
      </div>
      <h2 class="cap-title">สะอาดกี่เปอร์เซ็นต์ (${esc(label)})</h2>
      ${rows || '<p class="note">ยังไม่มีจุดตรวจ</p>'}
      <button class="btn primary" data-action="copyweek" data-d="${t}">คัดลอกรายงานสัปดาห์นี้</button>
    </div>`;
  }

  /* ---------- วาดหน้าจอ ---------- */
  function applyTheme() {
    const t = THEMES.find(x => x.k === state.theme) || THEMES[0];
    document.documentElement.dataset.theme = t.k;
    document.documentElement.dataset.fx = state.fx === 'full' ? 'full' : 'lite';
    const tc = $('meta[name="theme-color"]'), cs = $('meta[name="color-scheme"]');
    if (tc) tc.setAttribute('content', t.bg);
    if (cs) cs.setAttribute('content', t.dark ? 'dark' : 'light');
  }
  function render(anim) {
    applyTheme();
    paint(tab === 'today' ? todayPage(anim) : tab === 'history' ? historyPage(anim) : statsPage(anim), anim);
    const dock = $('#dock');
    dock.dataset.tab = tab;
    $$('.tab', dock).forEach(b => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }
  function setTab(t) { tab = t; window.scrollTo(0, 0); render(true); }
  function goDay(d) {
    sel = d === today() ? null : d;
    tab = 'today';
    window.scrollTo(0, 0);
    render(true);
  }

  /* ---------- ติ๊กสะอาด/ไม่สะอาด ---------- */
  function mark(id, v) {
    const d = curDate();
    if (!item(id)) return;
    const before = dayInfo(d).kind;
    const day = ensureDay(d), cur = day.r[id];
    delete day.off;
    let snd;
    if (cur && cur.s === v) { delete day.r[id]; snd = 'tap'; }
    else { day.r[id] = { s: v, t: Date.now(), n: v === 'd' && cur ? cur.n : '' }; snd = v === 'c' ? 'clean' : 'dirty'; }
    tidyDay(d);
    save();
    if (dayInfo(d).kind === 'clean' && before !== 'clean') snd = 'done';
    play(snd);
    render(false);
    scheduleReminder();
  }

  /* ---------- รายงานข้อความ (คัดลอกไปวางใน LINE) ---------- */
  function weekText(anchor) {
    const ws = state.weekStart, dt = parseYmd(anchor), key = weekKey(dt, ws);
    const t = today(), first = firstDate();
    const days = [];
    for (let k = -6; k <= 6; k++) {
      const d = shift(anchor, k);
      if (d > t || d < first) continue;
      const x = parseYmd(d);
      if (weekKey(x, ws) === key) days.push(d);
    }
    days.sort();
    const lines = [];
    lines.push(`รายงานตรวจเขต${state.title ? ' ' + state.title : ''}`);
    lines.push(`สัปดาห์ที่ ${weekOfMonth(dt, ws)} ของเดือน${fMonthL.format(dt)} ${be(dt)} (สัปดาห์ที่ ${weekOfYear(dt, ws)} ของปี)`);
    days.forEach(d => {
      const x = parseYmd(d), info = dayInfo(d), rec = state.days[d];
      if (info.kind === 'none') return;
      lines.push('');
      lines.push(`${fWeekday.format(x)}ที่ ${x.getDate()} ${fMonthL.format(x)} ${be(x)}`);
      if (info.kind === 'missed') { lines.push('- ไม่ได้ตรวจ'); return; }
      if (info.kind === 'off') { lines.push('- หยุด ไม่ได้ตรวจ'); if (rec && rec.note) lines.push(`โน้ต: ${rec.note}`); return; }
      info.L.forEach(i => {
        const r = rec && rec.r[i.id];
        const s = r ? (r.s === 'c' ? 'สะอาด' : 'ไม่สะอาด' + (r.n ? ` (${r.n})` : '')) : 'ยังไม่ได้ตรวจ';
        lines.push(`- ${i.name}: ${s}${r ? ` · ${pctOf(r)}% (${fnum(pctOf(r) / 100 * maxOf(i))}/${fnum(maxOf(i))} คะแนน)` : ''}`);
      });
      if (rec && rec.note) lines.push(`โน้ต: ${rec.note}`);
    });
    const wr = weekRange(anchor), ws2 = scoreRange(wr.from, wr.to);
    if (ws2.max) { lines.push(''); lines.push(`รวมคะแนนสัปดาห์นี้: ${fnum(ws2.got)}/${fnum(ws2.max)} (${Math.round(ws2.pct)}%)`); }
    return lines.join('\n');
  }
  async function copyText(txt, okMsg) {
    try { await navigator.clipboard.writeText(txt); toast(okMsg); return true; }
    catch (e) {
      // สำรอง: เปิดให้เลือกคัดลอกเอง
      view = { type: 'text' };
      openSheet(`<div class="sheet-head"><h2>คัดลอกข้อความนี้</h2>${closeBtn}</div>
        <div class="stack"><textarea class="input mono" id="manual" readonly style="height:240px"></textarea>
        <p class="note">คัดลอกอัตโนมัติไม่ได้ กดค้างที่ข้อความ เลือกทั้งหมด แล้วคัดลอก</p></div>`);
      const ta = $('#manual'); ta.value = txt; ta.focus(); ta.select();
      return false;
    }
  }

  /* ---------- แผ่นล่าง ---------- */
  const closeBtn = '<button class="frost-btn" data-action="close" aria-label="ปิด">×</button>';
  function openSheet(html) {
    const sheet = $('#sheet');
    const first = !sheetOpen;
    $('#sheet-body').innerHTML = html;
    if (first) {
      sheetOpen = true;
      document.body.classList.add('sheet-open');
      sheet.hidden = false;
      try { history.pushState({ sheet: 1 }, ''); sheetPushed = true; } catch (e) { sheetPushed = false; }
      requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add('open')));
    }
    $('.panel').scrollTop = 0;
  }
  function hideSheet() {
    if (!sheetOpen) return;
    sheetOpen = false; sheetPushed = false; view = null;
    document.body.classList.remove('sheet-open');
    const sheet = $('#sheet');
    sheet.classList.remove('open');
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    setTimeout(() => { if (!sheetOpen) { sheet.hidden = true; $('#sheet-body').innerHTML = ''; } }, 450);
  }
  function closeSheet() {
    if (sheetPushed) { ignorePop++; hideSheet(); history.back(); } else hideSheet();
  }
  window.addEventListener('popstate', () => {
    if (ignorePop > 0) { ignorePop--; return; }
    if (sheetOpen) hideSheet();
  });
  function unwindAll() {
    const n = sheetPushed ? 1 : 0;
    sheetPushed = false;
    hideSheet();
    render(true);
    if (n) { try { history.go(-n); } catch (e) { /* ไม่เป็นไร */ } }
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheetOpen) closeSheet(); });

  /* ---------- แจ้งเตือนรายวัน (ใช้ได้เฉพาะในแอป APK) ---------- */
  function notifier() {
    try {
      const c = window.Capacitor;
      if (c && c.isNativePlatform && c.isNativePlatform() && c.registerPlugin) return c.registerPlugin('LocalNotifications');
    } catch (e) { /* ไม่เป็นไร */ }
    return null;
  }
  const REM_DAYS = 14;
  const REM_IDS = Array.from({ length: REM_DAYS }, (_, k) => ({ id: 100 + k })).concat([{ id: 1 }]);
  async function applyReminder(askPermission) {
    const ln = notifier();
    if (!ln) return false;
    try {
      await ln.cancel({ notifications: REM_IDS });
      if (!state.remind) return true;
      if (askPermission) {
        const p = await ln.requestPermissions();
        if (!p || p.display !== 'granted') { toast('ยังไม่ได้อนุญาตการแจ้งเตือน ไปเปิดที่ตั้งค่าของเครื่อง'); return false; }
      }
      const [h, m] = state.remind.split(':').map(Number);
      const now = new Date(), list = [];
      const body = state.items.filter(i => !i.until).map(i => i.name).join(' · ').slice(0, 120) || 'อย่าลืมบันทึกการตรวจวันนี้';
      for (let k = 0; k < REM_DAYS; k++) {
        const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k, h, m, 0);
        if (at <= now) continue;
        if (k === 0) { const kd = dayInfo(ymd(at)).kind; if (complete(kd) || kd === 'off') continue; }  // วันนี้ตรวจครบ/หยุดแล้ว ไม่ต้องเตือน
        list.push({ id: 100 + k, title: 'ถึงเวลาตรวจเขตแล้ว', body, schedule: { at, allowWhileIdle: true } });
      }
      if (list.length) await ln.schedule({ notifications: list });
      return true;
    } catch (e) {
      toast('ตั้งแจ้งเตือนไม่สำเร็จ: ' + String((e && e.message) || e).slice(0, 80));
      return false;
    }
  }
  // Android 12+ ต้องอนุญาต "ปลุกและการเตือน" ถึงจะเตือนตรงเวลา (Android 14+ ปิดไว้เป็นค่าเริ่มต้น)
  async function exactState() {
    const ln = notifier();
    if (!ln) return null;
    try { const r = await ln.checkExactNotificationSetting(); return r && r.exact_alarm; } catch (e) { return null; }
  }
  async function exactAlarm() {
    const ln = notifier();
    if (!ln) return;
    if ((await exactState()) === 'granted') { toast('เครื่องนี้เตือนตรงเวลาได้แล้ว'); return; }
    try { await ln.changeExactNotificationSetting(); toast('เปิดสวิตช์ของแอปนี้ แล้วกลับมาที่แอป'); }
    catch (e) { toast('ตั้งส่วนนี้ไม่ได้ ลองที่ ตั้งค่า → แอป → ตรวจเขต → การเตือนและการปลุก'); }
  }
  let remTimer;
  function scheduleReminder() {
    if (!state.remind || !notifier()) return;
    clearTimeout(remTimer);
    remTimer = setTimeout(() => applyReminder(false), 700);
  }
  async function testReminder() {
    const ln = notifier();
    if (!ln) return;
    try {
      const p = await ln.requestPermissions();
      if (!p || p.display !== 'granted') { toast('ยังไม่ได้อนุญาตการแจ้งเตือน ไปเปิดที่ตั้งค่าของเครื่อง'); return; }
      await ln.schedule({ notifications: [{ id: 99, title: 'ทดสอบแจ้งเตือน', body: 'เห็นข้อความนี้ แปลว่าแจ้งเตือนใช้งานได้', schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true } }] });
      toast('จะเด้งแจ้งเตือนใน 5 วินาที ออกไปหน้าหลักของเครื่องเพื่อดู');
    } catch (e) { toast('ทดสอบไม่สำเร็จ'); }
  }

  /* ---------- ปฏิทินเลือกวันที่ ---------- */
  let calMonth = null;   // วันที่ 1 ของเดือนที่กำลังดู (YYYY-MM-01)
  function showCal() {
    view = { type: 'cal' };
    const first = parseYmd(calMonth), y = first.getFullYear(), m = first.getMonth();
    const ws = state.weekStart, t = today(), cur = curDate(), start = firstDate();
    const off = (first.getDay() - ws + 7) % 7, dim = new Date(y, m + 1, 0).getDate();
    const heads = Array.from({ length: 7 }, (_, k) => `<span class="cal-w">${esc(fWeekdayS.format(new Date(2024, 0, 7 + ((ws + k) % 7))))}</span>`).join('');
    let cells = '<span></span>'.repeat(off);
    for (let n = 1; n <= dim; n++) {
      const d = ymd(new Date(y, m, n)), future = d > t;
      const kind = future || d < start ? 'none' : dayInfo(d).kind;
      const cls = ['cal-d', kind, d === cur ? 'sel' : '', d === t ? 'today' : ''].join(' ');
      cells += `<button class="${cls}" data-action="calpick" data-d="${d}" ${future ? 'disabled' : ''} aria-label="${n} ${esc(fMonthL.format(first))}">${n}</button>`;
    }
    const thisMonth = ymd(new Date(parseYmd(t).getFullYear(), parseYmd(t).getMonth(), 1));
    openSheet(`<div class="sheet-head"><h2>เลือกวันที่<span class="sub">แตะวันที่เพื่อดูหรือกรอกย้อนหลัง</span></h2>${closeBtn}</div>
      <div class="stack">
        <div class="cal-head">
          <button class="frost-btn" data-action="calprev" aria-label="เดือนก่อนหน้า">${I.prev}</button>
          <b>${esc(fMonthL.format(first))} ${be(first)}</b>
          <button class="frost-btn" data-action="calnext" aria-label="เดือนถัดไป" ${calMonth >= thisMonth ? 'disabled' : ''}>${I.next}</button>
        </div>
        <div class="cal-grid">${heads}${cells}</div>
        <div class="legend"><span><i style="background:var(--good)"></i>สะอาด</span><span><i style="background:var(--danger)"></i>ไม่สะอาด</span><span><i style="background:var(--warn)"></i>ตรวจไม่ครบ</span><span><i style="background:rgba(var(--sh),.3)"></i>ลืมตรวจ</span><span><i style="background:var(--p2)"></i>หยุด</span></div>
        <button class="btn soft" data-action="calpick" data-d="${t}">ไปวันนี้</button>
      </div>`);
  }
  function calShift(n) {
    const f = parseYmd(calMonth);
    calMonth = ymd(new Date(f.getFullYear(), f.getMonth() + n, 1));
    showCal();
  }

  /* ---------- ตั้งค่า ---------- */
  function itemRows() {
    const act = state.items.filter(i => !i.until);
    return act.map((i, k) => `<div class="irow">
      <input class="input i-name" data-id="${esc(i.id)}" maxlength="${LIM.name}" value="${esc(i.name)}" aria-label="ชื่อจุดตรวจ">
      <button class="frost-btn" data-action="imove" data-id="${esc(i.id)}" data-v="-1" aria-label="เลื่อนขึ้น" ${k === 0 ? 'disabled' : ''}>↑</button>
      <button class="frost-btn" data-action="imove" data-id="${esc(i.id)}" data-v="1" aria-label="เลื่อนลง" ${k === act.length - 1 ? 'disabled' : ''}>↓</button>
      <button class="frost-btn del" data-action="idel" data-id="${esc(i.id)}" aria-label="ลบ">×</button>
    </div>`).join('');
  }
  function maxRows() {
    return state.items.filter(i => !i.until).map(i => `<div class="mrow"><span>${esc(i.name)}</span>
      <input class="input i-max" type="number" inputmode="numeric" min="1" max="1000" data-id="${esc(i.id)}" value="${maxOf(i)}" aria-label="คะแนนเต็ม ${esc(i.name)}"><em>คะแนน</em></div>`).join('');
  }
  function refreshItems() { const box = $('#items'); if (box) box.innerHTML = itemRows(); const m = $('#maxes'); if (m) m.innerHTML = maxRows(); }

  function showSettings() {
    view = { type: 'settings' };
    const native = !!notifier();
    openSheet(`
      <div class="sheet-head"><h2>ตั้งค่า<span class="sub">ตรวจเขต เวอร์ชัน ${VERSION} · ข้อมูลอยู่ในเครื่องนี้เท่านั้น</span></h2>${closeBtn}</div>
      <div class="stack">
        <div class="field"><label for="p-title">ชื่อเขต/พื้นที่ (ไม่ใส่ก็ได้)</label>
          <input class="input" id="p-title" maxlength="${LIM.title}" autocomplete="off" placeholder="เช่น เขต 3 หมู่บ้านสุขใจ" value="${esc(state.title)}"></div>

        <div class="sect">ธีมสี</div>
        <div class="themes" id="themes">${THEMES.map(t => `<button type="button" class="theme-opt ${state.theme === t.k ? 'on' : ''}" data-action="theme" data-v="${t.k}" aria-pressed="${state.theme === t.k}"><i style="background:linear-gradient(135deg,${t.a},${t.b})"></i><span>${t.n}</span></button>`).join('')}</div>

        <div class="sect">คะแนนเต็มของแต่ละเขต</div>
        <div class="stack" style="margin-top:0;gap:8px" id="maxes">${maxRows()}</div>
        <p class="note">คะแนนที่ได้ = เปอร์เซ็นต์ที่ให้ × คะแนนเต็ม เช่น เขตเต็ม 10 ให้ 80% ได้ 8 คะแนน ถ้าไม่ปรับเปอร์เซ็นต์ สะอาดจะได้เต็ม ไม่สะอาดได้ 0</p>

        <div class="sect">ภาคเรียน (ใช้รวมคะแนนรายเทอม)</div>
        ${[['term1', 'เทอม 1 เริ่ม'], ['term2', 'เทอม 2 เริ่ม']].map(([k, label]) => `<div class="field"><span class="lab">${label}</span>
          <div class="termrow row2"><select class="input" data-term="${k}" aria-label="${label} เดือน">${Array.from({ length: 12 }, (_, m) => `<option value="${m + 1}" ${+state[k].slice(0, 2) === m + 1 ? 'selected' : ''}>${fMonthL.format(new Date(2026, m, 1))}</option>`).join('')}</select>
            <input class="input" data-term="${k}" type="number" inputmode="numeric" min="1" max="31" value="${+state[k].slice(3)}" aria-label="${label} วันที่"></div></div>`).join('')}
        <p class="note">เทอมหนึ่งนับต่อเนื่องไปจนถึงวันก่อนเริ่มอีกเทอม (รวมช่วงปิดเทอม)</p>

        <div class="sect">เอฟเฟกต์กระจก</div>
        <div class="seg two" id="fx" style="--i:${state.fx === 'full' ? 1 : 0}"><i></i>
          <button class="${state.fx === 'full' ? '' : 'on'}" data-action="fx" data-v="lite">ประหยัด (แนะนำ)</button>
          <button class="${state.fx === 'full' ? 'on' : ''}" data-action="fx" data-v="full">เต็มรูปแบบ</button></div>
        <p class="note">แบบประหยัดลื่นกว่าบนเครื่องสเปกเริ่มต้นอย่าง Galaxy A07 และอ่านง่ายกว่าตอนอยู่กลางแดด แบบเต็มจะเบลอพื้นหลังทุกการ์ด อาจหน่วงเล็กน้อย</p>

        <div class="sect">จุดที่ต้องตรวจ</div>
        <div class="stack" style="margin-top:0;gap:8px" id="items">${itemRows()}</div>
        <div class="irow"><input class="input" id="n-item" maxlength="${LIM.name}" autocomplete="off" placeholder="เพิ่มจุดตรวจใหม่ เช่น ห้องน้ำ">
          <button class="btn primary" style="height:46px;padding:0 18px" data-action="iadd">เพิ่ม</button></div>

        <div class="sect">เสียงและการสั่น</div>
        ${[['sound', 'เสียงตอนกด'], ['haptic', 'สั่นตอนกด']].map(([k, label]) => `<div class="field"><span class="lab">${label}</span>
          <div class="seg two" style="--i:${state[k] ? 0 : 1}"><i></i>
            <button class="${state[k] ? 'on' : ''}" data-action="pref" data-k="${k}" data-v="1">เปิด</button>
            <button class="${state[k] ? '' : 'on'}" data-action="pref" data-k="${k}" data-v="0">ปิด</button></div></div>`).join('')}

        <div class="sect">สัปดาห์เริ่มวัน</div>
        <div class="seg two" id="ws" style="--i:${state.weekStart === 0 ? 1 : 0}">
          <i></i>
          <button class="${state.weekStart === 1 ? 'on' : ''}" data-action="ws" data-v="1">จันทร์</button>
          <button class="${state.weekStart === 0 ? 'on' : ''}" data-action="ws" data-v="0">อาทิตย์</button>
        </div>
        <p class="note">สัปดาห์ที่ของเดือน: สัปดาห์ที่มีวันที่ 1 นับเป็นสัปดาห์ที่ 1</p>

        <div class="sect">แจ้งเตือนไม่ให้ลืมตรวจ</div>
        ${native ? `<div class="row2">
            <input class="input" id="r-time" type="time" value="${esc(state.remind || '07:45')}" aria-label="เวลาแจ้งเตือน">
            <button class="btn primary" data-action="remindon">${state.remind ? 'เปลี่ยนเวลา' : 'เปิดแจ้งเตือน'}</button></div>
          <p class="note">${state.remind ? `เปิดอยู่ ทุกวันเวลา ${esc(state.remind)} น. (วันไหนตรวจครบหรือตั้งเป็นวันหยุดแล้ว จะไม่เตือน)` : 'ปิดอยู่'}</p>
          <button class="btn soft" data-action="remindtest">ทดสอบแจ้งเตือน (5 วินาที)</button>
          <button class="btn soft" data-action="exactalarm">ให้เตือนตรงเวลา 07:45 เป๊ะ</button>
          <p class="note">Samsung: ตั้งค่า → แบตเตอรี่ → ข้อจำกัดการใช้งานเบื้องหลัง → แอปที่ไม่เคยสลีป → เพิ่ม "ตรวจเขต" และที่ ข้อมูลแอป → แบตเตอรี่ เลือก "ไม่จำกัด" (ชื่อเมนูอาจต่างเล็กน้อยตามเวอร์ชัน) ไม่งั้นเครื่องอาจปิดแอปจนไม่เตือน</p>
          ${state.remind ? '<button class="btn soft" data-action="remindoff">ปิดแจ้งเตือน</button>' : ''}`
          : '<p class="note">การแจ้งเตือนใช้ได้เฉพาะแอปที่ติดตั้งจากไฟล์ APK ชุดนี้ ไม่ทำงานบนเว็บหรือเบราว์เซอร์</p>'}

        <div class="sect">สำรองข้อมูล</div>
        <div class="field"><label for="backup">ข้อมูลสำรอง (คัดลอกเก็บไว้ในที่ปลอดภัย)</label>
          <textarea class="input mono" id="backup" readonly></textarea></div>
        <button class="btn primary" data-action="copybackup">คัดลอกข้อมูลสำรอง</button>
        <div class="field"><label for="restore">กู้คืนจากข้อมูลสำรอง</label>
          <textarea class="input mono" id="restore" placeholder="วางข้อมูลสำรองที่นี่"></textarea></div>
        <button class="btn soft" data-action="restore">กู้คืนข้อมูล</button>
        <button class="btn danger" data-action="erase">ลบข้อมูลทั้งหมด</button>
        <p class="note">ถ้าถอนการติดตั้งแอปหรือล้างข้อมูลแอป ข้อมูลจะหาย ควรคัดลอกข้อมูลสำรองไว้เป็นระยะ</p>
      </div>`);
    $('#backup').value = JSON.stringify(state);
  }

  async function copyBackup() {
    const ta = $('#backup');
    try { await navigator.clipboard.writeText(ta.value); toast('คัดลอกแล้ว นำไปวางเก็บไว้ได้เลย'); }
    catch (e) { ta.focus(); ta.select(); toast('คัดลอกอัตโนมัติไม่ได้ กดค้างที่ข้อความแล้วเลือกคัดลอก'); }
  }

  function restore(btn) {
    const txt = $('#restore').value.trim();
    if (!txt) return toast('วางข้อมูลสำรองก่อนนะ');
    let parsed;
    try { parsed = JSON.parse(txt); } catch (e) { return toast('ข้อมูลสำรองไม่ถูกต้อง'); }
    if (!parsed || !Array.isArray(parsed.items) || typeof parsed.days !== 'object' || !parsed.days) return toast('ข้อมูลสำรองไม่ถูกต้อง');
    const clean = sanitize(parsed);
    if (!arm(btn, 'แตะอีกครั้งเพื่อแทนที่ข้อมูลปัจจุบัน')) return;
    state = clean; sel = null;
    save(); unwindAll();
    toast(`กู้คืนแล้ว ${Object.keys(clean.days).length} วัน`);
    applyReminder(false);
  }

  function moveItem(id, dir) {
    const act = state.items.filter(i => !i.until);
    const k = act.findIndex(i => i.id === id), j = k + dir;
    if (k < 0 || j < 0 || j >= act.length) return;
    const a = state.items.indexOf(act[k]), b = state.items.indexOf(act[j]);
    [state.items[a], state.items[b]] = [state.items[b], state.items[a]];
    save(); refreshItems(); render(false);
  }
  function addItem() {
    const inp = $('#n-item'), name = inp.value.trim().slice(0, LIM.name);
    if (!name) { toast('พิมพ์ชื่อจุดตรวจก่อนนะ'); inp.focus(); return; }
    if (state.items.filter(i => !i.until).length >= 30) { toast('เพิ่มได้ไม่เกิน 30 จุด'); return; }
    state.items.push({ id: uid(), name, since: today(), until: '', max: 10 });
    save(); inp.value = ''; refreshItems(); render(false);
    toast('เพิ่มแล้ว');
  }
  function delItem(btn) {
    if (!btn.dataset.armed) {
      btn.dataset.armed = '1'; btn.dataset.orig = btn.textContent;
      btn.textContent = 'ลบ?'; btn.classList.add('armed');
      setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = btn.dataset.orig; btn.classList.remove('armed'); } }, 3000);
      return;
    }
    const i = item(btn.dataset.id);
    if (!i) return;
    // ซ่อนจากวันนี้เป็นต้นไป ประวัติเก่าที่ตรวจไปแล้วยังอยู่
    const t = today();
    if (state.days[t]) { delete state.days[t].r[i.id]; tidyDay(t); }
    i.until = shift(t, -1);
    save(); refreshItems(); render(false);
    toast('ลบจุดตรวจแล้ว (ประวัติเก่ายังอยู่)');
  }

  /* ---------- จัดการการกด ---------- */
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    const id = el.dataset.id;
    if (!['mark', 'pref', 'offtoggle', 'pct'].includes(el.dataset.action)) play('tap');
    switch (el.dataset.action) {
      case 'pref': {
        state[el.dataset.k] = el.dataset.v === '1'; save();
        const seg = el.parentElement;
        seg.style.setProperty('--i', state[el.dataset.k] ? 0 : 1);
        $$('button', seg).forEach(b => b.classList.toggle('on', b === el));
        if (state[el.dataset.k]) { if (el.dataset.k === 'sound') play('clean'); else if (navigator.vibrate) { try { navigator.vibrate(35); } catch (e) { /* ไม่เป็นไร */ } } }
        break;
      }
      case 'pct': {
        const x = (state.days[curDate()] || { r: {} }).r[id];
        if (!x) break;
        x.p = +el.dataset.v; save(); render(false);
        break;
      }
      case 'sv': sview = ['week', 'month', 'term'].includes(el.dataset.v) ? el.dataset.v : 'week'; render(false); break;
      case 'remindtest': testReminder(); break;
      case 'exactalarm': exactAlarm(); break;
      case 'fx': {
        state.fx = el.dataset.v === 'full' ? 'full' : 'lite'; save(); applyTheme();
        const seg = el.parentElement;
        seg.style.setProperty('--i', state.fx === 'full' ? 1 : 0);
        $$('button', seg).forEach(b => b.classList.toggle('on', b === el));
        break;
      }
      case 'calopen': { const f = parseYmd(curDate()); calMonth = ymd(new Date(f.getFullYear(), f.getMonth(), 1)); showCal(); break; }
      case 'calprev': calShift(-1); break;
      case 'calnext': { const f = parseYmd(calMonth), t = parseYmd(today()); if (f.getFullYear() * 12 + f.getMonth() < t.getFullYear() * 12 + t.getMonth()) calShift(1); break; }
      case 'calpick': { const d = el.dataset.d; if (parseYmd(d) && d <= today()) { closeSheet(); goDay(d); } break; }
      case 'tab': setTab(el.dataset.tab); break;
      case 'mark': mark(id, el.dataset.v); break;
      case 'reason': {
        const inp = $(`[data-note="${CSS.escape(id)}"]`);
        if (!inp) break;
        const cur = inp.value.trim();
        if (cur.includes(el.dataset.v)) break;
        inp.value = (cur ? cur + ', ' : '') + el.dataset.v;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        break;
      }
      case 'prevday': goDay(shift(curDate(), -1)); break;
      case 'nextday': if (curDate() < today()) goDay(shift(curDate(), 1)); break;
      case 'gotoday': goDay(today()); break;
      case 'goday': goDay(el.dataset.d); break;
      case 'more': hist += PAGE_DAYS; render(false); break;
      case 'sp': speriod = el.dataset.v; render(false); break;
      case 'copyweek': copyText(weekText(el.dataset.d), 'คัดลอกรายงานแล้ว นำไปวางใน LINE ได้เลย'); break;
      case 'settings': showSettings(); break;
      case 'theme': {
        if (!THEMES.some(t => t.k === el.dataset.v)) break;
        state.theme = el.dataset.v; save(); applyTheme();
        $$('.theme-opt').forEach(b => { const on = b === el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
        break;
      }
      case 'offtoggle': {
        const d = curDate(), day = ensureDay(d);
        if (Object.keys(day.r).length) { tidyDay(d); toast('วันนี้ตรวจไปแล้วบางจุด ตั้งเป็นวันหยุดไม่ได้'); break; }
        if (day.off) { delete day.off; toast('ยกเลิกวันหยุดแล้ว'); } else { day.off = true; toast('บันทึกเป็นวันหยุดแล้ว'); }
        tidyDay(d); save(); play(day.off ? 'off' : 'tap'); render(false); scheduleReminder();
        break;
      }
      case 'iadd': addItem(); break;
      case 'imove': moveItem(id, Number(el.dataset.v)); break;
      case 'idel': delItem(el); break;
      case 'ws': {
        state.weekStart = el.dataset.v === '0' ? 0 : 1;
        save();
        const seg = $('#ws');
        seg.style.setProperty('--i', state.weekStart === 0 ? 1 : 0);
        $$('button', seg).forEach(b => b.classList.toggle('on', b === el));
        render(false);
        break;
      }
      case 'remindon': {
        const v = $('#r-time').value;
        if (!/^\d{2}:\d{2}$/.test(v)) { toast('เลือกเวลาก่อนนะ'); break; }
        state.remind = v; save();
        applyReminder(true).then(ok => { if (ok) { toast(`ตั้งแจ้งเตือนทุกวัน ${v} น. แล้ว`); if (sheetOpen && view && view.type === 'settings') showSettings(); } });
        break;
      }
      case 'remindoff':
        state.remind = ''; save();
        applyReminder(false).then(() => { toast('ปิดแจ้งเตือนแล้ว'); if (sheetOpen && view && view.type === 'settings') showSettings(); });
        break;
      case 'copybackup': copyBackup(); break;
      case 'restore': restore(el); break;
      case 'erase':
        if (!arm(el, 'แตะอีกครั้งเพื่อลบทุกอย่าง')) break;
        state = blank(); sel = null; save(); unwindAll();
        toast('ลบข้อมูลทั้งหมดแล้ว');
        applyReminder(false);
        break;
      case 'close': closeSheet(); break;
    }
  });

  document.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset && t.dataset.note) {
      const day = state.days[curDate()], x = day && day.r[t.dataset.note];
      if (x && x.s === 'd') { x.n = t.value.trim().slice(0, LIM.note); save(); }
    } else if (t.dataset && t.dataset.score) {
      const v = +t.value, i = item(t.dataset.score);
      t.style.setProperty('--v', v + '%');
      const sec = t.closest('.score');
      if (sec && i) {
        sec.querySelector('.pv').textContent = v + '%';
        sec.querySelector('.pts').textContent = `${fnum(v / 100 * maxOf(i))} / ${fnum(maxOf(i))} คะแนน`;
        $$('.chip', sec).forEach(c => c.classList.toggle('on', +c.dataset.v === v));
      }
    } else if (t.id === 'day-note') {
      const d = curDate(), v = t.value.trim().slice(0, LIM.daynote);
      if (v) ensureDay(d).note = v; else if (state.days[d]) state.days[d].note = '';
      tidyDay(d); save();
    }
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'jump') {
      if (parseYmd(t.value) && t.value <= today()) goDay(t.value);
      else if (t.value) toast('เลือกวันในอนาคตไม่ได้');
    } else if (t.dataset && t.dataset.score) {
      const x = (state.days[curDate()] || { r: {} }).r[t.dataset.score];
      if (x) { x.p = Math.min(100, Math.max(0, Math.round(+t.value))); save(); render(false); play('tap'); }
    } else if (t.classList && t.classList.contains('i-max')) {
      const i = item(t.dataset.id);
      if (!i) return;
      const v = Math.min(1000, Math.max(1, Math.round(+t.value) || 0));
      if (!v) { t.value = maxOf(i); toast('คะแนนเต็มต้องเป็นตัวเลข 1–1000'); return; }
      i.max = v; t.value = v; save(); render(false);
    } else if (t.dataset && t.dataset.term) {
      const k = t.dataset.term, box = t.closest('.termrow');
      const m = +$('select', box).value, dd = Math.min(31, Math.max(1, Math.round(+$('input', box).value) || 1));
      state[k] = pad(m) + '-' + pad(dd); save(); render(false);
    } else if (t.id === 'p-title') {
      state.title = t.value.trim().slice(0, LIM.title); save(); render(false);
    } else if (t.classList && t.classList.contains('i-name')) {
      const i = item(t.dataset.id), v = t.value.trim().slice(0, LIM.name);
      if (!i) return;
      if (!v) { t.value = i.name; toast('ชื่อจุดตรวจต้องไม่ว่าง'); return; }
      i.name = v; save(); render(false);
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    if (e.target.id === 'n-item') { e.preventDefault(); addItem(); }
  });

  // ข้ามวัน: เมื่อกลับเข้าแอป ให้ขึ้นวันใหม่ (ถ้ากำลังดูวันนี้อยู่)
  let shownDay = today();
  function onResume() {
    if (document.visibilityState !== 'visible') return;
    if (shownDay !== today()) {
      shownDay = today();
      if (!sheetOpen) render(false);
    }
    scheduleReminder();
  }
  document.addEventListener('visibilitychange', onResume);

  render(true);
  if (state.remind) {
    const first = !!notifier() && !state.remindAsked;   // เปิดแอปครั้งแรก: ขอสิทธิ์แจ้งเตือนแล้วตั้ง 07:45
    if (first) { state.remindAsked = true; save(); }
    applyReminder(first).then(async ok => { if (first && ok && (await exactState()) === 'denied') toast('แตะตั้งค่า → "ให้เตือนตรงเวลา 07:45 เป๊ะ" เพื่อให้เตือนไม่คลาดเวลา'); });
  }
})();
