'use strict';
const cfg = window.SSW_ADMIN;
const sb = window.supabase.createClient(cfg.url, cfg.publishableKey);
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const say = (t, bad) => { $('msg').textContent = t; $('msg').className = bad ? 'bad' : ''; $('msg').hidden = !t; };
const day = (v) => v ? new Date(v).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const time = (v) => new Date(v).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const monthName = (m) => new Date(m + '-15').toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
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
const tabs = { members: 'Üyeler', payments: 'Ödemeler', finance: 'Gelir ve gider', ai: 'Yapay zekâ ayarları', features: 'Özellikler', reports: 'Bildirimler', log: 'İşlem kaydı', admins: 'Yöneticiler' };
let role = '', tab = 'members', settings = null, list = null, selected = '', query = { q: '', type: '', offset: 0 }, ask = 0, month = '', year = '', unseen = 0;
const isSuper = () => role === 'super';

async function call(action, args = {}) {
  const { data } = await sb.auth.getSession();
  const res = await fetch(cfg.url + '/functions/v1/ssw-admin', { method: 'POST',
    headers: { authorization: 'Bearer ' + (data.session?.access_token || ''), apikey: cfg.publishableKey, 'content-type': 'application/json' },
    body: JSON.stringify({ action, args }) }).catch(() => null);
  const body = await res?.json().catch(() => null);
  if (!res?.ok || !body || body.error) throw new Error(!res ? 'Sunucuya ulaşılamadı. İnterneti kontrol edip yeniden dene.' : errors[body?.error] || 'Sunucuda bir hata oldu, işlem kaydedilmedi. Kod: ' + (body?.error || res.status));
  return body;
}

/* Sign-in: Google first, then the code from the authenticator app. */
async function start() {
  const { data } = await sb.auth.getSession();
  if (!data.session) {
    $('view').innerHTML = '<div class="box"><h2>Giriş yap</h2><p>Bu sayfa yalnızca yöneticiler içindir.</p><button class="go" data-a="login">Google ile giriş yap</button></div>';
    return;
  }
  $('out').hidden = false; $('who').textContent = data.session.user.email;
  const level = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (level.error) throw new Error('Giriş durumu okunamadı. Sayfayı yenile.');
  if (level.data.currentLevel !== 'aal2') return secondStep();
  const me = await call('me'); role = me.role; unseen = me.newPayments || 0;
  $('who').textContent = data.session.user.email + (isSuper() ? ', süper yönetici' : ', yönetici');
  open('members');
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
    setup = `<p>Telefonundaki doğrulama uygulamasıyla (örneğin Google Authenticator) bu kareyi okut.</p><img alt="Kurulum karesi" src="${esc(made.data.totp.qr_code)}"><p class="note">Okutamıyorsan bu kodu elle gir: ${esc(made.data.totp.secret)}</p>`;
  }
  $('view').innerHTML = `<form class="box" data-f="code" data-id="${esc(id)}"><h2>İkinci doğrulama</h2>${setup}<label for="code">Uygulamadaki 6 haneli kod</label><input id="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required><button class="go">Onayla</button></form>`;
  $('code').focus();
}

async function open(name) {
  tab = name; const mine = ++ask;
  $('nav').innerHTML = Object.entries(tabs).filter(([k]) => isSuper() || !['admins', 'finance', 'payments'].includes(k))
    .map(([k, v]) => `<button role="tab" data-t="${k}" aria-selected="${k === tab}">${v}${k === 'payments' && unseen && tab !== k ? ` (${unseen} yeni)` : ''}</button>`).join('');
  const html = await views[name]();
  if (mine === ask) $('view').innerHTML = html; // a slower, older answer never overwrites a newer one
}

const table = (head, rows, empty) => rows.length
  ? `<table class="stack"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td data-l="${head[i]}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`
  : `<p>${empty}</p>`;

