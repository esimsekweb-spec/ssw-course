'use strict';
const cfg = window.SSW_ADMIN;
const sb = window.supabase.createClient(cfg.url, cfg.publishableKey);
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const day = (v) => v ? new Date(v).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const time = (v) => new Date(v).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const clock = (v) => new Date(v).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
const dateIn = (days) => new Date(Date.now() + days * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const today = () => dateIn(0);
const monthName = (m) => new Date(m + '-15').toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
const count = (n) => Number(n || 0).toLocaleString('tr-TR');
const money = (n) => { const v = Math.round(Number(n || 0) * 100) / 100 || 0; return v.toLocaleString('tr-TR', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' TL'; };

const errors = {
  AUTH_REQUIRED: 'Oturumun kapanmış. Yeniden giriş yap.', SECOND_STEP_REQUIRED: 'İkinci doğrulama kodu gerekiyor. Sayfayı yenile.',
  NOT_ADMIN: 'Bu hesabın yönetici yetkisi yok.', SUPER_ONLY: 'Bu işlemi yalnızca süper yönetici yapabilir.',
  INVALID_INPUT: 'Girilen değer uygun değil.', MEMBER_NOT_FOUND: 'Bu üye bulunamadı. Uygulamaya en az bir kez giriş yapmış olmalı.',
  NO_GIFT: 'Bu üyenin hediye Gold üyeliği yok.', PROVIDER_LOCKED: 'Bu yapay zekâ şirketi kilitli. Nedeni model listesinde yazıyor.',
  KEY_MISSING: 'Bu modelin gizli anahtarı sunucuda tanımlı değil.', ALREADY_ADDED: 'Bu model zaten ekli.',
  KEY_REJECTED: 'Şirket gizli anahtarı kabul etmedi. Anahtarı yeniden oluşturup sunucuya ekle.', NO_BALANCE: 'Bakiye bitmiş veya sınır dolmuş. Şirketin hesabına bakiye yükle.',
  MODEL_NOT_ALLOWED: 'Bu hesap seçili modeli kullanamıyor.', MODEL_NO_ANSWER: 'Model cevap vermedi. Yeniden dene.', MODEL_FAILED: 'Modele ulaşılamadı. Biraz sonra yeniden dene.',
  AI_CLOSED: 'Önce yapay zekâyı aç. Kapalıyken satılan Gold üyeye bir şey vermez.',
  PLAY_NOT_READY: 'Google Play bağlantısı henüz kurulmadı, bu yüzden Gold satışı açılamaz.',
  MODEL_IN_USE: 'Milo şu an bu modeli kullanıyor. Önce başka bir model seç.', ALREADY_ADMIN: 'Bu kişi zaten yönetici.',
};
const paymentKinds = { received: 'Ödeme alındı', renewed: 'Yenilendi', failed: 'Ödeme alınamadı', held: 'Ödeme alınamadı, Gold durdu', paused: 'Duraklatıldı', cancelled: 'İptal edildi', resumed: 'Yeniden başladı', refunded: 'İade edildi', ended: 'Sona erdi' };
const types = { gold: 'Gold', gift: 'Hediye Gold', free: 'Ücretsiz' };

/* key: [name, icon, what it loads]. `first` tabs stay in the phone's bottom bar. */
const tabs = {
  home: ['Özet', 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6', ['settings', 'members', 'reports', 'log']],
  members: ['Üyeler', 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-6 7-6s7 2 7 6M16 3.5a4 4 0 010 7M18 15c2.5.7 4 2.7 4 6', ['settings', 'members']],
  payments: ['Ödemeler', 'M3 6h18v12H3zM3 10h18M7 15h3', ['payments']],
  finance: ['Gelir ve gider', 'M4 20V10M10 20V4M16 20v-7M21 20H3', ['finance']],
  ai: ['Yapay zekâ', 'M4 5h16v11H11l-5 4v-4H4zM9 10.5h.01M12 10.5h.01M15 10.5h.01', ['settings']],
  features: ['Özellikler', 'M4 7h9M19 7h1M4 17h1M11 17h9M16 9.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM8 19.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z', ['settings']],
  reports: ['Bildirimler', 'M5 21V4h13l-3 4.5 3 4.5H5', ['reports']],
  log: ['İşlem kaydı', 'M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18z', ['log']],
  admins: ['Yöneticiler', 'M12 3l8 3v6c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V6zM9 12l2 2 4-4', ['admins']],
};
const superTabs = ['payments', 'finance', 'admins'];
const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

let role = '', tab = '', ask = 0, unseen = 0, selected = '', panel = '', month = '', year = '', query = { q: '', type: '', offset: 0 };
const store = {}; // last answers, in memory only: a visited section shows at once and refreshes behind
const isSuper = () => role === 'super';

/* ---------- Server ---------- */
async function call(action, args = {}) {
  const { data } = await sb.auth.getSession();
  const res = await fetch(cfg.url + '/functions/v1/ssw-admin', { method: 'POST',
    headers: { authorization: 'Bearer ' + (data.session?.access_token || ''), apikey: cfg.publishableKey, 'content-type': 'application/json' },
    body: JSON.stringify({ action, args }) }).catch(() => null);
  const body = await res?.json().catch(() => null);
  if (!res?.ok || !body || body.error) throw new Error(!res ? 'Sunucuya ulaşılamadı. İnterneti kontrol edip yeniden dene.' : errors[body?.error] || 'Sunucuda bir hata oldu, işlem kaydedilmedi. Kod: ' + (body?.error || res.status));
  return body;
}
const argsOf = (key) => key === 'members' ? query : key === 'finance' && month ? { month } : {};
/** Loads one answer; true when it differs from what is on screen. An older, slower answer never wins. */
const turn = {};
async function load(key) {
  const mine = turn[key] = (turn[key] || 0) + 1, data = await call(key, argsOf(key));
  if (mine !== turn[key]) return false;
  const changed = JSON.stringify(data) !== JSON.stringify(store[key]);
  store[key] = data;
  if (key === 'finance' && !month) month = data.month;
  return changed;
}

/* ---------- Notices ---------- */
let hide;
function say(text, bad) {
  const m = $('msg'); clearTimeout(hide);
  ($('drawer').open ? $('drawer') : document.body).append(m); // an open drawer covers the rest of the page
  m.textContent = text; m.className = bad ? 'bad' : ''; m.hidden = !text;
  if (text && !bad) hide = setTimeout(() => say(''), 5000);
}

/* ---------- Sign-in: Google first, then the code from the authenticator app ---------- */
const gate = (html) => { document.body.className = 'gate'; $('view').innerHTML = html; };
const logo = '<img src="../assets/logo.png" alt="" width="77" height="64">';
async function start() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return gate(`<div class="box">${logo}<h2>Milo yönetim</h2><p>Bu sayfa yalnızca yöneticiler içindir.</p><button class="go" data-a="login">Google ile giriş yap</button></div>`);
  const level = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (level.error) throw new Error('Giriş durumu okunamadı. Sayfayı yenile.');
  if (level.data.currentLevel !== 'aal2') return secondStep();
  document.body.className = '';
  $('out').hidden = false; $('who').textContent = data.session.user.email;
  // The first section loads together with the role, not after it.
  const early = ['settings', 'members'].map((k) => load(k).catch(() => {}));
  let me;
  try { me = await call('me'); } catch (e) {
    gate(`<div class="box">${logo}<h2>Panel açılamadı</h2><p>${esc(e.message)}</p><button class="go" data-a="retry">Yeniden dene</button><button data-a="logout">Başka hesapla gir</button></div>`);
    throw e;
  }
  role = me.role; unseen = me.newPayments || 0;
  $('who').textContent = data.session.user.email + (isSuper() ? '\nSüper yönetici' : '\nYönetici');
  await Promise.all(early);
  open(fromHash());
}
async function secondStep() {
  const factors = await sb.auth.mfa.listFactors();
  if (factors.error) throw new Error('İkinci doğrulama okunamadı. Sayfayı yenile.');
  const ready = factors.data.totp[0];
  let id = ready?.id, setup = '';
  if (!ready) {
    // An unfinished earlier setup would block a new one.
    for (const f of factors.data.all) if (f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id });
    const made = await sb.auth.mfa.enroll({ factorType: 'totp' });
    if (made.error) throw new Error('İkinci doğrulama kurulamadı. Sunucuda bu özelliğin açık olduğunu kontrol et.');
    id = made.data.id;
    setup = `<p>Telefonundaki doğrulama uygulamasıyla (örneğin Google Authenticator) bu kareyi okut.</p><img class="qr" alt="Kurulum karesi" src="${esc(made.data.totp.qr_code)}"><p class="note">Okutamıyorsan bu kodu elle gir: ${esc(made.data.totp.secret)}</p>`;
  }
  gate(`<form class="box" data-f="code" data-id="${esc(id)}">${setup ? '' : logo}<h2>İkinci doğrulama</h2>${setup}<label for="code">Uygulamadaki 6 haneli kod</label><input id="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required><button class="go">Onayla</button></form>`);
  $('code').focus();
}

/* ---------- Moving between sections ---------- */
const allowed = (k) => tabs[k] && (isSuper() || !superTabs.includes(k));
const fromHash = () => { const k = location.hash.slice(1); return allowed(k) ? k : 'home'; };
function drawNav() {
  const opened = $('nav').classList.contains('open');
  const first = isSuper() ? ['home', 'members', 'finance', 'ai'] : ['home', 'members', 'reports', 'ai'];
  const waiting = { payments: unseen && `${unseen} yeni`, reports: store.reports?.rows.length };
  const html = Object.keys(tabs).filter(allowed).map((k) => `${k === 'ai' || k === 'reports' ? '<hr>' : ''}<button data-t="${k}" class="${first.includes(k) ? '' : 'x'}" ${k === tab ? 'aria-current="page"' : ''}>${icon(tabs[k][1])}<span>${tabs[k][0]}</span>${waiting[k] ? `<span class="count">${waiting[k]}</span>` : ''}</button>`).join('')
    + `<button id="more" data-a="more" aria-expanded="${opened}">${opened ? icon('M6 6l12 12M18 6L6 18') + '<span>Kapat</span>' : icon('M4 7h16M4 12h16M4 17h16') + '<span>Menü</span>'}${unseen && !opened ? '<span class="count">Yeni</span>' : ''}</button>`;
  if (drawNav.last !== html) $('nav').innerHTML = drawNav.last = html;
}
function menu(on) { $('nav').classList.toggle('open', on); drawNav(); }
/** Draws the section from memory and keeps the place, the field in use and what was typed there. */
function draw() {
  const now = document.activeElement, id = $('view').contains(now) && now.id, typed = id === 'q' && [now.value, now.selectionStart];
  $('title').textContent = tabs[tab][0]; $('tools').innerHTML = tools[tab]?.() || '';
  $('view').innerHTML = views[tab](); $('view').className = '';
  size($('view')); drawNav();
  if (id && $(id)) { $(id).focus({ preventScroll: true }); if (typed) { $(id).value = typed[0]; $(id).setSelectionRange(typed[1], typed[1]); } }
}
// The page's rules allow no style attributes, so lengths are set from here.
const size = (box) => box.querySelectorAll('[data-h],[data-w]').forEach((e) => { if (e.dataset.h) e.style.setProperty('--h', e.dataset.h + '%'); else e.style.setProperty('--w', e.dataset.w + '%'); });
const editing = () => { const e = document.activeElement; return $('view').contains(e) && e.matches('input:not([type=checkbox]),textarea') && e.value !== e.defaultValue; };

async function open(name, quiet) {
  const mine = ++ask, moved = tab !== name; tab = name;
  const keys = [...tabs[name][2], ...(name === 'home' && isSuper() ? ['finance'] : [])], ready = keys.every((k) => store[k]);
  if (moved) { $('nav').classList.remove('open'); scrollTo(0, 0); if (location.hash.slice(1) !== name) history[location.hash ? 'pushState' : 'replaceState'](null, '', '#' + name); }
  if (ready && !quiet) draw(); else if (!ready) {
    $('title').textContent = tabs[name][0]; $('tools').innerHTML = ''; drawNav();
    $('view').innerHTML = '<div class="sk big"></div><div class="sk"></div><div class="sk"></div>';
  }
  try {
    const changed = await Promise.all(keys.map(load));
    if (mine !== ask) return;
    if (name === 'payments') unseen = 0;
    if (!ready || quiet || (changed.some(Boolean) && !editing())) draw(); else drawNav();
  } catch (e) {
    if (mine !== ask) return;
    if (!ready) $('view').innerHTML = `<div class="card empty"><b>Bu bölüm yüklenemedi</b><p>${esc(e.message)}</p><p><button data-t="${name}">Yeniden dene</button></p></div>`;
    throw e;
  }
}
const show = (name) => open(name).catch((e) => say(e.message, true));

/* ---------- Side drawer: member details and forms ---------- */
const panels = {
  member: () => { const m = store.members.members.find((x) => x.id === selected); return m ? [m.name || m.email, memberHtml(m)] : null; },
  finance: () => ['Kayıt ekle', financeForm()],
  model: () => ['Model ekle', modelForm()],
};
function drawPanel(name) {
  const p = panels[name](); if (!p) return $('drawer').close();
  panel = name; $('dtitle').textContent = p[0]; $('side').innerHTML = p[1];
  if (!$('drawer').open) { $('drawer').showModal(); $('drawer').scrollTop = 0; }
}
$('drawer').addEventListener('close', () => { panel = ''; if (!$('msg').hidden) document.body.append($('msg')); });
$('drawer').addEventListener('click', (e) => { if (e.target === $('drawer')) $('drawer').close(); }); // a click beside it

/* ---------- Small pieces ---------- */
const card = (title, body, right = '') => `<section class="card">${title ? `<div class="head"><h2>${title}</h2>${right}</div>` : ''}${body}</section>`;
const num = (v, t) => `<div><b>${v}</b><span>${t}</span></div>`;
const tag = (m) => `<span class="tag ${m.type === 'free' ? '' : 'g'}">${types[m.type]}</span>`;
const empty = (title, text) => `<div class="empty"><b>${title}</b>${text}</div>`;
const go = (t, text) => `<button class="link" data-t="${t}">${text}</button>`;
const left = (x) => { const v = x.income - x.expense; return v < 0 ? `<span class="loss">${money(v)}</span>` : money(v); };
const three = (x) => `<div class="nums three">${num(money(x.income), 'gelir')}${num(money(x.expense), 'gider')}${num(left(x), x.income < x.expense ? 'zarar' : 'kalan')}</div>`;
const quota = (m) => {
  const s = store.settings, q = Math.max(m.type !== 'free' ? s.gold_minutes : 0, m.freeMinutes || 0, s.open_to_all ? s.open_minutes : 0);
  return q ? `${Math.min(q, Math.ceil(m.usedSeconds / 60))} / ${q} dk` : 'Deneme hakkı';
};
const until = (m) => m.type === 'free' ? 'Yok' : m.goldUntil ? day(m.goldUntil) : 'Süresiz';
const initials = (m) => esc((m.name || m.email || '?').split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, '')[0] || '').join('').slice(0, 2).toLocaleUpperCase('tr'));
const testOn = () => store.settings.test_until >= today();
const testEnd = () => day(store.settings.test_until + 'T12:00:00');

