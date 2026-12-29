// Refuse to run inside another site's frame (clickjacking).
if (window.top !== window.self) {
  document.documentElement.textContent = 'Open this page directly.';
  throw new Error('framed');
}
const KEY = 'profitTracker.v1';
const DIRTY = KEY + '.unsent';
const OWNER = KEY + '.owner';
const VIEW = KEY + '.view';
const SEEN = KEY + '.seen';
const IDLE = 30 * 60 * 1000; // sign out after this long without activity
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2);
const blank = (name, capital = 0, startDate = '') =>
  ({ id: uid(), name, startDate, capital, myPct: 60, shareLoss: false, entries: [], investments: [] });
const isRow = e => typeof e.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && Number.isInteger(e.paise);
const valid = d => d && Array.isArray(d.people) && d.people.every(p =>
  typeof p.name === 'string' && Number.isFinite(p.capital) && Number.isFinite(p.myPct) &&
  p.myPct >= 0 && p.myPct <= 100 && Array.isArray(p.entries) && p.entries.every(e =>
    isRow(e)) &&
  (p.investments === undefined || (Array.isArray(p.investments) && p.investments.every(isRow))));
// Older saves have no profile id or start date.
const upgrade = d => {
  d.people.forEach(p => { p.id = typeof p.id === "string" && /^[a-z0-9]+$/.test(p.id) ? p.id : uid(); p.startDate = p.startDate || ''; p.investments = p.investments || []; });
  return d;
};

let data = upgrade({ people: [blank('Me'), blank('Father')] });
try {
  const saved = JSON.parse(localStorage.getItem(KEY));
  if (valid(saved)) data = upgrade(saved);
} catch {}
let editing = null; // id of the entry being edited
const current = () => data.people.find(p => p.id === location.hash.slice(1));

