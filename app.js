/* حساب السكن — نسخة الديمو: كل حاجة في المتصفح، مفيش سيرفر */

/* إعدادات السيرفر: سيبها فاضية وهتشتغل نسخة الديمو المحلية.
   لما تعمل مشروع Supabase حط الرابط والمفتاح هنا (أو في config.js). */
const CFG = window.DORM_CONFIG || { url: '', key: '' };
const LIVE = !!(CFG.url && CFG.key);
let sb = null;

/* ====== التثبيت كتطبيق (PWA) ====== */
const PWA_ON = location.protocol.indexOf('http') === 0;
let deferredPrompt = null;
const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
const IS_STANDALONE = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
  navigator.standalone === true;

function initPWA() {
  if (!PWA_ON) return;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    renderInstall();
  });
  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    try { localStorage.setItem('install_dismissed', '1'); } catch (e) {}
    renderInstall();
  });
  renderInstall();
}

function installHTML() {
  if (!PWA_ON || IS_STANDALONE) return '';
  let dismissed = false;
  try { dismissed = localStorage.getItem('install_dismissed') === '1'; } catch (e) {}
  if (dismissed) return '';

  if (deferredPrompt) {
    return '<div class="installbar"><div class="t">ثبّت «حساب السكن» على شاشتك وتفتحها زي أي تطبيق</div>' +
      '<div class="acts"><button class="btn sm" data-install>تثبيت</button>' +
      '<button class="btn quiet sm" data-install-close>بعدين</button></div></div>';
  }
  if (IS_IOS) {
    return '<div class="installbar"><div class="t">تحبها تطبيق؟ في سفاري دوس زر المشاركة <b>⬆︎</b> ' +
      'وبعدين <b>«إضافة إلى الشاشة الرئيسية»</b></div>' +
      '<div class="acts"><button class="btn quiet sm" data-install-close>تمام</button></div></div>';
  }
  return '';
}

function renderInstall() {
  const slot = document.getElementById('install-slot');
  if (!slot) return;
  slot.innerHTML = installHTML();
  const ib = slot.querySelector('[data-install]');
  if (ib) ib.onclick = async function () {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    deferredPrompt = null;
    renderInstall();
    if (choice && choice.outcome === 'accepted') toast('اتثبتت على الشاشة');
  };
  const cl = slot.querySelector('[data-install-close]');
  if (cl) cl.onclick = function () {
    try { localStorage.setItem('install_dismissed', '1'); } catch (e) {}
    renderInstall();
  };
}

if (PWA_ON) initPWA();

const CATS = ['كهرباء', 'نت', 'أكل', 'منظفات', 'إيجار', 'تاني'];
const SVG = {
  'كهرباء': '<svg viewBox="0 0 24 24"><path d="M13 2 4 14h6l-1 8 9-12h-6z"/></svg>',
  'نت': '<svg viewBox="0 0 24 24"><path d="M2 8.5a15 15 0 0 1 20 0"/><path d="M5 12a11 11 0 0 1 14 0"/><path d="M8.5 15.5a6 6 0 0 1 7 0"/><path d="M12 19h.01"/></svg>',
  'أكل': '<svg viewBox="0 0 24 24"><path d="M6 3v7a2 2 0 0 0 4 0V3"/><path d="M8 10v11"/><path d="M16 3c-1.4 2-2 4-2 6s.6 3 2 3 2-1 2-3-.6-4-2-6z"/><path d="M16 12v9"/></svg>',
  'منظفات': '<svg viewBox="0 0 24 24"><path d="M9 8h6v13H9z"/><path d="M10 8V5h4v3"/><path d="M12 2v3"/><path d="M17 5l3-1"/></svg>',
  'إيجار': '<svg viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg>',
  'تاني': '<svg viewBox="0 0 24 24"><path d="M6 3h9l3 3v15H6z"/><path d="M9 9h6M9 13h6M9 17h4"/></svg>',
  'تسوية': '<svg viewBox="0 0 24 24"><path d="M4 8h13l-3-3"/><path d="M20 16H7l3 3"/></svg>'
};


/* ====== الحالة ====== */
const STORE_KEY = 'sakan_v2';
function emptyState() {
  return { meId: null, profile: null, houses: [], members: [], memberships: [],
           expenses: [], invites: [], sentInvites: [], viewHouseId: null };
}
let state = emptyState();
function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify({ v: 2 })); } catch (e) {} }

function myRole() {
  const h = currentHouse();
  if (h && state.memberships) {
    const m = state.memberships.find(function (x) { return x.houseId === h.id && x.profileId === state.meId; });
    if (m) return m.role;
  }
  return state.profile ? state.profile.role : 'member';
}

function normPhone(p) {
  var d = String(p || '').replace(/[^0-9]/g, '');
  if (!d) return '';
  if (d.slice(0, 4) === '0020') d = d.slice(2);
  else if (d.slice(0, 2) === '20') { /* already */ }
  else if (d.charAt(0) === '0') d = '20' + d.slice(1);
  return '+' + d;
}

let route = 'auth';
let ui = { step: 1, payerId: null, amount: '', cat: 'كهرباء', note: '', shares: [], touchedShares: false, authMode: 'login' };

function go(r) { route = r; render(); window.scrollTo(0, 0); }