/* ---------- Members ---------- */
function rowsHtml() {
  const list = store.members, from = query.offset, total = list.total;
  if (!list.members.length) return empty('Üye bulunamadı', 'Bu aramaya uyan üye yok.');
  return `<ul class="people">${list.members.map((m) => `<li><button data-u="${esc(m.id)}"><span class="ava ${m.type === 'free' ? '' : 'g'}">${initials(m)}</span><span><b>${esc(m.name || m.email)}</b><small>${esc(m.name ? m.email : 'Adı yok')}</small></span><span>${tag(m)}</span><span class="mid"><b>${quota(m)}</b><small>${m.chats} sohbet bu ay</small></span><span class="mid last"><b>${m.type === 'free' ? '' : until(m)}</b><small>${m.type === 'free' ? '' : 'üyelik bitişi'}</small></span>${icon('M9 5l7 7-7 7')}</button></li>`).join('')}</ul>
    ${total > 50 ? `<div class="pages"><span>${from + 1} ile ${Math.min(from + 50, total)} arası, toplam ${count(total)}</span><button data-a="prev" ${from ? '' : 'disabled'}>Önceki</button><button data-a="next" ${from + 50 < total ? '' : 'disabled'}>Sonraki</button></div>` : ''}`;
}
function memberHtml(m) {
  let act = '';
  if (isSuper()) {
    act = '<section><h3>Gold üyelik</h3>' + (m.type === 'gold' ? '<p>Aboneliği Google Play\'den aldı. İptal ve ödeme işlemleri Google Play\'de yapılır.</p>'
      : m.type === 'gift' ? '<button class="del" data-a="revoke_gift" data-sure="Emin misin? Evet, kaldır">Hediye Gold\'u kaldır</button>'
      : '<form data-f="gift"><label for="days">Süre</label><select id="days"><option value="7">7 gün</option><option value="30" selected>30 gün</option><option value="90">90 gün</option><option value="365">1 yıl</option><option value="0">Süresiz</option></select><label for="reason">Neden</label><input id="reason" maxlength="200" placeholder="Örneğin: test kullanıcısı" required><button class="go">Hediye Gold ver</button></form>') + '</section>';
    act += '<section><h3>Yapay zekâ sohbeti</h3>' + (m.freeMinutes ? `<p class="note">Ayda ${m.freeMinutes} dakika açık. Ana düğme kapalıyken de konuşabilir.</p><button data-a="close_free">Bu kişiye kapat</button>`
      : '<form data-f="free"><p class="note">Test kullanıcısı yapmak için kota ver. Ana düğme kapalıyken de çalışır.</p><label for="minutes">Aylık kota, dakika</label><input id="minutes" type="number" min="1" max="5000" value="50" required><button class="go">Bu kişiye ücretsiz aç</button></form>')
      + '<button data-a="add_trial">1 deneme sohbeti ekle</button></section>';
  }
  return `${tag(m)}<dl><dt>E-posta</dt><dd>${esc(m.email)}</dd><dt>18 yaş onayı</dt><dd>${m.confirmed ? 'Verildi' : 'Henüz yok'}</dd><dt>Son sohbet</dt><dd>${m.lastChatAt ? day(m.lastChatAt) : 'Yok'}</dd><dt>Üyelik bitişi</dt><dd>${until(m)}</dd><dt>Kota</dt><dd>${quota(m)}</dd><dt>Bu ayki gider</dt><dd>${money(m.costTry)}</dd></dl>${act}<section><p class="note">Sohbetin içeriği saklanmaz ve burada görünmez.</p></section>`;
}

