import { choice, describeStep, scoreCard } from './precision-setup.js';
import { scoreSummary } from '../listen/precision.js';
import { openMic } from '../listen/mic.js';
import { savedPianos, choosePiano } from '../listen/pianos.js';
import { bassKeys } from '../listen/harmonics.js';
import { PianoSetup, profileInput, validProfile } from '../listen/profile.js';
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
  type: 'button', title: label, className: 'setup-close', attrs: { 'aria-label': label }, onclick,
}, [icon('close')]);

// A position diagram only. Taps and app playback cannot supply setup input.
function diagram(keys) {
  const board = el('div', { className: 'setup-diagram', attrs: { 'aria-hidden': 'true' } });
  const c = Math.floor(keys[0] / 12) * 12;
  for (const interval of [0, 2, 4, 5, 7, 9, 11, 12, 14, 16]) {
    const n = c + interval;
    const key = text('span', noteName(n), keys.includes(n) ? 'marked' : '');
    if (![4, 11].includes(n % 12)) key.classList.add('sharp');
    board.append(key);
  }
  return board;
}

function feedback({ issue, key }) {
  if (issue === 'other') return 'Heard ' + noteName(key) + '. Try the highlighted keys again.';
  if (issue === 'missing') return 'Couldn’t confirm ' + noteName(key) + '. Try again and hold for a second.';
  return {
    extra: 'Heard an extra sound. Lift the pedal and play only the highlighted keys.',
    left: 'Try a little more contrast. Make your right hand softer than before.',
    right: 'Try a little more contrast. Make your left hand softer than before.',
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
  const learned = Object.keys(p.signatures ?? {}).map(Number).sort((a, b) => a - b);
  list.append(el('div', { className: 'setup-bass' }, [
    text('dt', 'Bass keys learned · ' + learned.length + ' of ' + bassKeys.length),
    text('dd', learned.length ? noteNames(learned) : 'Standard listening'),
  ]));
  if (p.precision) list.append(el('div', { className: 'setup-bass' }, [
    text('dt', 'Right-hand keys learned'), text('dd', noteNames(Object.keys(p.precision.treble).map(Number))),
  ]));
  if (!p.precision) return list;
  const count = learned.length + Object.keys(p.precision.treble).length;
  return el('details', { className: 'setup-measured' }, [
    text('summary', count + ' keys · 9 two-hand chords · ' + p.tuning + ' Hz'), list,
  ]);
}

let offered = false;
const seenKey = 'piano-setup-offered-v1';
const week = 7 * 86400000;

export function pianoSetup(host, beforeOpen) {
  const panel = el('dialog', { className: 'piano-setup', attrs: { 'aria-labelledby': 'setup-heading' } });
  const content = el('div', { className: 'setup-content' });
  const heading = text('h2', '');
  heading.id = 'setup-heading';
  heading.tabIndex = -1;
  const kicker = text('span', '', 'setup-kicker');
  const top = el('div', { className: 'setup-top' }, [kicker, cross('Close settings', close)]);
  panel.append(top, heading, content);
  let adding, extension, draftName, mode = 'quick', home = false;
  let mic, setup, timer, request = 0, disposed = false;
  const open = el('button', {
    type: 'button', title: 'Settings', className: 'check setup-open',
    attrs: { 'aria-label': 'Settings', 'aria-haspopup': 'dialog' }, onclick: () => show(settings),
  }, [icon('settings')]);
  const invite = el('aside', { className: 'setup-invite', hidden: true }, [
    el('span', { className: 'setup-symbol' }, [icon('mic')]),
    el('div', {}, [text('strong', 'Playing on a piano?'), text('span', 'We recommend Precision setup to help the mic hear both hands. Quick setup works too.')]),
    action('Set up my piano', () => show(intro)),
    cross('Set up later', dismiss),
  ]);
  const reminder = el('aside', { className: 'setup-reminder', hidden: true });
  function dismiss() { invite.hidden = reminder.hidden = true; }
  function remind() {
    const saved = coachSettings();
    const p = validProfile(saved.pianoProfile) ? saved.pianoProfile : null;
    // A dismissed first visit gets the same quiet weekly follow-up as
    // Quick. Turning off a profile intentionally silences its reminder.
    const due = p ? p.remindAfter : saved.setupReminder;
    reminder.hidden = !home || panel.open || !invite.hidden ||
      (p ? !p.enabled || !!p.precision : !Number.isFinite(due)) || due > Date.now();
    if (reminder.hidden) return;
    reminder.replaceChildren(
      el('div', {}, [text('strong', p ? p.name || 'My piano' : 'Playing on a piano?'), text('span', 'Help the mic hear both hands.')]),
      action('Precision setup', () => show(() => intro(!p, true)), 'setup-link'),
      cross('Remind me in a week', () => {
        const next = Date.now() + week;
        saveSettings(p ? { pianoProfile: { ...p, remindAfter: next } } : { setupReminder: next });
        reminder.hidden = true;
      }),
    );
  }
  function offer(isHome) {
    home = isHome;
    if (!home) return dismiss();
    remind();
    if (offered) return;
    offered = true;
    try {
      if (localStorage.getItem(seenKey)) return;
      localStorage.setItem(seenKey, '1');
    } catch { /* One invitation per tab if storage is unavailable. */ }
    invite.hidden = validProfile(coachSettings().pianoProfile);
    if (!invite.hidden) saveSettings({ setupReminder: Date.now() + week });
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
    if (!disposed) {
      remind();
      open.focus({ preventScroll: true });
    }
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
    const all = savedPianos(saved);
    const [p, ...others] = all;
    const body = [];
    if (notice) body.push(text('p', notice, 'setup-success'));
    if (p) {
      const choose = el('select', { attrs: { 'aria-label': 'Piano profile' } },
        all.map((p, i) => el('option', { textContent: p.name, value: i })));
      choose.onchange = () => {
        const i = Number(choose.value);
        persist(choosePiano(saved, all[i], all.filter((_, n) => i !== n)), 'Now using ' + all[i].name + '.');
      };
      body.push(el('div', { className: 'setup-picker' }, [
        choose, action('Rename', () => {
          const field = nameField(p.name);
          page('Settings', 'Rename piano', field, action('Save name', () => {
            const name = readName(field, others);
            if (name) persist({ pianoProfile: { ...p, name } });
          }), action('Cancel', () => settings(), 'setup-link'));
        }, 'setup-link'),
      ]));
      const use = el('input', { type: 'checkbox', checked: p.enabled });
      use.onchange = () => {
        const manual = saved.tuning || 440;
        const next = { ...p, enabled: use.checked };
        if (use.checked) next.previousTuning = manual;
        const tuning = use.checked ? p.adjustedTuning ?? p.tuning : manual === p.tuning ? p.previousTuning : manual;
        persist({ pianoProfile: next, tuning });
      };
      body.push(el('label', {}, ['Use piano profile', use]));
      if (p.precision) body.push(scoreCard(p), action('Recheck recognition', () => {
        adding = false;
        draftName = p.name;
        recheck(p, true);
      }));
      else body.push(action('Precision setup', () => intro(false, true)));
      body.push(facts(p));
      if (!p.precision) body.push(action(p.signatures ? 'Refine bass notes' : 'Learn bass notes', () => {
        adding = false;
        draftName = p.name;
        bassIntro(p, true);
      }, 'setup-link'));
      body.push(el('div', { className: 'setup-pair' }, [
          action('Recalibrate', () => intro(false), 'setup-secondary'),
          action('Add piano', () => intro(true), 'setup-secondary'),
        ]));
    } else body.push(text('p', 'Calibrate the microphone for your piano, your playing volume and the room.'));
    if (!p) body.push(action('Set up my piano', () => intro(true)));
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
      page('Settings', 'Forget ' + p.name + '?', text('p', 'Remove this profile from this browser. Your practice history stays here.' +
        (others.length ? ' Switch to ' + others[0].name + '.' : '')),
        action('Forget profile', () => {
          persist(choosePiano(saved, others[0], others.slice(1)), 'Piano profile removed.');
        }), action('Cancel', () => settings(), 'setup-link'));
    }, 'setup-link'));
    body.push(action('Done', close, 'setup-secondary'));
    page('Settings', 'Piano & room', ...body);
  }
  function persist(patch, message = '') {
    const stored = saveSettings(patch);
    settings(stored ? message : 'Storage is unavailable. Changes apply only until this tab reloads.');
  }
  function nameField(value) {
    return el('input', { type: 'text', maxLength: 40, value, placeholder: 'e.g. Living room',
      attrs: { 'aria-label': 'Profile name', autocomplete: 'off' } });
  }
  function readName(field, others) {
    const name = field.value.trim();
    const taken = others.some(p => p.name.toLowerCase() === name.toLowerCase());
    field.setCustomValidity(!name ? 'Name this piano.' : taken ? 'Choose a different name.' : '');
    if (!field.reportValidity()) return null;
    return name;
  }
  function recheck(profile, fromSettings = false) {
    mode = 'recheck';
    extension = profile;
    const { weak } = scoreSummary(profile.precision.results);
    page('Precision setup', 'Recheck recognition',
      text('p', weak.length ? 'We’ll listen again to ' + noteNames(weak) + ' one key at a time, then repeat the six checks.'
        : 'Play the six test combinations again. We’ll keep your individual key measurements.'),
      text('p', 'Use the same piano and phone position. Only saving replaces the previous result.'),
      action('Start microphone', start),
      action('Back', () => fromSettings ? settings() : showReview(profile), 'setup-link'));
  }
  function bassIntro(profile, fromSettings = false) {
    mode = 'quick';
    extension = profile;
    page('Extended calibration', 'Learn bass notes',
      text('p', 'Play one key at a time so the combined listener can learn which higher tones belong to each bass key.'),
      text('p', 'Start one octave below middle C. We’ll guide you through 11 white keys. Skip any your piano doesn’t have.'),
      text('p', 'Only relative levels are saved. Skipped keys keep their previous measurements.', 'setup-privacy'),
      action('Start microphone', start), action('Back', () => fromSettings ? settings() : showReview(profile), 'setup-link'));
  }
  function intro(create = true, direct = false) {
    const profiles = savedPianos(coachSettings());
    adding = create;
    extension = null;
    draftName = adding ? 'My piano' : profiles[0].name;
    if (adding) for (let i = 2; profiles.some(p => p.name.toLowerCase() === draftName.toLowerCase()); i++)
      draftName = 'My piano ' + i;

    if (direct) return instructions('precision');
    page('Piano setup', 'Choose your setup',
      choice('Precision setup', '5–8 min', 'Learn each hand, then both together. Finish with a recognition check.', () => instructions('precision'), true),
      choice('Quick setup', '1–2 min', 'Check the room and three keys. Add chords if you like. You can do Precision later.', () => instructions('quick')),
      text('p', 'No recording is saved. You choose when to start the microphone.', 'setup-privacy'),
      action('Set up later', close, 'setup-link'));
  }
  function instructions(selected) {
    mode = selected;
    extension = null;
    const privacy = text('p', adding ? 'Only measurements and the profile name are saved on this device.'
      : 'Your current profile stays in place until you save new measurements for ' + draftName + '.', 'setup-privacy');
    if (mode === 'precision') return page('Precision setup · 5–8 min', 'Let’s hear both hands',
      text('p', 'Place your phone where you practise. Leave the pedal up. Hold each prompt for one second, then release.'),
      el('ol', { className: 'setup-steps' }, [
        text('li', 'Stay quiet, then play three keys to check tuning.'),
        text('li', 'Play individual bass keys, then higher keys.'),
        text('li', 'Play three chords with your right hand.'),
        text('li', 'Add your left hand and vary the volume.'),
        text('li', 'Try six new combinations for your score.'),
      ]), privacy, action('Start microphone', start),
      action('Choose Quick setup', () => instructions('quick'), 'setup-link'));
    page('Quick setup · 1–2 min', 'Let’s hear your piano',
      text('p', 'Put your device where you’ll practise. Leave the pedal up and use your normal touch.'),
      el('ol', { className: 'setup-steps' }, [
        text('li', 'Stay quiet for a moment so we can measure the room.'),
        text('li', 'Play three individual keys. We’ll show you where they are.'),
        text('li', 'Try three optional chords, then learn individual bass notes if you like.'),
      ]),
      privacy,
      action('Start microphone', start), action('Set up later', close, 'setup-link'));
  }
  function failed(message) {
    stop();
    page('Piano setup', 'Let’s try again', text('p', message),
      action('Retry microphone', start),
      extension ? action('Back to profile', () => showReview(extension), 'setup-link') : action('Set up later', close, 'setup-link'));
  }
  function review() {
    const profile = setup.summary();
    if (extension && !profile) {
      stop();
      return showReview(extension);
    }
    if (!validProfile(profile)) return failed('We couldn’t get consistent measurements. Try again in a quieter spot.');
    stop();
    showReview(profile);
  }
  function showReview(profile) {
    const field = nameField(draftName);
    page('Piano setup', 'Your piano profile',
      el('label', { className: 'setup-name' }, ['Profile name', field]), facts(profile),
      profile.precision ? scoreCard(profile) :
        text('p', 'Quick setup is ready for practice. Come back for Precision setup to help the mic recognise both hands together.'),
      action('Save profile', () => {
        const saved = coachSettings();
        const keep = savedPianos(saved).slice(adding ? 0 : 1);
        const name = readName(field, keep);
        if (name) persist({ ...choosePiano(saved, { ...profile, name }, keep), setupReminder: null }, profile.precision
          ? 'Precision setup saved. Ready for practice.'
          : 'Quick setup saved. Try Precision setup later for two-handed playing.');
      }),
      profile.precision ? action('Recheck recognition', () => {
        draftName = field.value;
        recheck(profile);
      }, 'setup-secondary') : action(profile.signatures ? 'Refine bass notes' : 'Learn bass notes', () => {
        draftName = field.value;
        bassIntro(profile);
      }, 'setup-secondary'),
      action(mode === 'recheck' ? 'Restart check' : extension ? 'Restart bass check' : 'Start over', start, 'setup-link'), action('Discard', close, 'setup-link'));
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
    setup = new PianoSetup(mic.sampleRate, extension, mode);
    const exercises = setup.exercises;
    const total = exercises.length + 1;
    const progress = el('progress', { max: exercises.length + 1, value: 0, attrs: { 'aria-label': 'Setup progress' } });
    const target = text('strong', '', 'setup-target');
    const guide = text('p', 'Don’t play yet. We’re checking the background sound.');
    const where = el('div', { className: 'setup-position' }, [icon('mic')]);
    const fill = el('span');
    const meter = el('div', { className: 'setup-level', attrs: { 'aria-hidden': 'true' } }, [fill]);
    const status = el('p', { className: 'setup-response', attrs: { role: 'status' }, textContent: 'Listening to the room…' });
    const skip = action('Finish without chords', review, 'setup-link');
    skip.hidden = true;
    const pass = action('Skip this key', () => {
      setup.skipKey();
      retry = '';
      if (setup.phase === 'done') review();
      else showTarget();
    }, 'setup-link');
    pass.hidden = true;
    page(setup.plan ? 'Precision · Room check' : 'Piano setup · 1 of ' + total, 'A moment of quiet', progress, target, guide, where, meter, status, pass, skip,
      action('Cancel', close, 'setup-link'));
    panel.dataset.listening = 'true';
    let retry = '', quietSince = 0;
    function showTarget() {
      const i = setup.readings.length;
      delete status.dataset.ok;
      progress.value = i + 1;
      kicker.textContent = 'Piano setup · ' + (i + 2) + ' of ' + total;
      const key = exercises[i][0];
      target.textContent = noteNames(exercises[i]);
      if (setup.plan) {
        const step = setup.plan[i];
        panel.scrollTop = 0;
        const description = describeStep(step, i, setup.plan.length, diagram);
        heading.textContent = description.title;
        kicker.textContent = description.label;
        guide.textContent = description.guide;
        progress.max = setup.plan.length;
        where.replaceChildren(description.visual);
        status.textContent = retry || 'Play the highlighted ' + (step.keys.length === 1 ? 'key' : 'keys') + ' and hold for one second.';
        pass.hidden = !step.optional;
        pass.disabled = false;
        skip.hidden = i < 3 || !!extension || step.stage === 'check';
        skip.textContent = 'Finish with Quick setup';
        quietSince = 0;
        return;
      }
      heading.textContent = extension ? (key >= 48 ? 'Below middle C' : 'Lower bass keys') : prompts[i][0];
      guide.textContent = extension
        ? 'Find ' + (key >= 48 ? 'C3, one octave' : 'C2, two octaves') +
          ' left of middle C. Play the highlighted key on its own.'
        : prompts[i][1];
      where.replaceChildren(diagram(exercises[i]));
      status.textContent = retry || 'Play ' + target.textContent + ' and hold for one second.';
      pass.hidden = !extension;
      pass.disabled = false;
      skip.hidden = extension ? !setup.readings.some(Boolean) : i < 3;
      skip.textContent = extension ? 'Finish bass check' : i === 3 ? 'Finish without chords' : 'Skip remaining chords';
      quietSince = 0;
    }
    stream.onEnded(() => {
      if (token === request) failed('The microphone stopped. Check your input and try again.');
    });
    timer = setTimeout(() => {
      if (token === request) failed('Setup timed out. Check your mic and try again when you’re ready.');
    }, setup.plan ? 1200000 : extension ? 300000 : 180000);
    stream.onBlock(block => {
      if (token !== request) return;
      const change = setup.push(block);
      pass.disabled = setup.phase !== 'ready';
      fill.style.transform = 'scaleX(' + Math.max(.01, Math.min(1, (setup.level + 72) / 68)) + ')';
      if (setup.phase === 'done') return review();
      if (change?.ready) return showTarget();
      if (change?.accepted) {
        retry = '';
        status.textContent = setup.readings.at(-1)?.check ? 'Attempt recorded. Release the keys to continue.'
          : 'Got ' + target.textContent + '. Release the keys to continue.';
        status.dataset.ok = 'true';
      } else if (change?.issue) {
        retry = feedback(change);
        // Do not invite another strike while waiting for the last one
        // to fade. showTarget gives the retry instruction once ready.
        status.textContent = setup.phase === 'release' ? 'Release the keys to retry.' : retry;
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
    open, invite, reminder, offer,
    dispose() {
      disposed = true;
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', interrupt);
      close();
      panel.remove();
    },
  };
}