function render() {
  const v = document.getElementById('view');
  const bar = document.getElementById('tabbar');
  const top = document.getElementById('topbar');

  if (!state.meId) {
    top.innerHTML = ''; bar.innerHTML = ''; v.className = 'view r-auth';
    v.innerHTML = viewAuth(); wireAuth(); renderInstall();
    return;
  }
  if (route === 'nohouse') {
    top.innerHTML = '<div class="row"><h1>حساب السكن</h1><button class="btn quiet sm" data-logout>خروج</button></div>';
    bar.innerHTML = '';
    v.className = 'view r-nohouse';
    v.innerHTML = viewNoHouse(); wireNoHouse(); renderInstall();
    return;
  }
  if (route === 'add') {
    top.innerHTML = '<div class="row"><h1>مصروف جديد</h1><button class="btn quiet sm" data-cancel>إلغاء</button></div>';
    v.className = 'view r-add';
    v.innerHTML = viewAdd(); bar.innerHTML = ''; wireAdd(); renderInstall();
    return;
  }
  v.className = 'view r-' + route;
  top.innerHTML = topFor(route);
  bar.innerHTML = tabbar();
  wireTabs();
  if (route === 'home') v.innerHTML = viewHome();
  else if (route === 'history') v.innerHTML = viewHistory();
  else if (route === 'settle') v.innerHTML = viewSettle();
  else if (route === 'members') v.innerHTML = viewMembers();
  else if (route === 'owner') v.innerHTML = viewOwner();
  else v.innerHTML = viewHome();
  wireCommon();
  renderInstall();
}

function topFor(r) {
  const u = me();
  const h = currentHouse();
  if (r === 'home') return '<div class="row"><div><h1>' + h.name + '</h1><div class="sub">' + u.name + ' · ' + roleLabel(myRole()) + '</div></div><button class="btn quiet sm" data-logout>خروج</button></div>';
  if (r === 'history') return '<h1>السجل</h1><div class="sub">كل اللي اتدفع في ' + h.name + '</div>';
  if (r === 'settle') return '<h1>التسوية</h1><div class="sub">مين يدفع لمين عشان الحساب يتقفل</div>';
  if (r === 'members') return '<h1>أعضاء السكن</h1><div class="sub">' + h.name + ' · المشرف بيدعو ويشيل</div>';
  if (r === 'owner') return '<h1>كل السكنات</h1><div class="sub">لوحة المالك</div>';
  return '';
}

function roleLabel(r) {
  return r === 'owner' ? 'المالك' : r === 'supervisor' ? 'مشرف السكن' : 'عضو';
}

function tabbar() {
  const r = myRole();
  const tabs = [
    ['home', ICON.home, 'الرئيسية'],
    ['history', ICON.list, 'السجل'],
    ['add', ICON.plus, 'إضافة'],
    ['settle', ICON.swap, 'تسوية']
  ];
  if (r === 'owner' || r === 'supervisor') tabs.push(['members', ICON.people, 'الأعضاء']);
  if (state.profile && state.profile.role === 'owner') tabs.push(['owner', ICON.crown, 'السكنات']);
  return tabs.map(function (t) {
    if (t[0] === 'add') return '<button class="add" data-go="add" aria-label="إضافة مصروف"><span class="circle">' + t[1] + '</span></button>';
    return '<button class="' + (route === t[0] ? 'on' : '') + '" data-go="' + t[0] + '">' + t[1] + '<span>' + t[2] + '</span></button>';
  }).join('');
}

function wireTabs() {
  document.querySelectorAll('[data-go]').forEach(function (b) {
    b.onclick = function () {
      const r = b.getAttribute('data-go');
      if (r === 'add') startAdd();
      else go(r);
    };
  });
}

/* ====== الدخول والتسجيل ====== */
function viewAuth() {
  const mode = ui.authMode || 'login';
  const hero = '<div class="login-hero"><div class="logo">🏠</div><h1>حساب السكن</h1>' +
    '<p>سجّل اللي دفعته، وشوف مين عليه كام</p></div>';
  const seg = '<div class="seg">' +
    '<button class="' + (mode === 'login' ? 'on' : '') + '" data-mode="login">دخول</button>' +
    '<button class="' + (mode === 'signup' ? 'on' : '') + '" data-mode="signup">حساب جديد</button></div>';
  const phone = '<div class="field"><label>رقم الموبايل</label>' +
    '<input id="au-phone" type="tel" inputmode="tel" dir="ltr" autocomplete="tel" placeholder="01012345678"></div>';
  if (mode === 'signup') {
    return hero + '<div class="card">' + seg + '<h2>اعمل حساب</h2>' +
      '<div class="field"><label>اسمك</label><input id="au-name" type="text" autocomplete="name" placeholder="مثال: إبراهيم"></div>' +
      phone +
      '<div class="field"><label>كلمة السر</label><input id="au-pass" type="password" dir="ltr" autocomplete="new-password" placeholder="٦ حروف على الأقل"></div>' +
      '<button class="btn" id="au-go">اعمل الحساب</button></div>' +
      '<p class="tiny muted center">رقمك وكلمة السر بس — مفيش إيميل ولا رسائل.</p>';
  }
  return hero + '<div class="card">' + seg + '<h2>دخول</h2>' + phone +
    '<div class="field"><label>كلمة السر</label><input id="au-pass" type="password" dir="ltr" autocomplete="current-password" placeholder="••••••"></div>' +
    '<button class="btn" id="au-go">دخول</button></div>' +
    '<p class="tiny muted center">رقمك وكلمة السر بس.</p>';
}

function authError(m) {
  m = String(m || '');
  if (/already registered|already exists|already been registered/i.test(m)) return 'الرقم ده معمول بيه حساب قبل كده — ادخل من تبويب «دخول»';
  if (/invalid login|invalid_credentials|invalid grant/i.test(m)) return 'الرقم أو كلمة السر غلط';
  if (/password should be|password is too short/i.test(m)) return 'كلمة السر قصيرة';
  if (/rate limit|too many/i.test(m)) return 'محاولات كتير، استنى شوية وجرب تاني';
  if (/invalid.*phone|phone.*invalid/i.test(m)) return 'الرقم مش مقبول، اكتبه بالشكل 01012345678';
  return 'حصلت مشكلة: ' + m;
}

