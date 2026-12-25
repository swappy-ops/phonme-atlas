(function () {
  'use strict';
  const L = window.LIFE;
  if (!L) { document.body.innerHTML = '<p style="padding:40px">data.js not loaded</p>'; return; }

  const DAY0 = Date.UTC(2019, 6, 1);
  const DAY = 86400000;
  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dateOf = n => new Date(DAY0 + n * DAY);
  const iso = n => dateOf(n).toISOString().slice(0, 10);
  const longDate = n => { const d = dateOf(n); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
  const dayOf = s => Math.round((Date.parse(s + 'T00:00:00Z') - DAY0) / DAY);
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hash01 = i => { let x = Math.imul(i + 1, 2654435761) ^ 0x9e3779b9; x = Math.imul(x ^ (x >>> 15), 2246822519); return ((x ^ (x >>> 13)) >>> 0) / 4294967296; };

  const C = { file: '#5B8CFF', image: '#FFB454', video: '#E8734A', voice: '#C77DFF', sticker: '#4FD1C5', doc: '#D8D3C4', journal: '#FF6B9A', msg: '#3DDC97', bone: '#E8E4D8', slate: '#7C86A3', void: '#07090F' };
  const LANES = [
    { key: 'file', label: 'FILES', color: C.file, kinds: [0] },
    { key: 'image', label: 'IMAGES', color: C.image, kinds: [1] },
    { key: 'video', label: 'VIDEO', color: C.video, kinds: [2] },
    { key: 'voice', label: 'VOICE NOTES', color: C.voice, kinds: [3] },
    { key: 'sticker', label: 'STICKERS', color: C.sticker, kinds: [4] },
    { key: 'doc', label: 'DOCS', color: C.doc, kinds: [5] },
    { key: 'journal', label: 'WRITING', color: C.journal, kinds: [7] },
    { key: 'msg', label: 'MESSAGES', color: C.msg, kinds: [] },
  ];
  const kindLane = new Int8Array(16).fill(-1);
  LANES.forEach((l, i) => l.kinds.forEach(k => { kindLane[k] = i; }));

  // ---------- daily matrix ----------
  const ND = L.meta.days;
  const daily = new Int32Array(ND * 8);
  const add = (d, lane, n) => { if (d >= 0 && d < ND) daily[d * 8 + lane] += n; };
  // typed arrays for particles, grouped by lane
  const pDay = LANES.map(() => []), pJit = LANES.map(() => []), pSize = LANES.map(() => []);
  L.events.forEach((e, i) => {
    const lane = kindLane[e[1]];
    if (lane < 0) return;
    add(e[0], lane, 1);
    pDay[lane].push(e[0]);
    pJit[lane].push(hash01(i * 7 + 1));
    pSize[lane].push(e[1] === 1 || e[1] === 3 ? 1.35 : 1.7);
  });
  const msgDot = { d: [], j: [] };
  L.chat.forEach(c => {
    if (c.self) return;
    for (const [d, n] of c.pairs) {
      add(d, 7, n);
      for (let k = 0; k < n; k++) { msgDot.d.push(d); msgDot.j.push(hash01(d * 131 + k * 17 + 3)); }
    }
  });
  pDay[7] = Int32Array.from(msgDot.d); pJit[7] = Float32Array.from(msgDot.j); pSize[7] = null;

  const laneTotals = LANES.map((_, i) => { let s = 0; for (let d = 0; d < ND; d++) s += daily[d * 8 + i]; return s; });
  const beatsByDay = new Map(); L.beats.forEach(b => { if (!beatsByDay.has(b.d)) beatsByDay.set(b.d, []); beatsByDay.get(b.d).push(b); });
  const journalByDay = new Map(); L.journal.forEach(j => { if (!journalByDay.has(j[0])) journalByDay.set(j[0], []); journalByDay.get(j[0]).push(j); });
  const spanById = new Map(L.spans.map(s => [s.id, s]));
  // voices.js: [day, name, seconds, text, language, model, audioHref]
  const V = window.VOICES || [];
  const voiceByDay = new Map();
  V.forEach(v => { if (!voiceByDay.has(v[0])) voiceByDay.set(v[0], []); voiceByDay.get(v[0]).push(v); });
  let voiceMatches = V;

  // ---------- hero ----------
  const covered = L.meta.maxDay - L.meta.minDay + 1;
  const statDefs = [
    [L.meta.events + L.meta.msgs, 'dated artifacts & messages'],
    [L.meta.msgs, 'chat messages'],
    [L.meta.journal, 'writing entries'],
    [covered, 'days covered'],
    [L.chat.length - 1, 'people in the record'],
    [L.spans.length, 'named spans'],
  ];
  const statsEl = document.getElementById('stats');
  statsEl.innerHTML = statDefs.map(([v, l]) => `<div class="stat"><span class="num" data-v="${v}">0</span><span class="lbl">${l}</span></div>`).join('');
  const nums = [...statsEl.querySelectorAll('.num')];
  if (REDUCED) nums.forEach(n => { n.textContent = fmt(+n.dataset.v); });
  else {
    const t0 = performance.now();
    (function count(now) {
      const p = clamp((now - t0) / 1400, 0, 1), e = 1 - Math.pow(1 - p, 3);
      nums.forEach(n => { n.textContent = fmt(+n.dataset.v * e); });
      if (p < 1) requestAnimationFrame(count);
    })(t0);
  }

  // ---------- legend ----------
  document.getElementById('legend').innerHTML = LANES.map(l =>
    `<div class="legend-item"><span class="dot" style="background:${l.color}"></span>${l.label} <span style="opacity:.6">${fmt(laneTotals[LANES.indexOf(l)])}</span></div>`
  ).join('');

  // ---------- canvases ----------
  function dims(el) { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height }; }
  function prep(el) {
    const { w, h } = dims(el), dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
    const ctx = el.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h, dpr };
  }
  const fieldEl = document.getElementById('field'), fieldWrap = document.getElementById('field-wrap');
  const seismoEl = document.getElementById('seismo'), seismoWrap = document.getElementById('seismo-wrap');
  const ribbonEl = document.getElementById('ribbon'), ribbonWrap = document.getElementById('ribbon-wrap');
  const clockEl = document.getElementById('clock'), graphEl = document.getElementById('graph');
  const writingEl = document.getElementById('writing'), writingWrap = document.getElementById('writing-wrap');
  const tooltip = document.getElementById('tooltip');

  let dom0 = dayOf('2024-01-01'), dom1 = L.meta.maxDay;
  let hoverDay = null;
  const PAD = { l: 52, r: 24, t: 34, b: 22 };
  const xOf = (d, w) => PAD.l + (d - dom0) / (dom1 - dom0) * (w - PAD.l - PAD.r);
  const dayOfX = (x, w) => Math.round(dom0 + (x - PAD.l) / (w - PAD.l - PAD.r) * (dom1 - dom0));

  let F = null, Fbase = null, S = null, R = null, W = null;
  function fieldLayout() {
    const { w, h } = dims(fieldEl);
    const top = PAD.t, bot = PAD.b;
    const weights = [0.085, 0.095, 0.08, 0.095, 0.045, 0.075, 0.075, 0.45];
    const avail = h - top - bot, gap = 7;
    const usable = avail - gap * (weights.length - 1);
    const ys = []; let y = top;
    weights.forEach(wt => { const lh = usable * wt; ys.push({ y, h: lh }); y += lh + gap; });
    return { w, h, ys };
  }
  function drawFieldBase() {
    const lay = fieldLayout(), { w, h, ys } = lay;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (!Fbase) Fbase = document.createElement('canvas');
    Fbase.width = Math.round(w * dpr); Fbase.height = Math.round(h * dpr);
    const b = Fbase.getContext('2d'); b.setTransform(dpr, 0, 0, dpr, 0, 0);
    b.clearRect(0, 0, w, h);
    // lane baselines + labels
    b.font = '10px "JetBrains Mono", monospace';
    LANES.forEach((l, i) => {
      b.strokeStyle = 'rgba(232,228,216,.09)'; b.lineWidth = 1;
      b.beginPath(); b.moveTo(PAD.l, ys[i].y + ys[i].h); b.lineTo(w - PAD.r, ys[i].y + ys[i].h); b.stroke();
      b.fillStyle = l.color; b.globalAlpha = .85;
      b.fillText(l.label, 4, ys[i].y + Math.min(16, ys[i].h * .65));
      b.globalAlpha = 1;
    });
    // year grid
    for (let y = 2020; y <= 2026; y++) {
      const d = dayOf(y + '-01-01'); if (d < dom0 || d > dom1) continue;
      const x = xOf(d, w);
      b.strokeStyle = 'rgba(232,228,216,.07)'; b.beginPath(); b.moveTo(x, PAD.t - 8); b.lineTo(x, h - PAD.b); b.stroke();
      b.fillStyle = C.slate; b.font = '10px "JetBrains Mono", monospace'; b.fillText(String(y), x + 4, 16);
    }
    // particles
    LANES.forEach((l, i) => {
      b.fillStyle = l.color;
      const days = pDay[i], jit = pJit[i], sizes = pSize[i];
      const band = ys[i];
      if (i === 7) {
        b.globalAlpha = .30;
        for (let k = 0; k < days.length; k++) {
          const d = days[k]; if (d < dom0 || d > dom1) continue;
          b.fillRect(xOf(d, w), band.y + band.h * (0.08 + jit[k] * 0.86), 1.4, 1.4);
        }
      } else {
        b.globalAlpha = .84;
        for (let k = 0; k < days.length; k++) {
          const d = days[k]; if (d < dom0 || d > dom1) continue;
          const s = sizes[k];
          b.fillRect(xOf(d, w) - s * .5, band.y + band.h * (0.10 + jit[k] * 0.80), s, s);
        }
      }
      b.globalAlpha = 1;
    });
  }
  function drawFieldFx(clipX) {
    if (!F) F = prep(fieldEl);
    const { ctx, w, h } = F, lay = fieldLayout();
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    if (clipX !== null && clipX < w) { ctx.beginPath(); ctx.rect(0, 0, clipX, h); ctx.clip(); }
    ctx.drawImage(Fbase, 0, 0, w, h);
    ctx.restore();
    if (hoverDay === null || hoverDay < dom0 || hoverDay > dom1) return;
    const x = xOf(hoverDay, w);
    ctx.strokeStyle = 'rgba(232,228,216,.55)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, 20); ctx.lineTo(x, h - PAD.b); ctx.stroke();
    // per-lane markers sized by daily count
    let total = 0;
    LANES.forEach((l, i) => {
      const n = daily[hoverDay * 8 + i]; total += n; if (!n) return;
      const band = lay.ys[i];
      ctx.fillStyle = l.color;
      const r = Math.min(9, 2 + Math.log10(n + 1) * 2.2);
      ctx.beginPath(); ctx.arc(x, band.y + band.h * .5, r, 0, Math.PI * 2); ctx.fill();
    });
    const tag = longDate(hoverDay) + ' · ' + fmt(total);
    ctx.font = '11px "JetBrains Mono", monospace';
    const tw = ctx.measureText(tag).width + 16;
    const tx = Math.min(w - tw - 6, Math.max(PAD.l, x + 8));
    ctx.fillStyle = 'rgba(13,18,32,.94)'; ctx.fillRect(tx, 2, tw, 20);
    ctx.strokeStyle = 'rgba(232,228,216,.3)'; ctx.strokeRect(tx, 2, tw, 20);
    ctx.fillStyle = C.bone; ctx.fillText(tag, tx + 8, 16);
  }
  // intro reveal
  drawFieldBase();
  if (REDUCED) drawFieldFx(null);
  else {
    const t0 = performance.now();
    (function sweep(now) {
      const p = clamp((now - t0) / 1600, 0, 1);
      drawFieldFx(fieldLayout().w * (1 - Math.pow(1 - p, 2)));
      if (p < 1) requestAnimationFrame(sweep);
    })(performance.now());
  }

  // ---------- seismograph ----------
  const laneMax = LANES.map((_, i) => { let m = 0; for (let d = dom0; d <= dom1; d++) m = Math.max(m, daily[d * 8 + i]); return Math.max(1, m); });
  function drawSeismo() {
    S = prep(seismoEl);
    const { ctx, w, h } = S;
    ctx.clearRect(0, 0, w, h);
    const top = 28, bot = 26, n = LANES.length;
    const lh = (h - top - bot) / n;
    const denom = Math.log10(1 + Math.max(...laneMax));
    // ticks
    for (let y = 2024; y <= 2026; y++) {
      const d = dayOf(y + '-01-01'); if (d < dom0 || d > dom1) continue;
      const x = xOf(d, w);
      ctx.strokeStyle = 'rgba(232,228,216,.06)'; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, h - bot); ctx.stroke();
      ctx.fillStyle = C.slate; ctx.font = '10px "JetBrains Mono", monospace'; ctx.fillText(String(y), x + 4, h - 8);
    }
    LANES.forEach((l, i) => {
      const y0 = top + i * lh, yBase = y0 + lh - 4;
      ctx.strokeStyle = 'rgba(232,228,216,.09)'; ctx.beginPath(); ctx.moveTo(PAD.l, yBase); ctx.lineTo(w - PAD.r, yBase); ctx.stroke();
      ctx.fillStyle = l.color; ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText(l.label, 4, y0 + 14);
      ctx.fillStyle = C.slate; ctx.fillText(fmt(laneTotals[i]), 4, y0 + 26);
      // curve
      ctx.beginPath(); ctx.moveTo(xOf(dom0, w), yBase);
      for (let d = dom0; d <= dom1; d++) {
        const v = daily[d * 8 + i];
        const amp = Math.log10(1 + v) / denom;
        ctx.lineTo(xOf(d, w), yBase - amp * (lh - 9));
      }
      ctx.lineTo(xOf(dom1, w), yBase); ctx.closePath();
      ctx.fillStyle = l.color; ctx.globalAlpha = .22; ctx.fill();
      ctx.globalAlpha = .9; ctx.strokeStyle = l.color; ctx.lineWidth = 1; ctx.stroke();
      ctx.globalAlpha = 1;
    });
    if (hoverDay !== null && hoverDay >= dom0 && hoverDay <= dom1) {
      const x = xOf(hoverDay, w);
      ctx.strokeStyle = 'rgba(232,228,216,.6)'; ctx.beginPath(); ctx.moveTo(x, top - 6); ctx.lineTo(x, h - bot); ctx.stroke();
      LANES.forEach((l, i) => {
        const v = daily[hoverDay * 8 + i]; if (!v) return;
        const y0 = top + i * lh, yBase = y0 + lh - 4;
        const y = yBase - (Math.log10(1 + v) / denom) * (lh - 9);
        ctx.fillStyle = l.color; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
      });
      const tag = longDate(hoverDay);
      ctx.font = '11px "JetBrains Mono", monospace'; const tw = ctx.measureText(tag).width + 16;
      const tx = Math.min(w - tw - 6, Math.max(PAD.l, x + 8));
      ctx.fillStyle = 'rgba(13,18,32,.94)'; ctx.fillRect(tx, 2, tw, 19);
      ctx.strokeStyle = 'rgba(232,228,216,.3)'; ctx.strokeRect(tx, 2, tw, 19);
      ctx.fillStyle = C.bone; ctx.fillText(tag, tx + 8, 15);
    }
  }
  drawSeismo();

  // ---------- time tooltip + crosshair sync ----------
  function setHover(d, source) {
    if (d !== null && (d < dom0 || d > dom1)) d = null;
    hoverDay = d;
    drawFieldFx(null);
    drawSeismo();
    drawRibbon();
    drawWriting();
    if (typeof drawVoices === 'function') drawVoices();
    if (typeof drawLexicon === 'function') drawLexicon();
    const fr = document.getElementById('field-readout'), sr = document.getElementById('seismo-readout'), rr = document.getElementById('ribbon-readout'), wr = document.getElementById('writing-readout');
    const vr = document.getElementById('voices-readout');
    if (d === null) { fr.innerHTML = '—'; sr.innerHTML = '—'; rr.innerHTML = '—'; wr.innerHTML = '—'; if (vr) vr.innerHTML = '—'; tooltip.classList.remove('on'); }
    else {
      let total = 0; for (let i = 0; i < 8; i++) total += daily[d * 8 + i];
      fr.innerHTML = `${longDate(d)} <span>· ${fmt(total)} events today</span>`;
      sr.innerHTML = `${longDate(d)} <span>· ${fmt(daily[d * 8 + 7])} messages</span>`;
      rr.innerHTML = longDate(d);
      const jr = journalByDay.get(d);
      wr.innerHTML = jr ? `${longDate(d)} <span>· ${jr.length} writing ${jr.length === 1 ? 'entry' : 'entries'}</span>` : `${longDate(d)} <span>· no writing</span>`;
      if (vr) { const vn = voiceByDay ? (voiceByDay.get(d) || []).length : 0; vr.innerHTML = `${longDate(d)} <span>· ${fmt(vn)} voice ${vn === 1 ? 'note' : 'notes'}</span>`; }
    }
    document.querySelectorAll('.beat,.wrow').forEach(el => el.classList.toggle('active', d !== null && +el.dataset.d === d));
    if (d !== null && (source === 'field' || source === 'play')) {
      showTooltip(d);
      if (source === 'play') {
        const lay = fieldLayout(), x = xOf(d, lay.w);
        const tw = tooltip.offsetWidth || 220, th = tooltip.offsetHeight || 120;
        tooltip.style.left = clamp(x + 16, 8, lay.w - tw - 8) + 'px';
        tooltip.style.top = clamp(lay.h * .32, 8, lay.h - th - 8) + 'px';
      }
    } else tooltip.classList.remove('on');
  }
  function showTooltip(d) {
    let total = 0; for (let i = 0; i < 8; i++) total += daily[d * 8 + i];
    const rows = LANES.map((l, i) => [l, daily[d * 8 + i]]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
    let html = `<div class="tt-date">${longDate(d)} · ${fmt(total)}</div>`;
    html += rows.map(([l, n]) => `<div class="tt-row"><span><span class="dot" style="background:${l.color};width:5px;height:5px;margin-right:5px"></span>${l.label}</span><b>${fmt(n)}</b></div>`).join('');
    const bt = beatsByDay.get(d), jr = journalByDay.get(d);
    if (bt) html += bt.map(b => `<div class="tt-note">${b.label}</div><div class="tt-src">${b.src}</div>`).join('');
    else if (jr) html += `<div class="tt-note">${jr[0][1] || 'Untitled entry'}${jr[0][2] ? ' · ' + jr[0][2] : ''}</div><div class="tt-src">writing entry</div>`;
    tooltip.innerHTML = html;
    tooltip.classList.add('on');
  }
  let playing = false, playDay = 0;
  const playBtn = document.getElementById('play');
  function stopPlay() { playing = false; playBtn.textContent = 'Play'; playBtn.setAttribute('aria-pressed', 'false'); }
  playBtn.addEventListener('click', () => {
    if (playing) { stopPlay(); return; }
    playing = true; playBtn.textContent = 'Pause'; playBtn.setAttribute('aria-pressed', 'true');
    playDay = dom0;
    (function step() {
      if (!playing) return;
      playDay += 2.2;
      if (playDay >= dom1) { playDay = dom1; setHover(dom1, 'play'); stopPlay(); return; }
      setHover(Math.round(playDay), 'play');
      requestAnimationFrame(step);
    })();
  });
  fieldWrap.addEventListener('pointermove', e => {
    stopPlay();
    const r = fieldWrap.getBoundingClientRect(), x = e.clientX - r.left;
    const d = dayOfX(clamp(x, PAD.l, r.width - PAD.r), r.width);
    setHover(d, 'field');
    const tw = tooltip.offsetWidth || 220, th = tooltip.offsetHeight || 120;
    tooltip.style.left = clamp(x + 16, 8, r.width - tw - 8) + 'px';
    tooltip.style.top = clamp(e.clientY - r.top - 20, 8, r.height - th - 8) + 'px';
  });
  fieldWrap.addEventListener('pointerleave', () => setHover(null, 'leave'));
  seismoWrap.addEventListener('pointermove', e => {
    stopPlay();
    const r = seismoWrap.getBoundingClientRect();
    setHover(dayOfX(clamp(e.clientX - r.left, PAD.l, r.width - PAD.r), r.width), 'seismo');
  });
  seismoWrap.addEventListener('pointerleave', () => setHover(null, 'leave'));
  ribbonWrap.addEventListener('pointermove', e => {
    stopPlay();
    const r = ribbonWrap.getBoundingClientRect();
    setHover(dayOfX(clamp(e.clientX - r.left, PAD.l, r.width - PAD.r), r.width), 'ribbon');
  });
  ribbonWrap.addEventListener('pointerleave', () => setHover(null, 'leave'));
  writingWrap.addEventListener('pointermove', e => {
    stopPlay();
    const r = writingWrap.getBoundingClientRect();
    setHover(dayOfX(clamp(e.clientX - r.left, PAD.l, r.width - PAD.r), r.width), 'writing');
  });
  writingWrap.addEventListener('pointerleave', () => setHover(null, 'leave'));

  document.querySelectorAll('#domain-controls button[data-dom]').forEach(btn => btn.addEventListener('click', () => {
    stopPlay();
    document.querySelectorAll('#domain-controls button[data-dom]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    dom0 = btn.dataset.dom === 'full' ? L.meta.minDay : dayOf('2024-01-01');
    drawFieldBase(); drawFieldFx(null);
    laneMax.length = 0; LANES.forEach((_, i) => { let m = 0; for (let d = dom0; d <= dom1; d++) m = Math.max(m, daily[d * 8 + i]); laneMax.push(Math.max(1, m)); });
    drawSeismo(); drawRibbon(); drawWriting(); drawVoices(); setHover(null, 'leave');
  }));

  // ---------- clock ----------
  const allHours = new Array(24).fill(0);
  L.chat.forEach(c => {
    const arr = c.self ? c.hourSelf : c.hourOther;
    for (let h = 0; h < 24; h++) allHours[h] += arr[h];
  });
  const personColors = ['#E8E4D8', '#3DDC97', '#2FB981', '#26996C', '#7FE8C0', '#57D6A6', '#1F7D5A', '#A8F0D8', '#15805B'];
  let clockSel = 'ALL';
  const chips = document.getElementById('clock-chips');
  chips.innerHTML = ['ALL', ...L.chat.map(c => c.name)].map(name =>
    `<button data-p="${name}" aria-pressed="${name === 'ALL'}">${name}</button>`).join('');
  chips.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    clockSel = b.dataset.p;
    chips.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    drawClock();
  }));
  function drawClock() {
    const { ctx, w, h } = prep(clockEl);
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * .40, r0 = R * .34;
    const series = clockSel === 'ALL'
      ? L.chat.map((c, i) => ({ name: c.name, arr: c.self ? c.hourSelf : c.hourOther, color: personColors[i % personColors.length] }))
      : L.chat.filter(c => c.name === clockSel).map(c => ({ name: c.name, arr: c.self ? c.hourSelf : c.hourOther, color: C.msg }));
    const perHour = new Array(24).fill(0);
    series.forEach(s => s.arr.forEach((v, h) => { perHour[h] += v; }));
    const max = Math.max(1, ...perHour);
    const step = Math.PI * 2 / 24;
    // hour grid
    for (let h = 0; h < 24; h++) {
      const a = -Math.PI / 2 + h * step;
      ctx.strokeStyle = h % 3 === 0 ? 'rgba(232,228,216,.18)' : 'rgba(232,228,216,.06)';
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0 * .8, cy + Math.sin(a) * r0 * .8); ctx.lineTo(cx + Math.cos(a) * (R + 12), cy + Math.sin(a) * (R + 12)); ctx.stroke();
      if (h % 3 === 0) {
        ctx.fillStyle = C.slate; ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(h).padStart(2, '0'), cx + Math.cos(a) * (R + 28), cy + Math.sin(a) * (R + 28));
      }
    }
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    // stacked arcs
    for (let h = 0; h < 24; h++) {
      let acc = 0;
      const a0 = -Math.PI / 2 + h * step + .012, a1 = -Math.PI / 2 + (h + 1) * step - .012;
      series.forEach(s => {
        const v = s.arr[h]; if (!v) return;
        const ri = r0 + acc / max * (R - r0), ro = r0 + (acc + v) / max * (R - r0);
        acc += v;
        ctx.beginPath(); ctx.arc(cx, cy, ro, a0, a1); ctx.arc(cx, cy, ri, a1, a0, true); ctx.closePath();
        ctx.fillStyle = s.color; ctx.globalAlpha = clockSel === 'ALL' ? .88 : .92; ctx.fill();
      });
      ctx.globalAlpha = 1;
    }
    const total = perHour.reduce((a, b) => a + b, 0);
    ctx.fillStyle = C.bone; ctx.font = '24px "Instrument Serif", Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText(fmt(total), cx, cy + 2);
    ctx.fillStyle = C.slate; ctx.font = '9px "JetBrains Mono", monospace';
    ctx.fillText(clockSel === 'ALL' ? 'MESSAGES' : clockSel.toUpperCase().slice(0, 16), cx, cy + 18);
    ctx.textAlign = 'start';
    const peak = perHour.indexOf(Math.max(...perHour));
    const night = perHour.slice(0, 6).reduce((a, b) => a + b, 0);
    const day = perHour.slice(9, 19).reduce((a, b) => a + b, 0);
    document.getElementById('clock-label').textContent = clockSel === 'ALL' ? 'ALL CONVERSATIONS' : clockSel.toUpperCase();
    document.getElementById('clock-peak').textContent = String(peak).padStart(2, '0') + ':00–' + String((peak + 1) % 24).padStart(2, '0') + ':00';
    document.getElementById('clock-readout').innerHTML = `${fmt(total)} <span>messages in view</span>`;
    document.getElementById('clock-facts').innerHTML = [
      ['peak hour', String(peak).padStart(2, '0') + ':00 · ' + fmt(perHour[peak])],
      ['00:00–05:59 (night)', fmt(night) + ' · ' + (total ? (night / total * 100).toFixed(1) : '0') + '%'],
      ['09:00–18:59 (day)', fmt(day) + ' · ' + (total ? (day / total * 100).toFixed(1) : '0') + '%'],
      ['quietest hour', String(perHour.indexOf(Math.min(...perHour))).padStart(2, '0') + ':00'],
    ].map(([k, v]) => `<li><span>${k}</span><b>${v}</b></li>`).join('');
  }
  drawClock();

  // ---------- force graph ----------
  const GN = L.graph.nodes.map(n => ({ ...n }));
  const GL = L.graph.links.map(l => ({ ...l }));
  const byId = new Map(GN.map(n => [n.id, n]));
  GL.forEach(l => { l.a = byId.get(l.s); l.b = byId.get(l.t); });
  // init positions
  const peopleN = GN.filter(n => n.type === 'person'), projN = GN.filter(n => n.type !== 'person');
  peopleN.forEach((n, i) => { const a = i / peopleN.length * Math.PI * 2; n.x = Math.cos(a) * .72; n.y = Math.sin(a) * .72; });
  projN.forEach((n, i) => { const a = i / projN.length * Math.PI * 2 + .4; n.x = Math.cos(a) * .28; n.y = Math.sin(a) * .28; });
  function relax(steps) {
    for (let s = 0; s < steps; s++) {
      for (let i = 0; i < GN.length; i++) for (let j = i + 1; j < GN.length; j++) {
        const a = GN[i], b = GN[j]; let dx = b.x - a.x, dy = b.y - a.y;
        let d2 = dx * dx + dy * dy + .01, d = Math.sqrt(d2);
        const rep = .026 / d2;
        a.x -= dx / d * rep; a.y -= dy / d * rep; b.x += dx / d * rep; b.y += dy / d * rep;
      }
      GL.forEach(l => {
        const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, d = Math.sqrt(dx * dx + dy * dy) + .0001;
        const target = 0.52 - Math.min(.14, Math.log10(l.w + 1) * .035);
        const f = (d - target) * .06;
        l.a.x += dx / d * f; l.a.y += dy / d * f; l.b.x -= dx / d * f; l.b.y -= dy / d * f;
      });
      GN.forEach(n => { n.x *= .985; n.y *= .985; });
    }
    const maxR = Math.max(.01, ...GN.map(n => Math.hypot(n.x, n.y)));
    const fit = Math.min(1, .82 / maxR);
    GN.forEach(n => { n.x *= fit; n.y *= fit; });
  }
  relax(320);
  let hoverNode = null, dragNode = null;
  const gReadout = document.getElementById('graph-readout');
  function nodeRadius(n) { return n.type === 'person' ? 5 + Math.min(9, Math.log10((n.total || 10) + 1) * 3.1) : (n.type === 'source' ? 10 : 8); }
  function drawGraph() {
    const { ctx, w, h } = prep(graphEl);
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, scale = Math.min(w, h) * .50;
    const px = n => cx + n.x * scale, py = n => cy + n.y * scale;
    // label boxes + vertical collision resolution
    const boxes = GN.map(n => {
      const r = nodeRadius(n), left = n.x < 0;
      ctx.font = (n.type === 'person' ? '12px' : '11px') + ' "Instrument Sans", sans-serif';
      const tw = ctx.measureText(n.label).width;
      return { n, r, left, tw, x: left ? px(n) - r - 7 - tw : px(n) + r + 7, y: py(n) + 4, anchorY: py(n) };
    });
    for (let pass = 0; pass < 18; pass++) {
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const A = boxes[i], B = boxes[j];
        if (A.x + A.tw + 3 < B.x || B.x + B.tw + 3 < A.x) continue;
        const dy = Math.abs(A.y - B.y);
        if (dy >= 15) continue;
        const push = (15 - dy) * .5 + .6;
        if (A.y <= B.y) { A.y -= push; B.y += push; } else { A.y += push; B.y -= push; }
      }
      boxes.forEach(b => { b.y = clamp(b.y, 14, h - 10); });
    }
    const boxOf = new Map(boxes.map(b => [b.n.id, b]));
    const linked = new Set();
    if (hoverNode) { linked.add(hoverNode.id); GL.forEach(l => { if (l.s === hoverNode.id) linked.add(l.t); if (l.t === hoverNode.id) linked.add(l.s); }); }
    GL.forEach(l => {
      const hot = hoverNode && (l.s === hoverNode.id || l.t === hoverNode.id);
      ctx.strokeStyle = hot ? 'rgba(232,228,216,.72)' : 'rgba(232,228,216,.20)';
      ctx.lineWidth = Math.min(4.5, .8 + Math.log10(l.w + 1) * .85) * (hot ? 1.4 : 1);
      ctx.beginPath(); ctx.moveTo(px(l.a), py(l.a)); ctx.lineTo(px(l.b), py(l.b)); ctx.stroke();
    });
    GN.forEach(n => {
      const hot = !hoverNode || linked.has(n.id);
      const r = nodeRadius(n);
      ctx.beginPath(); ctx.arc(px(n), py(n), r, 0, Math.PI * 2);
      ctx.fillStyle = n.type === 'person' ? C.msg : (n.type === 'project' ? C.image : C.file);
      ctx.globalAlpha = hot ? .95 : .25; ctx.fill(); ctx.globalAlpha = 1;
      if (hoverNode === n) { ctx.strokeStyle = C.bone; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(px(n), py(n), r + 5, 0, Math.PI * 2); ctx.stroke(); }
      const box = boxOf.get(n.id);
      if (Math.abs(box.y - box.anchorY) > 5) {
        ctx.strokeStyle = 'rgba(232,228,216,.22)'; ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px(n) + (box.left ? -r : r), py(n));
        ctx.lineTo(box.x + (box.left ? box.tw : 0), box.y - 4);
        ctx.stroke();
      }
      ctx.font = (n.type === 'person' ? '12px' : '11px') + ' "Instrument Sans", sans-serif';
      ctx.fillStyle = 'rgba(7,9,15,.86)'; ctx.fillRect(box.x - 3, box.y - 11, box.tw + 6, 15);
      ctx.fillStyle = hot ? C.bone : 'rgba(232,228,216,.5)';
      ctx.fillText(n.label, box.x, box.y);
    });
  }
  function graphPanel(n) {
    const k = document.getElementById('graph-kind'), t = document.getElementById('graph-title'), s = document.getElementById('graph-sub'), kv = document.getElementById('graph-kv');
    if (!n) { k.textContent = 'SELECT A NODE'; t.textContent = 'The web of days'; s.textContent = L.spans.length + ' spans · ' + GN.filter(x => x.type === 'person').length + ' people · ' + GL.length + ' weighted ties'; kv.innerHTML = ''; return; }
    k.textContent = n.type.toUpperCase(); t.textContent = n.label;
    const ties = GL.filter(l => l.s === n.id || l.t === n.id).sort((a, b) => b.w - a.w);
    s.textContent = ties.length + ' weighted ties';
    const p = L.chat.find(c => c.name === n.label);
    const sp = spanById.get(n.id);
    const rows = [];
    if (p) rows.push(['messages', fmt(p.total)], ['active days', fmt(p.days)], ['first / last', p.first + ' → ' + p.last]);
    if (sp) rows.push(['span', sp.s + ' → ' + sp.e], ['source', sp.src]);
    ties.slice(0, 5).forEach(l => { const other = byId.get(l.s === n.id ? l.t : l.s); rows.push(['tie · ' + other.label, fmt(l.w) + ' msgs']); });
    kv.innerHTML = rows.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
    gReadout.textContent = n.label + ' · ' + ties.length + ' ties';
  }
  function graphHit(x, y) {
    const { w, h } = dims(graphEl), cx = w / 2, cy = h / 2, scale = Math.min(w, h) * .50;
    let best = null, bd = 30;
    GN.forEach(n => { const d = Math.hypot(cx + n.x * scale - x, cy + n.y * scale - y); if (d < Math.max(nodeRadius(n) + 8, bd) && d < bd) { bd = d; best = n; } });
    return best;
  }
  graphEl.addEventListener('pointermove', e => {
    const r = graphEl.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (dragNode) {
      const cx = r.width / 2, cy = r.height / 2, scale = Math.min(r.width, r.height) * .50;
      dragNode.x = (x - cx) / scale; dragNode.y = (y - cy) / scale; relax(30); drawGraph(); return;
    }
    const hit = graphHit(x, y);
    if (hit !== hoverNode) { hoverNode = hit; graphPanel(hit); drawGraph(); }
  });
  graphEl.addEventListener('pointerdown', e => {
    const r = graphEl.getBoundingClientRect(); dragNode = graphHit(e.clientX - r.left, e.clientY - r.top);
    if (dragNode) graphEl.setPointerCapture(e.pointerId);
  });
  graphEl.addEventListener('pointerup', () => { dragNode = null; });
  graphEl.addEventListener('pointerleave', () => { if (!dragNode) { hoverNode = null; graphPanel(null); drawGraph(); } });
  graphPanel(null); drawGraph();

  // ---------- ribbon + beats ----------
  const SPAN_COLORS = { xd: C.sticker, zohaa: '#7FE8C0', nih: C.msg, kasar: C.image, protest: C.video, place: C.file, exhib: '#8FB4FF', ntcc: C.voice, exams: C.slate };
  function drawRibbon() {
    R = prep(ribbonEl);
    const { ctx, w, h } = R;
    ctx.clearRect(0, 0, w, h);
    const top = 30, bot = 48, rows = L.spans.length, rh = (h - top - bot) / rows;
    for (let y = 2024; y <= 2026; y++) {
      const d = dayOf(y + '-01-01'); if (d < dom0 || d > dom1) continue;
      const x = xOf(d, w);
      ctx.strokeStyle = 'rgba(232,228,216,.06)'; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, h - bot); ctx.stroke();
      ctx.fillStyle = C.slate; ctx.font = '10px "JetBrains Mono", monospace'; ctx.fillText(String(y), x + 4, 16);
    }
    L.spans.forEach((sp, i) => {
      const y = top + i * rh;
      ctx.fillStyle = C.slate; ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText(sp.label.toUpperCase(), 4, y + rh * .58);
      const x0 = xOf(Math.max(sp.sd, dom0), w), x1 = xOf(Math.min(sp.ed, dom1), w);
      if (x1 <= x0) return;
      const col = SPAN_COLORS[sp.id] || C.image;
      ctx.fillStyle = col; ctx.globalAlpha = sp.approx ? .3 : .72;
      ctx.fillRect(x0, y + rh * .24, x1 - x0, rh * .48); ctx.globalAlpha = 1;
      if (sp.gap) {
        const gx0 = xOf(sp.gap[0], w), gx1 = xOf(sp.gap[1], w);
        ctx.fillStyle = C.void; ctx.fillRect(gx0, y + rh * .20, gx1 - gx0, rh * .56);
        ctx.strokeStyle = C.bone; ctx.setLineDash([3, 3]); ctx.strokeRect(gx0, y + rh * .20, gx1 - gx0, rh * .56); ctx.setLineDash([]);
      }
      ctx.fillStyle = C.bone; ctx.font = '10px "JetBrains Mono", monospace';
      if (x1 - x0 > 110) ctx.fillText(sp.s + ' → ' + sp.e, x0 + 6, y + rh * .56);
    });
    // beat pin drops
    const axis = h - bot + 18;
    ctx.strokeStyle = 'rgba(232,228,216,.28)'; ctx.beginPath(); ctx.moveTo(PAD.l, axis); ctx.lineTo(w - PAD.r, axis); ctx.stroke();
    L.beats.forEach((b, i) => {
      if (b.d < dom0 || b.d > dom1) return;
      const x = xOf(b.d, w), up = i % 2 === 0;
      ctx.strokeStyle = C.bone; ctx.globalAlpha = .6;
      ctx.beginPath(); ctx.moveTo(x, axis); ctx.lineTo(x, axis + (up ? -12 : 12)); ctx.stroke();
      ctx.fillStyle = b.label.includes('protest') ? C.video : C.bone; ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.arc(x, axis + (up ? -12 : 12), 2.4, 0, Math.PI * 2); ctx.fill();
    });
    if (hoverDay !== null && hoverDay >= dom0 && hoverDay <= dom1) {
      const x = xOf(hoverDay, w);
      ctx.strokeStyle = 'rgba(232,228,216,.6)'; ctx.beginPath(); ctx.moveTo(x, top - 8); ctx.lineTo(x, h - 8); ctx.stroke();
      const tag = longDate(hoverDay);
      ctx.font = '11px "JetBrains Mono", monospace'; const tw = ctx.measureText(tag).width + 16;
      const tx = Math.min(w - tw - 6, Math.max(PAD.l, x + 8));
      ctx.fillStyle = 'rgba(13,18,32,.94)'; ctx.fillRect(tx, 2, tw, 19);
      ctx.strokeStyle = 'rgba(232,228,216,.3)'; ctx.strokeRect(tx, 2, tw, 19);
      ctx.fillStyle = C.bone; ctx.fillText(tag, tx + 8, 15);
    }
  }
  drawRibbon();
  function drawWriting() {
    W = prep(writingEl);
    const { ctx, w, h } = W;
    ctx.clearRect(0, 0, w, h);
    const base = h - 24, maxH = h - 44;
    ctx.strokeStyle = 'rgba(232,228,216,.18)'; ctx.beginPath(); ctx.moveTo(PAD.l, base); ctx.lineTo(w - PAD.r, base); ctx.stroke();
    for (let y = 2024; y <= 2026; y++) {
      const d = dayOf(y + '-01-01'); if (d < dom0 || d > dom1) continue;
      const x = xOf(d, w);
      ctx.strokeStyle = 'rgba(232,228,216,.05)'; ctx.beginPath(); ctx.moveTo(x, 8); ctx.lineTo(x, base); ctx.stroke();
      ctx.fillStyle = C.slate; ctx.font = '10px "JetBrains Mono", monospace'; ctx.fillText(String(y), x + 4, h - 6);
    }
    L.journal.forEach(j => {
      const [d, title, tags, len] = j;
      if (d < dom0 || d > dom1) return;
      const bh = 10 + Math.min(maxH - 10, Math.log10((len || 20) + 1) * 34);
      const x = xOf(d, w);
      ctx.fillStyle = title ? C.bone : C.journal;
      ctx.globalAlpha = title ? .92 : .62;
      ctx.fillRect(x, base - bh, title ? 2.5 : 1.8, bh);
      ctx.globalAlpha = 1;
    });
    if (hoverDay !== null && hoverDay >= dom0 && hoverDay <= dom1) {
      const x = xOf(hoverDay, w);
      ctx.strokeStyle = 'rgba(232,228,216,.6)'; ctx.beginPath(); ctx.moveTo(x, 6); ctx.lineTo(x, base + 4); ctx.stroke();
      const jr = journalByDay.get(hoverDay);
      if (jr) {
        ctx.fillStyle = C.bone; ctx.font = '12px "Instrument Serif", Georgia, serif';
        const label = jr.find(x => x[1])?.[1] || 'untitled entry';
        const tw = ctx.measureText(label).width + 14;
        const tx = Math.min(w - tw - 6, Math.max(PAD.l, x + 8));
        ctx.fillStyle = 'rgba(13,18,32,.94)'; ctx.fillRect(tx, 2, tw, 20);
        ctx.fillStyle = C.bone; ctx.fillText(label, tx + 7, 16);
      }
    }
  }
  drawWriting();
  const wlist = document.getElementById('writing-list');
  wlist.innerHTML = L.journal.filter(j => j[1] || j[2]).map(j =>
    `<div class="wrow" data-d="${j[0]}"><span class="wd">${iso(j[0])}</span><span class="wt">${j[1] || 'Untitled'}</span>${j[2] ? `<span class="wg">${j[2]}</span>` : ''}</div>`
  ).join('');
  wlist.querySelectorAll('.wrow').forEach(el => el.addEventListener('pointerenter', () => setHover(+el.dataset.d, 'writing')));
  wlist.addEventListener('pointerleave', () => setHover(null, 'leave'));

  // ---------- voices ----------
  const voicesEl = document.getElementById('voices');
  const voicesWrap = document.getElementById('voices-wrap');
  function drawVoices() {
    if (!voicesEl) return;
    W = prep(voicesEl);
    const { ctx, w, h } = W;
    ctx.clearRect(0, 0, w, h);
    const base = h - 24, maxH = h - 42;
    ctx.strokeStyle = 'rgba(232,228,216,.18)'; ctx.beginPath(); ctx.moveTo(PAD.l, base); ctx.lineTo(w - PAD.r, base); ctx.stroke();
    for (let y = 2024; y <= 2026; y++) {
      const d = dayOf(y + '-01-01'); if (d < dom0 || d > dom1) continue;
      const x = xOf(d, w);
      ctx.strokeStyle = 'rgba(232,228,216,.05)'; ctx.beginPath(); ctx.moveTo(x, 8); ctx.lineTo(x, base); ctx.stroke();
      ctx.fillStyle = C.slate; ctx.font = '10px "JetBrains Mono", monospace'; ctx.fillText(String(y), x + 4, h - 6);
    }
    const inView = voiceMatches.filter(v => v[0] >= dom0 && v[0] <= dom1);
    ctx.fillStyle = C.voice;
    inView.forEach(v => {
      const bh = 4 + Math.min(maxH - 4, Math.log10((v[2] || 1) + 1) * 36);
      ctx.globalAlpha = voiceMatches === V ? .52 : .92;
      ctx.fillRect(xOf(v[0], w), base - bh, 1.8, bh);
    });
    ctx.globalAlpha = 1;
    if (hoverDay !== null && hoverDay >= dom0 && hoverDay <= dom1) {
      const x = xOf(hoverDay, w);
      ctx.strokeStyle = 'rgba(232,228,216,.6)'; ctx.beginPath(); ctx.moveTo(x, 6); ctx.lineTo(x, base + 4); ctx.stroke();
      const list = voiceByDay.get(hoverDay);
      if (list && list.length) {
        ctx.fillStyle = C.voice; ctx.font = '12px "Instrument Serif", Georgia, serif';
        const label = (list.find(v => v[3] && v[3].slice(0, 1) !== '[')?.[3] || `${list.length} voice notes`).slice(0, 64);
        const tw = ctx.measureText(label).width + 14;
        const tx = Math.min(w - tw - 6, Math.max(PAD.l, x + 8));
        ctx.fillStyle = 'rgba(13,18,32,.94)'; ctx.fillRect(tx, 2, tw, 20);
        ctx.fillStyle = C.bone; ctx.fillText(label, tx + 7, 16);
      }
    }
  }
  drawVoices();
  voicesWrap.addEventListener('pointermove', e => {
    stopPlay();
    const r = voicesWrap.getBoundingClientRect();
    setHover(dayOfX(clamp(e.clientX - r.left, PAD.l, r.width - PAD.r), r.width), 'voices');
  });
  voicesWrap.addEventListener('pointerleave', () => setHover(null, 'leave'));

  const voiceSearch = document.getElementById('voice-search');
  const voiceReset = document.getElementById('voices-reset');
  const voiceResults = document.getElementById('voices-results');
  const voiceSummary = document.getElementById('voice-summary');
  const LOCAL_FILES = location.protocol === 'file:';
  const audioNote = document.getElementById('voice-audio-note');
  if (audioNote) audioNote.hidden = LOCAL_FILES;
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function hl(s, q) {
    const e = esc(s);
    if (!q) return e;
    const parts = q.trim().split(/\s+/).filter(Boolean).map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!parts.length) return e;
    try { return e.replace(new RegExp('(' + parts.join('|') + ')', 'gi'), '<mark>$1</mark>'); }
    catch (_) { return e; }
  }
  function renderVoices() {
    const q = voiceSearch ? voiceSearch.value.trim() : '';
    const ql = q.toLowerCase();
    voiceMatches = ql ? V.filter(v => v[3] && v[3].toLowerCase().includes(ql) || v[1].toLowerCase().includes(ql)) : V;
    drawVoices();
    if (!voiceSummary) return;
    const shown = voiceMatches.slice().reverse().slice(0, 100);
    const totalSec = Math.round(voiceMatches.reduce((s, v) => s + (v[2] || 0), 0));
    const durLabel = totalSec < 60 ? `${totalSec} sec of audio` : `${fmt(Math.round(totalSec / 60))} min of audio`;
    voiceSummary.innerHTML = `${fmt(voiceMatches.length)} of ${fmt(V.length)} transcribed notes · ${durLabel}` + (q ? ` · matching "${esc(q)}"` : '') + (voiceMatches.length > 100 ? ' · showing latest 100' : '');
    voiceResults.innerHTML = shown.map(v => {
      const src = v[6] || '';
      return `<div class="vrow" data-d="${v[0]}"><div class="vmeta"><b>${iso(v[0])}</b>${Math.round(v[2] || 0)}s${v[7] ? '<br>' + esc(v[7]) : ''}<br>${esc(v[4] || '')}<br>${esc((v[5] || '').replace('ggml-', ''))}</div><div class="vtext">${hl(v[3] || '[no speech]', q)}</div><div class="vfile"><span>${esc(v[1])}</span>${LOCAL_FILES && src ? `<button class="vplay" data-src="${esc(src)}">play audio</button>` : ''}</div></div>`;
    }).join('') || '<div class="mono" style="padding:20px 4px">no matches</div>';
    voiceResults.querySelectorAll('.vrow').forEach(el => el.addEventListener('pointerenter', () => setHover(+el.dataset.d, 'voices')));
    voiceResults.querySelectorAll('.vplay').forEach(btn => btn.addEventListener('click', () => {
      let a = document.getElementById('voice-audio');
      if (!a) { a = document.createElement('audio'); a.id = 'voice-audio'; document.body.appendChild(a); }
      a.src = btn.dataset.src; a.play().catch(() => {});
    }));
    voiceResults.addEventListener('pointerleave', () => setHover(null, 'leave'), { once: false });
  }
  if (voiceSearch) voiceSearch.addEventListener('input', renderVoices);
  if (voiceReset) voiceReset.addEventListener('click', () => { if (voiceSearch) voiceSearch.value = ''; renderVoices(); });
  renderVoices();

  // ---------- lexicon: what the voice notes actually say ----------
  const lexEl = document.getElementById('lexicon');
  const lexWrap = document.getElementById('lexicon-wrap');
  const lexTip = document.getElementById('lexicon-tip');
  const lexReadout = document.getElementById('lexicon-readout');
  const lexStrip = document.getElementById('lexicon-strip');
  const STOP = new Set(('the and for with you are not but have this that from they was were will would can could ' +
    'about into over after before just like very more much some any all one two three get got going come ' +
    'say said knows know think really okay ok yes no yeah hon acha accha theek thaik hai hain tha thi the ' +
    'ka ki ke ko me mein se par pe aur ya hi he voh woh mera meri mere tum tumhaara aap aapka apna ' +
    'bhi toh to too ab phir bas bata batao kar karna kara hua hue nahin nahi mat re raha rahi rahe ' +
    'ho hoga hogi honge ladka ladki log yahan wahan sab kuch kisi kisko kya kaise kitna jab tab ' +
    'ek do teen char paanch chhe saat aath das abhi kal aaj kal kaafii bilkul waise aisa uska unka ' +
    'i a it in on of to is be at as by an or we he she my your our their so if up out then than ' +
    'there here what which who whom whose when where why how').split(/\s+/));

  let lexNodes = [], lexEdges = [], lexFilter = 'all', lexSpin = false, lexAngle = 0;
  let hoverWord = null, dragLex = null, lexSuppressClick = false;
  const lexYearColor = d => {
    const s = iso(d), y = Number(s.slice(0, 4)), mo = Number(s.slice(5, 7));
    if (y < 2025) return C.doc;
    if (y === 2025) return C.file;
    if (mo <= 3) return C.sticker;
    if (mo <= 6) return C.file;
    if (mo <= 9) return C.image;
    return C.voice;
  };
  function buildLexicon() {
    const rows = V.filter(v => {
      if (!v[3]) return false;
      if (lexFilter === '2026') return v[0] >= dayOf('2026-01-01');
      if (lexFilter === '60') return v[0] >= L.meta.maxDay - 60;
      if (lexFilter === 'protest') return v[0] >= dayOf('2026-07-14') && v[0] <= dayOf('2026-07-27');
      return true;
    });
    const counts = new Map(), days = new Map(), samples = new Map(), pairs = new Map();
    rows.forEach(v => {
      const toks = [...new Set((v[3].toLowerCase().match(/[a-z']{2,}/g) || [])
        .filter(w => w.length > 2 && !STOP.has(w)))].slice(0, 10);
      toks.forEach(w => {
        counts.set(w, (counts.get(w) || 0) + 1);
        if (!days.has(w)) days.set(w, []);
        days.get(w).push(v[0]);
        if (!samples.has(w)) samples.set(w, v[3].trim().slice(0, 180));
      });
      for (let i = 0; i < toks.length; i++) for (let j = i + 1; j < toks.length; j++) {
        const key = toks[i] < toks[j] ? toks[i] + '\u0001' + toks[j] : toks[j] + '\u0001' + toks[i];
        pairs.set(key, (pairs.get(key) || 0) + 1);
      }
    });
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 84);
    const rank = new Map(top.map(([w], i) => [w, i]));
    lexNodes = top.map(([word, count], i) => {
      const ds = days.get(word);
      const dayHist = new Map();
      ds.forEach(d => dayHist.set(d, (dayHist.get(d) || 0) + 1));
      const peakDay = [...dayHist.entries()].sort((a, b) => b[1] - a[1])[0][0];
      return { word, count, rank: i, first: Math.min(...ds), last: Math.max(...ds),
               peakDay, color: lexYearColor(Math.min(...ds)), sample: samples.get(word),
               x: 0, y: 0, size: 0, links: [] };
    });
    lexEdges = [];
    pairs.forEach((w, key) => {
      const [a, b] = key.split('\u0001');
      if (!rank.has(a) || !rank.has(b) || w < 2) return;
      const A = lexNodes[rank.get(a)], B = lexNodes[rank.get(b)];
      lexEdges.push({ a: A, b: B, w });
      A.links.push({ node: B, w }); B.links.push({ node: A, w });
    });
    lexEdges.sort((a, b) => b.w - a.w);
    lexEdges = lexEdges.slice(0, 170);
    lexNodes.forEach(n => n.links.sort((a, b) => b.w - a.w));
    if (lexStrip) lexStrip.innerHTML = lexNodes.slice(0, 16).map(n =>
      `<button data-w="${esc(n.word)}">${esc(n.word)} <span style="opacity:.55">${n.count}</span></button>`).join('');
    if (lexStrip) lexStrip.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      if (voiceSearch) voiceSearch.value = b.dataset.w;
      renderVoices();
      document.getElementById('s-voices').scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth' });
    }));
    if (lexReadout) lexReadout.innerHTML = `${fmt(lexNodes.length)} words <span>· ${fmt(rows.length)} notes in view · threads = words in the same note</span>`;
  }
  function drawLexicon() {
    if (!lexEl) return;
    const { ctx, w, h } = prep(lexEl);
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, R = Math.min(w * 0.44, h * 0.46);
    const focus = hoverWord ? lexNodes.find(n => n.word === hoverWord) : null;
    const neighbors = focus ? new Set([focus.word, ...focus.links.slice(0, 8).map(l => l.node.word)]) : null;
    // faint radar rings
    ctx.strokeStyle = 'rgba(232,228,216,.055)'; ctx.lineWidth = 1;
    [0.35, 0.68, 1].forEach(f => { ctx.beginPath(); ctx.arc(cx, cy, R * f, 0, Math.PI * 2); ctx.stroke(); });
    // phyllotaxis positions
    const GOLD = Math.PI * (3 - Math.sqrt(5));
    lexNodes.forEach((n, i) => {
      const rad = R * Math.pow((i + 1.8) / (lexNodes.length + 2), 0.40);
      const a = i * GOLD + lexAngle;
      n.x = cx + Math.cos(a) * rad;
      n.y = cy + Math.sin(a) * rad;
      n.size = 10 + Math.min(16, Math.log(n.count + 1) * 3.0 - (i < 6 ? 0 : i * 0.04));
    });
    // co-occurrence threads
    lexEdges.forEach(e => {
      const on = focus ? (e.a.word === focus.word || e.b.word === focus.word) : false;
      ctx.beginPath();
      ctx.moveTo(e.a.x, e.a.y); ctx.lineTo(e.b.x, e.b.y);
      ctx.strokeStyle = on ? 'rgba(199,125,255,.58)' : 'rgba(199,125,255,.14)';
      ctx.lineWidth = on ? 1.35 : Math.min(1.2, 0.4 + e.w * 0.06);
      ctx.stroke();
    });
    // words
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    lexNodes.slice().reverse().forEach(n => {
      const dim = focus && !neighbors.has(n.word);
      ctx.globalAlpha = dim ? 0.16 : (n.word === hoverWord ? 1 : 0.88);
      ctx.fillStyle = n.word === hoverWord ? C.bone : n.color;
      ctx.font = `${n.size.toFixed(1)}px "Instrument Serif", Georgia, serif`;
      ctx.fillText(n.word, n.x, n.y);
    });
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = C.slate; ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillText('size = how often said  ·  colour = when first heard (spring → winter 2026)  ·  click a word to search the tapes', 14, h - 12);
    if (hoverDay !== null) {
      const byDay = lexNodes.find(n => n.peakDay === hoverDay);
      if (byDay) { ctx.strokeStyle = 'rgba(232,228,216,.3)'; ctx.beginPath(); ctx.arc(byDay.x, byDay.y, byDay.size * 0.9 + 6, 0, Math.PI * 2); ctx.stroke(); }
    }
  }
  if (lexEl && lexWrap) {
    buildLexicon();
    drawLexicon();
    function lexHit(e) {
      const r = lexWrap.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      return { x, y, r, node: lexNodes.find(n => Math.hypot(n.x - x, n.y - y) <= Math.max(n.size * 0.68, 11)) || null };
    }
    lexWrap.addEventListener('pointermove', e => {
      if (dragLex) {
        const dx = e.clientX - dragLex.x;
        if (Math.abs(dx) > 3) { dragLex.moved = true; lexSuppressClick = true; lexAngle += dx * 0.006; drawLexicon(); }
        return;
      }
      stopPlay();
      const hit = lexHit(e);
      if (hit.node !== null || hoverWord) {
        hoverWord = hit.node ? hit.node.word : null;
        drawLexicon();
        if (hit.node) {
          lexTip.innerHTML = `<div class="lw">${esc(hit.node.word)}</div><div class="lm">${hit.node.count} notes · ${iso(hit.node.first)} → ${iso(hit.node.last)}</div><div class="lq">${esc(hit.node.sample || '')}</div>`;
          lexTip.style.left = clamp(hit.x + 14, 6, hit.r.width - 290) + 'px';
          lexTip.style.top = clamp(hit.y - 30, 6, hit.r.height - 150) + 'px';
          lexTip.classList.add('on');
          setHover(hit.node.peakDay, 'lexicon');
        } else { lexTip.classList.remove('on'); setHover(null, 'leave'); }
      }
    });
    lexWrap.addEventListener('pointerdown', e => { dragLex = { x: e.clientX, moved: false }; lexSuppressClick = false; });
    window.addEventListener('pointerup', () => { dragLex = null; });
    lexWrap.addEventListener('pointerleave', () => { hoverWord = null; lexTip.classList.remove('on'); drawLexicon(); setHover(null, 'leave'); });
    lexWrap.addEventListener('click', e => {
      if (lexSuppressClick) { lexSuppressClick = false; return; }
      const hit = lexHit(e);
      if (hit.node && voiceSearch) {
        voiceSearch.value = hit.node.word; renderVoices();
        document.getElementById('s-voices').scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth' });
      }
    });
    document.getElementById('lexicon-controls').querySelectorAll('[data-lex]').forEach(b => b.addEventListener('click', () => {
      lexFilter = b.dataset.lex;
      document.getElementById('lexicon-controls').querySelectorAll('[data-lex]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      hoverWord = null; lexTip.classList.remove('on');
      buildLexicon(); drawLexicon();
    }));
    const spinBtn = document.getElementById('lex-spin');
    spinBtn.addEventListener('click', () => {
      lexSpin = !lexSpin; spinBtn.setAttribute('aria-pressed', String(lexSpin));
      if (lexSpin && !REDUCED) (function spin() { if (!lexSpin) return; lexAngle += 0.0022; drawLexicon(); requestAnimationFrame(spin); })();
    });
  }

  const beatsEl = document.getElementById('beats');
  beatsEl.innerHTML = L.beats.map(b => `<div class="beat" data-d="${b.d}"><span class="bd">${b.src && b.src.includes('user') ? '' : ''}${iso(b.d)}</span><span class="bl">${b.label}</span><span class="bs">${b.src}</span></div>`).join('');
  beatsEl.querySelectorAll('.beat').forEach(el => el.addEventListener('pointerenter', () => setHover(+el.dataset.d, 'beat')));
  beatsEl.addEventListener('pointerleave', () => setHover(null, 'leave'));

  // ---------- gaps ----------
  const gapData = [
    ['Three Sep – eleven Oct 2026', 'No messages exist in either Niharika export for these 39 days. Contact resumes on 12 Oct. The gap is shown as a dashed hole in the span ribbon.'],
    [`${fmt(V.length)} of 10,430 voice notes`, V.length ? 'Transcribed locally on the RX 6600 with Whisper Hindi2Hinglish. Search them in The voices above; the rest are queued.' : 'Voice notes remain as dated PTT artifacts in the Android copy; local transcription is running.'],
    ['The sealed database', 'msgstore.db.crypt14 is unreadable after the factory reset: the 64-character key lived only on the phone. Drive hides the backup behind a delete-only control.'],
    ['22 July 2026, 470 artifacts', 'A large media spike the day after the protest. Samples are not protest material; the cause is unexplained.'],
    ['Six dark years', '2019–2023 holds six events total. The digital record begins in earnest in 2024.'],
    ['One illegible list', 'A handwritten list photographed inside the 20 July edit could not be read at full resolution.'],
  ];
  document.getElementById('gaps').innerHTML = gapData.map(([t, d]) => `<div class="gap"><dt>${t}</dt><dd>${d}</dd></div>`).join('');

  // ---------- resize ----------
  let rt;
  window.addEventListener('resize', () => {
    clearTimeout(rt); rt = setTimeout(() => { drawFieldBase(); drawFieldFx(null); drawSeismo(); drawClock(); drawGraph(); drawRibbon(); drawWriting(); drawVoices(); if (typeof drawLexicon === 'function') drawLexicon(); }, 120);
  });
})();