/* ---------- Settings ---------- */
const limits = { open_minutes: 5000, gold_minutes: 5000, trial_chats: 100, test_accounts: 1000, chat_minutes: 60, gold_chat_minutes: 120, income_tax_pct: 60 };
const number = (k, label, unit) => `<div class="f"><label for="s-${k}">${label}</label><div class="unit"><input id="s-${k}" data-k="${k}" type="number" min="${['trial_chats', 'monthly_budget_try', 'income_tax_pct'].includes(k) ? 0 : 1}" ${limits[k] ? `max="${limits[k]}"` : 'step="any"'} value="${esc(store.settings[k])}"><span>${unit}</span></div></div>`;
const toggle = (id, attr, on, label, note) => `<label class="sw" for="${id}"><input type="checkbox" role="switch" id="${id}" ${attr} ${on ? 'checked' : ''}><span>${label}<small>${note}</small></span></label>`;
const setting = (k, label, note) => toggle('s-' + k, `data-k="${k}"`, store.settings[k], label, note);
const words = (k, label, note) => `<div class="f wide"><label for="s-${k}">${label}</label><textarea id="s-${k}" data-k="${k}" maxlength="400" rows="3">${esc(store.settings[k])}</textarea>${note ? `<small>${note}</small>` : ''}</div>`;
const testDays = 30;
const owner = (m) => store.settings.providers.find((p) => p.provider === m.provider);
const modelForm = () => `<form data-f="model"><p class="note">Gizli anahtarı buraya yazma. Anahtarlar yalnızca sunucuda durur.</p><label for="provider">Şirket</label><select id="provider">${store.settings.providers.map((p) => `<option value="${esc(p.provider)}">${esc(p.title)}</option>`).join('')}</select><label for="mid">Modelin teknik adı</label><input id="mid" placeholder="gpt-6-luna" pattern="[a-z0-9][a-z0-9.\\-]{2,60}" autocapitalize="off" required><label for="mtitle">Listede görünecek ad</label><input id="mtitle" maxlength="60" required><label for="min">1 milyon giriş fiyatı, dolar</label><input id="min" type="number" min="0" max="100" step="any" required><label for="mout">1 milyon çıkış fiyatı, dolar</label><input id="mout" type="number" min="0" max="500" step="any" required><button class="go">Modeli ekle</button></form>`;