function wireAuth() {
  document.querySelectorAll('[data-mode]').forEach(function (b) {
    b.onclick = function () { ui.authMode = b.getAttribute('data-mode'); render(); };
  });
  const btn = document.getElementById('au-go');
  if (!btn) return;
  const pass = document.getElementById('au-pass');
  const submit = async function () {
    const phone = normPhone(document.getElementById('au-phone').value);
    const p = pass.value || '';
    const nameEl = document.getElementById('au-name');
    const name = nameEl ? nameEl.value.trim() : '';
    if (!/^\+20\d{9,10}$/.test(phone)) { toast('اكتب رقم موبايل مصري صح، مثال 01012345678'); return; }
    if (p.length < 6) { toast('كلمة السر ٦ حروف على الأقل'); return; }
    if (ui.authMode === 'signup' && !name) { toast('اكتب اسمك'); return; }
    if (!LIVE) { toast('مفيش داتا بيز متوصلة'); return; }
    btn.disabled = true; const old = btn.textContent; btn.textContent = 'استنى...';
    let res;
    if (ui.authMode === 'signup') {
      res = await sb.auth.signUp({ phone: phone, password: p, options: { data: { display_name: name } } });
    } else {
      res = await sb.auth.signInWithPassword({ phone: phone, password: p });
    }
    btn.disabled = false; btn.textContent = old;
    if (res.error) { toast(authError(res.error.message)); return; }
    if (!(res.data && res.data.session)) { toast('الحساب اتعمل بس محتاج تأكيد — كلّم المالك'); return; }
    await startSession();
  };
  btn.onclick = submit;
  if (pass) pass.onkeydown = function (e) { if (e.key === 'Enter') submit(); };
}

/* ====== لسه مفيش سكن ====== */
function viewNoHouse() {
  const invites = (state.invites || []).map(function (i) {
    return '<div class="transfer"><span class="who"><b>' + (i.houseName || 'سكن') + '</b>' +
      '<div class="tiny muted">دعوة من ' + (i.fromName || 'المشرف') + '</div></span>' +
      '<span class="row" style="gap:6px">' +
      '<button class="btn sm" data-acc="' + i.id + '">قبول</button>' +
      '<button class="btn ghost sm" data-dec="' + i.id + '">رفض</button></span></div>';
  }).join('');
  const invCard = invites
    ? '<div class="card"><h2>عندك دعوات</h2>' + invites + '</div>'
    : '';
  return invCard +
    '<div class="card"><h2>أنشئ سكن</h2>' +
    '<p class="tiny muted">لو إنت اللي هتجمع الحساب، اعمل سكن وابعت دعوات لأصحابك.</p>' +
    '<div class="field"><label>اسم السكن</label><input id="nh-name" type="text" placeholder="مثال: سكن الجيزة"></div>' +
    '<button class="btn" id="nh-go">أنشئ السكن</button></div>' +
    '<p class="tiny muted center">أو استنى دعوة من مشرف السكن — لازم تكون عامل حساب الأول.</p>';
}

function wireNoHouse() {
  const b = document.getElementById('nh-go');
  if (b) b.onclick = async function () {
    const name = (document.getElementById('nh-name').value || '').trim();
    if (!name) { toast('اكتب اسم السكن'); return; }
    b.disabled = true; b.textContent = 'بيتعمل...';
    const res = await sb.rpc('create_house', { p_name: name });
    b.disabled = false; b.textContent = 'أنشئ السكن';
    if (res.error) { toast('مقدرتش: ' + res.error.message); return; }
    await loadLive();
    state.viewHouseId = res.data;
    go('home'); toast('اتعمل ' + name + ' — إنت مشرفه');
  };
  document.querySelectorAll('[data-acc]').forEach(function (b2) {
    b2.onclick = async function () {
      b2.disabled = true;
      const res = await sb.rpc('respond_invite', { p_invite: b2.getAttribute('data-acc'), p_accept: true });
      if (res.error) { toast('مقدرتش: ' + res.error.message); b2.disabled = false; return; }
      await loadLive(); go('home'); toast('بقيت عضو في السكن');
    };
  });
  document.querySelectorAll('[data-dec]').forEach(function (b2) {
    b2.onclick = async function () {
      b2.disabled = true;
      await sb.rpc('respond_invite', { p_invite: b2.getAttribute('data-dec'), p_accept: false });
      await loadLive(); render(); toast('اترفضت الدعوة');
    };
  });
}

const round2 = n => Math.round(n * 100) / 100;
const fmt = n => round2(Math.abs(n)).toLocaleString('en-US', { maximumFractionDigits: 2 });
const money = n => fmt(n) + ' ج.م';

function me() { return state.members.find(m => m.id === state.meId) || null; }
function house(id) { return state.houses.find(h => h.id === id) || null; }
function currentHouse() {
  if (state.viewHouseId) { const h = house(state.viewHouseId); if (h) return h; }
  const mine = (state.memberships || []).find(function (x) { return x.profileId === state.meId; });
  return (mine && house(mine.houseId)) || state.houses[0] || null;
}
function hid() { const h = currentHouse(); return h ? h.id : null; }
function membersOf(hid) { return state.members.filter(function (m) { return (state.memberships || []).some(function (x) { return x.houseId === hid && x.profileId === m.id; }); }); }
function nameOf(id) { const m = state.members.find(x => x.id === id); return m ? m.name : '؟'; }
function catIcon(c) { return '<span class="ic-svg">' + (SVG[c] || SVG['تاني']) + '</span>'; }

