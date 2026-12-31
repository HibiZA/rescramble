// ── Window ── real form fields over the canvas, for the account and the settings. Password managers,
// phone keyboards and screen readers work as usual.

import { canvas } from './canvas.js';

const STYLE = `
.win{position:fixed;inset:0;margin:auto;width:min(400px,calc(100vw - 24px));max-height:calc(100dvh - 16px);height:fit-content;overflow:auto;overscroll-behavior:contain;scroll-padding-bottom:88px;border:1px solid #53618c;background:#0a1126;color:#dfe8ff;font:500 16px/1.4 Oxanium,sans-serif;padding:20px 22px 18px;clip-path:polygon(16px 0,100% 0,100% calc(100% - 16px),calc(100% - 16px) 100%,0 100%,0 16px)}
.win::backdrop{background:rgba(4,7,18,.72)}
.win h2{font-size:23px;font-weight:700;color:#19f0d0;margin:0 0 4px;letter-spacing:.02em}
.win p{margin:0 0 12px;color:#b9c5e6}
.win form>label{display:block;margin:0 0 11px;font-size:14px;color:#aebbdd}
.win form>label input:not([type=checkbox]){display:block;width:100%;margin-top:4px;padding:11px 12px;border:1px solid #42507a;border-radius:0;background:#050a1a;color:#fff;font:500 17px Oxanium,sans-serif}
.win input:focus-visible,.win button:focus-visible{outline:2px solid #19f0d0;outline-offset:2px}
.win form>.tick{display:flex;gap:10px;align-items:flex-start;font-size:15px;color:#dfe8ff}
.win .tick input{width:20px;height:20px;flex:none;margin:1px 0 0;accent-color:#19f0d0}
.win button{font:700 17px Oxanium,sans-serif;cursor:pointer;min-height:46px;border:1px solid #53618c;background:none;color:#dfe8ff;padding:8px 14px}
.win button.go{width:100%;border:0;background:#19f0d0;color:#06101c}
.win button.go:disabled{opacity:.55;cursor:default}
.win .row{display:flex;gap:8px;margin-top:10px}.win .row button{flex:1;font-size:15px;font-weight:600}
.win .bad{color:#ff8b95;min-height:0;margin:0 0 10px}.win .bad:empty{display:none}
.win .code{font:700 21px ui-monospace,Menlo,Consolas,monospace;color:#ffe14d;text-align:center;border:1px dashed #8d7f35;padding:14px 4px;margin:0 0 12px;user-select:all;-webkit-user-select:all}
.win .who{color:#fff;overflow-wrap:anywhere}
.win .fine{font-size:14px;margin:12px 0 0}.win a{color:#6fe9d8}.win a:focus-visible{outline:2px solid #19f0d0;outline-offset:2px}
.win .danger{color:#ff8b95;border-color:#74384a}
.win.wide{width:min(780px,calc(100vw - 24px))}
.set{display:grid;gap:2px 34px}
.set h3{font-size:14px;font-weight:700;letter-spacing:.06em;color:#8fa0cc;margin:14px 0 2px;padding-bottom:4px;border-bottom:1px solid #24305a}
.set .opt{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:46px;font-size:16px;color:#dfe8ff}
.set .opt small{display:block;font-size:13px;color:#8f9cc2;line-height:1.25}
.set input[type=range]{width:min(150px,34vw);height:30px;accent-color:#19f0d0;flex:none;cursor:pointer}
.set output{width:44px;text-align:right;font-size:14px;color:#aebbdd;flex:none;font-variant-numeric:tabular-nums}
.set .slide{display:flex;align-items:center;gap:4px}
.set input[type=checkbox]{appearance:none;-webkit-appearance:none;width:50px;height:28px;flex:none;margin:0;background:#1b2546;border:1px solid #53618c;position:relative;cursor:pointer;transition:background .12s}
.set input[type=checkbox]::after{content:'';position:absolute;top:3px;left:3px;width:20px;height:20px;background:#8f9cc2;transition:transform .12s}
.set input[type=checkbox]:checked{background:#0f6f66;border-color:#19f0d0}
.set input[type=checkbox]:checked::after{transform:translateX(22px);background:#fff}
.set .pick{display:flex;flex:none}
.set .pick label{position:relative}
.set .pick input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}
.set .pick span{display:grid;place-items:center;min-height:38px;padding:0 11px;border:1px solid #42507a;margin-left:-1px;font-size:14px;color:#aebbdd}
.set .pick input:checked+span{background:#19f0d0;border-color:#19f0d0;color:#06101c;font-weight:700}
.set .pick input:focus-visible+span{outline:2px solid #fff;outline-offset:2px}
.foot{position:sticky;bottom:-18px;margin:10px -22px -18px;padding:10px 22px 18px;background:#0a1126}
@media (min-width:680px){.set{grid-template-columns:1fr 1fr}}
`;

export const win = { box: null, locked: false }; // locked: it has to stay, something is on its way or must be read first
let after = null;

export const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
export const windowOpen = () => !!win.box && win.box.open;

// draw fills the window, wide gives it room for two columns, closed runs when it is gone
export function openWindow(draw, { wide = false, closed = null } = {}) {
  if (!win.box) {
    document.head.append(el('style', { textContent: STYLE }));
    win.box = el('dialog');
    // The game listens on the window. What happens in here stays in here.
    for (const type of ['keydown', 'keyup', 'click', 'mousedown', 'mousemove']) win.box.addEventListener(type, e => e.stopPropagation());
    win.box.addEventListener('close', () => {
      if (win.locked) { win.box.showModal(); return; } // some browsers let a second Escape through
      win.box.replaceChildren(); canvas.focus();
      if (after) after();
      after = null;
    });
    win.box.addEventListener('cancel', (e) => { if (win.locked) e.preventDefault(); });
    document.body.append(win.box);
  }
  if (after) after();
  after = closed;
  win.box.className = wide ? 'win wide' : 'win';
  draw();
  if (!win.box.open) win.box.showModal();
  win.box.scrollTop = 0;
  // On a phone the keyboard would jump up and hide the explanation
  if (matchMedia('(hover: none)').matches) document.activeElement.blur();
}
export const closeWindow = () => { win.locked = false; win.box.close(); };