/* ---------- Income and expense ---------- */
const sum = (rows) => rows.reduce((t, x) => ({ income: t.income + x.income, expense: t.expense + x.expense }), { income: 0, expense: 0 });
const allMonths = () => store.finance.months.map((x) => ({ month: x.month, year: x.month.slice(0, 4), ai: +x.ai, play: +x.play, tax: +x.tax, income: +x.income + +x.play, expense: +x.expense + +x.ai + +x.tax }));
function chart(rows) {
  const top = Math.max(0, ...rows.map((x) => Math.max(x.income, x.expense)));
  if (!top) return `<p class="note">${year} yılında henüz gelir veya gider yok.</p>`;
  const bar = (v, c) => `<i class="${c}" data-h="${v > 0 ? Math.max(2, v / top * 100) : 0}"></i>`;
  const short = (m) => new Date(m + '-15').toLocaleDateString('tr-TR', { month: 'short' });
  return `<div class="chart"><div class="max">${money(top)}</div><div class="bars">${Array.from({ length: 12 }, (_, i) => {
    const m = `${year}-${String(i + 1).padStart(2, '0')}`, x = rows.find((r) => r.month === m);
    return x ? `<button data-a="month" data-m="${m}" aria-pressed="${m === month}" aria-label="${monthName(m)}: gelir ${money(x.income)}, gider ${money(x.expense)}"><span>${bar(x.income, 'in')}${bar(x.expense, 'ex')}</span>${short(m)}<em>${monthName(m)}<br>Gelir ${money(x.income)}<br>Gider ${money(x.expense)}<br>Kalan ${money(x.income - x.expense)}</em></button>` : `<div><span></span>${short(m)}</div>`;
  }).join('')}</div></div>`;
}
const legend = '<div class="legend"><span><i class="in"></i>Gelir</span><span><i class="ex"></i>Gider</span></div>';
const totals = (first, rows, foot) => `<table class="fin"><thead><tr><th>${first}</th><th>Gelir</th><th>Gider</th><th>Kalan</th></tr></thead><tbody>${rows.map(([name, x]) => `<tr><td>${name}</td><td>${money(x.income)}</td><td>${money(x.expense)}</td><td>${left(x)}</td></tr>`).join('')}</tbody>${foot ? `<tfoot><tr><td>Toplam</td><td>${money(foot.income)}</td><td>${money(foot.expense)}</td><td>${left(foot)}</td></tr></tfoot>` : ''}</table>`;
const financeForm = () => {
  const f = store.finance, start = month === f.thisMonth ? today() : month + '-01';
  return `<form data-f="finance"><label for="fkind">Tür</label><select id="fkind"><option value="expense">Gider</option><option value="income">Gelir</option></select><label for="ftitle">Açıklama</label><input id="ftitle" maxlength="80" placeholder="Supabase paketi" required><div class="pair"><div><label for="famount">Tutar</label><input id="famount" type="number" inputmode="decimal" min="0.01" max="100000000" step="0.01" required></div><div><label for="fcur">Birim</label><select id="fcur"><option value="TRY">TL</option><option value="USD">Dolar</option></select></div></div><label for="fdate">Tarih</label><input id="fdate" type="date" min="2020-01-01" max="${today()}" value="${start}" required><p></p><label class="sw" for="fmonthly"><input type="checkbox" role="switch" id="fmonthly"><span>Her ay tekrarla<small>Durdurana kadar her ay sayılır.</small></span></label><button class="go">Kaydet</button></form>
    <p class="note">Dolar tutarı, kaydettiğin andaki kurla (${count(f.usdTry)} TL) çevrilir. Abonelik geliri Google Play'den kendiliğinden yazılır, elle ekleme.</p>`;
};
function pickYear() {
  const years = [...new Set(allMonths().map((x) => x.year))].reverse();
  if (!years.includes(year)) year = month.slice(0, 4);
  if (!years.includes(year)) year = years[0];
  return years;
}