function computeBalances(hid) {
  const ms = membersOf(hid);
  const net = {};
  ms.forEach(m => { net[m.id] = 0; });
  state.expenses.filter(e => e.houseId === hid).forEach(e => {
    const shares = (e.shares || []).filter(id => net[id] !== undefined);
    if (!shares.length) return;
    const per = e.amount / shares.length;
    shares.forEach(id => { net[id] -= per; });
    if (net[e.payerId] !== undefined) net[e.payerId] += e.amount;
  });
  return ms.map(m => ({ id: m.id, name: m.name, role: m.role, net: round2(net[m.id]) }));
}

function settlements(hid) {
  const rows = computeBalances(hid);
  const cred = rows.filter(r => r.net > 0.005).map(r => ({ id: r.id, name: r.name, v: r.net })).sort((a, b) => b.v - a.v);
  const debt = rows.filter(r => r.net < -0.005).map(r => ({ id: r.id, name: r.name, v: -r.net })).sort((a, b) => b.v - a.v);
  const out = [];
  let i = 0, j = 0;
  while (i < debt.length && j < cred.length) {
    const amt = Math.min(debt[i].v, cred[j].v);
    if (amt > 0.005) out.push({ from: debt[i].id, to: cred[j].id, amount: round2(amt) });
    debt[i].v -= amt; cred[j].v -= amt;
    if (debt[i].v < 0.005) i++;
    if (cred[j].v < 0.005) j++;
  }
  return out;
}

function houseTotal(hid) {
  return round2(state.expenses.filter(e => e.houseId === hid).reduce((s, e) => s + e.amount, 0));
}

let toastTimer = null;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1900);
}
const ICON = {
  home: '<svg viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  swap: '<svg viewBox="0 0 24 24"><path d="M4 8h13l-3-3"/><path d="M20 16H7l3 3"/></svg>',
  crown: '<svg viewBox="0 0 24 24"><path d="M3 18h18"/><path d="M4 15 3 7l5 4 4-6 4 6 5-4-1 8z"/></svg>',
  people: '<svg viewBox="0 0 24 24"><path d="M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1"/><circle cx="9" cy="7" r="3"/><path d="M22 19v-1a4 4 0 0 0-3-3.9"/><path d="M16 4.1a4 4 0 0 1 0 7.8"/></svg>'
};

function viewHome() {
  const u = me();
  const rows = computeBalances(hid());
  const mine = rows.find(function (r) { return r.id === u.id; });
  const total = houseTotal(hid());
  const st = settlements(hid());
  const membersHtml = rows.map(function (r) {
    const cls = r.net > 0.005 ? 'pos' : r.net < -0.005 ? 'neg' : 'muted';
    const label = r.net > 0.005 ? 'ليه ' + money(r.net) : r.net < -0.005 ? 'عليه ' + money(-r.net) : 'متصافي';
    return '<div class="member"><span class="avatar">' + r.name.charAt(0) + '</span>' +
      '<span class="name"><b>' + r.name + (r.id === u.id ? ' (انت)' : '') + '</b><span>' + roleLabel(r.role) + '</span></span>' +
      '<span class="money ' + cls + '">' + label + '</span></div>';
  }).join('');
  const transfersHtml = st.length ? st.map(function (t) {
    return '<div class="transfer"><span class="who"><b>' + nameOf(t.from) + '</b> يدفع لـ <b>' + nameOf(t.to) + '</b></span>' +
      '<span class="money">' + money(t.amount) + '</span></div>';
  }).join('') : '<div class="empty">الحساب متصافي، محدش عليه حاجة 👌</div>';
  const hero = !mine
    ? '<div class="label">إجمالي مصاريف السكن</div><div class="big">' + money(total) + '</div>'
    : mine.net > 0.005
      ? '<div class="label">ليك عند السكن</div><div class="big">' + money(mine.net) + '</div>'
      : mine.net < -0.005
        ? '<div class="label">عليك للسكن</div><div class="big">' + money(-mine.net) + '</div>'
        : '<div class="label">حسابك</div><div class="big">متصافي</div>';
  const k1 = mine ? 'إجمالي مصاريف السكن' : 'عدد الأفراد';
  const v1 = mine ? money(total) : rows.length;
  return '<div class="card hero">' + hero +
    '<div class="split"><div><div class="k">' + k1 + '</div><div class="v">' + v1 + '</div></div>' +
    '<div><div class="k">عدد المصاريف</div><div class="v">' + state.expenses.filter(function (e) { return e.houseId === hid(); }).length + '</div></div></div></div>' +
    '<div class="card"><h2>كل واحد فين</h2>' + membersHtml + '</div>' +
    '<div class="card"><h2>مين يدفع لمين</h2>' + transfersHtml + '</div>';
}

function viewHistory() {
  const u = me();
  const list = state.expenses.filter(function (e) { return e.houseId === hid(); })
    .slice().sort(function (a, b) { return b.date < a.date ? -1 : b.date > a.date ? 1 : 0; });
  if (!list.length) return '<div class="card"><div class="empty">مفيش مصاريف لسه. اضغط إضافة وابدأ.</div></div>';
  const rows = list.map(function (e) {
    const n = (e.shares || []).length;
    return '<div class="exp"><span class="ic">' + catIcon(e.cat) + '</span><div class="b"><b>' + e.cat + ' — ' + e.note + '</b>' +
      '<div>' + nameOf(e.payerId) + ' دفع · على ' + n + (n === 1 ? ' فرد' : ' أفراد') + ' · ' + dlabel(e.date) + '</div></div>' +
      '<span class="money">' + money(e.amount) + '</span></div>';
  }).join('');
  return '<div class="card">' + rows + '</div>';
}

