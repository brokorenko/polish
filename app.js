'use strict';

const STORAGE_KEY = 'planki.state.v1';
const SETTINGS_KEY = 'planki.settings.v1';
const DAY = 86400000;
const EASE_MIN = 1.3;
const EASE_MAX = 3.0;
const EASE_START = 2.5;
const AGAIN_DELAY = 10 * 60 * 1000;

let cards = [];
let state = {};
let settings = { showTranscription: false, topic: '' };
let topics = [];
let selectedTopic = '';
let queue = [];
let idx = 0;
let revealed = false;
let reviewedToday = 0;

document.addEventListener('DOMContentLoaded', init);

async function init() {
  bindEvents();
  state = loadJSON(STORAGE_KEY) || {};
  settings = Object.assign({ showTranscription: false, topic: '' }, loadJSON(SETTINGS_KEY) || {});
  syncSettingsUI();

  try {
    const text = await fetchText('vocab.csv');
    cards = parseCards(text);
  } catch (err) {
    showMessage('Could not load <code>vocab.csv</code>. Put it next to <code>index.html</code>.');
    return;
  }

  if (cards.length === 0) {
    showMessage('No cards found in <code>vocab.csv</code>.');
    return;
  }

  topics = buildTopics(cards);
  selectedTopic = settings.topic || '';
  if (!topics.includes(selectedTopic)) selectedTopic = '';
  populateTopicSelect();
  startSession();
}

function loadJSON(key) {
  try { return JSON.parse(localStorage.getItem(key)); }
  catch (e) { return null; }
}

function saveJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

async function fetchText(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.text();
}

function parseCards(text) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  text = text.replace(/\r\n?/g, '\n');
  const delim = detectDelimiter(text);
  const rows = parseCSV(text, delim);
  const cards = [];
  if (rows.length === 0) return cards;

  const header = rows[0].map(h => clean(h).toLowerCase());
  const named = ['front', 'word', 'polish', 'question', 'transcription', 'pronunciation', 'back', 'translation', 'russian', 'answer', 'topic', 'category'];
  const hasHeader = header.some(h => named.includes(h));

  let fi, ti, bi, topi, start;

  if (hasHeader) {
    fi = firstIndex(header, ['front', 'word', 'polish', 'question'], 0);
    ti = firstIndex(header, ['transcription', 'pronunciation'], -1);
    bi = firstIndex(header, ['back', 'translation', 'russian', 'answer'], 1);
    topi = firstIndex(header, ['topic', 'category'], -1);
    start = 1;
  } else {
    const colCount = rows.reduce((m, r) => Math.max(m, r.length), 0);
    if (colCount <= 3) {
      fi = 0; ti = 1; bi = 2; topi = -1;
    } else {
      fi = 1; ti = 2; bi = colCount - 1; topi = 0;
    }
    start = 0;
  }

  for (let i = start; i < rows.length; i++) {
    const r = rows[i];
    const front = clean(r[fi]);
    const back = clean(r[bi]);
    if (!front || !back) continue;
    let trans = ti >= 0 ? clean(r[ti]) : '';
    if (!hasHeader) {
      for (let c = ti + 1; c < bi; c++) {
        const extra = clean(r[c]);
        if (extra) trans = trans ? trans + ' ' + extra : extra;
      }
    }
    const topic = topi >= 0 ? clean(r[topi]) : '';
    cards.push({ topic, front, transcription: trans, back });
  }
  return cards;
}

function firstIndex(header, names, fallback) {
  for (const n of names) {
    const i = header.indexOf(n);
    if (i >= 0) return i;
  }
  return fallback;
}

function clean(s) {
  return s == null ? '' : String(s).trim();
}

function detectDelimiter(text) {
  const nl = text.indexOf('\n');
  const line = nl >= 0 ? text.slice(0, nl) : text;
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let q = false;
  for (const c of line) {
    if (c === '"') q = !q;
    else if (!q && counts[c] !== undefined) counts[c]++;
  }
  let best = ',';
  let bestN = 0;
  for (const d of [',', ';', '\t']) {
    if (counts[d] > bestN) { best = d; bestN = counts[d]; }
  }
  return best;
}

function parseCSV(text, delim) {
  const rows = [];
  let row = [];
  let field = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else q = false;
      } else field += c;
    } else {
      if (c === '"') q = true;
      else if (c === delim) { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); field = ''; rows.push(row); row = []; }
      else field += c;
    }
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(x => clean(x) !== ''));
}

function activeCards() {
  if (!selectedTopic) return cards;
  return cards.filter(c => c.topic === selectedTopic);
}

function buildTopics(list) {
  const out = [];
  for (const c of list) {
    const t = (c.topic || '').trim();
    if (t && !out.includes(t)) out.push(t);
  }
  return out.sort((a, b) => a.localeCompare(b));
}

function populateTopicSelect() {
  const sel = document.getElementById('topicSelect');
  sel.innerHTML = '';
  const all = document.createElement('option');
  all.value = '';
  all.textContent = 'All';
  sel.appendChild(all);
  for (const t of topics) {
    const o = document.createElement('option');
    o.value = t;
    o.textContent = t;
    sel.appendChild(o);
  }
  sel.value = selectedTopic;
}

