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
const LANG = KEY + '.lang'; // language and Google account stay after sign-out
const GOOGLE_ID = KEY + '.google';
const IDLE = 30 * 60 * 1000; // sign out after this long without activity
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2);
const blank = (name, capital = 0, startDate = '') =>
  ({ id: uid(), name, startDate, capital, myPct: 60, shareLoss: false, entries: [], investments: [] });
const isRow = e => typeof e.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && Number.isInteger(e.paise);
const valid = d => d && Array.isArray(d.people) && d.people.every(p =>
  typeof p.name === 'string' && Number.isFinite(p.capital) && Number.isFinite(p.myPct) &&
  p.myPct >= 0 && p.myPct <= 100 && Array.isArray(p.entries) && p.entries.every(e =>
    isRow(e) && (e.withdrawn === undefined || (Number.isInteger(e.withdrawn) && e.withdrawn >= 0))) &&
  (p.investments === undefined || (Array.isArray(p.investments) && p.investments.every(v => isRow(v) && (v.from === undefined || typeof v.from === 'string')))));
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
let fresh = null; // id of the row just saved, highlighted once
const lastShown = new Map(); // figures already on screen, so only a changed one animates
let editing = null; // id of the entry being edited
const current = () => data.people.find(p => p.id === location.hash.slice(1));

const $ = id => document.getElementById(id);
let lang = localStorage.getItem(LANG) === 'te' ? 'te' : 'en';
const locale = () => lang === 'te' ? 'te-IN' : 'en-IN';
// Text in the chosen language; anything without a translation stays in English.
const t = (text, parts = {}) => ((lang === 'te' && TE[text]) || text).replace(/\{(\w+)\}/g, (all, k) => k in parts ? parts[k] : all);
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
// 24px stroke icons. The markup is fixed text from this file, never user data.
const ICONS = {
  pie: 'M21 12a9 9 0 1 1-9-9v9z M16 3.9A9 9 0 0 1 20.1 8H16z',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9',
  login: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4 M10 17l5-5-5-5 M15 12H3',
  user: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M22 21v-2a4 4 0 0 0-3-3.9 M16 3.1a4 4 0 0 1 0 7.8',
  userPlus: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M19 8v6 M22 11h-6',
  grid: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M9 12l2 2 4-4',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3',
  back: 'M15 18l-6-6 6-6',
  calendar: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M8 3v4 M16 3v4 M3 10h18',
  check: 'M20 6L9 17l-5-5',
  close: 'M18 6L6 18 M6 6l12 12',
  plus: 'M5 12h14 M12 5v14',
  history: 'M3 12a9 9 0 1 0 9-9 9.7 9.7 0 0 0-6.7 2.7L3 8 M3 3v5h5 M12 7v5l4 2',
  coins: 'M14 8a6 6 0 1 1-12 0 6 6 0 0 1 12 0z M18.1 10.4A6 6 0 1 1 10.3 18',
  wallet: 'M3 6a2 2 0 0 1 2-2h13v4 M3 6v12a2 2 0 0 0 2 2h15V8H5a2 2 0 0 1-2-2z M16 14h.01',
  up: 'M16 7h6v6 M22 7l-8.5 8.5-5-5L2 17',
  down: 'M16 17h6v-6 M22 17l-8.5-8.5-5 5L2 7',
  briefcase: 'M4 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2 M2 13h20',
  bank: 'M3 21h18 M5 21V10 M10 21V10 M14 21V10 M19 21V10 M12 3l9 5v2H3V8z',
  withdraw: 'M12 15V3 M7 8l5-5 5 5 M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
  mail: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M22 7l-10 7L2 7',
  edit: 'M4 20h4L19 9l-4-4L4 16v4z M13 7l4 4',
  trash: 'M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6 M10 11v5 M14 11v5',
  loader: 'M21 12a9 9 0 1 1-6.2-8.6',
  alert: 'M12 9v4 M12 17h.01 M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z'
};
const GOOGLE = '<path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3a7.2 7.2 0 0 1-10.8-3.8h-4v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8L20 3.2A12 12 0 0 0 1.3 6.6l4 3.1A7.2 7.2 0 0 1 12 4.8z"/>';
function icon(name) {
  const box = el('span', undefined, `i i-${name}`);
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `<svg viewBox="0 0 24 24">${name === 'google' ? GOOGLE : `<path d="${ICONS[name]}"/>`}</svg>`;
  return box;
}
function iconButton(name, label) {
  const b = el('button', undefined, 'icon-inline');
  b.title = label;
  b.setAttribute('aria-label', label);
  b.append(icon(name));
  return b;
}
document.querySelectorAll('[data-icon]').forEach(n => n.prepend(icon(n.dataset.icon)));