/* ---------- Sections ---------- */
const tools = {
  finance: () => `<label for="year">Yıl</label><select id="year">${pickYear().map((y) => `<option ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select><button class="go" data-a="add">Kayıt ekle</button>`,
};
const views = {
  home() {
    const s = store.settings, list = store.members, c = list.counts, budget = Number(s.monthly_budget_try), cost = Number(list.costTry || 0);
    const status = (on, name, text) => `<li><span><b>${name}</b><small>${text}</small></span><span class="tag ${on ? 'ok' : ''}">${on ? 'Açık' : 'Kapalı'}</span></li>`;
    const model = s.models.find((m) => m.model === s.model), badModel = !model || owner(model).locked_reason || !owner(model).hasKey, days = Math.round((new Date(s.test_until) - new Date(today())) / 864e5);
    const todo = [
      unseen && ['payments', `${unseen} yeni ödeme olayı var`, 'Bak'],
      store.reports.rows.length && ['reports', `${store.reports.rows.length} bildirim incelenmeyi bekliyor`, 'İncele'],
      badModel && ['ai', 'Yapay zekâ modeli hazır değil', 'Düzelt'],
      budget > 0 && cost >= budget * .8 && ['ai', 'Aylık yapay zekâ sınırına yaklaşıldı', 'Sınırı gör'],
      testOn() && days <= 7 && ['ai', `Test açılışı ${days ? days + ' gün sonra' : 'bugün'} bitiyor`, 'Uzat veya kapat'],
    ].filter(Boolean);
    const now = isSuper() && (allMonths().find((x) => x.month === store.finance.thisMonth) || { income: 0, expense: 0 });
    return `${card('Üyeler', `<div class="nums">${num(count(c.gold + c.gift + c.free), 'toplam üye')}${num(count(c.gold), 'ödeyen Gold üye')}${num(count(c.gift), 'hediye Gold üye')}${num(count(c.chats), 'bu ayki sohbet')}</div>`, go('members', 'Bütün üyeler'))}
      <div class="cols"><div>
        ${card('Yapılacaklar', todo.length ? `<ul class="rows">${todo.map(([t, text, b]) => `<li><b>${text}</b><button data-t="${t}">${b}</button></li>`).join('')}</ul>` : '<p class="note">Seni bekleyen bir iş yok.</p>')}
        ${card('Neler açık?', `<ul class="rows">${status(s.ai_enabled, 'Yapay zekâ sohbeti', 'Üyeler için ana düğme')}${status(testOn(), 'Test kullanıcıları', testOn() ? `İlk ${esc(s.test_accounts)} hesap, ${testEnd()} gününe kadar` : 'Yalnızca kota verdiğin kişiler konuşabilir')}${status(s.open_to_all, 'Herkese ücretsiz', `Kişi başına ayda ${esc(s.open_minutes)} dakika`)}${status(s.gold_sales_enabled, 'Gold satışı', 'Google Play üzerinden')}</ul>`, go('ai', 'Değiştir'))}
      </div><div>
        ${isSuper() ? card(monthName(store.finance.thisMonth), three(now), go('finance', 'Ayrıntı')) : ''}
        ${card('Yapay zekâ gideri', `<div class="nums">${num(money(cost), `bu ay, sınır ${money(budget)}`)}</div><div class="meter"><i data-w="${budget > 0 ? Math.min(100, cost / budget * 100) : 0}"></i></div><p class="note">Sınır dolunca ücretsiz kullanım durur, ödeme yapan üyeler devam eder.</p>`)}
        ${card('Son işlemler', store.log.rows.length ? `<ul class="rows">${store.log.rows.slice(0, 4).map((r) => `<li><span>${esc(r.text)}<small>${esc(r.by)}</small></span><time>${time(r.at)}</time></li>`).join('')}</ul>` : '<p class="note">Henüz işlem yok.</p>', go('log', 'Hepsi'))}
      </div></div>`;
  },
  members() {
    const c = store.members.counts, all = c.gold + c.gift + c.free;
    return `<section class="card"><div class="nums">${num(count(c.gold), 'ödeyen Gold üye')}${num(count(c.gift), 'hediye Gold üye')}${num(count(c.free), 'ücretsiz üye')}${num(money(store.members.costTry), 'bu ayki gider')}</div></section>
      <section class="card"><div class="find"><div class="q">${icon('M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5')}<input id="q" type="search" aria-label="Üye ara" placeholder="Ad veya e-posta ara" value="${esc(query.q)}"></div><div class="seg" id="types">${[['', 'Hepsi', all], ['gold', 'Gold', c.gold], ['gift', 'Hediye', c.gift], ['free', 'Ücretsiz', c.free]].map(([k, v, n]) => `<button data-type="${k}" aria-pressed="${query.type === k}">${v} ${count(n)}</button>`).join('')}</div></div><div id="rows">${rowsHtml()}</div></section>
      <p class="note">Listede uygulamaya giriş yapan herkes yer alır. Ayrıntı ve işlemler için üyeye dokun.</p>`;
  },
  ai() {
    const s = store.settings, on = testOn(), state = (m) => { const p = owner(m); return p.locked_reason ? 'Kilitli. ' + p.locked_reason : p.hasKey ? 'Hazır' : 'Gizli anahtar bekleniyor'; };
    return `${isSuper() ? '' : '<p class="note">Ayarları yalnızca süper yönetici değiştirebilir.</p>'}<fieldset ${isSuper() ? '' : 'disabled'}>
      ${card('Kimler konuşabilir?', setting('ai_enabled', 'Milo ile yapay zekâ sohbeti', 'Ana düğme. Kapalıyken üyeler Milo\'nun kendi sohbetini kullanır. Kota verdiğin kişiler ve süper yönetici yine konuşabilir.')
        + toggle('s-test', '', on, 'Test kullanıcılarına açık', `${on ? `${testEnd()} sonunda kendiliğinden kapanır.` : `Açınca ${testDays} gün sonra kendiliğinden kapanır.`} İlk açılan ${esc(s.test_accounts)} hesap, deneme sohbeti hakkıyla konuşur. Uygulama herkese açılmadan önce kapat.`)
        + setting('open_to_all', 'Herkese ücretsiz', '18 yaş ve üstü bütün üyeler aylık kotayla ücretsiz kullanır.')
        + setting('gold_sales_enabled', 'Gold satışı', 'Kapalıyken Milo Gold önermez. Hediye Gold her zaman çalışır.'))}
      <div class="cols"><div>
        ${card('Ücretsiz kullanım', number('trial_chats', 'Deneme sohbeti, kişi başına bir kerelik', 'sohbet') + number('chat_minutes', 'Bir sohbetin süresi', 'dakika') + number('open_minutes', 'Herkese açıkken aylık kota', 'dakika') + number('test_accounts', 'Test grubunun büyüklüğü', 'hesap'))}
        ${card('Gold üyeler', number('gold_minutes', 'Aylık kota', 'dakika') + number('gold_chat_minutes', 'Bir sohbetin süresi', 'dakika'))}
        ${card('Para sınırları', number('monthly_budget_try', 'Toplam aylık gider sınırı', 'TL') + number('member_cost_cap_try', 'Üye başına aylık tavan', 'TL') + number('usd_try', 'Dolar kuru', 'TL') + number('income_tax_pct', 'Gelir vergisi payı', '%') + '<p class="note">Toplam sınır yalnızca ücretsiz kullanımı durdurur. Vergi oranını mali müşavirine sor.</p>')}
      </div><div>
        ${card('Yapay zekâ modeli', `<div class="f wide"><label for="s-model">Milo hangi modeli kullansın?</label><select id="s-model" data-k="model">${s.models.map((m) => `<option value="${esc(m.model)}" ${m.model === s.model ? 'selected' : ''} ${owner(m).locked_reason || !owner(m).hasKey ? 'disabled' : ''}>${esc(m.title)}</option>`).join('')}</select></div>
          ${isSuper() ? '<p><button data-a="test_model">Seçili modeli dene</button></p><div id="test" role="status"></div>' : ''}
          <ul class="rows">${s.models.map((m) => `<li><span><b>${esc(m.title)}</b><small>${esc(state(m))}</small></span>${m.model === s.model ? '<span class="tag ok">Kullanılıyor</span>' : isSuper() ? `<button class="del" data-a="remove_model" data-m="${esc(m.model)}" data-sure="Evet, kaldır">Kaldır</button>` : ''}</li>`).join('')}</ul>`, isSuper() ? '<button data-a="newmodel">Model ekle</button>' : '')}
        ${card('Milo\'nun sözleri', words('trial_done_text', 'Deneme sohbetleri bitince', 'Gold satışı kapalıyken Milo bunun yerine normal sohbeti önerir.') + words('quota_done_text', 'Aylık kota bitince'))}
      </div></div></fieldset>`;
  },
  finance() {
    const f = store.finance, years = pickYear(), all = allMonths(), rows = all.filter((x) => x.year === year), t = sum(rows), now = all.find((x) => x.month === month) || { ai: 0, play: 0, tax: 0 };
    const auto = (title, kind, v) => `<li><span><b>${title}</b><small>${kind}, kendiliğinden hesaplanır</small></span><b class="num">${money(v)}</b></li>`;
    return `<section class="card"><div class="head"><h2>${year} toplamı</h2>${legend}</div>${three(t)}${chart(rows)}</section>
      <section class="card" id="monthly"><div class="head"><h2>${monthName(month)} kayıtları</h2><button class="link" data-a="add">Kayıt ekle</button></div><ul class="rows money">
        ${now.play || now.tax ? auto('Gold abonelikleri', 'Gelir, KDV ve Google payı düşülmüş', now.play) + auto('Gelir vergisi payı', `Gider, tahmini yüzde ${count(f.taxPct)}`, now.tax) : ''}${auto('Yapay zekâ kullanımı', 'Gider, tahmini', now.ai)}
        ${f.rows.map((r) => `<li><span><b>${esc(r.title)}</b><small>${r.kind === 'income' ? 'Gelir' : 'Gider'}, ${r.monthly ? 'her ay' : day(r.date)}</small></span><b class="num">${money(r.amountTry)}${r.currency === 'USD' ? ` (${count(r.amount)} dolar)` : ''}</b><span class="act">${r.monthly && !r.stopped ? `<button data-a="finance_stop" data-r="${esc(r.id)}">Bu aydan sonra durdur</button>` : ''}<button class="del" data-a="finance_delete" data-r="${esc(r.id)}" data-sure="Emin misin? Evet, sil">${r.monthly ? 'Bütün aylardan sil' : 'Sil'}</button></span></li>`).join('')}</ul></section>
      <div class="cols">${card('Aylara göre', totals('Ay', rows.map((x) => [`<button class="link" data-a="month" data-m="${x.month}">${monthName(x.month).split(' ')[0]}</button>`, x]), t))}
        ${years.length > 1 ? card('Yıllara göre', totals('Yıl', years.map((y) => [y, sum(all.filter((x) => x.year === y))]))) : ''}</div>
      <p class="note">${f.salesOpen ? '' : 'Gold satışı kapalı. '}${f.foreign ? `TL dışında ödenen ${f.foreign} sipariş bu toplamlarda yok, Play Console'dan bak. ` : ''}Yapay zekâ gideri tahmindir, kesin tutar şirketin faturasındadır. Bu sayfa resmî muhasebe kaydı değildir.</p>`;
  },
  payments() {
    const p = store.payments, a = p.active, bad = ['failed', 'held', 'refunded'], good = ['received', 'renewed', 'resumed'];
    const paid = (r) => r.amount == null ? '' : r.currency === 'TRY' ? money(r.amount) : `${count(r.amount)} ${esc(r.currency)}`;
    return `<section class="card"><div class="nums">${num(a.month, 'aylık abone')}${num(a.year, 'yıllık abone')}${num(a.ending, 'iptal etti, süresi sürüyor')}${num(a.failed, 'ödemesi alınamadı')}</div></section>
      ${card('Son 100 ödeme olayı', p.rows.length ? `<table class="stack"><thead><tr><th>Olay</th><th>Üye</th><th>Paket</th><th class="num">Tutar</th><th>Zaman</th></tr></thead><tbody>${p.rows.map((r) => `<tr><td data-l="Olay"><span><span class="tag ${good.includes(r.kind) ? 'ok' : bad.includes(r.kind) ? 'no' : ''}">${paymentKinds[r.kind]}${r.test ? ' (deneme)' : ''}</span>${r.new ? ' <span class="tag g">Yeni</span>' : ''}</span></td><td data-l="Üye">${esc(r.email)}</td><td data-l="Paket">${r.plan === 'yillik' ? 'Yıllık' : 'Aylık'}</td><td data-l="Tutar" class="num">${paid(r)}</td><td data-l="Zaman">${time(r.at)}</td></tr>`).join('')}</tbody></table>` : empty('Henüz ödeme yok', p.salesOpen ? 'İlk ödeme gelince burada görünür.' : 'Gold satışı kapalı.'))}
      <p class="note">Tutar, üyenin ödediği KDV dahil fiyattır. Eline geçen tutar "Gelir ve gider" bölümündedir. İptal ve iade Google Play Console'dan yapılır.</p>`;
  },
  features: () => `<fieldset ${isSuper() ? '' : 'disabled'}>${card('Özellikleri aç veya kapat', store.settings.features.map((f) => toggle('f-' + esc(f.key), `data-feature="${esc(f.key)}"`, f.enabled, esc(f.title), esc(f.note))).join(''))}</fieldset>`,
  reports: () => card('Üyelerin bildirdiği cevaplar', store.reports.rows.length ? `<ul class="rows act">${store.reports.rows.map((r) => `<li><div><blockquote>${esc(r.reply)}</blockquote><small>Üyenin notu: ${esc(r.note || 'Yok')}</small><small>${time(r.at)}</small></div><button data-a="resolve_report" data-r="${esc(r.id)}">İncelendi</button></li>`).join('')}</ul>` : empty('Bekleyen bildirim yok', 'Üyeler Milo\'nun bir cevabını bildirince burada görünür.')),
  log() {
    const days = new Map(); for (const r of store.log.rows) { const d = day(r.at); days.set(d, [...(days.get(d) || []), r]); }
    return [...days].map(([d, rows]) => card(d, `<ul class="rows">${rows.map((r) => `<li><span>${esc(r.text)}<small>${esc(r.by)}</small></span><time>${clock(r.at)}</time></li>`).join('')}</ul>`)).join('') + '<p class="note">Son 100 işlem gösterilir.</p>';
  },
  admins: () => `<div class="cols">${card('Yönetici hesapları', `<ul class="rows">${store.admins.rows.map((r) => `<li><span><b>${esc(r.email)}</b><small>${r.role === 'super' ? 'Süper yönetici' : 'Yönetici'}</small></span>${r.role === 'super' ? '' : `<button class="del" data-a="remove_admin" data-id="${esc(r.id)}" data-sure="Evet, çıkar">Çıkar</button>`}</li>`).join('')}</ul>`)}
    ${card('Yönetici ekle', '<form data-f="admin"><p class="note">Yönetici üyeleri, bildirimleri ve kayıtları görür. Hediye Gold veremez, ayarları değiştiremez.</p><label for="email">E-posta</label><input id="email" type="email" required><button class="go">Yönetici ekle</button></form>')}</div>`,
};

