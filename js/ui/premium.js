import { el } from './dom.js';
import { measures } from '../score/arrange.js';
// The source tree is the GitHub Pages lab. Only a private release build can simulate checkout.
const edition = document.querySelector('meta[name="app-edition"]')?.content;
export const commercial = edition !== 'lab';
const preview = edition === 'preview';
const trialKey = 'preview-premium';
let unlocked = false,
  invite = '';
if (preview) {
  try {
    unlocked = sessionStorage.getItem(trialKey) === 'active';
  } catch {}
}
export function canImport() {
  return !commercial || unlocked || !!invite;
}
async function call(code, data) {
  const response = await fetch(new URL('../../api/coach', import.meta.url), {
    method: 'POST',
    headers: { 'X-Coach-Invite': code, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(50000),
  });
  if (!response.ok) throw Error('Unavailable');
  return response.json();
}
export function premiumAccess(host, refresh) {
  if (!commercial) return;
  const dialog = el('dialog', {
    className: 'study-panel premium',
    attrs: { 'aria-labelledby': 'plan-title' },
  });
  host.append(dialog);
  const action = (textContent, onclick, className = 'bar-button') =>
    el('button', { textContent, onclick, className });
  const copy = (textContent) => el('p', { textContent });
  const close = () => dialog.close();
  const header = (title) => [
    action('Close', close),
    el('div', { className: 'eyebrow', textContent: preview ? 'Premium · Test mode' : 'Premium' }),
    el('h2', { id: 'plan-title', textContent: title, tabIndex: -1 }),
  ];
  function changePlan(active) {
    unlocked = preview && active;
    if (!active) invite = '';
    if (preview) {
      try {
        if (active) sessionStorage.setItem(trialKey, 'active');
        else sessionStorage.removeItem(trialKey);
      } catch {}
    }
    close();
    refresh();
  }
  function checkout() {
    dialog.replaceChildren(
      ...header('Review your upgrade'),
      el('div', { className: 'plan-summary' }, [
        el('strong', { textContent: 'Personal song studio' }),
        copy('Import your scores, choose an arrangement and practise with guided lessons.'),
        el('strong', { textContent: 'Due today · £0.00' }),
      ]),
      copy('Simulated checkout for this tab. No card, charge or renewal. Switch back to Free in My music.'),
      action('Confirm test upgrade', () => changePlan(true), 'primary'),
      action('Cancel', close),
    );
    dialog.querySelector('h2').focus();
  }
  function coachInvite() {
    const status = el('p', { attrs: { role: 'status' } });
    const field = el('input', {
      type: 'password',
      autocomplete: 'off',
      placeholder: 'Private coach invite',
      attrs: { 'aria-label': 'Private coach invite' },
    });
    const check = action('Check invite', async () => {
      const code = field.value.trim();
      if (!code) return;
      check.disabled = true;
      try {
        if (!(await call(code, { check: true })).active) throw Error();
        if (dialog.open && check.isConnected) {
          invite = code;
          field.value = '';
          close();
          refresh();
        }
      } catch {
        status.textContent = 'Could not verify the invite. Check the code and connection.';
      } finally {
        check.disabled = false;
      }
    });
    return el('details', {}, [
      el('summary', { textContent: 'Have an AI coach invite?' }),
      copy('Opt in for each import to share numerical bar summaries with the coach service and OpenAI.'),
      field,
      check,
      status,
    ]);
  }
  return () => {
    const active = canImport();
    dialog.replaceChildren(
      ...header(active ? 'Your Premium plan' : 'Learn your own music'),
      ...(active
        ? [
            copy('Add a piece to import a new score. Your saved music stays playable if you switch back to Free.'),
            action('Switch to Free', () => changePlan(false)),
          ]
        : [
            copy(
              'The library, song lessons, theory and practice are free. Premium adds your personal song studio.',
            ),
            el('div', { className: 'plan-summary' }, [
              el('strong', { textContent: 'Bring a song you love' }),
              copy('Add MIDI or MusicXML you have permission to use. Your file stays on this device.'),
              el('strong', { textContent: 'Learn it at your level' }),
              copy('Try simpler or fuller arrangements and work through short lessons at your own pace.'),
            ]),
            ...(preview ? [action('Continue to checkout', checkout, 'primary')] : []),
            action('Stay on Free', close),
          ]),
      ...(!invite ? [coachInvite()] : []),
    );
    dialog.showModal();
  };
}
export const hasCoach = () => !!invite;
export async function coachPlan(view) {
  if (!invite) throw Error('Invite required');
  const bars = measures(view).map(({ events, width }) => {
    const line = events.map((e) => Math.max(...e.notes.map((n) => n.midi)));
    return [
      events.length,
      Math.max(0, ...events.map((e) => e.notes.length)),
      Math.max(0, ...line.slice(1).map((n, i) => Math.abs(n - line[i]))),
      events.filter((e) => e.notes.some((n) => n.staff === 1)).length,
      width,
    ];
  });
  if (bars.length > 256) throw Error('Too long');
  const plan = await call(invite, { bars });
  if (![2, 3, 4].includes(plan.span) || plan.cues?.length !== bars.length) throw Error('Bad response');
  return plan;
}