const $ = id => document.getElementById(id);
const money = paise => (paise / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
const today = () => {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
// All sums use whole paise. Broker share is the remainder, so the two shares always add up.
function split(paise, person) {
  const mine = paise < 0 && !person.shareLoss ? paise : Math.round(paise * person.myPct / 100);
  return { mine, broker: paise - mine };
}
function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
const signClass = v => v > 0 ? 'pos' : v < 0 ? 'neg' : '';

function summary(p) {
  return p.entries.reduce((s, e) => {
    const x = split(e.paise, p);
    s.gross += e.paise; s.mine += x.mine; s.broker += x.broker;
    return s;
  }, { gross: 0, mine: 0, broker: 0, capital: p.investments.reduce((n, v) => n + v.paise, Math.round(p.capital * 100)) });
}

function save() {
  unsaved = true;
  if (mine()) { // only your own account is kept in this browser
    localStorage.setItem(KEY, JSON.stringify(data));
    localStorage.setItem(DIRTY, '1');
  }
  render();
  push();
}

function field(labelText, type, value, onChange) {
  const label = el('label', labelText), input = el('input');
  input.type = type;
  if (type === 'checkbox') input.checked = value; else input.value = value;
  if (type === 'number') { input.min = 0; input.step = 'any'; }
  input.onchange = () => { onChange(type === 'checkbox' ? input.checked : input.value); save(); };
  label.append(input);
  return label;
}
// Entered once, then shown as text. The pencil is only for fixing a typo.
function once(name, isSet, shown, input) {
  if (!isSet) return input();
  const box = el('div', undefined, 'fixed'), edit = el('button', undefined, 'icon-inline');
  edit.title = `Change ${name.toLowerCase()}`;
  edit.setAttribute('aria-label', edit.title);
  edit.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4"/></svg>';
  edit.onclick = () => box.replaceWith(input());
  box.append(el('span', `${name}: ${shown}`), edit);
  return box;
}
function totals(s) {
  const box = el('div', undefined, 'tiles');
  [['Total with me', s.capital + s.mine], ['Invested', s.capital], ['Total profit / loss', s.gross], ['My share', s.mine], ['Broker share', s.broker]]
    .forEach(([k, v], i) => {
      const tile = el('div', undefined, 'tile');
      const label = el('span', k);
      if (k === 'Invested') {
        const add = el('button', '+ Add', 'add');
        add.setAttribute('aria-label', 'Add investment');
        add.onclick = openInvestment;
        label.append(' ', add);
      }
      tile.append(label, el('b', money(v), i > 1 ? signClass(v) : ''));
      box.append(tile);
    });
  return box;
}

function openInvestment() {
  $('invDate').value = today();
  $('invAmount').value = '';
  $('invDialog').showModal();
}

function render() {
  if (!userId) return showLogin();
  $('login').hidden = true;
  $('account').hidden = false;
  const p = current(), family = location.hash === '#family';
  $('home').hidden = !!p || family;
  $('profile').hidden = !p;
  $('family').hidden = !family;
  $('tabs').hidden = !!p;
  $('tabHome').setAttribute('aria-current', family ? 'false' : 'page');
  $('tabFamily').setAttribute('aria-current', family ? 'page' : 'false');
  if (p) renderProfile(p); else if (family) renderFamily(); else renderHome();
}

function renderHome() {
  $('cards').replaceChildren();
  let combined = 0;
  data.people.forEach(p => {
    const s = summary(p);
    combined += s.capital + s.mine;
    const card = el('div', undefined, 'tile'), title = el('h3'), link = el('a', p.name);
    link.href = '#' + p.id;
    title.append(link);
    const del = el('button', undefined, 'icon');
    del.title = 'Delete profile';
    del.setAttribute('aria-label', `Delete profile ${p.name}`);
    del.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5"/></svg>';
    del.onclick = () => {
      if (!confirm(`Delete profile "${p.name}" and its ${p.entries.length} entries? This cannot be undone.`)) return;
      data.people = data.people.filter(o => o !== p);
      save();
    };
    card.append(title, el('span', 'Total with me'), el('b', money(s.capital + s.mine)), del);
    $('cards').append(card);
  });
  if (!data.people.length) $('cards').append(el('p', 'No profiles yet. Add one below.', 'empty'));
  $('combined').textContent = money(combined);
}

function renderProfile(p) {
  const s = summary(p);
  const fields = el('div', undefined, 'card fields');
  fields.append(
    field('Name', 'text', p.name, v => p.name = v.trim() || p.name),
    once('Start date', p.startDate, p.startDate.split('-').reverse().join('-'),
      () => field('Start date', 'date', p.startDate, v => p.startDate = v)),
    once('First investment', p.capital, money(Math.round(p.capital * 100)),
      () => field('First investment (₹)', 'number', p.capital, v => p.capital = Math.max(0, Number(v) || 0))),
    field('My share %', 'number', p.myPct, v => p.myPct = Math.min(100, Math.max(0, Number(v) || 0))),
    field('Broker shares losses', 'checkbox', p.shareLoss, v => p.shareLoss = v));
  const head1 = el('section'), sec = el('section');
  head1.append(el('h2', p.name), totals(s));
  sec.append(fields);
  $('details').replaceChildren(head1, sec);

  const table = el('table'), head = el('tr');
  ['Date', 'Investment', 'Profit / loss', 'My share', 'Broker', 'Total with me', 'Note', '']
    .forEach(h => head.append(el('th', h)));
  table.append(head);
  let running = Math.round(p.capital * 100);
  const all = [...p.investments.map(v => ({ ...v, added: true })), ...p.entries];
  // same day: the investment counts before that day's return
  all.sort((a, b) => a.date.localeCompare(b.date) || Boolean(b.added) - Boolean(a.added));
  const rows = all.map(e => {
    const tr = el('tr'), td = el('td'), del = el('button', 'Delete');
    tr.append(el('td', e.date));
    if (e.added) {
      running += e.paise;
      tr.append(el('td', money(e.paise)), el('td'), el('td'), el('td'));
    } else {
      const x = split(e.paise, p);
      running += x.mine;
      tr.append(el('td'), el('td', money(e.paise), signClass(e.paise)),
        el('td', money(x.mine), signClass(x.mine)), el('td', money(x.broker)));
      const edit = el('button', 'Edit');
      edit.onclick = () => startEdit(e);
      td.append(edit, ' ');
    }
    tr.append(el('td', money(running)), el('td', e.note || '', 'note'));
    del.onclick = () => {
      if (!confirm(`Delete ${e.date} ${e.added ? 'investment' : 'entry'} for ${p.name}?`)) return;
      if (e.added) p.investments = p.investments.filter(o => o.id !== e.id);
      else p.entries = p.entries.filter(o => o.id !== e.id);
      stopEdit();
      save();
    };
    td.append(del);
    tr.append(td);
    return tr;
  });
  table.append(...rows.reverse()); // newest first
  $('table').replaceChildren(table);
}

function startEdit(e) {
  editing = e.id;
  $('date').value = e.date;
  $('amount').value = e.paise / 100;
  $('note').value = e.note || '';
  $('formTitle').textContent = 'Edit return';
  $('cancel').hidden = false;
  $('form').scrollIntoView();
}
function stopEdit() {
  editing = null;
  $('amount').value = $('note').value = '';
  $('date').value = today();
  $('formTitle').textContent = 'Add day’s return';
  $('cancel').hidden = true;
}

$('form').onsubmit = ev => {
  ev.preventDefault();
  const p = current();
  const entry = {
    id: editing || uid(),
    date: $('date').value,
    paise: Math.round(Number($('amount').value) * 100),
    note: $('note').value.trim()
  };
  p.entries = p.entries.filter(e => e.id !== entry.id);
  p.entries.push(entry);
  stopEdit();
  save();
};
$('addInvestment').onsubmit = ev => {
  ev.preventDefault();
  current().investments.push({ id: uid(), date: $('invDate').value, paise: Math.round(Number($('invAmount').value) * 100) });
  $('invDialog').close();
  save();
};
$('invCancel').onclick = () => $('invDialog').close();
$('addProfile').onsubmit = ev => {
  ev.preventDefault();
  const name = $('newName').value.trim();
  if (!name) return;
  data.people.push(blank(name, Number($('newCapital').value), $('newStart').value));
  ev.target.reset();
  $('newStart').value = today();
  save();
};
window.onhashchange = () => { stopEdit(); $('invDialog').close(); render(); };
$('cancel').onclick = stopEdit;

$('export').onclick = () => {
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = `profit-backup-${today()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
};
$('import').onchange = async ev => {
  const file = ev.target.files[0];
  if (!file) return;
  try {
    const next = JSON.parse(await file.text());
    if (!valid(next)) throw new Error();
    if (confirm('Replace all current data with this backup?')) {
      data = upgrade(next);
      stopEdit();
      save();
    }
  } catch {
    alert('Not a valid backup file.');
  }
  ev.target.value = '';
};

$('date').value = $('newStart').value = $('invDate').value = today();

// Cloud sync. The publishable key is meant to be public; row level security protects the data.
const API = 'https://eistdoqsjkofaqgjcggg.supabase.co', API_KEY = 'sb_publishable_-3LFGuCROt3x2ICoL0rxaQ_NbSB-RJR';
const db = window.supabase?.createClient(API, API_KEY, { auth: { flowType: 'pkce' } });
let userId = null, myEmail = '', canInvite = false, account = null; // account: whose data is on screen
let version = null, unsaved = false, shares = [];
let queue = Promise.resolve();
const mine = () => account === userId;
const status = text => $('sync').textContent = text;
const blankData = () => upgrade({ people: [blank('Me'), blank('Father')] });
const fetchRow = () => db.from('tracker_data').select('data, version').eq('user_id', account).maybeSingle();

function showLogin() {
  $('invDialog').close();
  $('login').hidden = false;
  ['account', 'tabs', 'home', 'profile', 'family'].forEach(id => $(id).hidden = true);
}

// Saves run one after another. The version check stops one person silently overwriting another.
function push() {
  queue = queue.then(async () => {
    if (!userId) return;
    const target = account, sent = JSON.stringify(data);
    status('Saving…');
    const body = { data: JSON.parse(sent), updated_at: new Date().toISOString() };
    const { data: rows, error } = await (version === null
      ? db.from('tracker_data').insert({ user_id: target, ...body, version: 1 }).select('version')
      : db.from('tracker_data').update({ ...body, version: version + 1 }).eq('user_id', target).eq('version', version).select('version'));
    if (account !== target) return;
    if (error && error.code !== '23505') return status('Not saved to cloud');
    if (error || !rows.length) return conflict();
    version = rows[0].version;
    if (sent === JSON.stringify(data)) {
      unsaved = false;
      if (mine()) localStorage.removeItem(DIRTY);
    }
    status('Saved');
  }).catch(() => status('Not saved to cloud'));
  return queue;
}

function apply(row) {
  data = upgrade(row.data);
  version = row.version;
  unsaved = false;
  if (mine()) {
    localStorage.setItem(KEY, JSON.stringify(data));
    localStorage.removeItem(DIRTY);
  }
  status('Saved');
}

async function conflict() {
  const { data: row, error } = await fetchRow();
  if (error || (row && !valid(row.data))) return status('Not saved to cloud');
  stopEdit();
  if (row) {
    apply(row);
    render();
    alert('This account was changed somewhere else. The latest data is loaded, so please redo your last change.');
  } else if (!mine()) { // inside the queue, so do not wait for it
    alert('You no longer have access to that account.');
    setTimeout(() => switchTo(userId), 0);
  }
}

function readLocal() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return valid(saved) ? upgrade(saved) : null;
  } catch { return null; }
}

// askFirst: this browser has data from before sign-in existed, so do not replace it silently.
async function pull(askFirst = false) {
  const id = account, before = JSON.stringify(data);
  const { data: row, error } = await fetchRow();
  if (account !== id || JSON.stringify(data) !== before) return true; // edited while loading: keep the edit
  if (error || (row && !valid(row.data))) return false;
  if (!row) {
    if (!mine()) return false;
    version = null;
    if (localStorage.getItem(KEY)) await push(); // upload only what was really saved here
  } else if (askFirst && confirm('This browser has its own saved data. Press OK to upload it and replace the cloud copy, or Cancel to keep the cloud copy.')) {
    version = row.version;
    localStorage.setItem(DIRTY, '1');
    await push();
  } else apply(row);
  return true;
}

async function openAccount(id) {
  account = id;
  version = null;
  unsaved = false;
  status('');
  const local = mine() ? readLocal() : null;
  const owned = localStorage.getItem(OWNER) === userId;
  data = local || blankData();
  if (local && owned && localStorage.getItem(DIRTY) &&
      confirm('This browser has changes that are not in the cloud. Press OK to upload them, or Cancel to keep the cloud copy.')) {
    const { data: row, error } = await fetchRow();
    if (error) return false;
    version = row ? row.version : null;
    await push();
    return true;
  }
  return pull(Boolean(local) && !owned);
}

async function loadShares() {
  const { data: list, error } = await db.from('family_members').select('owner_id, owner_email, member_email').order('member_email');
  if (error) return false;
  shares = list;
  const others = shares.filter(f => f.owner_id !== userId);
  $('viewing').hidden = !others.length;
  $('view').replaceChildren(new Option('My account', userId), ...others.map(f => new Option(f.owner_email, f.owner_id)));
  $('view').value = others.some(f => f.owner_id === account) ? account : userId;
  return true;
}

function loadFailed() {
  userId = account = null;
  showLogin();
  $('loginMsg').textContent = 'Signed in, but your data could not be loaded. Reload to try again.';
}

async function switchTo(id) {
  if (!await openAccount(id) && (id === userId || !await openAccount(userId))) return loadFailed();
  localStorage.setItem(VIEW, account);
  localStorage.setItem(OWNER, userId);
  $('view').value = account;
  location.hash = '';
  render();
}

async function start(user) {
  if (user.id === userId) return;
  if (idleTooLong()) return idleOut();
  touch();
  const owner = localStorage.getItem(OWNER);
  if (owner && owner !== user.id) [KEY, DIRTY, OWNER, VIEW].forEach(k => localStorage.removeItem(k));
  userId = user.id;
  myEmail = user.email.toLowerCase();
  canInvite = user.app_metadata?.provider === 'email'; // the database enforces this too
  account = userId;
  if (!await loadShares()) return loadFailed();
  const others = shares.filter(f => f.owner_id !== userId).map(f => f.owner_id);
  let pick = localStorage.getItem(VIEW);
  if (pick !== userId && !others.includes(pick)) {
    // a family member with nothing of their own lands on the shared account
    pick = userId;
    if (others.length && !localStorage.getItem(KEY)) {
      const { data: row } = await fetchRow();
      if (!row) pick = others[0];
    }
  }
  const hash = location.hash;
  await switchTo(pick);
  if (userId && hash === '#family') location.hash = hash;
}

function leave() {
  userId = account = null;
  version = null;
  unsaved = false;
  shares = [];
  stopEdit();
  location.hash = '';
  data = blankData();
  showLogin();
}

// Opens the user's own mail app with the message ready; the page sends nothing itself.
function inviteLink(email) {
  const body = `Hi,\n\nI added you to my Profit Split Tracker.\n\nOpen ${location.origin + location.pathname} and click "Sign in with Google" using ${email}.`;
  return `mailto:${encodeURIComponent(email).replace('%40', '@')}?subject=${encodeURIComponent('Join my Profit Split Tracker')}&body=${encodeURIComponent(body)}`;
}

function renderFamily() {
  $('addMember').hidden = !canInvite;
  $('noInvite').hidden = canInvite;
  const list = shares.filter(f => f.owner_id === userId);
  $('members').replaceChildren(...list.map(f => {
    const item = el('li'), del = el('button', 'Remove');
    del.onclick = async () => {
      if (!confirm(`Remove ${f.member_email}? They will lose access to your account.`)) return;
      const { error } = await db.from('family_members').delete().eq('owner_id', userId).eq('member_email', f.member_email);
      $('familyMsg').textContent = error ? 'Could not remove. Try again.' : '';
      await loadShares();
      render();
    };
    const actions = el('span', undefined, 'row'), invite = el('a', 'Send invite', 'back');
    invite.href = inviteLink(f.member_email);
    actions.append(invite, del);
    item.append(el('span', f.member_email), actions);
    return item;
  }));
  if (!list.length) $('members').append(el('li', 'No family members yet.'));
}

$('addMember').onsubmit = async ev => {
  ev.preventDefault();
  const email = $('memberEmail').value.trim().toLowerCase();
  const say = text => $('familyMsg').textContent = text;
  if (email === myEmail) return say('That is your own email.');
  // your account needs a saved copy before anyone else can open it
  if (mine() && version === null) await push();
  const { error } = await db.from('family_members').insert({ owner_id: userId, owner_email: myEmail, member_email: email });
  if (error) return say(error.code === '23505' ? 'Already added.' : 'Could not add. Try again.');
  ev.target.reset();
  say(`Added ${email}. Press Send in your mail app.`);
  await loadShares();
  render();
  location.href = inviteLink(email);
};

// Leaving a shared account with unsaved changes would drop them.
const canLeave = () => !unsaved || confirm('Some changes are not saved to the cloud and will be lost. Continue?');
$('view').onchange = async () => {
  await queue;
  if (!mine() && !canLeave()) return $('view').value = account;
  switchTo($('view').value);
};

$('loginForm').onsubmit = async ev => {
  ev.preventDefault();
  $('loginMsg').textContent = 'Signing in…';
  localStorage.removeItem(SEEN);
  const { error } = await db.auth.signInWithPassword({ email: $('email').value.trim(), password: $('password').value });
  $('loginMsg').textContent = error ? error.message : '';
  if (!error) $('password').value = '';
};
$('signOut').onclick = async () => {
  await queue;
  if ((unsaved || localStorage.getItem(DIRTY)) && !confirm('Some changes are not saved to the cloud and will be lost. Sign out anyway?')) return;
  [KEY, DIRTY, OWNER, VIEW, SEEN].forEach(k => localStorage.removeItem(k));
  await db.auth.signOut({ scope: 'local' });
  leave();
};
// Pick up changes made on another device or by family.
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !userId || editing) return;
  await queue;
  await loadShares();
  if (!mine() && !shares.some(f => f.owner_id === account)) {
    alert('You no longer have access to that account.');
    return switchTo(userId);
  }
  if (unsaved || (mine() && localStorage.getItem(DIRTY))) push();
  else if (await pull()) render();
});

const idleTooLong = () => Number(localStorage.getItem(SEEN)) > 0 && Date.now() - Number(localStorage.getItem(SEEN)) > IDLE;
const touch = () => localStorage.setItem(SEEN, Date.now());
async function idleOut() {
  // unsaved changes stay, so they can be uploaded after the next sign-in
  if (!localStorage.getItem(DIRTY)) [KEY, OWNER, VIEW].forEach(k => localStorage.removeItem(k));
  localStorage.removeItem(SEEN);
  leave();
  await db.auth.signOut({ scope: 'local' });
  $('loginMsg').textContent = 'Signed out after 30 minutes without activity.';
}
['pointerdown', 'keydown', 'scroll'].forEach(type => addEventListener(type, () => {
  if (!userId) return;
  if (idleTooLong()) idleOut(); else touch();
}, { capture: true, passive: true }));
setInterval(() => { if (userId && idleTooLong()) idleOut(); }, 30000);

$('google').onclick = async () => {
  localStorage.removeItem(SEEN);
  const { error } = await db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
  if (error) $('loginMsg').textContent = error.message;
};
// The button appears only once Google is switched on in Supabase.
if (db) fetch(`${API}/auth/v1/settings`, { headers: { apikey: API_KEY } })
  .then(r => r.json()).then(s => $('google').hidden = !s.external?.google).catch(() => {});
// A refused Google sign-in comes back with the reason in the address.
const refused = new URLSearchParams(location.search).get('error_description');

showLogin();
if (refused) $('loginMsg').textContent = 'Google sign-in was refused. Ask the account owner to add your email under Family.';
if (db) db.auth.onAuthStateChange((event, session) => {
  // Deferred: calling Supabase inside this callback can deadlock.
  setTimeout(() => session ? start(session.user) : userId && leave(), 0);
});
else $('loginMsg').textContent = 'Could not load the sign-in library. Check your connection.';