function viewSettle() {
  const u = me();
  const st = settlements(hid());
  if (!st.length) return '<div class="card"><div class="empty">مفيش حاجة تتسدد. الحساب متصافي.</div></div>';
  const rows = st.map(function (t, i) {
    return '<div class="transfer"><span class="who"><b>' + nameOf(t.from) + '</b> يدفع لـ <b>' + nameOf(t.to) + '</b>' +
      '<div class="amt">' + money(t.amount) + '</div></span>' +
      '<button class="btn ghost sm" data-settle="' + i + '">تم الدفع</button></div>';
  }).join('');
  return '<div class="card"><h2>التسويات المقترحة</h2>' + rows + '</div>' +
    '<p class="tiny muted center">لما تدوس «تم الدفع» بنسجلها مصروف تسوية، والأرقام تتحدث فورًا.</p>';
}

function viewOwner() {
  const rows = state.houses.map(function (h) {
    const ms = membersOf(h.id);
    const total = houseTotal(h.id);
    const open = settlements(h.id).length;
    return '<div class="house" data-open-house="' + h.id + '" style="cursor:pointer"><span class="avatar">' + catIcon('إيجار') + '</span><div class="b"><b>' + h.name + '</b>' +
      '<div>' + ms.length + ' أفراد · مشرف: ' + nameOf(h.supervisorId) + '</div></div>' +
      '<div class="center"><div class="money">' + money(total) + '</div><div class="tiny muted">' + (open ? open + ' تحويل مفتوح' : 'متصافي') + '</div></div></div>';
  }).join('');
  const grand = state.houses.reduce(function (s, h) { return s + houseTotal(h.id); }, 0);
  return '<div class="card hero"><div class="label">إجمالي كل السكنات</div><div class="big">' + money(grand) + '</div>' +
    '<div class="split"><div><div class="k">سكنات</div><div class="v">' + state.houses.length + '</div></div>' +
    '<div><div class="k">أفراد</div><div class="v">' + state.members.length + '</div></div></div></div>' +
    '<div class="card"><h2>السكنات</h2>' + rows + '</div>' +
    '<div class="card"><h2>سكن جديد</h2>' +
    '<div class="field"><label>اسم السكن</label><input id="hname" type="text" placeholder="مثال: سكن الجيزة"></div>' +
    '<button class="btn" id="hadd">ضيف السكن</button></div>' +
    '<div class="card"><h2>كلمة سر لعضو</h2>' +
    '<p class="tiny muted">لو حد نسي كلمة السر، عيّن له واحدة جديدة وبلّغه بيها.</p>' +
    '<div class="field"><label>رقم الموبايل</label><input id="rp-phone" type="tel" inputmode="tel" dir="ltr" placeholder="01012345678"></div>' +
    '<div class="field"><label>كلمة السر الجديدة</label><input id="rp-pass" type="text" dir="ltr" autocomplete="off" placeholder="٦ حروف على الأقل"></div>' +
    '<button class="btn" id="rp-go">عيّن كلمة السر</button></div>';
}

function wireCommon() {
  document.querySelectorAll('[data-settle]').forEach(function (b) {
    b.onclick = function () {
      const u = me();
      const st = settlements(hid());
      const t = st[+b.getAttribute('data-settle')];
      if (!t) return;
      submitExpense({
        payerId: t.from, amount: t.amount, cat: 'تسوية',
        note: 'تسوية مع ' + nameOf(t.to), date: today(), shares: [t.to], kind: 'settlement'
      });
    };
  });
  document.querySelectorAll('[data-open-house]').forEach(function (d) {
    d.onclick = function () { state.viewHouseId = d.getAttribute('data-open-house'); go('home'); };
  });
  wireMembers();
  wireHouses();
  document.querySelectorAll('[data-logout]').forEach(function (b) {
    b.onclick = function () {
      sb.auth.signOut().then(function () {
        state = emptyState(); ui.authMode = 'login'; route = 'auth'; render();
      });
    };
  });
}

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
function dlabel(iso) {
  const p = String(iso || '').split('-');
  if (p.length < 3) return iso || '';
  return (+p[2]) + ' ' + MONTHS[(+p[1]) - 1];
}

function today() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function startAdd() {
  const u = me();
  const ms = membersOf(hid());
  const inHouse = ms.some(function (m) { return m.id === u.id; });
  ui = {
    step: 1, payerId: inHouse ? u.id : (ms[0] ? ms[0].id : null), amount: '', cat: 'كهرباء', note: '',
    shares: ms.map(function (m) { return m.id; })
  };
  go('add');
}

