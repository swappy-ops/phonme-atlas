// Full-mine harvest for the life timeline site (v2 - fixed chat + daybook parsers)
const fs = require('fs');
const path = require('path');

const OUT = __dirname;
const TMP = path.join(__dirname, 'sources');

// ---------- helpers ----------
const day0 = Date.UTC(2019, 6, 1); // 2019-07-01
const toDay = (y, m, d) => Math.round((Date.UTC(y, m - 1, d) - day0) / 86400000);
const dayStr = (n) => new Date(day0 + n * 86400000).toISOString().slice(0, 10);
const parseDay = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); return m ? toDay(+m[1], +m[2], +m[3]) : null; };

function readCsv(file) {
  const txt = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const lines = txt.split(/\r?\n/).filter(Boolean);
  const rows = [];
  const re = /^"([^"]*)","([^"]*)","([^"]*)","([^"]*)","([^"]*)"/;
  for (let i = 1; i < lines.length; i++) {
    const m = re.exec(lines[i]);
    if (m) rows.push({ Path: m[1], Size: +m[2], MTime: m[3], Created: m[4], Hash: m[5] });
  }
  return rows;
}

// proper CSV record parser (quoted fields with embedded newlines and "" escapes)
function parseCsvRecords(txt) {
  const recs = [];
  let field = '', row = [], inQ = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (inQ) {
      if (ch === '"') { if (txt[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); recs.push(row); row = []; field = ''; }
    else if (ch !== '\r') field += ch;
  }
  if (field.length || row.length) { row.push(field); recs.push(row); }
  return recs;
}

// ---------- 1. file events ----------
const CATS = ['AMITY', 'ZOHA-CLUB', 'PROJECTS', 'LIBRARY', 'PEOPLE-CHATS', 'MEDIA', 'STUDIO', 'ENTERTAINMENT', 'APPS', 'ARCHIVES', 'INBOX', 'INDEX', 'OTHER'];
const catId = (c) => { const i = CATS.indexOf(c); return i < 0 ? CATS.length - 1 : i; };
const events = [];
const K = { F: 0, I: 1, V: 2, P: 3, S: 4, D: 5, J: 7 };

const mediaRe = /(IMG|VID|PTT|AUD|STK|DOC)-(\d{8})-/;
const extV = /\.(mp4|mkv|mov|avi|webm|3gp|m4a|wav|mp3|flac)$/i;
const extI = /\.(jpg|jpeg|png|gif|webp|bmp|heic)$/i;

let fcount = 0;
for (const r of readCsv(path.join(TMP, 'phonme-manifest.csv'))) {
  if (/^D:\\phonme\\(Android|99-DUPES|Documents)\\/i.test(r.Path)) continue;
  const rel = r.Path.replace(/^D:\\phonme\\/, '');
  const bucket = rel.includes('\\') ? rel.split('\\')[0] : 'OTHER';
  const clean = bucket.replace(/^\d+-/, '').toUpperCase();
  let c = CATS.includes(clean) ? clean : (bucket === '00-INDEX' ? 'INDEX' : bucket === '00-INBOX' ? 'INBOX' : 'OTHER');
  let d = null;
  const tok = /(\d{8})/.exec(path.basename(r.Path));
  if (tok) { const s = tok[1]; const dd = toDay(+s.slice(0, 4), +s.slice(4, 6), +s.slice(6, 8)); if (dd >= 0 && dd < 3000) d = dd; }
  if (d === null && /^\d{4}-\d{2}-\d{2}/.test(r.MTime)) d = parseDay(r.MTime);
  if (d === null || d < 0) continue;
  const base = path.basename(r.Path);
  let kind = K.F;
  if (/sticker/i.test(r.Path)) kind = K.S;
  else if (extV.test(base)) kind = K.V;
  else if (extI.test(base)) kind = K.I;
  events.push([d, kind, catId(c)]);
  fcount++;
}

let acount = 0;
for (const r of readCsv(path.join(TMP, 'android-manifest.csv'))) {
  const m = mediaRe.exec(r.Path);
  if (!m) continue;
  const s = m[2];
  const d = toDay(+s.slice(0, 4), +s.slice(4, 6), +s.slice(6, 8));
  if (d < 0 || d > 3000) continue;
  let kind = K.F;
  const t = m[1];
  if (t === 'IMG') kind = K.I;
  else if (t === 'VID') kind = K.V;
  else if (t === 'PTT' || t === 'AUD') kind = K.P;
  else if (t === 'STK') kind = K.S;
  else if (t === 'DOC') kind = K.D;
  events.push([d, kind, -1]);
  acount++;
}

// ---------- 2. writing / daybook journal (merged + deduped) ----------
const MON = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
function parseWritingDate(s) {
  if (!s) return null;
  let d = parseDay(s);
  if (d !== null) return d;
  const m = /^([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d{4})/.exec(s);
  if (m && MON[m[1]]) return toDay(+m[3], MON[m[1]], +m[2]);
  return null;
}
const writing = new Map(); // text-key -> {d, title, tags}
function addWriting(dateStr, title, text, tags) {
  const d = parseWritingDate(dateStr);
  if (d === null || d < 0 || d > 3000) return;
  const key = (text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!key) return;
  const cur = writing.get(key);
  if (!cur || (tags && !cur.tags)) writing.set(key, { d, title: (title || '').replace(/\s+/g, ' ').trim().slice(0, 60), tags: (tags || '').replace(/\s+/g, ' ').trim().slice(0, 80), text: key, len: (text || '').length });
}
const dbTxt = fs.readFileSync(path.join(TMP, 'daybook1-entries.csv'), 'utf8').replace(/^\uFEFF/, '');
const dbRecs = parseCsvRecords(dbTxt);
for (let i = 1; i < dbRecs.length; i++) {
  const row = dbRecs[i];
  if (row.length < 3) continue;
  addWriting(row[0], row[1], row[2], '');
}
const incDir = path.join(TMP, 'writing-exports');
if (fs.existsSync(incDir)) for (const file of fs.readdirSync(incDir).filter(f => f.endsWith('.csv'))) {
  const recs = parseCsvRecords(fs.readFileSync(path.join(incDir, file), 'utf8').replace(/^\uFEFF/, ''));
  const h = recs[0]; if (!h) continue;
  const ix = (name) => h.indexOf(name);
  for (const row of recs.slice(1)) {
    if (!row.join('').trim()) continue;
    addWriting(row[ix('date')] || row[ix('createdAt')], row[ix('title')] || '', row[ix('data')] || '', ix('tags') >= 0 ? row[ix('tags')] : '');
  }
}
const journal = [];
let jcount = 0;
for (const w of writing.values()) {
  events.push([w.d, K.J, -1]);
  journal.push([w.d, w.title, w.tags, w.len]);
  jcount++;
}
journal.sort((a, b) => a[0] - b[0]);

// ---------- 3. chats ----------
const CHATS = [
  { file: 'D:/phonme/00-INDEX/nihari-sep-dec/WhatsApp Chat with Nihari.txt', who: 'Niharika', upto: '2026-12-15' },
  { file: 'D:/phonme/00-INDEX/nihari-analysis/WhatsApp Chat with Nihari.txt', who: 'Niharika', from: '2026-12-16' },
  { file: 'D:/phonme/05-PEOPLE-CHATS/WhatsApp Chat with rishika.txt', who: 'Rishika' },
  { file: 'D:/phonme/05-PEOPLE-CHATS/WhatsApp Chat with Zoha Amity.txt', who: 'Zoha (Amity)' },
  { file: 'D:/phonme/02-ZOHA-CLUB/zoha/WhatsApp Chat with Zoha.txt', who: 'Zoha (club)' },
  { file: 'D:/phonme/05-PEOPLE-CHATS/_chat.txt', who: 'Yaman', fmt: 'B' },
  { file: 'D:/phonme/05-PEOPLE-CHATS/Download/DOC-20251011-WA0001/WhatsApp Chat with Khushayy.txt', who: 'Khushayy' },
  { file: 'D:/phonme/05-PEOPLE-CHATS/Download/WhatsApp Chat with Priyansh.txt', who: 'Priyansh' },
  { file: 'D:/phonme/05-PEOPLE-CHATS/Download/WhatsApp Chat with Hena.txt', who: 'Hena' },
];
const reA = /^(\d{2})\/(\d{2})\/(\d{2}),\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/;
const reB = /^\[(\d{4})\/(\d{1,2})\/(\d{1,2}),\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\]/;
const chatAgg = {}; // who -> Map(day -> {total, swappy, swappyHour[24], hour[24]})
let msgTotal = 0;
for (const ch of CHATS) {
  if (!fs.existsSync(ch.file)) { console.log('MISSING CHAT', ch.file); continue; }
  const txt = fs.readFileSync(ch.file, 'utf8');
  const lines = txt.split(/\r?\n/);
  const agg = chatAgg[ch.who] || (chatAgg[ch.who] = new Map());
  for (const line of lines) {
    let y, mo, d, h, tail;
    if (ch.fmt === 'B') {
      const m = reB.exec(line); if (!m) continue;
      y = +m[1]; mo = +m[2]; d = +m[3]; h = +m[4];
      tail = line.slice(m[0].length).replace(/^[\s\uFFFD?_]+/, '').replace(/^-\s*/, '');
    } else {
      const m = reA.exec(line); if (!m) continue;
      d = +m[1]; mo = +m[2]; y = 2000 + +m[3]; h = +m[4];
      tail = line.slice(m[0].length);
      // am/pm may sit between time and the " - sender" part, with junk chars
      const apm = /([ap])[\._]?m?/i.exec(tail.slice(0, 7));
      if (apm) { const ap = apm[1].toLowerCase(); if (ap === 'p' && h < 12) h += 12; if (ap === 'a' && h === 12) h = 0; }
      tail = tail.replace(/^[^\w]+/, '').replace(/^(am|pm)\s*-\s*/i, '').replace(/^-\s*/, '');
    }
    if (/Messages and calls are end-to-end encrypted/i.test(tail)) continue;
    const day = toDay(y, mo, d);
    if (day < 0 || day > 3000) continue;
    const ds = dayStr(day);
    if (ch.upto && ds > ch.upto) continue;
    if (ch.from && ds < ch.from) continue;
    const colon = tail.indexOf(':');
    const sender = colon > 0 && colon < 40 ? tail.slice(0, colon).trim() : '?';
    let e = agg.get(day);
    if (!e) { e = { total: 0, swappy: 0, hour: new Array(24).fill(0), swappyHour: new Array(24).fill(0) }; agg.set(day, e); }
    e.total++; e.hour[h]++;
    if (/^swappy$/i.test(sender)) { e.swappy++; e.swappyHour[h]++; }
    msgTotal++;
  }
}

const people = [];
const perPersonDay = {};
for (const [who, agg] of Object.entries(chatAgg)) {
  const days = new Map(); const hour = new Array(24).fill(0); const hourSelf = new Array(24).fill(0); let total = 0;
  for (const [day, e] of agg) { days.set(day, e.total); total += e.total; for (let h = 0; h < 24; h++) { hour[h] += e.hour[h]; hourSelf[h] += e.swappyHour[h]; } }
  const hourOther = hour.map((v, h) => v - hourSelf[h]);
  people.push({ name: who, total, days: days.size, first: dayStr(Math.min(...days.keys())), last: dayStr(Math.max(...days.keys())), hour, hourSelf, hourOther });
  perPersonDay[who] = days;
}
// self curve: own messages across all chats
{
  const days = new Map(); const hour = new Array(24).fill(0); let total = 0;
  for (const agg of Object.values(chatAgg)) for (const [day, e] of agg) {
    if (e.swappy) days.set(day, (days.get(day) || 0) + e.swappy);
    total += e.swappy;
    for (let h = 0; h < 24; h++) hour[h] += e.swappyHour[h];
  }
  people.unshift({ name: 'Swappy (self)', total, days: days.size, first: dayStr(Math.min(...days.keys())), last: dayStr(Math.max(...days.keys())), hour, hourSelf: hour, hourOther: new Array(24).fill(0), self: true });
  perPersonDay['Swappy (self)'] = days;
}
people.sort((a, b) => b.total - a.total);

// ---------- 4. spans + beats (curated, vault-verified) ----------
const spans = [
  { id: 'xd', label: 'XD Club arc', s: '2025-10-15', e: '2026-08-06', src: 'XD Operations note' },
  { id: 'zohaa', label: 'Zoha Amity chat', s: '2025-10-15', e: '2026-01-15', src: 'export' },
  { id: 'nih', label: 'Niharika: contact', s: '2026-02-17', e: '2026-12-25', src: 'both exports', gap: ['2026-09-03', '2026-10-11'] },
  { id: 'kasar', label: 'Kasar residency', s: '2026-05-17', e: '2026-08-28', src: 'Kasar notes; residency from 05-22' },
  { id: 'protest', label: 'Protest week', s: '2026-07-19', e: '2026-07-21', src: 'protest dossier' },
  { id: 'place', label: 'Placement sprint', s: '2026-08-22', e: '2026-09-03', src: '01-AMITY files' },
  { id: 'exhib', label: 'Portfolio exhibition', s: '2026-09-11', e: '2026-09-12', src: 'canvas beat' },
  { id: 'ntcc', label: 'NTCC', s: '2026-12-14', e: '2026-12-25', src: 'Life Timeline' },
  { id: 'exams', label: 'Exams (approx)', s: '2026-04-01', e: '2026-04-30', approx: true, src: 'Life Timeline' },
];
const beats = [
  ['2025-10-15', 'Zoha certificate thread begins', 'Zoha Amity export'],
  ['2025-12-19', 'XD election: co-presidents Zoha & Himanshi, Swapnil secretary', 'XD Operations note'],
  ['2025-12-22', 'Prabal screening', 'XD Operations note'],
  ['2026-01-08', 'Quiz 1', 'XD Operations note'],
  ['2026-02-07', 'VC-approval fracture', 'Life Timeline'],
  ['2026-02-17', 'First message from Niharika', 'Niharika export'],
  ['2026-02-24', 'UXism / Sreekanth meeting', 'Life Timeline'],
  ['2026-05-14', 'Convocation skipped (2-guest limit)', 'Life Timeline'],
  ['2026-05-17', 'Kasar decision', 'Life Timeline'],
  ['2026-05-22', 'Bus poem, residency begins', 'user-confirmed'],
  ['2026-06-05', 'Client final: stars-pines / guest portal', 'canvas'],
  ['2026-06-14', 'Kasar Commons roadmap (field reportage)', 'kasar_commons note'],
  ['2026-06-18', 'Client final: guest portal v3', 'canvas'],
  ['2026-06-23', 'NOC', 'canvas'],
  ['2026-07-20', 'Sansad Marg protest, injury, hospital', 'protest dossier'],
  ['2026-08-22', 'Placement sprint starts', 'canvas'],
  ['2026-09-01', 'portfolio_obervatory pushed to github', '01-AMITY files'],
  ['2026-09-11', 'Portfolio exhibition', 'canvas'],
  ['2026-10-12', 'Niharika contact resumes', 'transfer export'],
  ['2026-11-17', 'Portfolio deadline', 'canvas'],
  ['2026-12-14', 'NTCC starts', 'Life Timeline'],
  ['2026-12-25', 'Dump categorised, phone reset', 'this project'],
].map(([d, label, src]) => ({ d: parseDay(d), label, src }));

// ---------- 5. graph ----------
const nodes = []; const links = [];
people.forEach((p, i) => { if (!p.self) nodes.push({ id: 'p' + i, label: p.name, type: 'person', total: p.total }); });
spans.forEach(s => nodes.push({ id: s.id, label: s.label, type: 'project', size: 1 }));
for (const sp of spans) {
  const s = parseDay(sp.s), e = parseDay(sp.e);
  people.forEach((p, i) => {
    if (p.self) return;
    const days = perPersonDay[p.name]; if (!days) return;
    let w = 0;
    for (const [day, n] of days) if (day >= s && day <= e) w += n;
    if (w > 50) links.push({ s: 'p' + i, t: sp.id, w });
  });
}
const catProj = { 'ZOHA-CLUB': 'xd', 'PROJECTS': 'kasar', 'AMITY': 'place', 'PEOPLE-CHATS': 'zohaa' };
{
  const counts = {};
  for (const [d, k, c] of events) { const pr = catProj[CATS[c]]; if (pr && k <= 5) counts[pr] = (counts[pr] || 0) + 1; }
  for (const [pr, n] of Object.entries(counts)) if (n > 20) { links.push({ s: 'files', t: pr, w: Math.round(n / 10) }); }
  nodes.push({ id: 'files', label: 'Dump files', type: 'source', size: 2 });
}

// ---------- 6. assemble ----------
const eventsSorted = events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const maxDay = Math.max(...eventsSorted.map(e => e[0]), ...beats.map(b => b.d));
const minDay = Math.min(...eventsSorted.map(e => e[0]));
const chatSeries = people.map(p => {
  const m = perPersonDay[p.name] || new Map();
  return { name: p.name, self: !!p.self, pairs: Array.from(m.entries()).sort((a, b) => a[0] - b[0]), hour: p.hour, hourSelf: p.hourSelf, hourOther: p.hourOther, total: p.total, first: p.first, last: p.last, days: p.days };
});

const LIFE = {
  meta: { generated: new Date().toISOString(), day0: '2019-07-01', minDay, maxDay, days: maxDay + 1, files: fcount, android: acount, journal: jcount, msgs: msgTotal, events: eventsSorted.length },
  cats: CATS,
  events: eventsSorted,
  journal,
  chat: chatSeries,
  spans: spans.map(s => ({ ...s, sd: parseDay(s.s), ed: parseDay(s.e), gap: s.gap ? [parseDay(s.gap[0]), parseDay(s.gap[1])] : undefined })),
  beats,
  graph: { nodes, links },
};

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'data.js'), 'window.LIFE=' + JSON.stringify(LIFE) + ';', 'utf8');
fs.writeFileSync(path.join(OUT, 'events.csv'), 'day,date,kind,cat\n' + eventsSorted.map(e => `${e[0]},${dayStr(e[0])},${e[1]},${e[2]}`).join('\n'), 'utf8');
console.log('events', eventsSorted.length, '| files', fcount, '| android', acount, '| journal', jcount, '| msgs', msgTotal, '| people', people.length, '| links', links.length);
console.log('range', dayStr(minDay), '->', dayStr(maxDay));
console.log('people:', people.map(p => `${p.name}:${p.total}`).join('  '));
console.log('data.js bytes', fs.statSync(path.join(OUT, 'data.js')).size);