// Text written in index.html: remember the English once, then swap it in place.
const fixedText = [];
for (let n, walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); (n = walk.nextNode());) {
  const text = n.nodeValue.trim();
  if (text in TE) fixedText.push([n, text]);
}
function showLanguage() {
  document.documentElement.lang = lang;
  fixedText.forEach(([n, text]) => n.nodeValue = n.nodeValue.replace(n.nodeValue.trim(), () => t(text)));
  $('lang').setAttribute('aria-label', t('Language'));
  $('signOut').title = t('Sign out');
  $('code').title = t('Code from the mail');
  document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang));
}
showLanguage();

const signClass = v => v > 0 ? 'pos' : v < 0 ? 'neg' : '';

// An investment may carry `from`: the profile whose withdrawn money paid for it.
// Same profile: put back. Another profile: given to this one. If that profile is gone, it counts as new money.
const byId = id => data.people.find(o => o.id === id);
// Groww holds everything put in plus all profit, less what was taken out.
const inGroww = s => s.capital + s.putBack + s.gross - s.withdrawn;
// A withdrawal only moves money out of Groww; it is still yours until it is given to someone.
const withMe = s => s.capital + s.mine - s.given;
const inHand = s => s.withdrawn - s.putBack - s.given;
function summary(p) {
  const add = list => list.reduce((n, v) => n + v.paise, 0);
  const putBack = add(p.investments.filter(v => v.from === p.id));
  const given = add(data.people.filter(o => o !== p).flatMap(o => o.investments.filter(v => v.from === p.id)));
  return p.entries.reduce((s, e) => {
    const x = split(e.paise, p);
    s.gross += e.paise; s.mine += x.mine; s.broker += x.broker; s.withdrawn += e.withdrawn || 0;
    return s;
  }, { gross: 0, mine: 0, broker: 0, withdrawn: 0, putBack, given, capital: Math.round(p.capital * 100) + add(p.investments) - putBack });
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
  const label = el('label', t(labelText)), input = el('input');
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
  const box = el('div', undefined, 'fixed'), edit = iconButton('edit', t('Change {what}', { what: t(name).toLowerCase() }));
  edit.onclick = () => box.replaceWith(input());
  box.append(el('span', `${t(name)}: ${shown}`), edit);
  return box;
}
function figure(key, value, cls = '') {
  const b = el('b', money(value), cls), old = lastShown.get(key);
  if (old !== undefined && old !== value) b.classList.add('changed');
  lastShown.set(key, value);
  return b;
}
// The first two rows are the headline figures; the dashboard shows those larger, on their own.
const rowsFor = (s, total, share, invested = s.capital) => [
  [total, withMe(s), 'wallet'], ['Amount in Groww', inGroww(s), 'bank'], ['Invested', invested, 'coins'],
  ['Total profit / loss', s.gross, s.gross < 0 ? 'down' : 'up', true], [share, s.mine, 'user', true],
  ['Broker share', s.broker, 'briefcase', true], ['Withdrawn', s.withdrawn, 'withdraw'],
  ['Withdrawn, in hand', inHand(s), 'wallet']];
function tiles(key, rows, onAdd) {
  const box = el('div', undefined, 'tiles');
  rows.forEach(([k, v, pic, signed]) => {
    const tile = el('div', undefined, 'tile'), label = el('span', undefined, 'label');
    label.append(icon(pic), t(k));
    if (onAdd && k === 'Invested') {
      const add = el('button', t('Add'), 'add');
      add.prepend(icon('plus'));
      add.setAttribute('aria-label', t('Add investment'));
      add.onclick = onAdd;
      label.append(add);
    }
    tile.append(label, figure(key + k, v, signed || v < 0 ? signClass(v) : ''));
    box.append(tile);
  });
  return box;
}