/* ---------- Changes ---------- */
const done = { gift: 'Hediye Gold verildi.', revoke_gift: 'Hediye Gold kaldırıldı.', open_free: 'Yapay zekâ bu kişiye ücretsiz açıldı.', close_free: 'Ücretsiz yapay zekâ kapatıldı.',
  add_trial: '1 deneme sohbeti eklendi.', add_model: 'Model eklendi.', remove_model: 'Model kaldırıldı.', resolve_report: 'Bildirim kapatıldı.', add_admin: 'Yönetici eklendi.',
  remove_admin: 'Yönetici çıkarıldı.', set_setting: 'Ayar kaydedildi.', set_feature: 'Özellik kaydedildi.', finance_add: 'Kayıt eklendi.', finance_stop: 'Kayıt sonraki aylarda sayılmayacak.', finance_delete: 'Kayıt silindi.' };
/** The notice comes as soon as the server has saved; the page then refreshes in place. */
async function change(action, args, shut) {
  await call(action, args);
  if (shut) $('drawer').close();
  say(done[action]);
  await open(tab, true);
  if (panel === 'member') drawPanel('member');
}
/** Runs one change at a time and shows its error in place. */
let busy = false;
async function run(work, { button, undo } = {}) {
  if (busy) return undo?.(); busy = true; say(''); button?.setAttribute('aria-busy', 'true');
  try { await work(); } catch (e) { undo?.(); say(e.message, true); } finally { busy = false; button?.removeAttribute('aria-busy'); }
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) { if (!e.target.closest('#nav')) $('nav').classList.contains('open') && menu(false); return; }
  const d = b.dataset, button = b;
  if (d.t) return show(d.t);
  if (d.u) { selected = d.u; return drawPanel('member'); }
  if (d.type !== undefined) { query.type = d.type; for (const x of $('types').children) x.setAttribute('aria-pressed', x === b); return search(); }
  if (d.a === 'more') return menu(!$('nav').classList.contains('open'));
  if (d.a === 'close') return $('drawer').close();
  if (d.a === 'add') return drawPanel('finance');
  if (d.a === 'newmodel') return drawPanel('model');
  if (d.a === 'retry') return location.reload();
  if (b.id === 'out' || d.a === 'logout') return run(async () => { await sb.auth.signOut(); location.reload(); }, { button });
  if (d.a === 'login') return run(async () => { await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } }); }, { button });
  if (d.a === 'prev' || d.a === 'next') { query.offset = Math.max(0, query.offset + (d.a === 'next' ? 50 : -50)); return search(true); }
  if (d.a === 'month') return run(async () => {
    const old = month; month = d.m; $('view').className = 'wait';
    try { await open('finance', true); } catch (err) { month = old; $('view').className = ''; throw err; }
    $('monthly')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  // Deleting needs a second press on the same button.
  if (d.sure && !b.classList.contains('sure')) {
    const text = b.textContent; b.classList.add('sure'); b.textContent = d.sure;
    setTimeout(() => { b.classList.remove('sure'); b.textContent = text; }, 4000); return;
  }
  if (d.a === 'test_model') return run(async () => {
    $('test').innerHTML = '';
    const r = await call('test_model');
    $('test').innerHTML = `<dl><dt>Örnek cümle</dt><dd>Yesterday I go to the market with my friend.</dd><dt>Milo</dt><dd>${esc(r.replyEnglish)}</dd><dt>Düzeltme</dt><dd>${esc(r.correctionEnglish || 'Yok')}</dd><dt>Açıklama</dt><dd>${esc(r.explanationTurkish || 'Yok')}</dd><dt>Süre</dt><dd>${(r.ms / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} saniye</dd></dl>`;
  }, { button });
  const args = { finance_stop: { id: d.r, month }, finance_delete: { id: d.r }, remove_model: { model: d.m }, resolve_report: { id: d.r }, remove_admin: { userId: d.id } }[d.a] || { userId: selected };
  if (d.a) return run(() => change(d.a, args), { button });
});
document.addEventListener('submit', (e) => {
  e.preventDefault(); const f = e.target.dataset.f, val = (id) => $(id).value.trim(), at = { button: e.submitter };
  if (f === 'code') return run(async () => {
    const id = e.target.dataset.id, c = await sb.auth.mfa.challenge({ factorId: id });
    const v = c.error ? c : await sb.auth.mfa.verify({ factorId: id, challengeId: c.data.id, code: val('code') });
    if (v.error) { $('code').select(); throw new Error('Kod doğru değil veya süresi doldu. Yeni kodu yaz.'); }
    await start();
  }, at);
  if (f === 'gift') return run(() => change('gift', { userId: selected, days: Number(val('days')), reason: val('reason') }), at);
  if (f === 'free') return run(() => change('open_free', { userId: selected, minutes: Number(val('minutes')) }), at);
  if (f === 'model') return run(() => change('add_model', { provider: val('provider'), model: val('mid'), title: val('mtitle'), inputUsd: Number(val('min')), outputUsd: Number(val('mout')) }, true), at);
  if (f === 'finance') return run(async () => {
    const date = val('fdate');
    await call('finance_add', { kind: val('fkind'), title: val('ftitle'), amount: Number(val('famount')), currency: val('fcur'), date, monthly: $('fmonthly').checked });
    month = date.slice(0, 7); year = date.slice(0, 4); // show the month it went into
    $('drawer').close(); say(done.finance_add); await open('finance', true);
  }, at);
  if (f === 'admin') return run(() => change('add_admin', { email: val('email') }), at);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('nav').classList.contains('open')) { menu(false); $('more').focus(); } });