const quota = (m) => {
  const q = Math.max(m.type !== 'free' ? settings.gold_minutes : 0, m.freeMinutes || 0, settings.open_to_all ? settings.open_minutes : 0);
  return q ? `${Math.min(q, Math.ceil(m.usedSeconds / 60))} / ${q} dk` : 'Deneme hakkı';
};
const until = (m) => m.type === 'free' ? 'Yok' : m.goldUntil ? day(m.goldUntil) : 'Süresiz';

function rowsHtml() {
  return `${table(['Üye', 'Üyelik', 'Bitiş', 'Kota', 'Bu ay'], list.members.map((m) => [
    `<button data-u="${esc(m.id)}">${esc(m.name || m.email)}</button>`, `<span class="tag ${m.type === 'free' ? '' : 'g'}">${types[m.type]}</span>`,
    until(m), quota(m), m.chats + ' sohbet']), 'Bu aramaya uyan üye yok.')}
    <p>${query.offset > 0 ? '<button data-a="prev">Önceki</button> ' : ''}${query.offset + 50 < list.total ? '<button data-a="next">Sonraki</button>' : ''}</p>`;
}
function sideHtml() {
  const m = list.members.find((x) => x.id === selected);
  if (!m) return '<p>Ayrıntı için bir üye seç.</p>';
  let act = '';
  if (isSuper()) {
    act = m.type === 'gold' ? '<p>Aboneliği Google Play\'den aldı. İptal ve ödeme işlemleri Google Play\'de yapılır.</p>'
      : m.type === 'gift' ? '<button data-a="revoke_gift">Hediye Gold\'u kaldır</button>'
      : `<form data-f="gift"><h3>Hediye Gold ver</h3><label for="days">Süre</label><select id="days"><option value="7">7 gün</option><option value="30" selected>30 gün</option><option value="90">90 gün</option><option value="365">1 yıl</option><option value="0">Süresiz</option></select><label for="reason">Neden</label><input id="reason" maxlength="200" required><button class="go">Hediye Gold ver</button></form>`;
    act += m.freeMinutes ? `<h3 style="margin-top:24px">Ücretsiz yapay zekâ</h3><p style="margin:0">Ayda ${m.freeMinutes} dakika açık. Ana düğme kapalıyken de test kullanıcısı olarak konuşabilir.</p><button data-a="close_free">Bu kişiye kapat</button>`
      : '<form data-f="free"><h3 style="margin-top:24px">Ücretsiz yapay zekâ</h3><p style="margin:0">Test kullanıcısı yapmak için kota ver. Ana düğme kapalıyken de çalışır.</p><label for="minutes">Aylık kota, dakika</label><input id="minutes" type="number" min="1" max="5000" value="50" required><button>Bu kişiye ücretsiz aç</button></form>';
    act += '<button data-a="add_trial">1 deneme sohbeti ekle</button>';
  }
  return `<h2>${esc(m.name || m.email)}</h2><span class="tag ${m.type === 'free' ? '' : 'g'}">${types[m.type]}</span><dl><dt>E-posta</dt><dd>${esc(m.email)}</dd><dt>18 yaş onayı</dt><dd>${m.confirmed ? 'Verildi' : 'Henüz yok'}</dd><dt>Son sohbet</dt><dd>${m.lastChatAt ? day(m.lastChatAt) : 'Yok'}</dd><dt>Üyelik bitişi</dt><dd>${until(m)}</dd><dt>Kota</dt><dd>${quota(m)}</dd><dt>Bu ayki gider</dt><dd>${money(m.costTry)}</dd></dl>${act}<p class="note">Sohbetin içeriği saklanmaz ve burada görünmez.</p>`;
}
async function loadMembers() { list = await call('members', query); }

const number = (k, label, max) => `<label for="s-${k}">${label}</label><input id="s-${k}" data-k="${k}" type="number" min="${['trial_chats', 'monthly_budget_try', 'income_tax_pct'].includes(k) ? 0 : 1}" ${max ? `max="${max}"` : 'step="any"'} value="${esc(settings[k])}">`;
const toggle = (k, label, note) => `<label class="sw" for="s-${k}"><input type="checkbox" id="s-${k}" data-k="${k}" ${settings[k] ? 'checked' : ''}><span>${label}<small>${note}</small></span></label>`;