function viewAdd() {
  const u = me();
  const ms = membersOf(hid());
  const dots = '<div class="steps"><i class="' + (ui.step >= 1 ? 'on' : '') + '"></i><i class="' + (ui.step >= 2 ? 'on' : '') + '"></i><i class="' + (ui.step >= 3 ? 'on' : '') + '"></i></div>';

  if (ui.step === 1) {
    const chips = ms.map(function (m) {
      return '<button data-payer="' + m.id + '" class="' + (ui.payerId === m.id ? 'on' : '') + '">' + m.name + '</button>';
    }).join('');
    return '<div class="card">' + dots + '<h2 class="step-title">مين دفع؟</h2><p class="step-hint">اختار الشخص اللي دفع الفلوس</p>' +
      '<div class="pick">' + chips + '</div></div>' +
      '<button class="btn" data-next>التالي</button>';
  }

  if (ui.step === 2) {
    const chips = CATS.map(function (c) {
      return '<button data-cat="' + c + '" class="' + (ui.cat === c ? 'on' : '') + '">' + catIcon(c) + c + '</button>';
    }).join('');
    return '<div class="card">' + dots + '<h2 class="step-title">دفعت كام؟</h2><p class="step-hint">اكتب المبلغ، واختار نوع المصروف</p>' +
      '<div class="field"><input id="amt" class="amount-input" type="number" inputmode="decimal" placeholder="0" value="' + ui.amount + '"></div>' +
      '<div class="field"><label>نوع المصروف</label><div class="pick">' + chips + '</div></div>' +
      '<div class="field"><label>ملاحظة (اختياري)</label><input id="note" type="text" placeholder="مثال: فاتورة كهرباء ديسمبر" value="' + esc(ui.note) + '"></div></div>' +
      '<div class="actions"><button class="btn" data-next>التالي</button><button class="btn quiet" data-back>رجوع</button></div>';
  }

  const chips = ms.map(function (m) {
    const on = ui.shares.indexOf(m.id) > -1;
    return '<button data-share="' + m.id + '" class="' + (on ? 'on' : '') + '">' + m.name + '</button>';
  }).join('');
  const all = ui.shares.length === ms.length;
  const amt = Number(ui.amount) || 0;
  const per = ui.shares.length ? amt / ui.shares.length : 0;
  const summary = '<div class="summary"><b>' + nameOf(ui.payerId) + '</b> دفع <b>' + money(amt) + '</b> — ' + ui.cat +
    '<br>على <b>' + ui.shares.length + '</b> ' + (ui.shares.length === 1 ? 'فرد' : 'أفراد') +
    (ui.shares.length ? ' · ' + money(per) + ' لكل واحد' : '') +
    (ui.note ? '<br><span class="muted">' + esc(ui.note) + '</span>' : '') + '</div>';
  return '<div class="card">' + dots + '<h2 class="step-title">على مين؟</h2><p class="step-hint">المصروف بيتقسم بالتساوي على اللي تختارهم</p>' +
    '<button class="linkbtn ' + (all ? 'on' : '') + '" data-share="all"><span class="tick">✓</span> الكل</button>' +
    '<div class="pick two" style="margin-bottom:12px">' + chips + '</div>' +
    summary + '</div>' +
    '<div class="actions"><button class="btn" data-save ' + (amt > 0 && ui.shares.length ? '' : 'disabled') + '>سجّل المصروف</button><button class="btn quiet" data-back>رجوع</button></div>';
}

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function wireAdd() {
  const v = document.getElementById('view');
  const cancel = document.querySelector('[data-cancel]');
  if (cancel) cancel.onclick = function () { go('home'); };

  v.querySelectorAll('[data-payer]').forEach(function (b) {
    b.onclick = function () { ui.payerId = b.getAttribute('data-payer'); render(); };
  });
  v.querySelectorAll('[data-cat]').forEach(function (b) {
    b.onclick = function () { ui.cat = b.getAttribute('data-cat'); render(); };
  });
  v.querySelectorAll('[data-share]').forEach(function (b) {
    b.onclick = function () {
      const id = b.getAttribute('data-share');
      const ms = membersOf(hid());
      if (id === 'all') ui.shares = ui.shares.length === ms.length ? [] : ms.map(function (m) { return m.id; });
      else {
        const i = ui.shares.indexOf(id);
        if (i > -1) ui.shares.splice(i, 1); else ui.shares.push(id);
      }
      render();
    };
  });
  const amt = document.getElementById('amt');
  if (amt) amt.oninput = function () { ui.amount = amt.value; const s = document.querySelector('[data-save]'); if (s) s.disabled = !(Number(amt.value) > 0 && ui.shares.length); };
  const note = document.getElementById('note');
  if (note) note.oninput = function () { ui.note = note.value; };

  const next = v.querySelector('[data-next]');
  if (next) next.onclick = function () {
    if (ui.step === 2 && !(Number(ui.amount) > 0)) { toast('اكتب المبلغ الأول'); return; }
    ui.step = Math.min(3, ui.step + 1); render();
  };
  const back = v.querySelector('[data-back]');
  if (back) back.onclick = function () { ui.step = Math.max(1, ui.step - 1); render(); };
  const sv = v.querySelector('[data-save]');
  if (sv) sv.onclick = function () {
    const amount = round2(Number(ui.amount) || 0);
    if (!(amount > 0)) { toast('اكتب مبلغ صحيح'); return; }
    if (!ui.shares.length) { toast('اختار على مين المصروف'); return; }
    submitExpense({
      payerId: ui.payerId, amount: amount, cat: ui.cat, note: ui.note || ui.cat,
      date: today(), shares: ui.shares.slice(), kind: 'expense'
    });
  };
}

/* تشغيل + روابط مباشرة للشاشات (#home و #add2 ... إلخ) */
(function init() {
  const h = (location.hash || '').replace('#', '');
  if (/mode=signup/.test(location.search)) ui.authMode = 'signup';
  if (!LIVE) {
    document.getElementById('view').innerHTML =
      '<div class="card"><div class="empty">التطبيق محتاج يتوصل بقاعدة البيانات.<br>' +
      'حط Project URL والمفتاح في <b>window.DORM_CONFIG</b> جوه index.html.</div></div>';
    return;
  }
  initLive(h);
})();

/* ====== طبقة السيرفر (Supabase) ====== */
async function startSession() {
  const ok = await loadLive();
  if (!ok) return;
  route = !state.houses.length ? 'nohouse' : (state.profile && state.profile.role === 'owner' ? 'owner' : 'home');
  render();
}