function startSession() {
  const now = Date.now();
  const due = [];
  const fresh = [];
  for (const c of activeCards()) {
    const s = state[c.front];
    if (!s) fresh.push(c);
    else if (s.due <= now) due.push(c);
  }
  due.sort((a, b) => state[a.front].due - state[b.front].due);
  queue = due.concat(fresh);
  idx = 0;
  revealed = false;
  reviewedToday = 0;
  const label = selectedTopic ? selectedTopic + ' · ' : '';
  document.getElementById('dueCount').textContent = label + queue.length + ' cards due today';
  render();
}

function render() {
  const app = document.getElementById('app');
  const done = document.getElementById('done');
  if (idx >= queue.length) {
    renderDone(app, done);
    return;
  }
  const card = queue[idx];
  const total = queue.length;
  revealed = false;

  document.getElementById('progress').textContent = (idx + 1) + ' / ' + total;
  document.getElementById('bar').style.width = (idx / total * 100) + '%';
  document.getElementById('counter').textContent = (total - idx) + ' left';

  document.getElementById('front').textContent = card.back;
  document.getElementById('back').textContent = card.front;
  const tr = document.getElementById('transcription');
  tr.textContent = card.transcription || '';
  tr.style.display = 'none';

  document.getElementById('card').classList.remove('revealed');
  document.getElementById('flip').classList.remove('hidden');
  document.getElementById('actions').classList.add('hidden');

  app.classList.remove('hidden');
  done.classList.add('hidden');
}

function reveal() {
  if (revealed) return;
  revealed = true;
  document.getElementById('card').classList.add('revealed');
  document.getElementById('flip').classList.add('hidden');
  document.getElementById('actions').classList.remove('hidden');
  updateTranscription();
}

function updateTranscription() {
  const tr = document.getElementById('transcription');
  const has = tr.textContent && tr.textContent.trim() !== '';
  tr.style.display = (revealed && settings.showTranscription && has) ? '' : 'none';
}

function grade(g) {
  if (!revealed) return;
  const card = queue[idx];
  const s = state[card.front] || { due: 0, interval: 0, ease: EASE_START, reps: 0, lapses: 0 };

  if (g === 'again') {
    s.reps = 0;
    s.lapses += 1;
    s.ease = Math.max(EASE_MIN, s.ease - 0.2);
    s.interval = 0;
    s.due = Date.now() + AGAIN_DELAY;
    queue.push(card);
  } else if (g === 'good') {
    s.reps += 1;
    if (s.reps === 1) s.interval = 1;
    else if (s.reps === 2) s.interval = 3;
    else s.interval = Math.round(s.interval * s.ease);
    s.due = Date.now() + s.interval * DAY;
  } else if (g === 'easy') {
    s.reps += 1;
    s.ease = Math.min(EASE_MAX, s.ease + 0.15);
    if (s.reps === 1) s.interval = 4;
    else s.interval = Math.round(s.interval * s.ease * 1.3);
    s.due = Date.now() + s.interval * DAY;
  }

  s.lastReview = Date.now();
  state[card.front] = s;
  saveJSON(STORAGE_KEY, state);
  reviewedToday++;
  idx++;
  render();
}

function renderDone(app, done) {
  document.getElementById('bar').style.width = '100%';
  document.getElementById('progress').textContent = '';
  document.getElementById('counter').textContent = '';
  app.classList.add('hidden');
  done.classList.remove('hidden');
  document.getElementById('doneReviewed').textContent = reviewedToday;
  const nextDue = activeCards().filter(c => {
    const s = state[c.front];
    return s && s.due > Date.now();
  }).length;
  document.getElementById('doneNext').textContent = nextDue;
}

function showMessage(html) {
  const app = document.getElementById('app');
  app.classList.add('hidden');
  const done = document.getElementById('done');
  done.classList.remove('hidden');
  done.innerHTML = '<p>' + html + '</p>';
}

function syncSettingsUI() {
  const cb = document.getElementById('toggleTranscription');
  if (cb) cb.checked = settings.showTranscription;
}

function bindEvents() {
  document.getElementById('card').addEventListener('click', reveal);
  document.getElementById('flip').addEventListener('click', reveal);
  document.querySelectorAll('.actions button').forEach(b => {
    b.addEventListener('click', () => grade(b.dataset.grade));
  });
  document.getElementById('toggleTranscription').addEventListener('change', e => {
    settings.showTranscription = e.target.checked;
    saveJSON(SETTINGS_KEY, settings);
    if (idx < queue.length) updateTranscription();
  });
  document.getElementById('topicSelect').addEventListener('change', e => {
    selectedTopic = e.target.value;
    settings.topic = selectedTopic;
    saveJSON(SETTINGS_KEY, settings);
    startSession();
  });
  document.getElementById('studyAgain').addEventListener('click', startSession);
  document.getElementById('reset').addEventListener('click', () => {
    if (confirm('Reset all progress? This cannot be undone.')) {
      localStorage.removeItem(STORAGE_KEY);
      state = {};
      startSession();
    }
  });
}
