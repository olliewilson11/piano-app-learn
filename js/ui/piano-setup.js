import { openMic } from '../listen/mic.js';
import { exercises, PianoSetup, profileInput, validProfile } from '../listen/profile.js';
import { stopPlayback } from '../audio/playback.js';
import { coachSettings, saveSettings } from './coach.js';
import { el } from './dom.js';
import { icon } from './icons.js';
import { noteName, noteNames } from './note-names.js';

const prompts = [
  ['Middle C', 'Find the pair of black keys near the centre. Play the white key just to their left.'],
  ['G above middle C', 'Count five white keys to the right starting on middle C as one.'],
  ['A above middle C', 'Play the next white key to the right of G.'],
  ['C major', 'Start at middle C. Play the three marked white keys together.'],
  ['F major', 'Move your thumb to F. Skip a white key between each finger.'],
  ['G major', 'Move one white key to the right. Press all three together.'],
];
const text = (tag, textContent, className = '') => el(tag, { textContent, className });
const action = (label, onclick, style = 'setup-main') =>
  el('button', { type: 'button', textContent: label, onclick, className: style });
const cross = (label, onclick) => el('button', {
  type: 'button', className: 'setup-close', attrs: { 'aria-label': label }, onclick,
}, [icon('close')]);

// A position diagram only. Taps and app playback cannot supply setup input.
function diagram(keys) {
  const board = el('div', { className: 'setup-diagram', attrs: { 'aria-hidden': 'true' } });
  for (const n of [60, 62, 64, 65, 67, 69, 71, 72, 74, 76]) {
    const key = text('span', noteName(n), keys.includes(n) ? 'marked' : '');
    if (![4, 11].includes(n % 12)) key.classList.add('sharp');
    board.append(key);
  }
  return board;
}

function feedback({ issue, key }) {
  if (issue === 'other') return 'Heard ' + noteName(key) + '. Release the keys, then try the highlighted keys again.';
  if (issue === 'missing') return 'Couldn’t confirm ' + noteName(key) + '. Try again and hold for a second.';
  return {
    room: 'The room sounds busy. Wait for quiet or move closer to the piano.',
    soft: 'Too faint. Move closer and hold the keys a little longer.',
    loud: 'The mic is overloading. Move the device back and play again.',
    range: 'Check the key. We can match pianos tuned between 430 and 446 Hz.',
    unstable: 'The pitch shifted. Lift the pedal and try again.',
  }[issue];
}

function facts(p) {
  const { gainDb } = profileInput({ pianoProfile: { ...p, enabled: true } });
  const list = el('dl', { className: 'setup-facts' });
  for (const [label, value] of [
    ['Measured A4', p.tuning + ' Hz'], ['Room level', p.roomDb + ' dBFS'],
    ['Chords checked', p.chords + ' of 3'], ['Input adjustment', (gainDb > 0 ? '+' : '') + gainDb + ' dB'],
  ]) list.append(el('div', {}, [text('dt', label), text('dd', value)]));
  return list;
}

let offered = false;
const seenKey = 'piano-setup-offered-v1';