async function initLive(hash) {
  if (!window.supabase) {
    document.getElementById('view').innerHTML =
      '<div class="card"><div class="empty">محتاج نت عشان تحمّل التطبيق. افتحه تاني وانتَ متصل.</div></div>';
    return;
  }
  sb = window.supabase.createClient(CFG.url, CFG.key);
  const sess = await sb.auth.getSession();
  if (!(sess.data && sess.data.session)) { state = emptyState(); route = 'auth'; render(); return; }
  const ok = await loadLive();
  if (!ok) { route = 'auth'; render(); return; }
  if (!state.houses.length) route = 'nohouse';
  else if (['home', 'history', 'settle', 'members', 'owner'].indexOf(hash) > -1) route = hash;
  else route = state.profile && state.profile.role === 'owner' ? 'owner' : 'home';
  render();
}

async function loadLive() {
  const who = await sb.auth.getUser();
  const user = who.data && who.data.user;
  if (!user) return false;
  const prof = await sb.from('profiles').select('id, display_name, contact, role').eq('id', user.id).maybeSingle();
  if (prof.error || !prof.data) { toast('مفيش بروفايل للحساب ده'); return false; }
  const res = await Promise.all([
    sb.from('houses').select('id, name, created_by'),
    sb.from('house_members').select('house_id, profile_id, role'),
    sb.from('profiles').select('id, display_name, role'),
    sb.from('expenses').select('id, house_id, payer_id, amount, category, note, spent_on, kind, expense_shares(profile_id)'),
    sb.from('invitations').select('id, house_id, invited_profile, invited_by, status').eq('status', 'pending')
  ]);
  const hs = res[0].data || [], hm = res[1].data || [], ps = res[2].data || [],
        ex = res[3].data || [], iv = res[4].data || [];
  const houseName = {};
  hs.forEach(function (h) { houseName[h.id] = h.name; });
  const nameOfId = {};
  ps.forEach(function (p) { nameOfId[p.id] = p.display_name; });

  state = {
    meId: user.id,
    profile: { id: prof.data.id, name: prof.data.display_name, contact: prof.data.contact, role: prof.data.role },
    houses: hs.map(function (h) {
      const sup = hm.filter(function (r) { return r.house_id === h.id && r.role === 'supervisor'; });
      return { id: h.id, name: h.name, supervisorId: sup.length ? sup[0].profile_id : null };
    }),
    members: ps.map(function (p) { return { id: p.id, name: p.display_name, role: p.role }; }),
    memberships: hm.map(function (r) { return { houseId: r.house_id, profileId: r.profile_id, role: r.role }; }),
    expenses: ex.map(function (e) {
      return {
        id: e.id, houseId: e.house_id, payerId: e.payer_id, amount: Number(e.amount),
        cat: e.category, note: e.note, date: e.spent_on, kind: e.kind,
        shares: (e.expense_shares || []).map(function (s) { return s.profile_id; })
      };
    }),
    invites: iv.filter(function (i) { return i.invited_profile === user.id; }).map(function (i) {
      return { id: i.id, houseId: i.house_id, houseName: houseName[i.house_id], fromName: nameOfId[i.invited_by] };
    }),
    sentInvites: iv.filter(function (i) { return i.invited_profile !== user.id; }).map(function (i) {
      return { id: i.id, houseId: i.house_id, profileId: i.invited_profile, name: nameOfId[i.invited_profile] };
    }),
    viewHouseId: null
  };
  if (!state.members.some(function (m) { return m.id === user.id; })) {
    state.members.push({ id: user.id, name: prof.data.display_name, role: prof.data.role });
  }
  const mine = state.memberships.find(function (x) { return x.profileId === user.id; });
  state.viewHouseId = (mine && mine.houseId) || (state.houses[0] && state.houses[0].id) || null;
  return true;
}

async function submitExpense(o) {
  const res = await sb.rpc('add_expense', {
    p_house: hid(), p_payer: o.payerId, p_amount: o.amount, p_category: o.cat,
    p_note: o.note, p_shares: o.shares, p_kind: o.kind || 'expense', p_spent_on: o.date
  });
  if (res.error) { toast('مقدرتش أسجل: ' + res.error.message); return; }
  await loadLive(); go('home'); toast('اتسجل');
}

function viewMembers() {
  const h = currentHouse();
  if (!h) return '<div class="card"><div class="empty">مفيش سكن لسه.</div></div>';
  const r = myRole();
  const canManage = r === 'supervisor' || r === 'owner' || (state.profile && state.profile.role === 'owner');
  const ms = membersOf(h.id);
  const rows = ms.map(function (m) {
    const mr = (state.memberships.find(function (x) { return x.houseId === h.id && x.profileId === m.id; }) || {}).role || 'member';
    let acts = '';
    if (canManage && m.id !== state.meId) {
      acts = '<span class="row" style="gap:6px">' +
        (mr === 'supervisor'
          ? '<button class="btn ghost sm" data-demote="' + m.id + '">خلّيه عضو</button>'
          : '<button class="btn ghost sm" data-promote="' + m.id + '">خلّيه مشرف</button>') +
        '<button class="btn quiet sm" data-remove="' + m.id + '">شيله</button></span>';
    }
    return '<div class="member"><span class="avatar">' + m.name.charAt(0) + '</span>' +
      '<span class="name"><b>' + m.name + '</b><span>' + roleLabel(mr) + '</span></span>' + acts + '</div>';
  }).join('');

  const pend = (state.sentInvites || []).filter(function (i) { return i.houseId === h.id; });
  const pendHtml = pend.length
    ? '<div class="card"><h2>دعوات مستنية</h2>' + pend.map(function (i) {
        return '<div class="member"><span class="avatar">' + (i.name || '؟').charAt(0) + '</span>' +
          '<span class="name"><b>' + (i.name || '؟') + '</b><span>مستني يرد</span></span>' +
          '<button class="btn quiet sm" data-revoke="' + i.id + '">الغي</button></div>';
      }).join('') + '</div>'
    : '';

  const inviteForm = canManage
    ? '<div class="card"><h2>ابعت دعوة</h2>' +
      '<p class="tiny muted">اكتب رقم الموبايل اللي صاحبك سجل بيه. لازم يكون عامل حساب.</p>' +
      '<div class="field"><label>رقم الموبايل</label><input id="inv-phone" type="tel" inputmode="tel" dir="ltr" placeholder="01012345678"></div>' +
      '<button class="btn" id="inv-go">ابعت الدعوة</button></div>'
    : '';

  const leave = '<button class="btn ghost" data-leave style="margin-top:6px">سيبة السكن</button>';

  return '<div class="card"><h2>الأعضاء (' + ms.length + ')</h2>' + rows + '</div>' + pendHtml + inviteForm + leave;
}