// Every profile's money by month, newest first.
function monthTable() {
  const months = new Map();
  const add = (date, field, paise) => {
    const key = date.slice(0, 7);
    if (!months.has(key)) months.set(key, { invested: 0, gross: 0, mine: 0, broker: 0, withdrawn: 0 });
    months.get(key)[field] += paise;
  };
  data.people.forEach(p => {
    if (p.capital) add(p.startDate, 'invested', Math.round(p.capital * 100));
    p.investments.filter(v => !byId(v.from)).forEach(v => add(v.date, 'invested', v.paise)); // new money only
    p.entries.forEach(e => {
      const x = split(e.paise, p);
      add(e.date, 'gross', e.paise);
      add(e.date, 'mine', x.mine);
      add(e.date, 'broker', x.broker);
      add(e.date, 'withdrawn', e.withdrawn || 0);
    });
  });
  if (!months.size) return el('p', t('Nothing recorded yet.'));
  const table = el('table'), head = el('tr');
  ['Month', 'Invested', 'Profit / loss', 'Our share', 'Broker', 'Withdrawn'].forEach(h => head.append(el('th', t(h))));
  table.append(head);
  [...months.keys()].sort().reverse().forEach(key => {
    const m = months.get(key), tr = el('tr'), [y, n] = key.split('-');
    tr.append(el('td', key ? new Date(y, n - 1).toLocaleString(locale(), { month: 'short', year: 'numeric' }) : t('No start date')),
      el('td', money(m.invested)), el('td', money(m.gross), signClass(m.gross)), el('td', money(m.mine), signClass(m.mine)),
      el('td', money(m.broker)), el('td', money(m.withdrawn)));
    table.append(tr);
  });
  return table;
}

// Removing something needs a code sent to the signed-in person's email. The database checks it too:
// it accepts a removal only within 10 minutes of a code being used.
let codeAsked = null; // the question on screen: { promise, done }
function confirmCode(what) {
  if (codeAsked) return codeAsked.promise;
  const ask = codeAsked = {};
  ask.promise = new Promise(done => ask.done = done);
  $('codeWhat').textContent = t('{what} A code is being sent to {email}.', { what, email: myEmail });
  $('code').value = '';
  $('codeDialog').showModal();
  sendCode();
  return ask.promise;
}
function answerCode(ok) {
  const ask = codeAsked;
  codeAsked = null;
  $('codeDialog').close();
  ask?.done(ok);
}
async function sendCode() {
  $('codeAgain').disabled = true;
  $('codeMsg').textContent = t('Sending…');
  try {
    const { error } = await db.auth.signInWithOtp({ email: myEmail, options: { shouldCreateUser: false } });
    $('codeMsg').textContent = t(!error ? 'Code sent. Check your mail, including spam.'
      : error.code === 'over_email_send_rate_limit' ? 'A code was sent moments ago. Use that one, or wait before sending again.'
      : error.code === 'email_address_not_authorized' ? 'Mail is not set up for this address yet. Ask the person who runs this tracker.'
      : 'The code could not be sent. Try again.');
  } catch { $('codeMsg').textContent = t('The code could not be sent. Check your connection.'); }
  $('codeAgain').disabled = false;
}
$('codeForm').onsubmit = async ev => {
  ev.preventDefault();
  const ask = codeAsked;
  $('codeOk').disabled = true;
  $('codeMsg').textContent = t('Checking…');
  let error;
  try { ({ error } = await db.auth.verifyOtp({ email: myEmail, token: $('code').value.trim(), type: 'email' })); }
  catch { error = true; }
  $('codeOk').disabled = false;
  if (ask !== codeAsked) return; // cancelled while checking
  if (error) return $('codeMsg').textContent = t('That code is wrong or has expired.');
  answerCode(true);
};
$('codeAgain').onclick = sendCode;
$('codeCancel').onclick = () => answerCode(false);
// Escape. The close event can arrive late, after a new question has opened.
$('codeDialog').onclose = () => { if (!$('codeDialog').open) answerCode(false); };

