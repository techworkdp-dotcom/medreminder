const view = document.getElementById('view');
const nav = document.getElementById('nav');
const reminderEl = document.getElementById('reminder');
const toastEl = document.getElementById('toast');

const MONTHS = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
const DAYS = ['Aha', 'Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab'];
const INSTRUCTIONS = ['Selepas makan', 'Sebelum makan', 'Semasa makan', 'Sebelum tidur', 'Bila-bila masa'];
const SNOOZE_MINUTES = 10;
const REMIND_WINDOW_MS = 60 * 60 * 1000;

const PATHS = {
  home: '<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2"/>',
  stats: '<path d="M5 20v-6M12 20V9M19 20V4" stroke-width="4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pill: '<rect x="2.5" y="8" width="19" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="M9 9l6 6"/>',
  check: '<path d="M5 13l4 4L19 7"/>',
  cross: '<path d="M6 6l12 12M18 6L6 18"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};
const icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;

const BOTTLE = `<svg viewBox="0 0 90 100" aria-hidden="true">
  <g transform="rotate(-8 45 50)" stroke="#1d1466" stroke-width="3">
    <rect x="22" y="8" width="42" height="14" rx="4" fill="#fff"/>
    <rect x="15" y="22" width="56" height="68" rx="12" fill="#fff"/>
    <rect x="15" y="38" width="56" height="38" fill="#8b5cf6"/>
    <path d="M38 46h10v7h7v10h-7v7H38v-7h-7V53h7z" fill="#fff" stroke="none"/>
  </g>
  <ellipse cx="70" cy="86" rx="15" ry="10" fill="#f0738f" stroke="#1d1466" stroke-width="3"/>
</svg>`;
const CAPSULE = `<svg viewBox="0 0 80 100" aria-hidden="true">
  <g transform="rotate(25 40 50)" stroke="#1d1466" stroke-width="3">
    <rect x="20" y="8" width="40" height="84" rx="20" fill="#fff"/>
    <path d="M20 50h40v22a20 20 0 0 1-40 0z" fill="#f0738f"/>
    <path d="M33 39q7 7 14 0" fill="none" stroke-linecap="round"/>
    <circle cx="32" cy="30" r="1.5"/><circle cx="48" cy="30" r="1.5"/>
  </g>
</svg>`;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const medLabel = (med) => esc([med.name, med.dose].filter(Boolean).join(' '));
function time12(t) {
  const [h, m] = t.split(':').map(Number);
  return `${String(h % 12 || 12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
const longDate = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const today = () => Store.dateKey(new Date());

const state = {
  month: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  selected: today(),
  range: 'week',
  form: null,
};

function toast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { toastEl.hidden = true; }, 3000);
}

const topbar = (title) => `<header class="topbar">
  <a class="iconbtn" href="#/" aria-label="Kembali">${icon('left')}</a><h1>${title}</h1><span></span></header>`;

// ---------- Install ----------
let installPrompt = null; // Chrome/Edge/Android hand us the prompt to show later
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

function installCard() {
  if (standalone()) return '';
  if (installPrompt) return '<button class="secondary" data-action="install">Pasang app pada peranti</button>';
  // iOS has no install prompt, only the share menu.
  return isIOS ? '<p class="empty">Untuk pasang app: tekan Share, kemudian "Add to Home Screen".</p>' : '';
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  refresh();
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  refresh();
});

// ---------- Home ----------
const BADGES = { taken: `${icon('check', 'small')} Sudah diambil`, overdue: 'Belum diambil', pending: 'Menunggu' };

function doseRow(d) {
  return `<div class="row">
    <span class="tile">${icon('pill')}</span>
    <a class="grow" href="#/edit/${d.med.id}" style="color:inherit">
      <strong>${medLabel(d.med)}</strong><span class="sub">${icon('clock', 'small')} ${time12(d.time)}</span></a>
    <button class="badge ${d.status}" data-action="${d.status === 'taken' ? 'unmark' : 'take'}" data-key="${d.key}"
      title="${d.status === 'taken' ? 'Batalkan tanda' : 'Tanda sudah diambil'}">${BADGES[d.status]}</button>
  </div>`;
}

function statusCard(next) {
  if (!next) {
    return `<section class="status done"><div class="status-head"><span class="mark">${icon('check')}</span>
      <div>Medicine Status<strong>All taken today</strong></div></div></section>`;
  }
  const waiting = next.status === 'pending';
  return `<section class="status ${waiting ? 'wait' : ''}">
    <div class="status-head"><span class="mark">${icon(waiting ? 'clock' : 'cross')}</span>
      <div>Medicine Status<strong>${waiting ? 'Upcoming' : 'Not taken yet'}</strong></div></div>
    <button class="primary" data-action="take" data-key="${next.key}">${icon('check')} Mark as Taken</button>
  </section>`;
}

function home() {
  const doses = Store.dosesFor(today());
  // Most recent overdue dose first, otherwise the next upcoming one.
  const next = doses.filter((d) => d.status === 'overdue').pop() || doses.find((d) => d.status === 'pending');
  const featured = next || doses[doses.length - 1];
  const hero = `<header class="hero"><div class="hero-row">${BOTTLE}
    <div><h1>Medication<span>Reminder</span></h1><p>Take your medicine<br>on time!</p></div>${CAPSULE}</div></header>`;

  if (!Store.activeMeds().length) {
    return `${hero}<section class="card overlap empty">
      <p>Belum ada ubat. Tambah ubat pertama anda.</p>
      <a class="primary" href="#/add" style="color:#fff">${icon('plus')} Tambah Ubat</a>
      <button class="secondary" data-action="sample">Muatkan data contoh</button></section>${installCard()}`;
  }

  const canAsk = 'Notification' in window && Notification.permission === 'default';
  return `${hero}
    <section class="card overlap">
      ${featured ? `
      <a class="row big" href="#/edit/${featured.med.id}"><span class="tile">${icon('pill')}</span>
        <span class="grow"><span class="sub">Nama Ubat</span><strong>${esc(featured.med.name)}</strong></span>${icon('right')}</a>
      <a class="row big" href="#/edit/${featured.med.id}"><span class="tile">${icon('clock')}</span>
        <span class="grow"><span class="sub">Reminder Time</span><strong>${time12(featured.time)}</strong></span>${icon('right')}</a>`
      : '<p class="empty">Tiada jadual hari ini.</p>'}
    </section>
    ${featured ? statusCard(next) : ''}
    <div class="section-head"><h2>Jadual Hari Ini</h2><a href="#/history" data-action="today">Lihat Semua →</a></div>
    <section class="card">${doses.map(doseRow).join('') || '<p class="empty">Tiada jadual hari ini.</p>'}</section>
    <a class="primary" href="#/add" style="color:#fff">${icon('plus')} Tambah Ubat</a>
    ${canAsk ? '<button class="secondary" data-action="notify">Hidupkan notifikasi</button>' : ''}
    ${installCard()}`;
}

// ---------- Add / edit ----------
function chips() {
  return state.form.times.map((t) => `<span class="chip">${time12(t)}
    <button type="button" data-action="remove-time" data-time="${t}" aria-label="Buang ${time12(t)}">${icon('cross', 'small')}</button></span>`).join('')
    || '<span class="sub">Belum ada masa.</span>';
}

function formView(id) {
  const med = id && Store.getMed(id);
  if (id && !med) { location.hash = '#/'; return ''; }
  if (!state.form || state.form.id !== id) state.form = { id, times: med ? [...Store.currentTimes(med)] : [] };
  const options = INSTRUCTIONS.map((o) => `<option ${med?.instruction === o ? 'selected' : ''}>${o}</option>`).join('');
  return `${topbar(med ? 'Kemas Kini Ubat' : 'Tambah Ubat')}
    <div class="form-art">${BOTTLE}</div>
    <form id="med-form">
      <label for="name">Nama Ubat <span class="red">*</span></label>
      <input id="name" name="name" required maxlength="60" placeholder="Paracetamol" value="${esc(med?.name)}">
      <label for="dose">Dos</label>
      <input id="dose" name="dose" maxlength="30" placeholder="500 mg" value="${esc(med?.dose)}">
      <label for="instruction">Arahan</label>
      <select id="instruction" name="instruction">${options}</select>
      <span class="label">Jadual / Masa Reminder</span>
      <div class="chips" id="chips">${chips()}</div>
      <div class="add-time">
        <input type="time" id="time" aria-label="Masa baharu">
        <button type="button" data-action="add-time">+ Tambah Masa</button>
      </div>
      <button class="primary" type="submit">Simpan Ubat</button>
      ${med ? `<button type="button" class="secondary danger" data-action="delete" data-id="${med.id}">Padam Ubat</button>` : ''}
    </form>`;
}

function addTime() {
  const input = document.getElementById('time');
  if (!input.value) return false;
  if (!state.form.times.includes(input.value)) state.form.times.push(input.value);
  state.form.times.sort();
  input.value = '';
  document.getElementById('chips').innerHTML = chips();
  return true;
}

// ---------- History ----------
function history_() {
  const y = state.month.getFullYear();
  const m = state.month.getMonth();
  const blanks = '<span></span>'.repeat(new Date(y, m, 1).getDay());
  const days = Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => {
    const key = Store.dateKey(new Date(y, m, i + 1));
    const cls = [key === state.selected && 'selected', key === today() && 'today'].filter(Boolean).join(' ');
    return `<button class="${cls}" data-action="day" data-day="${key}">${i + 1}</button>`;
  }).join('');

  const records = Store.dosesFor(state.selected).map((d) => {
    const info = {
      taken: `${icon('clock', 'small')} Diambil ${time12(d.takenAt || d.time)}`,
      pending: `${icon('clock', 'small')} Menunggu ${time12(d.time)}`,
      overdue: `<span class="red">Belum diambil</span> ${time12(d.time)}`,
      missed: `<span class="red">Tidak diambil</span> ${time12(d.time)}`,
    }[d.status];
    const mark = { taken: 'check', pending: 'clock', overdue: 'cross', missed: 'cross' }[d.status];
    const action = d.status === 'taken' ? 'unmark' : d.status === 'pending' ? '' : 'take';
    return `<button class="row" ${action ? `data-action="${action}" data-key="${d.key}"` : ''}>
      <span class="dot ${d.status}">${icon(mark)}</span>
      <span class="grow"><strong>${medLabel(d.med)}</strong><span class="sub">${info}</span></span></button>`;
  }).join('');

  return `${topbar('Sejarah Pengambilan')}
    <section class="card">
      <div class="cal-head">
        <button class="iconbtn" data-action="month" data-step="-1" aria-label="Bulan sebelum">${icon('left')}</button>
        <strong>${MONTHS[m]} ${y}</strong>
        <button class="iconbtn" data-action="month" data-step="1" aria-label="Bulan seterusnya">${icon('right')}</button>
      </div>
      <div class="cal">${DAYS.map((d) => `<span>${d}</span>`).join('')}${blanks}${days}</div>
    </section>
    <div class="section-head"><h2>Rekod ${longDate(Store.at(state.selected, '00:00'))}</h2></div>
    <section class="card">${records || '<p class="empty">Tiada rekod pada tarikh ini.</p>'}</section>
    ${records ? '<p class="empty">Tekan rekod untuk tanda atau batalkan.</p>' : ''}`;
}

// ---------- Statistics ----------
function tally(from, to) {
  let taken = 0;
  let total = 0;
  for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
    for (const dose of Store.dosesFor(Store.dateKey(d))) {
      if (!dose.counted) continue;
      total++;
      if (dose.status === 'taken') taken++;
    }
  }
  return { taken, total, pct: total ? Math.round((taken / total) * 100) : 0 };
}

function stats() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const day = (offset) => new Date(y, m, now.getDate() + offset);
  let from, label, title, bars;

  if (state.range === 'week') {
    from = day(-((now.getDay() + 6) % 7)); // Monday
    label = 'Minggu Ini';
    title = 'Pematuhan 7 Hari Terakhir';
    bars = Array.from({ length: 7 }, (_, i) => {
      const d = day(i - 6);
      return { name: DAYS[d.getDay()], ...tally(d, d) };
    });
  } else if (state.range === 'month') {
    from = new Date(y, m, 1);
    label = 'Bulan Ini';
    title = 'Pematuhan Mengikut Minggu';
    const last = new Date(y, m + 1, 0).getDate();
    bars = Array.from({ length: Math.ceil(last / 7) }, (_, i) => ({
      name: `M${i + 1}`,
      ...tally(new Date(y, m, i * 7 + 1), new Date(y, m, Math.min(i * 7 + 7, last, now.getDate()))),
    }));
  } else {
    from = new Date(y, 0, 1);
    label = 'Tahun Ini';
    title = 'Pematuhan Mengikut Bulan';
    bars = MONTHS.map((name, i) => ({
      name: name[0],
      ...tally(new Date(y, i, 1), i > m ? new Date(y, i, 0) : new Date(y, i + 1, 0)),
    }));
  }

  const sum = tally(from, day(0));
  const tabs = [['week', 'Mingguan'], ['month', 'Bulanan'], ['year', 'Tahunan']]
    .map(([k, text]) => `<button class="${state.range === k ? 'active' : ''}" data-action="range" data-range="${k}">${text}</button>`).join('');
  const item = (cls, mark, text, n) => `<div><span class="dot ${cls}">${icon(mark)}</span><span>${text}<br><b>${n} kali</b></span></div>`;

  return `${topbar('Statistik')}
    <div class="tabs">${tabs}</div>
    <div class="summary">
      <div class="ring" style="--p:${sum.pct}"><div><b>${sum.total ? `${sum.pct}%` : '–'}</b>Pematuhan Ubat<br>(${label})</div></div>
      <div class="legend">
        ${item('taken', 'check', 'Diambil', sum.taken)}
        ${item('missed', 'cross', 'Terlepas', sum.total - sum.taken)}
        ${item('pending', 'pill', 'Jumlah', sum.total)}
      </div>
    </div>
    <section class="card">
      <div class="section-head" style="margin-top:12px"><strong>${title}</strong></div>
      <div class="chart">
        <div class="axis"><span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0%</span></div>
        <div class="bars">${bars.map((b) => `<div class="bar" title="${b.total ? `${b.taken}/${b.total} (${b.pct}%)` : 'Tiada data'}">
          <div class="track"><div class="fill" style="height:${b.pct}%"></div></div>${b.name}</div>`).join('')}</div>
      </div>
    </section>`;
}

// ---------- Routing and events ----------
function render() {
  const [page = '', id] = location.hash.slice(2).split('/');
  if (page !== 'add' && page !== 'edit') state.form = null;
  const routes = { '': home, add: () => formView(undefined), edit: () => formView(id), history: history_, stats };
  view.innerHTML = (routes[page] || home)();
  nav.innerHTML = [['', 'home', 'Home'], ['history', 'history', 'History'], ['stats', 'stats', 'Statistics']]
    .map(([path, ic, text]) => `<a href="#/${path}" class="${page === path ? 'active' : ''}">${icon(ic)}${text}</a>`).join('');
  nav.hidden = page === 'add' || page === 'edit';
}

// Re-rendering a form would wipe what the user has typed.
function refresh() {
  if (!state.form) render();
}

const actions = {
  take: ({ key }) => take(key),
  unmark: ({ key }) => {
    if (!confirm('Batalkan tanda "sudah diambil"?')) return;
    Store.unmark(key);
    render();
  },
  today: () => { state.selected = today(); state.month = new Date(new Date().getFullYear(), new Date().getMonth(), 1); },
  day: ({ day }) => { state.selected = day; render(); },
  month: ({ step }) => { state.month = new Date(state.month.getFullYear(), state.month.getMonth() + Number(step), 1); render(); },
  range: ({ range }) => { state.range = range; render(); },
  sample: () => { Store.loadSample(); render(); },
  install: async () => {
    const prompt = installPrompt;
    installPrompt = null; // a prompt can only be used once
    await prompt?.prompt();
    refresh();
  },
  notify: async () => {
    const result = await Notification.requestPermission();
    toast(result === 'granted' ? 'Notifikasi dihidupkan.' : 'Notifikasi tidak dibenarkan.');
    refresh();
  },
  'add-time': () => { if (!addTime()) toast('Pilih masa dahulu.'); },
  'remove-time': ({ time }) => {
    state.form.times = state.form.times.filter((t) => t !== time);
    document.getElementById('chips').innerHTML = chips();
  },
  delete: ({ id }) => {
    if (!confirm('Padam ubat ini? Sejarah lama akan dikekalkan.')) return;
    Store.removeMed(id);
    location.hash = '#/';
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (el) actions[el.dataset.action]?.(el.dataset);
});

document.addEventListener('submit', (e) => {
  e.preventDefault();
  addTime(); // include a time that was picked but not yet added
  const fields = new FormData(e.target);
  const name = fields.get('name').trim();
  if (!name) return toast('Isi nama ubat.');
  if (!state.form.times.length) return toast('Tambah sekurang-kurangnya satu masa.');
  Store.saveMed({
    id: state.form.id,
    name,
    dose: fields.get('dose').trim(),
    instruction: fields.get('instruction'),
    times: state.form.times,
  });
  toast('Ubat disimpan.');
  location.hash = '#/';
});

// ---------- Reminders ----------
const snoozed = new Map(); // dose key -> time to remind again
let notified = new Set();
try { notified = new Set(JSON.parse(sessionStorage.getItem('notified')) || []); } catch { /* start fresh */ }
let showing = null;

function take(key) {
  Store.markTaken(key);
  snoozed.delete(key);
  closeReminder(key);
  toast('Ditanda sudah diambil.');
  refresh();
}

function snooze(key) {
  snoozed.set(key, Date.now() + SNOOZE_MINUTES * 60000);
  closeReminder(key);
  toast(`Akan diingatkan semula dalam ${SNOOZE_MINUTES} minit.`);
}

async function closeReminder(key) {
  if (showing === key) {
    showing = null;
    reminderEl.hidden = true;
  }
  const reg = await navigator.serviceWorker?.getRegistration();
  (await reg?.getNotifications({ tag: key }))?.forEach((n) => n.close());
}

function showReminder(dose) {
  const now = new Date();
  showing = dose.key;
  reminderEl.innerHTML = `
    <div class="clock">${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, '0')}</div>
    <div>${DAYS[now.getDay()]}, ${longDate(now)}</div>
    <div class="notice" role="alertdialog" aria-label="Peringatan ubat">
      <div class="notice-head"><img src="icon.svg" alt="">Medication Reminder</div>
      <h3>Masa untuk makan ubat! 💊</h3>
      <p>${medLabel(dose.med)} · ${time12(dose.time)} · ${esc(dose.med.instruction)}</p>
      <div class="notice-actions">
        <button id="r-take">✓ Sudah Diambil</button>
        <button id="r-snooze">Ingatkan ${SNOOZE_MINUTES} Minit</button>
      </div>
    </div>`;
  reminderEl.hidden = false;
  document.getElementById('r-take').onclick = () => take(dose.key);
  document.getElementById('r-snooze').onclick = () => snooze(dose.key);
}

async function systemNotify(dose) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker?.getRegistration();
  reg?.showNotification('Masa untuk makan ubat! 💊', {
    body: [dose.med.name, dose.med.dose].filter(Boolean).join(' '),
    icon: 'icon.svg',
    tag: dose.key,
    renotify: true,
    requireInteraction: true,
    data: { key: dose.key },
    actions: [{ action: 'take', title: 'Sudah Diambil' }, { action: 'snooze', title: `Ingatkan ${SNOOZE_MINUTES} Minit` }],
  });
}

function checkReminders() {
  const now = Date.now();
  const doses = Store.dosesFor(today());
  if (showing && !doses.some((d) => d.key === showing && d.status === 'overdue')) closeReminder(showing);
  for (const dose of doses) {
    if (dose.status !== 'overdue') continue;
    const again = snoozed.get(dose.key);
    const late = now - Store.at(dose.day, dose.time).getTime();
    const due = again ? now >= again : !notified.has(dose.key) && late <= REMIND_WINDOW_MS;
    if (!due || showing) continue; // one at a time; the rest follow on a later tick
    snoozed.delete(dose.key);
    notified.add(dose.key);
    sessionStorage.setItem('notified', JSON.stringify([...notified]));
    showReminder(dose);
    systemNotify(dose);
  }
}

function handleNotificationAction({ key, action }) {
  if (action === 'take') take(key);
  else if (action === 'snooze') snooze(key);
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => handleNotificationAction(e.data));
}

// Set when a notification button opened a fresh window.
const query = new URLSearchParams(location.search);
if (query.has('key')) {
  handleNotificationAction({ key: query.get('key'), action: query.get('action') });
  history.replaceState(null, '', location.pathname + location.hash);
}

let lastMinute = '';
function tick() {
  checkReminders();
  // Keep "pending" / "overdue" labels current.
  const minute = Store.timeKey(new Date());
  if (minute !== lastMinute) { lastMinute = minute; refresh(); }
}

window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
window.addEventListener('storage', () => { Store.reload(); refresh(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
render();
tick();
setInterval(tick, 10000);
