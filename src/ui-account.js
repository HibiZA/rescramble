// ═══════════════════════════════════════════════════════
// ACCOUNT WINDOW - real form fields over the canvas, so password
// managers, phone keyboards and screen readers work as usual
// ═══════════════════════════════════════════════════════

import { canvas } from './canvas.js';
import { account } from './storage.js';
import { signUp, logIn, logOut, leaveQuietly, recover, newRecoveryCode, deleteAccount, hasGuestProgress, cloudStatus, syncNow } from './cloud.js';

const STYLE = `
.acc{position:fixed;inset:0;margin:auto;width:min(400px,calc(100vw - 24px));max-height:calc(100dvh - 16px);height:fit-content;overflow:auto;border:1px solid #53618c;background:#0a1126;color:#dfe8ff;font:500 16px/1.4 Oxanium,sans-serif;padding:20px 22px 18px;clip-path:polygon(16px 0,100% 0,100% calc(100% - 16px),calc(100% - 16px) 100%,0 100%,0 16px)}
.acc::backdrop{background:rgba(4,7,18,.72)}
.acc h2{font-size:23px;font-weight:700;color:#19f0d0;margin:0 0 4px;letter-spacing:.02em}
.acc p{margin:0 0 12px;color:#b9c5e6}
.acc label{display:block;margin:0 0 11px;font-size:14px;color:#aebbdd}
.acc input:not([type=checkbox]){display:block;width:100%;margin-top:4px;padding:11px 12px;border:1px solid #42507a;border-radius:0;background:#050a1a;color:#fff;font:500 17px Oxanium,sans-serif}
.acc input:focus-visible,.acc button:focus-visible{outline:2px solid #19f0d0;outline-offset:2px}
.acc .tick{display:flex;gap:10px;align-items:flex-start;font-size:15px;color:#dfe8ff}
.acc .tick input{width:20px;height:20px;flex:none;margin:1px 0 0;accent-color:#19f0d0}
.acc button{font:700 17px Oxanium,sans-serif;cursor:pointer;min-height:46px;border:1px solid #53618c;background:none;color:#dfe8ff;padding:8px 14px}
.acc button.go{width:100%;border:0;background:#19f0d0;color:#06101c}
.acc button.go:disabled{opacity:.55;cursor:default}
.acc .row{display:flex;gap:8px;margin-top:10px}.acc .row button{flex:1;font-size:15px;font-weight:600}
.acc .bad{color:#ff8b95;min-height:0;margin:0 0 10px}.acc .bad:empty{display:none}
.acc .code{font:700 21px ui-monospace,Menlo,Consolas,monospace;color:#ffe14d;text-align:center;border:1px dashed #8d7f35;padding:14px 4px;margin:0 0 12px;user-select:all;-webkit-user-select:all}
.acc .who{color:#fff;overflow-wrap:anywhere}
.acc .danger{color:#ff8b95;border-color:#74384a}
`;

const FIELDS = {
  email: ['Email address', { type: 'email', name: 'email', autocomplete: 'username', maxLength: 254, spellcheck: false, autocapitalize: 'none', required: true }],
  password: ['Password', { type: 'password', name: 'password', autocomplete: 'current-password', maxLength: 128, required: true }],
  newPassword: ['Password, 8 characters or more', { type: 'password', name: 'new-password', autocomplete: 'new-password', minLength: 8, maxLength: 128, required: true }],
  code: ['Recovery code', { name: 'code', autocomplete: 'off', maxLength: 30, spellcheck: false, autocapitalize: 'characters', required: true }],
};

let box = null;
let locked = false; // the window has to stay: something is on its way, or a code must be read
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
export const accountOpen = () => !!box && box.open;

export function openAccount() {
  if (!box) {
    document.head.append(el('style', { textContent: STYLE }));
    box = el('dialog', { className: 'acc' });
    // The game listens on the window. What happens in here stays in here.
    for (const type of ['keydown', 'keyup', 'click', 'mousedown', 'mousemove']) box.addEventListener(type, e => e.stopPropagation());
    box.addEventListener('close', () => {
      if (locked) { box.showModal(); return; } // some browsers let a second Escape through
      box.replaceChildren(); canvas.focus();
    });
    document.body.append(box);
  }
  // Somebody with progress and no account is most likely here to keep it, somebody without wants theirs back
  if (account() && cloudStatus() !== 'expired') showAccount(); else if (!account() && hasGuestProgress()) showSignup(); else showLogin();
  if (!box.open) box.showModal();
  // On a phone the keyboard would jump up and hide the explanation
  if (matchMedia('(hover: none)').matches) document.activeElement.blur();
}
const close = () => { locked = false; box.close(); };

// One screen: a heading, a few words, fields, a main button and smaller ones
// sticky: only its own buttons close it, not Escape
function screen({ title, words = '', fields = [], tick = null, go = null, run = null, others = [], extra = [], sticky = false }) {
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
      locked = true; // closing now could hide a recovery code nobody gets to see again
      const values = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]));
      let result;
      try { result = await run(values, box2 ? box2.checked : false); } catch (err) { console.error(err); result = { ok: false }; }
      if (form.isConnected) locked = sticky;
      if (result && !result.ok) { bad.textContent = result.message || 'That did not work. Try again.'; button.disabled = false; button.textContent = go; }
    });
  }
  const rows = el('div', { className: 'row' });
  for (const [label, act, danger] of others) rows.append(el('button', { type: 'button', textContent: label, className: danger ? 'danger' : '', onclick: act }));
  if (others.length) form.append(rows);
  locked = sticky;
  box.oncancel = (e) => { if (locked) e.preventDefault(); };
  box.replaceChildren(form);
  return { bad, form };
}

function showSignup() {
  screen({
    title: 'Save your progress online', fields: ['email', 'newPassword'], go: 'Create account',
    words: 'You can play everything without an account. With one, your progress is safe if this browser forgets it, and you can carry on from any device.',
    run: async (v) => { const r = await signUp(v.email.trim(), v.newPassword); if (r.code) showCode(r.code, 'Account created', r); return r; },
    others: [['I have an account', showLogin], ['Not now', close]],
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