function closeDialogs() {
  answerCode(false);
  $('invDialog').close();
  $('newDialog').close();
}

// Where the money comes from: new, or what a profile has withdrawn and still holds.
function fillSources(select, first) {
  const people = data.people.filter(p => inHand(summary(p)) > 0).sort((a, b) => (b === first) - (a === first));
  select.replaceChildren(new Option(t('New money'), ''), ...people.map(p =>
    new Option(t('{name}: withdrawn money ({amount})', { name: p.name, amount: money(inHand(summary(p))) }), p.id)));
}
function enoughInHand(select, input) {
  const left = select.value ? inHand(summary(byId(select.value))) : Infinity;
  const ok = Math.round(Number(input.value) * 100) <= left;
  input.setCustomValidity(ok ? '' : t('Only {amount} is in hand.', { amount: money(left) }));
  return ok || input.reportValidity();
}
[['invFrom', 'invAmount'], ['newFrom', 'newCapital']].forEach(([a, b]) =>
  $(a).onchange = $(b).oninput = () => $(b).setCustomValidity(''));
// Money already put back or given away cannot be un-withdrawn.
function setEntries(p, next) {
  const old = p.entries, before = inHand(summary(p));
  p.entries = next;
  const after = inHand(summary(p));
  if (after >= 0 || after >= before) return true;
  p.entries = old;
  alert(t('Part of this withdrawn money was put back or given to someone. Delete that investment first.'));
  return false;
}

function openInvestment() {
  fillSources($('invFrom'), current());
  $('invAmount').setCustomValidity('');
  $('invDate').value = today();
  $('invAmount').value = '';
  $('invDialog').showModal();
}

function render() {
  if (!userId) return showLogin();
  $('login').hidden = $('loading').hidden = true;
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
  const all = { gross: 0, mine: 0, broker: 0, withdrawn: 0, putBack: 0, given: 0, capital: 0 };
  data.people.forEach(p => {
    const s = summary(p);
    for (const k in all) all[k] += s[k];
    const card = el('div', undefined, 'tile'), title = el('h3'), link = el('a', p.name);
    link.href = '#' + p.id;
    title.append(link);
    const label = el('span', undefined, 'label');
    label.append(icon('wallet'), t('Total with me'));
    const held = el('span', undefined, 'label');
    held.append(icon('bank'), t('Amount in Groww'));
    const del = el('button', undefined, 'icon');
    del.title = t('Delete profile');
    del.setAttribute('aria-label', t('Delete profile {name}', { name: p.name }));
    del.append(icon('trash'));
    del.onclick = async () => {
      const back = p.investments.filter(v => v.from !== p.id && byId(v.from)).reduce((n, v) => n + v.paise, 0);
      if (!confirm(t('Delete profile "{name}" and its {n} entries? This cannot be undone.', { name: p.name, n: p.entries.length }) +
        (back ? '\n\n' + t('{amount} that came from other profiles goes back to them as money in hand.', { amount: money(back) }) : ''))) return;
      const from = account;
      if (!await confirmCode(t('Deleting profile "{name}".', { name: p.name })) || account !== from) return;
      data.people = data.people.filter(o => o.id !== p.id); // by id: the data may have been reloaded meanwhile
      save();
    };
    card.append(title, label, el('b', money(withMe(s))), held, el('b', money(inGroww(s))), del);
    $('cards').append(card);
  });
  if (!data.people.length) $('cards').append(el('p', t('No profiles yet. Press New profile to add one.'), 'empty'));
  $('combined').textContent = money(withMe(all));
  $('combinedGroww').textContent = money(inGroww(all));
  $('report').replaceChildren(tiles('all', rowsFor(all, 'Total with us', 'Our share', all.capital - all.given).slice(2)));
  $('months').replaceChildren(monthTable());
}

