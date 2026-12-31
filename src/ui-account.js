// ═══════════════════════════════════════════════════════
// ACCOUNT WINDOW - real form fields over the canvas, so password
// managers, phone keyboards and screen readers work as usual
// ═══════════════════════════════════════════════════════

import { win, el, openWindow, closeWindow } from './dialog.js';
import { account } from './storage.js';
import { signUp, logIn, logOut, leaveQuietly, recover, newRecoveryCode, deleteAccount, hasGuestProgress, cloudStatus, syncNow } from './cloud.js';

const FIELDS = {
  email: ['Email address', { type: 'email', name: 'email', autocomplete: 'username', maxLength: 254, spellcheck: false, autocapitalize: 'none', required: true }],
  password: ['Password', { type: 'password', name: 'password', autocomplete: 'current-password', maxLength: 128, required: true }],
  newPassword: ['Password, 8 characters or more', { type: 'password', name: 'new-password', autocomplete: 'new-password', minLength: 8, maxLength: 128, required: true }],
  code: ['Recovery code', { name: 'code', autocomplete: 'off', maxLength: 30, spellcheck: false, autocapitalize: 'characters', required: true }],
};

export function openAccount() {
  // Somebody with progress and no account is most likely here to keep it, somebody without wants theirs back
  openWindow(account() && cloudStatus() !== 'expired' ? () => showAccount() : !account() && hasGuestProgress() ? showSignup : showLogin);
}
const close = closeWindow;

// One screen: a heading, a few words, fields, a main button and smaller ones
// sticky: only its own buttons close it, not Escape
function screen({ title, words = '', fields = [], tick = null, go = null, run = null, others = [], extra = [], end = [], sticky = false }) {
  const inputs = {}, bad = el('p', { className: 'bad' });
  bad.setAttribute('role', 'alert');
  const form = el('form', {}, el('h2', { textContent: title }), el('p', { textContent: words }), ...extra);
  for (const id of fields) {
    const [label, props] = FIELDS[id];
    inputs[id] = el('input', props);
    if (props.autocapitalize) inputs[id].setAttribute('autocapitalize', props.autocapitalize);
    form.append(el('label', {}, label, inputs[id]));
  }
  if (account() && inputs.email) inputs.email.value = account().email;
  let box2 = null;
  if (tick) { box2 = el('input', { type: 'checkbox', checked: true }); form.append(el('label', { className: 'tick' }, box2, tick)); }
  form.append(bad);
  if (go) {
    const button = el('button', { className: 'go', textContent: go });
    form.append(button);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (button.disabled) return;
      bad.textContent = '';
      button.disabled = true; button.textContent = 'One moment...';
      win.locked = true; // closing now could hide a recovery code nobody gets to see again
      const values = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]));
      let result;
      try { result = await run(values, box2 ? box2.checked : false); } catch (err) { console.error(err); result = { ok: false }; }
      if (form.isConnected) win.locked = sticky;
      if (result && !result.ok) { bad.textContent = result.message || 'That did not work. Try again.'; button.disabled = false; button.textContent = go; }
    });
  }
  const rows = el('div', { className: 'row' });
  for (const [label, act, danger] of others) rows.append(el('button', { type: 'button', textContent: label, className: danger ? 'danger' : '', onclick: act }));
  if (others.length) form.append(rows);
  form.append(...end);
  win.locked = sticky;
  win.box.replaceChildren(form);
  return { bad, form };
}

// In a tab of its own, so nobody loses a run over it
export const pageLink = (href, label) => el('a', { href, target: '_blank', rel: 'noopener', textContent: label });
export const privacyLink = (label) => pageLink('privacy.html', label);

function showSignup() {
  screen({
    title: 'Save your progress online', fields: ['email', 'newPassword'], go: 'Create account',
    words: 'You can play everything without an account. With one, your progress is safe if this browser forgets it, and you can carry on from any device.',
    run: async (v) => { const r = await signUp(v.email.trim(), v.newPassword); if (r.code) showCode(r.code, 'Account created', r); return r; },
    others: [['I have an account', showLogin], ['Not now', close]],
    end: [el('p', { className: 'fine' }, 'Your email address is only used to sign in. ', privacyLink('What we store'))],
  });
}
const BRING = 'Add the progress on this device to the account';