export function pianoSetup(host, beforeOpen) {
  const panel = el('dialog', { className: 'piano-setup', attrs: { 'aria-labelledby': 'setup-heading' } });
  const content = el('div', { className: 'setup-content' });
  const heading = text('h2', '');
  heading.id = 'setup-heading';
  heading.tabIndex = -1;
  const kicker = text('span', '', 'setup-kicker');
  const top = el('div', { className: 'setup-top' }, [kicker, cross('Close settings', close)]);
  panel.append(top, heading, content);
  let mic, setup, timer, request = 0, disposed = false;
  const open = el('button', {
    type: 'button', title: 'Settings', className: 'check setup-open',
    attrs: { 'aria-label': 'Settings', 'aria-haspopup': 'dialog' }, onclick: () => show(settings),
  }, [icon('settings')]);
  const invite = el('aside', { className: 'setup-invite', hidden: true }, [
    el('span', { className: 'setup-symbol' }, [icon('mic')]),
    el('div', {}, [text('strong', 'Playing on a piano?'), text('span', 'Help the mic recognise your keys in this room.')]),
    action('Set up my piano', () => show(intro)),
    cross('Set up later', dismiss),
  ]);
  function dismiss() { invite.hidden = true; }
  function offer(home) {
    if (!home) return dismiss();
    if (offered) return;
    offered = true;
    try {
      if (localStorage.getItem(seenKey)) return;
      localStorage.setItem(seenKey, '1');
    } catch { /* One invitation per tab if storage is unavailable. */ }
    invite.hidden = validProfile(coachSettings().pianoProfile);
  }
  function show(view) {
    beforeOpen();
    stopPlayback();
    dismiss();
    host.append(panel);
    panel.showModal();
    view();
  }
  function stop() {
    request++;
    delete panel.dataset.listening;
    clearTimeout(timer);
    setup?.dispose();
    setup = null;
    mic?.close();
    mic = null;
  }
  function close() {
    stop();
    panel.close();
    if (!disposed) open.focus({ preventScroll: true });
  }
  function interrupt() {
    if (setup || mic || panel.dataset.listening) close();
  }
  const visibility = () => { if (document.hidden) interrupt(); };
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', interrupt);
  panel.oncancel = event => { event.preventDefault(); close(); };
  panel.onclose = () => { if (!panel.open) stop(); };
  function page(label, title, ...nodes) {
    delete panel.dataset.listening;
    kicker.textContent = label;
    heading.textContent = title;
    content.replaceChildren(...nodes);
    panel.scrollTop = 0;
    heading.focus({ preventScroll: true });
  }
  function settings(notice = '') {
    const saved = coachSettings();
    const p = validProfile(saved.pianoProfile) ? saved.pianoProfile : null;
    const body = [];
    if (notice) body.push(text('p', notice, 'setup-success'));
    if (p) {
      const use = el('input', { type: 'checkbox', checked: p.enabled });
      use.onchange = () => {
        const manual = saved.tuning || 440;
        const next = { ...p, enabled: use.checked };
        if (use.checked) next.previousTuning = manual;
        const tuning = use.checked ? p.tuning : manual === p.tuning ? p.previousTuning : manual;
        persist({ pianoProfile: next, tuning });
      };
      body.push(el('label', {}, ['Use piano profile', use]), facts(p),
        text('p', 'Recalibrate after changing piano, room or microphone position. Adjust tuning and touch below.'));
    } else body.push(text('p', 'Calibrate the microphone for your piano, your playing volume and the room.'));
    body.push(action(p ? 'Recalibrate' : 'Set up my piano', intro));
    function selector(label, name, options, initial) {
      const select = el('select', { attrs: { 'aria-label': label } }, options.map(([value, name]) =>
        el('option', { value, textContent: name, selected: value === initial })));
      select.onchange = () => persist({ [name]: Number(select.value) });
      return el('label', {}, [label, select]);
    }
    body.push(selector('Piano tuning', 'tuning',
      Array.from({ length: 17 }, (_, i) => [430 + i, (430 + i) + ' Hz']), saved.tuning || 440),
    selector('Strike sensitivity', 'sensitivity', [[.75, 'Noisy room'], [1, 'Normal'], [1.35, 'Quiet keys']], saved.sensitivity || 1));
    if (p) body.push(action('Forget piano profile', () => {
      page('Settings', 'Forget this piano?', text('p', 'Remove the measurements from this browser. Your practice history stays here.'),
        action('Forget profile', () => {
          const patch = { pianoProfile: null };
          if (p.enabled && saved.tuning === p.tuning) patch.tuning = p.previousTuning;
          persist(patch, 'Piano profile removed.');
        }), action('Cancel', () => settings(), 'setup-link'));
    }, 'setup-link'));
    body.push(action('Done', close, 'setup-secondary'));
    page('Settings', 'Piano & room', ...body);
  }
  function persist(patch, message = '') {
    const stored = saveSettings(patch);
    settings(stored ? message : 'Storage is unavailable. Changes apply only until this tab reloads.');
  }
  function intro() {
    page('Piano setup', 'Let’s hear your piano',
      text('p', 'Put your device where you’ll practise. Leave the pedal up and use your normal touch.'),
      el('ol', { className: 'setup-steps' }, [
        text('li', 'Stay quiet for a moment so we can measure the room.'),
        text('li', 'Play three individual keys. We’ll show you where they are.'),
        text('li', 'Try three chords to check louder playing. You can skip these.'),
      ]),
      text('p', 'Audio stays on this device. Only the measurements are saved in this browser.', 'setup-privacy'),
      action('Start microphone', start), action('Set up later', close, 'setup-link'));
  }
  function failed(message) {
    stop();
    page('Piano setup', 'Let’s try again', text('p', message),
      action('Retry microphone', start), action('Set up later', close, 'setup-link'));
  }
  function review() {
    const { pianoProfile: prev, tuning = 440 } = coachSettings();
    const baseline = validProfile(prev) && prev.enabled && tuning === prev.tuning ? prev.previousTuning : tuning;
    const profile = setup.summary(baseline);
    if (!validProfile(profile)) return failed('We couldn’t get consistent measurements. Try again in a quieter spot.');
    stop();
    page('Piano setup', 'Your piano profile', facts(profile),
      text('p', 'Save to set A4 to ' + profile.tuning + ' Hz and adapt the mic to your playing level. We’ll still check for new room noise when you practise.'),
      action('Save profile', () => persist({ pianoProfile: profile, tuning: profile.tuning }, 'Profile saved. Ready for practice.')),
      action('Start over', start, 'setup-secondary'), action('Discard', close, 'setup-link'));
  }
  async function start() {
    stop();
    const token = request;
    page('Piano setup', 'Allow microphone access', text('p', 'Choose Allow in your browser to start the room check.'),
      action('Cancel', close, 'setup-link'));
    panel.dataset.listening = 'true';
    let stream;
    try {
      stream = await openMic();
    } catch (error) {
      if (token !== request) return;
      return failed(error.message === 'mic-denied'
        ? 'Microphone access is off. Allow it for this website in your browser settings, then retry.'
        : 'Check that a microphone is connected and available, then retry.');
    }
    if (token !== request || document.hidden || !panel.open) return stream.close();
    mic = stream;
    setup = new PianoSetup(mic.sampleRate);
    const progress = el('progress', { max: exercises.length + 1, value: 0, attrs: { 'aria-label': 'Setup progress' } });
    const target = text('strong', '', 'setup-target');
    const guide = text('p', 'Don’t play yet. We’re checking the background sound.');
    const where = el('div', { className: 'setup-position' }, [icon('mic')]);
    const fill = el('span');
    const meter = el('div', { className: 'setup-level', attrs: { 'aria-hidden': 'true' } }, [fill]);
    const status = el('p', { className: 'setup-response', attrs: { role: 'status' }, textContent: 'Listening to the room…' });
    const skip = action('Finish without chords', review, 'setup-link');
    skip.hidden = true;
    page('Piano setup · 1 of 7', 'A moment of quiet', progress, target, guide, where, meter, status, skip,
      action('Cancel', close, 'setup-link'));
    panel.dataset.listening = 'true';
    let retry = '', quietSince = 0;
    function showTarget() {
      const i = setup.readings.length;
      delete status.dataset.ok;
      progress.value = i + 1;
      kicker.textContent = 'Piano setup · ' + (i + 2) + ' of 7';
      heading.textContent = prompts[i][0];
      target.textContent = noteNames(exercises[i]);
      guide.textContent = prompts[i][1];
      where.replaceChildren(diagram(exercises[i]));
      status.textContent = retry || 'Play ' + target.textContent + ' and hold for one second.';
      skip.hidden = i < 3;
      skip.textContent = i === 3 ? 'Finish without chords' : 'Skip remaining chords';
      quietSince = 0;
    }
    stream.onEnded(() => {
      if (token === request) failed('The microphone stopped. Check your input and try again.');
    });
    timer = setTimeout(() => {
      if (token === request) failed('Setup timed out. Check your mic and try again when you’re ready.');
    }, 180000);
    stream.onBlock(block => {
      if (token !== request) return;
      const change = setup.push(block);
      fill.style.transform = 'scaleX(' + Math.max(.01, Math.min(1, (setup.level + 72) / 68)) + ')';
      if (setup.phase === 'done') return review();
      if (change?.ready) return showTarget();
      if (change?.accepted) {
        retry = '';
        status.textContent = 'Got ' + target.textContent + '. Release the keys to continue.';
        status.dataset.ok = 'true';
      } else if (change?.issue) {
        retry = feedback(change);
        status.textContent = retry;
        if (change.issue === 'room') retry = '';
      } else if (setup.phase === 'ready') {
        quietSince += block.length / stream.sampleRate;
        if (quietSince > 8 && !retry) {
          status.textContent = 'Still listening. Try moving the microphone closer and play again.';
          retry = status.textContent;
        }
      }
    }, () => false);
  }
  return {
    open, invite, offer,
    dispose() {
      disposed = true;
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', interrupt);
      close();
      panel.remove();
    },
  };
}