function renderProfile(p) {
  const s = summary(p);
  const fields = el('div', undefined, 'card fields');
  fields.append(
    field('Name', 'text', p.name, v => p.name = v.trim() || p.name),
    once('Start date', p.startDate, p.startDate.split('-').reverse().join('-'),
      () => field('Start date', 'date', p.startDate, v => p.startDate = v)),
    // started with money from another profile: there is no separate first investment to ask for
    ...!p.capital && p.investments.some(v => v.from) ? [] : [once('First investment', p.capital, money(Math.round(p.capital * 100)),
      () => field('First investment (₹)', 'number', p.capital, v => p.capital = Math.max(0, Number(v) || 0)))],
    field('My share %', 'number', p.myPct, v => p.myPct = Math.min(100, Math.max(0, Number(v) || 0))),
    field('Broker shares losses', 'checkbox', p.shareLoss, v => p.shareLoss = v));
  const head1 = el('section'), sec = el('section');
  const rows0 = rowsFor(s, 'Total with me', 'My share');
  if (s.given) rows0.push(['Given to others', s.given, 'users']);
  head1.append(el('h2', p.name), tiles(p.id, rows0, openInvestment));
  sec.append(fields);
  $('details').replaceChildren(head1, sec);

  const table = el('table'), head = el('tr');
  ['Date', 'Investment', 'Profit / loss', 'My share', 'Broker', 'Withdrawn', 'Total with me', 'In Groww', 'Note', '']
    .forEach(h => head.append(el('th', t(h))));
  table.append(head);
  let running = Math.round(p.capital * 100), held = running;
  const all = [...p.investments.map(v => ({ ...v, added: true, order: v.from === p.id ? 2 : 0 })), ...p.entries.map(e => ({ ...e, order: 1 })),
    ...data.people.filter(o => o !== p).flatMap(o => o.investments.filter(v => v.from === p.id).map(v => ({ ...v, to: o.name, order: 3 })))];
  // same day: new money first, then that day's return and withdrawal, then what was done with the withdrawn money
  all.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
  const rows = all.map(e => {
    const tr = el('tr'), td = el('td'), del = iconButton('trash', t('Delete {date}', { date: e.date }));
    if (e.id === fresh) tr.className = 'fresh';
    tr.append(el('td', e.date));
    let note = e.note || '';
    if (e.to !== undefined) {
      running -= e.paise;
      note = t('Given to {name}: {amount}', { name: e.to, amount: money(e.paise) });
      tr.append(el('td'), el('td'), el('td'), el('td'), el('td'));
    } else if (e.added) {
      if (e.from === p.id) note = t('Reinvested');
      else if (byId(e.from)) note = t('From {name}', { name: byId(e.from).name });
      if (e.from !== p.id) running += e.paise;
      held += e.paise;
      tr.append(el('td', money(e.paise)), el('td'), el('td'), el('td'), el('td'));
    } else {
      const x = split(e.paise, p);
      running += x.mine;
      held += e.paise - (e.withdrawn || 0);
      tr.append(el('td'), el('td', money(e.paise), signClass(e.paise)),
        el('td', money(x.mine), signClass(x.mine)), el('td', money(x.broker)),
        el('td', e.withdrawn ? money(e.withdrawn) : ''));
      const edit = iconButton('edit', t('Edit {date}', { date: e.date }));
      edit.onclick = () => startEdit(e);
      td.append(edit);
    }
    tr.append(el('td', money(running)), el('td', money(held), held < 0 ? 'neg' : ''), el('td', note, 'note'));
    del.onclick = () => {
      if (!confirm(t(e.added ? 'Delete the {date} investment for {name}?' : 'Delete the {date} entry for {name}?', { date: e.date, name: p.name }))) return;
      if (e.added) p.investments = p.investments.filter(o => o.id !== e.id);
      else if (!setEntries(p, p.entries.filter(o => o.id !== e.id))) return;
      stopEdit();
      save();
    };
    if (e.to === undefined) td.append(del); // a gift is deleted from the profile that received it
    tr.append(td);
    return tr;
  });
  table.append(...rows.reverse()); // newest first
  $('table').replaceChildren(table);
  fresh = null;
}