// Pressing or pointing at a section starts loading it before the click ends. Payments wait: opening them marks them as seen.
document.addEventListener('pointerdown', (e) => {
  const t = e.target.closest?.('[data-t]')?.dataset.t;
  if (t && t !== 'payments') for (const k of tabs[t][2]) if (!store[k]) load(k).catch(() => {});
});
addEventListener('popstate', () => { if (role && fromHash() !== tab) { $('drawer').close(); show(fromHash()); } });

let wait;
document.addEventListener('input', (e) => { if (e.target.id === 'q') { clearTimeout(wait); wait = setTimeout(search, 250); } });
async function search(keep) {
  clearTimeout(wait); query = { q: $('q').value.trim(), type: query.type, offset: keep === true ? query.offset : 0 };
  try { if (await load('members') && $('rows')) $('rows').innerHTML = rowsHtml(); } catch (e) { say(e.message, true); }
}
document.addEventListener('change', (e) => {
  const t = e.target, check = t.type === 'checkbox', value = check ? t.checked : t.value;
  const undo = () => { if (check) t.checked = !value; else if (t.dataset.k) t.value = store.settings[t.dataset.k]; };
  if (t.id === 'year') { year = t.value; return draw(); }
  if (t.id === 's-test') return run(() => change('set_setting', { key: 'test_until', value: t.checked ? dateIn(testDays) : '2000-01-01' }), { undo });
  if (t.dataset.feature) return run(() => change('set_feature', { key: t.dataset.feature, enabled: value }), { undo });
  if (t.dataset.k) return run(() => change('set_setting', { key: t.dataset.k, value: String(value) }), { undo });
});
run(start);