function wireMembers() {
  const inv = document.getElementById('inv-go');
  if (inv) inv.onclick = async function () {
    const phone = normPhone(document.getElementById('inv-phone').value);
    if (!/^\+20\d{9,10}$/.test(phone)) { toast('اكتب رقم موبايل صح'); return; }
    inv.disabled = true; inv.textContent = 'بيبعت...';
    const res = await sb.rpc('invite_to_house', { p_house: hid(), p_phone: phone });
    inv.disabled = false; inv.textContent = 'ابعت الدعوة';
    if (res.error) { toast('مقدرتش: ' + res.error.message); return; }
    const code = res.data;
    if (code === 'sent') { await loadLive(); render(); toast('الدعوة اتبعتت'); return; }
    if (code === 'no_account') { toast('الرقم ده لسه معملش حساب — خليه يعمل حساب الأول'); return; }
    if (code === 'already_member') { toast('الشخص ده عضو في السكن خلاص'); return; }
    if (code === 'already_invited') { toast('فيه دعوة مبعوتة له بالفعل'); return; }
    toast('الرقم مش صح');
  };
  document.querySelectorAll('[data-promote]').forEach(function (b) {
    b.onclick = async function () {
      b.disabled = true;
      const res = await sb.rpc('set_member_role', { p_house: hid(), p_profile: b.getAttribute('data-promote'), p_role: 'supervisor' });
      if (res.error) { toast('مقدرتش: ' + res.error.message); b.disabled = false; return; }
      await loadLive(); render(); toast('بقى مشرف');
    };
  });
  document.querySelectorAll('[data-demote]').forEach(function (b) {
    b.onclick = async function () {
      b.disabled = true;
      const res = await sb.rpc('set_member_role', { p_house: hid(), p_profile: b.getAttribute('data-demote'), p_role: 'member' });
      if (res.error) { toast('مقدرتش: ' + res.error.message); b.disabled = false; return; }
      await loadLive(); render(); toast('بقى عضو');
    };
  });
  document.querySelectorAll('[data-remove]').forEach(function (b) {
    b.onclick = async function () {
      if (!confirm('تشيله من السكن؟')) return;
      b.disabled = true;
      const res = await sb.rpc('remove_member', { p_house: hid(), p_profile: b.getAttribute('data-remove') });
      if (res.error) { toast('مقدرتش: ' + res.error.message); b.disabled = false; return; }
      await loadLive(); render(); toast('اتشال من السكن');
    };
  });
  document.querySelectorAll('[data-revoke]').forEach(function (b) {
    b.onclick = async function () {
      b.disabled = true;
      await sb.rpc('revoke_invite', { p_invite: b.getAttribute('data-revoke') });
      await loadLive(); render(); toast('الدعوة اتلغت');
    };
  });
  const lv = document.querySelector('[data-leave]');
  if (lv) lv.onclick = async function () {
    if (!confirm('تسيبة السكن؟')) return;
    lv.disabled = true;
    const res = await sb.rpc('leave_house', { p_house: hid() });
    if (res.error) { toast('مقدرتش: ' + res.error.message); lv.disabled = false; return; }
    await loadLive();
    go(state.houses.length ? 'home' : 'nohouse'); toast('سيبت السكن');
  };
}

function wireHouses() {
  const rp = document.getElementById('rp-go');
  if (rp) rp.onclick = async function () {
    const phone = normPhone(document.getElementById('rp-phone').value);
    const pass = document.getElementById('rp-pass').value || '';
    if (!/^\+20\d{9,10}$/.test(phone)) { toast('اكتب رقم موبايل صح'); return; }
    if (pass.length < 6) { toast('كلمة السر ٦ حروف على الأقل'); return; }
    rp.disabled = true; rp.textContent = 'بيتعيّن...';
    const res = await sb.rpc('owner_set_password', { p_phone: phone, p_password: pass });
    rp.disabled = false; rp.textContent = 'عيّن كلمة السر';
    if (res.error) { toast('مقدرتش: ' + res.error.message); return; }
    toast(res.data ? 'اتعيّنت — بلّغه بيها' : 'مفيش حساب بالرقم ده');
    document.getElementById('rp-pass').value = '';
  };

  const b = document.getElementById('hadd');
  if (!b) return;
  b.onclick = async function () {
    const name = (document.getElementById('hname').value || '').trim();
    if (!name) { toast('اكتب اسم السكن'); return; }
    b.disabled = true; b.textContent = 'بيضيف...';
    const res = await sb.rpc('create_house', { p_name: name });
    b.disabled = false; b.textContent = 'ضيف السكن';
    if (res.error) { toast('مقدرتش: ' + res.error.message); return; }
    await loadLive();
    state.viewHouseId = res.data;
    render(); toast('اتضاف ' + name);
  };
}