function startEdit(e) {
  $('amount').setCustomValidity('');
  editing = e.id;
  $('date').value = e.date;
  $('amount').value = e.paise || !e.withdrawn ? e.paise / 100 : '';
  $('withdrawn').value = e.withdrawn ? e.withdrawn / 100 : '';
  $('note').value = e.note || '';
  $('formTitle').textContent = t('Edit entry');
  $('cancel').hidden = false;
  $('form').scrollIntoView();
}
function stopEdit() {
  editing = null;
  $('amount').value = $('withdrawn').value = $('note').value = '';
  $('amount').setCustomValidity('');
  $('date').value = today();
  $('formTitle').textContent = t('Add return or withdrawal');
  $('cancel').hidden = true;
}

$('amount').oninput = $('withdrawn').oninput = () => $('amount').setCustomValidity('');
$('form').onsubmit = ev => {
  ev.preventDefault();
  if (!$('amount').value && !$('withdrawn').value) {
    $('amount').setCustomValidity(t('Enter a profit / loss, a withdrawal, or both.'));
    return $('amount').reportValidity();
  }
  const p = current();
  const entry = {
    id: editing || uid(),
    date: $('date').value,
    paise: Math.round(Number($('amount').value) * 100),
    withdrawn: Math.round(Number($('withdrawn').value) * 100),
    note: $('note').value.trim()
  };
  if (!setEntries(p, [...p.entries.filter(e => e.id !== entry.id), entry])) return;
  fresh = entry.id;
  stopEdit();
  save();
};
$('addInvestment').onsubmit = ev => {
  ev.preventDefault();
  if (!enoughInHand($('invFrom'), $('invAmount'))) return;
  fresh = uid();
  current().investments.push({ id: fresh, date: $('invDate').value, paise: Math.round(Number($('invAmount').value) * 100), ...$('invFrom').value && { from: $('invFrom').value } });
  $('invDialog').close();
  save();
};
$('invCancel').onclick = () => $('invDialog').close();
$('addProfile').onsubmit = ev => {
  ev.preventDefault();
  const name = $('newName').value.trim();
  if (!name) return;
  if (!enoughInHand($('newFrom'), $('newCapital'))) return;
  const from = $('newFrom').value, amount = Number($('newCapital').value);
  const made = blank(name, from ? 0 : amount, $('newStart').value);
  if (from && amount) made.investments.push({ id: uid(), date: made.startDate, paise: Math.round(amount * 100), from });
  data.people.push(made);
  $('newDialog').close();
  save();
};
$('openNew').onclick = () => {
  $('addProfile').reset();
  $('newCapital').setCustomValidity('');
  fillSources($('newFrom'));
  $('newStart').value = today();
  $('newDialog').showModal();
};
$('newCancel').onclick = () => $('newDialog').close();
window.onhashchange = () => { stopEdit(); closeDialogs(); render();
  // fresh login times each time the Family tab is opened
  if (userId && location.hash === '#family') loadShares().then(ok => { if (ok && userId && location.hash === '#family') renderFamily(); });
};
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
    const from = account;
    if (confirm(t('Replace all current data with this backup?')) && await confirmCode(t('Replacing all data with a backup.')) && account === from) {
      data = upgrade(next);
      stopEdit();
      save();
    }
  } catch {
    alert(t('Not a valid backup file.'));
  }
  ev.target.value = '';
};

$('date').value = $('invDate').value = today();

// Cloud sync. The publishable key is meant to be public; row level security protects the data.
const API = 'https://eistdoqsjkofaqgjcggg.supabase.co', API_KEY = 'sb_publishable_-3LFGuCROt3x2ICoL0rxaQ_NbSB-RJR';
const db = window.supabase?.createClient(API, API_KEY, { auth: { flowType: 'pkce' } });
let userId = null, myEmail = '', canInvite = false, account = null; // account: whose data is on screen
let version = null, unsaved = false, shares = [];
let logins = null; // member email -> last login; null when it could not be loaded
let queue = Promise.resolve();
const mine = () => account === userId;
let statusText = '';
const status = text => {
  statusText = text;
  $('sync').title = t(text);
  $('sync').replaceChildren(...text ? [icon(text === 'Saved' ? 'check' : text === 'Saving…' ? 'loader' : 'alert'), el('span', t(text), text === 'Not saved to cloud' ? '' : 'text')] : []);
};
const blankData = () => upgrade({ people: [blank('Me'), blank('Father')] });
const fetchRow = () => db.from('tracker_data').select('data, version').eq('user_id', account).maybeSingle();