const dateIn = (days) => new Date(Date.now() + days * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const testDays = 30;
/** The test opening is a last day, so that it ends even if nobody switches it off. */
function testToggle() {
  const on = settings.test_until >= today();
  return `<label class="sw" for="s-test"><input type="checkbox" id="s-test" ${on ? 'checked' : ''}><span>Test kullanıcılarına açık<small>${on ? `${settings.test_until.split('-').reverse().join('.')} sonunda kendiliğinden kapanır.` : `Açınca ${testDays} gün sonra kendiliğinden kapanır.`} İlk açılan ${esc(settings.test_accounts)} hesap, deneme sohbeti hakkıyla konuşur. Uygulama herkese açılmadan önce kapat.</small></span></label>`;
}

const views = {
  async members() {
    [settings] = await Promise.all([call('settings'), loadMembers()]);
    const c = list.counts, card = (v, t) => `<div><b>${v}</b><span>${t}</span></div>`;
    return `<div class="nums">${card(c.gold, 'ödeyen Gold üye')}${card(c.gift, 'hediye Gold üye')}${card(c.free, 'ücretsiz üye')}${card(c.chats, 'bu ayki sohbet')}${card(money(list.costTry), 'bu ayki gider')}</div>
      <div class="two"><section><div class="find"><input id="q" aria-label="Üye ara" placeholder="Ad veya e-posta ara" value="${esc(query.q)}"><select id="type" aria-label="Üyelik türü"><option value="">Bütün üyeler</option>${Object.entries(types).map(([k, v]) => `<option value="${k}" ${query.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div><div id="rows">${rowsHtml()}</div></section><aside id="side">${sideHtml()}</aside></div>
      <p class="note">Listede uygulamaya giriş yapan herkes yer alır. Hediye Gold\'u şimdiden verebilirsin. Üye, 18 yaş onayını verince yapay zekâ sohbeti açılır.</p>`;
  },
  async ai() {
    settings = await call('settings');
    const owner = (m) => settings.providers.find((p) => p.provider === m.provider);
    const state = (m) => { const p = owner(m); return p.locked_reason ? 'Kilitli. ' + p.locked_reason : p.hasKey ? 'Hazır' : 'Gizli anahtar bekleniyor'; };
    return `<fieldset ${isSuper() ? '' : 'disabled'} style="border:0;padding:0;margin:0"><div class="zone">${toggle('ai_enabled', 'Milo ile yapay zekâ sohbeti', 'Ana düğme. Kapalıyken üyeler Milo\'nun kendi sohbetini kullanır. Üyeler sekmesinde kota verdiğin test kullanıcıları ve süper yönetici yine konuşabilir.')}${testToggle()}${toggle('open_to_all', 'Herkese ücretsiz', '18 yaş ve üstü bütün üyeler aylık kotayla ücretsiz kullanır.')}${toggle('gold_sales_enabled', 'Gold satışı', 'Kapalıyken Milo Gold önermez. Hediye Gold her zaman çalışır.')}</div>
      <div class="set"><section><h2>Sınırlar</h2>${number('open_minutes', 'Herkese açıkken kişi başına aylık kota, dakika', 5000)}${number('gold_minutes', 'Gold üyenin aylık kotası, dakika', 5000)}${number('trial_chats', 'Kişi başına bir kerelik deneme sohbeti', 100)}${number('test_accounts', 'Test grubundaki hesap sayısı', 1000)}${number('chat_minutes', 'Ücretsiz bir sohbetin süresi, dakika', 60)}${number('gold_chat_minutes', 'Gold üyenin bir sohbetinin süresi, dakika', 120)}${number('member_cost_cap_try', 'Üye başına aylık gider tavanı, TL')}${number('monthly_budget_try', 'Toplam aylık gider sınırı, TL')}${number('usd_try', 'Hesaplarda kullanılan dolar kuru, TL')}${number('income_tax_pct', 'Abonelik gelirinden ayrılan gelir vergisi, yüzde', 60)}<p class="note">Toplam gider sınırı ücretsiz kullanımı durdurur. Ödeme yapan üyeler için üye başına tavan geçerlidir. Vergi oranını mali müşavirine sor.</p></section>
      <section><h2>Yapay zekâ modeli</h2><label for="s-model">Milo hangi modeli kullansın?</label><select id="s-model" data-k="model">${settings.models.map((m) => `<option value="${esc(m.model)}" ${m.model === settings.model ? 'selected' : ''} ${owner(m).locked_reason || !owner(m).hasKey ? 'disabled' : ''}>${esc(m.title)}</option>`).join('')}</select>
      <ul>${settings.models.map((m) => `<li>${esc(m.title)}: ${esc(state(m))} ${isSuper() && m.model !== settings.model ? `<button data-a="remove_model" data-m="${esc(m.model)}">Kaldır</button>` : ''}</li>`).join('')}</ul>
      ${isSuper() ? '<p><button data-a="test_model">Seçili modeli dene</button></p><div id="test" role="status"></div>' : ''}
      ${isSuper() ? `<form data-f="model" class="zone"><h3>Model ekle</h3><label for="provider">Şirket</label><select id="provider">${settings.providers.map((p) => `<option value="${p.provider}">${esc(p.title)}</option>`).join('')}</select><label for="mid">Modelin teknik adı</label><input id="mid" placeholder="gpt-6-luna" pattern="[a-z0-9][a-z0-9.\\-]{2,60}" required><label for="mtitle">Listede görünecek ad</label><input id="mtitle" maxlength="60" required><label for="min">1 milyon giriş fiyatı, dolar</label><input id="min" type="number" min="0" max="100" step="any" required><label for="mout">1 milyon çıkış fiyatı, dolar</label><input id="mout" type="number" min="0" max="500" step="any" required><button class="go" style="margin-top:12px">Modeli ekle</button><p class="note">Gizli anahtarı buraya yazma. Anahtarlar yalnızca sunucuda durur.</p></form>` : ''}
      <h2>Milo'nun sözleri</h2><label for="s-trial_done_text">Deneme sohbetleri bitince</label><input id="s-trial_done_text" data-k="trial_done_text" maxlength="400" value="${esc(settings.trial_done_text)}"><p class="note">Gold satışı kapalıyken Milo bunun yerine normal sohbeti önerir.</p><label for="s-quota_done_text">Aylık kota bitince</label><input id="s-quota_done_text" data-k="quota_done_text" maxlength="400" value="${esc(settings.quota_done_text)}"></section></div></fieldset>`;
  },
  async finance() {
    const f = await call('finance', month ? { month } : {});
    if (!month) month = f.month;
    const all = f.months.map((x) => ({ month: x.month, year: x.month.slice(0, 4), ai: +x.ai, play: +x.play, tax: +x.tax, income: +x.income + +x.play, expense: +x.expense + +x.ai + +x.tax }));
    const total = (rows) => rows.reduce((t, x) => ({ income: t.income + x.income, expense: t.expense + x.expense }), { income: 0, expense: 0 });
    const years = [...new Set(all.map((x) => x.year))].reverse();
    if (!years.includes(year)) year = month.slice(0, 4);
    if (!years.includes(year)) year = years[0];
    const rows = all.filter((x) => x.year === year), t = total(rows), now = all.find((x) => x.month === month) || { ai: 0, play: 0, tax: 0, income: 0, expense: 0 };
    const left = (x) => { const v = x.income - x.expense; return v < 0 ? `<span class="loss">${money(v)}</span>` : money(v); };
    const big = (x) => `<div class="nums"><div><b>${money(x.income)}</b><span>gelir</span></div><div><b>${money(x.expense)}</b><span>gider</span></div><div><b>${left(x)}</b><span>${x.income < x.expense ? 'zarar' : 'kalan'}</span></div></div>`;
    const top = Math.max(...rows.map((x) => Math.max(x.income, x.expense)));
    const short = (m) => new Date(m + '-15').toLocaleDateString('tr-TR', { month: 'short' });
    const bar = (v, c) => `<i class="${c}" style="height:${v > 0 ? Math.max(2, v / top * 100) : 0}%"></i>`;
    const chart = top > 0 ? `<figure><figcaption><span><i class="in"></i>Gelir</span><span><i class="ex"></i>Gider</span><span>En yüksek çubuk: ${money(top)}</span></figcaption><div class="bars">${Array.from({ length: 12 }, (_, i) => {
      const m = `${year}-${String(i + 1).padStart(2, '0')}`, x = rows.find((r) => r.month === m);
      return x ? `<button data-a="month" data-m="${m}" aria-label="${monthName(m)}: gelir ${money(x.income)}, gider ${money(x.expense)}"><span>${bar(x.income, 'in')}${bar(x.expense, 'ex')}</span>${short(m)}<em>${monthName(m)}<br>Gelir ${money(x.income)}<br>Gider ${money(x.expense)}<br>Kalan ${money(x.income - x.expense)}</em></button>` : `<div><span></span>${short(m)}</div>`;
    }).join('')}</div></figure>` : `<p>${year} yılında henüz gelir veya gider yok.</p>`;
    const sum = (r) => money(r.amountTry) + (r.currency === 'USD' ? ` (${Number(r.amount).toLocaleString('tr-TR')} dolar)` : '');
    const start = month === f.thisMonth ? today() : month + '-01';
    return `<div class="year"><label for="year">Yıl</label><select id="year">${years.map((y) => `<option ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select><button data-a="add">Kayıt ekle</button></div>
      <h2>${year} toplamı</h2>${big(t)}${chart}
      <table class="fin"><thead><tr><th>Ay</th><th>Gelir</th><th>Gider</th><th>Kalan</th></tr></thead><tbody>${rows.map((x) => `<tr><td><button data-a="month" data-m="${x.month}">${monthName(x.month).split(' ')[0]}</button></td><td>${money(x.income)}</td><td>${money(x.expense)}</td><td>${left(x)}</td></tr>`).join('')}</tbody><tfoot><tr><td>Toplam</td><td>${money(t.income)}</td><td>${money(t.expense)}</td><td>${left(t)}</td></tr></tfoot></table>
      ${years.length > 1 ? `<h2 style="margin-top:36px">Yıllara göre</h2><table class="fin"><thead><tr><th>Yıl</th><th>Gelir</th><th>Gider</th><th>Kalan</th></tr></thead><tbody>${years.map((y) => { const s = total(all.filter((x) => x.year === y)); return `<tr><td>${y}</td><td>${money(s.income)}</td><td>${money(s.expense)}</td><td>${left(s)}</td></tr>`; }).join('')}</tbody></table>` : ''}
      <h2 id="monthly" style="margin-top:36px">${monthName(month)} kayıtları</h2>
      <div class="two"><section>${table(['Kayıt', 'Tür', 'Tarih', 'Tutar', 'İşlem'], [
        ...(now.play || now.tax ? [['Gold abonelikleri (KDV ve Google payı düşülmüş)', 'Gelir', 'Ay boyunca', money(now.play), 'Kendiliğinden hesaplanır'],
          [`Gelir vergisi payı (tahmini, %${Number(f.taxPct).toLocaleString('tr-TR')})`, 'Gider', 'Ay boyunca', money(now.tax), 'Kendiliğinden hesaplanır']] : []),
        ['Yapay zekâ kullanımı (tahmini)', 'Gider', 'Ay boyunca', money(now.ai), 'Kendiliğinden hesaplanır'],
        ...f.rows.map((r) => [esc(r.title), r.kind === 'income' ? 'Gelir' : 'Gider', r.monthly ? 'Her ay' : day(r.date), sum(r),
          `${r.monthly && !r.stopped ? `<button data-a="finance_stop" data-r="${esc(r.id)}">Bu aydan sonra durdur</button> ` : ''}<button data-a="finance_delete" data-r="${esc(r.id)}">${r.monthly ? 'Bütün aylardan sil' : 'Sil'}</button>`])], '')}</section>
      <aside><form data-f="finance"><h3>Kayıt ekle</h3><label for="fkind">Tür</label><select id="fkind"><option value="expense">Gider</option><option value="income">Gelir</option></select><label for="ftitle">Açıklama</label><input id="ftitle" maxlength="80" placeholder="Supabase paketi" required><label for="famount">Tutar</label><input id="famount" type="number" min="0.01" max="100000000" step="0.01" required><label for="fcur">Para birimi</label><select id="fcur"><option value="TRY">TL</option><option value="USD">Dolar</option></select><label for="fdate">Tarih</label><input id="fdate" type="date" min="2020-01-01" max="${today()}" value="${start}" required><label class="sw" for="fmonthly"><input type="checkbox" id="fmonthly"><span>Her ay tekrarla</span></label><button class="go">Kaydet</button></form>
        <p class="note">Dolar tutarı, kaydettiğin andaki kurla (${Number(f.usdTry).toLocaleString('tr-TR')} TL) çevrilir. Kuru "Yapay zekâ ayarları" sekmesinden değiştirirsin.</p></aside></div>
      <p class="note">${f.salesOpen ? '' : 'Gold satışı kapalı. '}Abonelik geliri Google Play\'den kendiliğinden yazılır, elle ekleme. ${f.foreign ? `TL dışında ödenen ${f.foreign} sipariş bu toplamlarda yok, Play Console\'dan bak. ` : ''}Yapay zekâ gideri kullanıma göre tahmindir, kesin tutar şirketin faturasındadır. Bu sayfa resmî muhasebe kaydı değildir.</p>`;
  },
  async payments() {
    const p = await call('payments'), a = p.active, card = (v, t) => `<div><b>${v}</b><span>${t}</span></div>`;
    unseen = 0; $('nav').querySelector('[data-t=payments]').textContent = tabs.payments;
    const paid = (r) => r.amount == null ? '' : r.currency === 'TRY' ? money(r.amount) : `${Number(r.amount).toLocaleString('tr-TR')} ${esc(r.currency)}`;
    return `<div class="nums">${card(a.month, 'aylık abone')}${card(a.year, 'yıllık abone')}${card(a.ending, 'iptal etti, süresi sürüyor')}${card(a.failed, 'ödemesi alınamadı')}</div>
      <h2>Son 100 ödeme olayı</h2>${table(['Zaman', 'Üye', 'Olay', 'Paket', 'Tutar'], p.rows.map((r) => [time(r.at), esc(r.email),
        `${r.new ? '<span class="tag g">Yeni</span> ' : ''}${paymentKinds[r.kind]}${r.test ? ' (deneme)' : ''}`, r.plan === 'yillik' ? 'Yıllık' : 'Aylık', paid(r)]), p.salesOpen ? 'Henüz ödeme yok.' : 'Gold satışı kapalı, henüz ödeme yok.')}
      <p class="note">Tutar, üyenin ödediği KDV dahil fiyattır. Eline geçen tutar "Gelir ve gider" sekmesindedir. İptal ve iade Google Play Console'dan yapılır.</p>`;
  },
  async features() {
    settings = await call('settings');
    return `<h2>Özellikleri aç veya kapat</h2><fieldset ${isSuper() ? '' : 'disabled'} style="border:0;padding:0;margin:0;max-width:720px">${settings.features.map((f) => `<label class="sw" for="f-${esc(f.key)}"><input type="checkbox" id="f-${esc(f.key)}" data-feature="${esc(f.key)}" ${f.enabled ? 'checked' : ''}><span>${esc(f.title)}<small>${esc(f.note)}</small></span></label>`).join('')}</fieldset>`;
  },
  async reports() {
    const { rows } = await call('reports');
    return '<h2>Üyelerin bildirdiği cevaplar</h2>' + table(['Zaman', 'Milo\'nun cevabı', 'Üyenin notu', 'İşlem'],
      rows.map((r) => [time(r.at), esc(r.reply), esc(r.note || 'Yok'), `<button data-a="resolve_report" data-r="${esc(r.id)}">İncelendi</button>`]), 'Bekleyen bildirim yok.');
  },
  async log() {
    const { rows } = await call('log');
    return '<h2>Son 100 işlem</h2>' + table(['Zaman', 'Yapan', 'İşlem'], rows.map((r) => [time(r.at), esc(r.by), esc(r.text)]), 'Henüz işlem yok.');
  },
  async admins() {
    const { rows } = await call('admins');
    return '<h2>Yöneticiler</h2>' + table(['E-posta', 'Yetki', 'İşlem'], rows.map((r) => [esc(r.email), r.role === 'super' ? 'Süper yönetici' : 'Yönetici',
      r.role === 'super' ? '' : `<button data-a="remove_admin" data-id="${esc(r.id)}">Çıkar</button>`]), '') +
      '<form data-f="admin" style="max-width:440px;margin-top:24px"><label for="email">Yeni yöneticinin e-postası</label><input id="email" type="email" required><button class="go" style="margin-top:12px">Yönetici ekle</button></form><p class="note">Yönetici üyeleri, bildirimleri ve kayıtları görür. Hediye Gold veremez, ayarları değiştiremez.</p>';
  },
};

const done = { gift: 'Hediye Gold verildi.', revoke_gift: 'Hediye Gold kaldırıldı.', open_free: 'Yapay zekâ bu kişiye ücretsiz açıldı.', close_free: 'Ücretsiz yapay zekâ kapatıldı.',
  add_trial: '1 deneme sohbeti eklendi.', add_model: 'Model eklendi.', remove_model: 'Model kaldırıldı.', resolve_report: 'Bildirim kapatıldı.', add_admin: 'Yönetici eklendi.',
  remove_admin: 'Yönetici çıkarıldı.', set_setting: 'Ayar kaydedildi.', set_feature: 'Özellik kaydedildi.', finance_add: 'Kayıt eklendi.', finance_stop: 'Kayıt sonraki aylarda sayılmayacak.', finance_delete: 'Kayıt silindi.' };
async function change(action, args) { await call(action, args); await open(tab); say(done[action]); clearTimeout(change.t); change.t = setTimeout(() => say(''), 5000); }
/** Runs one action at a time and shows its error in place. */
let busy = false;
async function run(work, reload) {
  if (busy) return; busy = true; say('');
  try { await work(); } catch (e) { if (reload) await open(tab).catch(() => {}); say(e.message, true); } finally { busy = false; }
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (b.id === 'out') return run(async () => { await sb.auth.signOut(); location.reload(); });
  if (d.t) return run(() => open(d.t));
  if (d.u) { selected = d.u; $('side').innerHTML = sideHtml(); if (innerWidth <= 820) $('side').scrollIntoView(); return; }
  if (d.a === 'login') return run(async () => { await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } }); });
  if (d.a === 'prev' || d.a === 'next') return run(async () => { query.offset = Math.max(0, query.offset + (d.a === 'next' ? 50 : -50)); await loadMembers(); $('rows').innerHTML = rowsHtml(); });
  if (d.a === 'test_model') return run(async () => {
    $('test').innerHTML = '<p>Deneniyor</p>';
    try {
      const r = await call('test_model');
      $('test').innerHTML = `<dl><dt>Örnek cümle</dt><dd>Yesterday I go to the market with my friend.</dd><dt>Milo</dt><dd>${esc(r.replyEnglish)}</dd><dt>Düzeltme</dt><dd>${esc(r.correctionEnglish || 'Yok')}</dd><dt>Açıklama</dt><dd>${esc(r.explanationTurkish || 'Yok')}</dd><dt>Süre</dt><dd>${(r.ms / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} saniye</dd></dl>`;
    } catch (e) { $('test').innerHTML = ''; throw e; }
  });
  if (d.a === 'add') { $('ftitle').scrollIntoView({ behavior: 'smooth', block: 'center' }); return $('ftitle').focus({ preventScroll: true }); }
  if (d.a === 'month') return run(async () => {
    const old = month; month = d.m;
    try { await open('finance'); } catch (e) { month = old; throw e; }
    $('monthly').scrollIntoView({ behavior: 'smooth' });
  });
  if (d.a === 'finance_stop') return run(() => change(d.a, { id: d.r, month }));
  if (d.a === 'finance_delete') return run(() => change(d.a, { id: d.r }));
  if (d.a === 'remove_model') return run(() => change(d.a, { model: d.m }));
  if (d.a === 'resolve_report') return run(() => change(d.a, { id: d.r }));
  if (d.a === 'remove_admin') return run(() => change(d.a, { userId: d.id }));
  if (d.a) return run(() => change(d.a, { userId: selected }));
});
document.addEventListener('submit', (e) => {
  e.preventDefault(); const f = e.target.dataset.f, val = (id) => $(id).value.trim();
  if (f === 'code') return run(async () => {
    const id = e.target.dataset.id, c = await sb.auth.mfa.challenge({ factorId: id });
    const v = c.error ? c : await sb.auth.mfa.verify({ factorId: id, challengeId: c.data.id, code: val('code') });
    if (v.error) throw new Error('Kod doğru değil veya süresi doldu. Yeni kodu yaz.');
    await start();
  });
  if (f === 'gift') return run(() => change('gift', { userId: selected, days: Number(val('days')), reason: val('reason') }));
  if (f === 'free') return run(() => change('open_free', { userId: selected, minutes: Number(val('minutes')) }));
  if (f === 'model') return run(() => change('add_model', { provider: val('provider'), model: val('mid'), title: val('mtitle'), inputUsd: Number(val('min')), outputUsd: Number(val('mout')) }));
  if (f === 'finance') return run(async () => {
    const date = val('fdate');
    await call('finance_add', { kind: val('fkind'), title: val('ftitle'), amount: Number(val('famount')), currency: val('fcur'), date, monthly: $('fmonthly').checked });
    month = date.slice(0, 7); year = date.slice(0, 4); // show the month it went into
    await open('finance'); say(done.finance_add);
  });
  if (f === 'admin') return run(() => change('add_admin', { email: val('email') }));
});
let wait;
document.addEventListener('input', (e) => {
  if (e.target.id !== 'q') return;
  clearTimeout(wait); wait = setTimeout(search, 350);
});
async function search() {
  const mine = ++ask; query = { q: $('q').value.trim(), type: $('type').value, offset: 0 };
  try { const found = await call('members', query); if (mine === ask) { list = found; $('rows').innerHTML = rowsHtml(); } } catch (e) { say(e.message, true); }
}
document.addEventListener('change', (e) => {
  const t = e.target, value = t.type === 'checkbox' ? t.checked : t.value;
  if (t.id === 'type') return search();
  if (t.id === 'year') return run(async () => { year = t.value; await open('finance'); });
  if (t.id === 's-test') return run(() => change('set_setting', { key: 'test_until', value: t.checked ? dateIn(testDays) : '2000-01-01' }), true);
  if (t.dataset.feature) return run(() => change('set_feature', { key: t.dataset.feature, enabled: value }), true);
  if (t.dataset.k) return run(() => change('set_setting', { key: t.dataset.k, value: String(value) }), true);
});
run(start);