function showLogin() {
  const again = account() && cloudStatus() === 'expired';
  screen({
    title: again ? 'Sign in again' : 'Sign in', fields: ['email', 'password'], go: 'Sign in',
    words: again ? 'You have been signed out. Your progress is safe on this device until you are back.' : 'Get your progress back on this device. You can also just play, no account needed.',
    tick: hasGuestProgress() ? BRING : null,
    run: async (v, bring) => { const r = await logIn(v.email.trim(), v.password, bring); if (r.ok) showAccount('Welcome back.'); return r; },
    others: [again ? ['Sign out', () => { leaveQuietly(); close(); }] : ['Create an account', showSignup], ['Forgot password', showRecover], ['Not now', close]],
  });
}

function showRecover() {
  screen({
    title: 'New password', fields: ['email', 'code', 'newPassword'], go: 'Set password',
    words: 'Use the recovery code you were given with your account. All your devices will have to sign in again.',
    tick: hasGuestProgress() ? BRING : null,
    run: async (v, bring) => { const r = await recover(v.email.trim(), v.code, v.newPassword, bring); if (r.code) showCode(r.code, 'Password changed', r); return r; },
    others: [['Back', showLogin]],
  });
}

// result: how signing in went, which matters less than the code and is said afterwards
function showCode(code, title, result = { ok: true }) {
  const shown = el('div', { className: 'code', textContent: code });
  screen({
    title, sticky: true, extra: [shown], go: 'I have written it down',
    words: 'This is your recovery code. It is the only way back in if you forget your password, and it is shown only once. Keep it somewhere safe.',
    run: async () => { if (result.ok) showAccount(); else screen({ title: 'Not signed in here', words: result.message, go: 'All right', run: async () => { close(); return { ok: true }; } }); return { ok: true }; },
    others: [['Copy', (e) => {
      const done = () => { e.target.textContent = 'Copied'; };
      const byHand = () => { getSelection().selectAllChildren(shown); e.target.textContent = document.execCommand('copy') ? 'Copied' : 'Select and copy it'; };
      if (navigator.clipboard) navigator.clipboard.writeText(code).then(done, byHand); else byHand();
    }]],
  });
}

const STATUS = { saved: 'All your progress is saved on the server.', saving: 'Saving...', offline: 'The server cannot be reached. Your progress is safe on this device and goes up as soon as it can.' };
function showAccount(hello = '') {
  const { bad } = screen({
    title: 'Saved online', words: `${hello} ${STATUS[cloudStatus()] || ''}`.trim(), extra: [el('p', { className: 'who', textContent: account().email })], go: 'Back to the game', run: async () => { close(); return { ok: true }; },
    others: [
      ['Sign out', async (e) => {
        e.target.disabled = true;
        const r = await logOut();
        if (!r.ok) { bad.textContent = r.message; e.target.disabled = false; return; }
        if (r.kept) screen({ title: 'Signed out', words: 'Your latest progress could not be sent. It stays on this device and goes up when you sign in here again.', go: 'All right', run: async () => { close(); return { ok: true }; } });
        else close();
      }],
      ['New recovery code', showNewCode], ['Delete account', showDelete, true],
    ],
  });
  if (cloudStatus() === 'offline') syncNow();
}
function showNewCode() {
  screen({ title: 'New recovery code', words: 'The old code stops working.', fields: ['password'], go: 'Show me a new code', others: [['Back', () => showAccount()]],
    run: async (v) => { const r = await newRecoveryCode(v.password); if (r.ok) showCode(r.code, 'Your new code'); return r; } });
}
function showDelete() {
  screen({ title: 'Delete account', words: 'Your account and the save on the server are deleted for good. What you have earned stays on this device. Scores on the leaderboard stay too.', fields: ['password'], go: 'Delete my account', others: [['Keep it', () => showAccount()]],
    run: async (v) => { const r = await deleteAccount(v.password); if (r.ok) close(); return r; } });
}