function showLogin() {
  closeDialogs();
  $('loading').hidden = true;
  $('login').hidden = false;
  showGoogle();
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
    if (error?.message === 'code_required') { // this save drops a profile that is in the cloud
      status('Not saved to cloud');
      confirmCode(t('This save removes a profile that is in the cloud.')).then(ok => { if (ok && account === target) push(); });
      return;
    }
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
    alert(t('This account was changed somewhere else. The latest data is loaded, so please redo your last change.'));
  } else if (!mine()) { // inside the queue, so do not wait for it
    alert(t('You no longer have access to that account.'));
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
  } else if (askFirst && confirm(t('This browser has its own saved data. Press OK to upload it and replace the cloud copy, or Cancel to keep the cloud copy.'))) {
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
      confirm(t('This browser has changes that are not in the cloud. Press OK to upload them, or Cancel to keep the cloud copy.'))) {
    const { data: row, error } = await fetchRow();
    if (error) return false;
    version = row ? row.version : null;
    await push();
    return true;
  }
  return pull(Boolean(local) && !owned);
}

async function loadShares() {
  const [{ data: list, error }, seen] = await Promise.all([
    db.from('family_members').select('owner_id, owner_email, member_email').order('member_email'),
    db.rpc('family_logins')]);
  if (error) return false;
  logins = seen.error ? null : new Map(seen.data.map(r => [r.member_email, r.last_login]));
  shares = list;
  const others = shares.filter(f => f.owner_id !== userId);
  $('viewing').hidden = !others.length;
  $('view').replaceChildren(new Option(t('My account'), userId), ...others.map(f => new Option(f.owner_email, f.owner_id)));
  $('view').value = others.some(f => f.owner_id === account) ? account : userId;
  return true;
}

function loadFailed() {
  userId = account = null;
  showLogin();
  $('loginMsg').textContent = t('Signed in, but your data could not be loaded. Reload to try again.');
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
  const google = user.identities?.find(i => i.provider === 'google');
  if (google) localStorage.setItem(GOOGLE_ID, google.id);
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
  if (userId && (hash === '#family' || data.people.some(p => '#' + p.id === hash))) location.hash = hash; // a reload stays on its page
}

