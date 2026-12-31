// ═══════════════════════════════════════════════════════
// SETTINGS WINDOW - everything takes effect at once
// ═══════════════════════════════════════════════════════

import { settings, change, resetSettings } from './settings.js';
import { win, el, openWindow, closeWindow } from './dialog.js';
import { openAccount, pageLink, privacyLink } from './ui-account.js';
import { account } from './storage.js';
import { touch } from './input.js';
import { sfxMenuSelect, startMusic, stopMusic, setMusicIntensity } from './audio.js';

let id = 0;
const labelled = (title, note, control) => {
  const name = `set${id++}`;
  (control.querySelector && control.querySelector('input[type=range]') || control).id = name;
  return el('div', { className: 'opt' }, el('label', { htmlFor: name }, title, ...(note ? [el('small', { textContent: note })] : [])), control);
};

// heard: called after a change, to let the player hear or see it
function slider(key, title, min, max, step, note, heard) {
  const shown = el('output'), range = el('input', { type: 'range', min, max, step, value: settings[key] });
  const show = () => { shown.textContent = range.value === '0' ? 'Off' : `${range.value}%`; };
  range.oninput = () => { change(key, +range.value); show(); };
  if (heard) range.onchange = heard;
  show();
  return labelled(title, note, el('div', { className: 'slide' }, range, shown));
}
function toggle(key, title, note) {
  const box = el('input', { type: 'checkbox', checked: settings[key] });
  box.setAttribute('role', 'switch');
  box.onchange = () => { change(key, box.checked); sfxMenuSelect(); };
  return labelled(title, note, box);
}
function pick(key, title, options, note) {
  const group = el('div', { className: 'pick' });
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', title);
  for (const [value, label] of options) {
    const input = el('input', { type: 'radio', name: `pick-${key}`, checked: settings[key] === value });
    input.onchange = () => { change(key, value); sfxMenuSelect(); };
    group.append(el('label', {}, input, el('span', { textContent: label })));
  }
  return el('div', { className: 'opt' }, el('span', {}, title, ...(note ? [el('small', { textContent: note })] : [])), group);
}
const section = (title, ...rows) => el('section', {}, el('h3', { textContent: title.toUpperCase() }), ...rows);

// quiet: no music is playing where this was opened, so the music slider plays some
export function openSettings({ quiet = false } = {}) {
  let timer = 0;
  const hush = () => { clearTimeout(timer); if (timer) stopMusic(); timer = 0; };
  const listen = () => {
    if (!quiet) return;
    clearTimeout(timer);
    setMusicIntensity(1);
    startMusic();
    timer = setTimeout(hush, 6000);
  };
  const draw = () => {
    const hands = touch.used;
    win.box.replaceChildren(
      el('h2', { textContent: 'Settings' }),
      el('div', { className: 'set' },
        el('div', {},
          section('Sound',
            toggle('sound', 'Sound'),
            slider('music', 'Music', 0, 100, 5, '', listen),
            slider('effects', 'Effects', 0, 100, 5, '', () => sfxMenuSelect())),
          section('Graphics',
            pick('graphics', 'Quality', [['auto', 'Auto'], ['high', 'Sharp'], ['low', 'Fast']], 'Fast is easier on the battery'),
            pick('view', 'Camera', [['chase', 'Behind'], ['cockpit', 'Cockpit']]),
            toggle('fps', 'Show frame rate'))),
        el('div', {},
          section('Controls',
            slider('steering', 'Steering', 50, 200, 10, hands ? 'Higher turns faster' : 'For the mouse'),
            toggle('invert', 'Invert up and down'),
            toggle('autoFire', 'Fire by itself', 'Guns never stop while you fly'),
            ...(hands ? [toggle('leftHanded', 'Left-handed', 'Steer right, fire left')] : [])),
          section('Comfort',
            slider('shake', 'Screen shake', 0, 100, 10),
            toggle('softFlashes', 'Softer flashes')))),
      el('div', { className: 'row' },
        el('button', { type: 'button', textContent: account() ? 'Online save' : 'Save progress online', onclick: () => openAccount() }),
        el('button', { type: 'button', textContent: 'Defaults', onclick: () => { resetSettings(); draw(); sfxMenuSelect(); } })),
      el('p', { className: 'fine' }, pageLink('how-to-play.html', 'How to play'), ' \u00a0 ', privacyLink('Privacy: what the game stores')),
      el('div', { className: 'foot' }, el('button', { type: 'button', className: 'go', textContent: 'Done', onclick: closeWindow })));
  };
  openWindow(draw, { wide: true, closed: hush });
}