function leave() {
  userId = account = null;
  version = null;
  unsaved = false;
  shares = [];
  logins = null;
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

function lastLogin(email) {
  if (!logins) return t('Last login not available');
  const at = logins.get(email);
  return at ? t('Last login: {when}', { when: new Date(at).toLocaleString(locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) }) : t('No login since you added them');
}

function renderFamily() {
  $('addMember').hidden = !canInvite;
  $('noInvite').hidden = canInvite;
  const list = shares.filter(f => f.owner_id === userId);
  $('members').replaceChildren(...list.map(f => {
    const item = el('li'), del = el('button', t('Remove'));
    del.prepend(icon('trash'));
    del.onclick = async () => {
      if (!confirm(t('Remove {email}? They will lose access to your account.', { email: f.member_email }))) return;
      if (!await confirmCode(t('Removing {email}.', { email: f.member_email }))) return;
      const { data: gone, error } = await db.from('family_members').delete().eq('owner_id', userId).eq('member_email', f.member_email).select('member_email');
      $('familyMsg').textContent = error || !gone.length ? t('Could not remove. Try again.') : '';
      await loadShares();
      render();
    };
    const actions = el('span', undefined, 'row'), invite = el('a', t('Send invite'), 'back');
    invite.prepend(icon('mail'));
    invite.href = inviteLink(f.member_email);
    if (!logins?.has(f.member_email)) actions.append(invite); // already in: nothing to invite
    actions.append(del);
    const who = el('div'), seen = el('p', undefined, 'label seen');
    seen.append(icon('history'), lastLogin(f.member_email));
    who.append(el('b', f.member_email), seen);
    item.append(who, actions);
    return item;
  }));
  if (!list.length) $('members').append(el('li', t('No family members yet.')));
}

$('addMember').onsubmit = async ev => {
  ev.preventDefault();
  const email = $('memberEmail').value.trim().toLowerCase();
  const say = text => $('familyMsg').textContent = text;
  if (email === myEmail) return say(t('That is your own email.'));
  // your account needs a saved copy before anyone else can open it
  if (mine() && version === null) await push();
  const { error } = await db.from('family_members').insert({ owner_id: userId, owner_email: myEmail, member_email: email });
  if (error) return say(error.code === '23505' ? t('Already added.') : t('Could not add. Try again.'));
  ev.target.reset();
  say(t('Added {email}. Press Send in your mail app.', { email }));
  await loadShares();
  render();
  location.href = inviteLink(email);
};

// Leaving a shared account with unsaved changes would drop them.
const canLeave = () => !unsaved || confirm(t('Some changes are not saved to the cloud and will be lost. Continue?'));
$('view').onchange = async () => {
  await queue;
  if (!mine() && !canLeave()) return $('view').value = account;
  switchTo($('view').value);
};

$('loginForm').onsubmit = async ev => {
  ev.preventDefault();
  $('loginMsg').textContent = t('Signing in…');
  localStorage.removeItem(SEEN);
  const { error } = await db.auth.signInWithPassword({ email: $('email').value.trim(), password: $('password').value });
  $('loginMsg').textContent = error ? t(error.message) : '';
  if (!error) $('password').value = '';
};
$('signOut').onclick = async () => {
  await queue;
  if ((unsaved || localStorage.getItem(DIRTY)) && !confirm(t('Some changes are not saved to the cloud and will be lost. Sign out anyway?'))) return;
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
    alert(t('You no longer have access to that account.'));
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
  $('loginMsg').textContent = t('Signed out after 30 minutes without activity.');
}
['pointerdown', 'keydown', 'scroll'].forEach(type => addEventListener(type, () => {
  if (!userId) return;
  if (idleTooLong()) idleOut(); else touch();
}, { capture: true, passive: true }));
setInterval(() => { if (userId && idleTooLong()) idleOut(); }, 30000);

// The Google account last used in this browser is reused without asking. A new browser asks.
let googleOn = false;
function showGoogle() {
  $('google').hidden = !googleOn;
  $('googleOther').hidden = !googleOn || !localStorage.getItem(GOOGLE_ID);
}
async function googleSignIn(known) {
  localStorage.removeItem(SEEN);
  const { error } = await db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: known ? { login_hint: known } : { prompt: 'select_account' } } });
  if (error) $('loginMsg').textContent = error.message;
}
$('google').onclick = () => googleSignIn(localStorage.getItem(GOOGLE_ID));
$('googleOther').onclick = () => googleSignIn(null);
// The button appears only once Google is switched on in Supabase.
if (db) fetch(`${API}/auth/v1/settings`, { headers: { apikey: API_KEY } })
  .then(r => r.json()).then(s => { googleOn = Boolean(s.external?.google); showGoogle(); }).catch(() => {});
$('lang').onclick = ev => {
  const pick = ev.target.dataset.lang;
  if (!pick || pick === lang) return;
  lang = pick;
  localStorage.setItem(LANG, lang);
  showLanguage();
  status(statusText);
  ['loginMsg', 'familyMsg'].forEach(id => $(id).textContent = ''); // old messages are in the other language
  $('formTitle').textContent = t(editing ? 'Edit entry' : 'Add return or withdrawal');
  if (!userId) return;
  if ($('view').options.length) $('view').options[0].textContent = t('My account');
  render();
};

// A refused Google sign-in comes back with the reason in the address.
const refused = new URLSearchParams(location.search).get('error_description');

if (refused) $('loginMsg').textContent = t('Google sign-in was refused. Ask the account owner to add your email under Family.');
if (db) db.auth.onAuthStateChange((event, session) => {
  // Deferred: calling Supabase inside this callback can deadlock.
  // The loader stays up until the first event says whether someone is signed in.
  setTimeout(() => session ? start(session.user) : userId ? leave() : showLogin(), 0);
});
else {
  showLogin();
  $('loginMsg').textContent = t('Could not load the sign-in library. Check your connection.');
}
