import { el } from './dom.js';
import { measures } from '../score/arrange.js';
const preview = !!document.querySelector('meta[name="private-beta"]');
let unlocked = false,
  invite = '';
export function canImport() {
  return unlocked || !!invite;
}
async function call(code, data) {
  const response = await fetch(new URL('../../api/coach', import.meta.url), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + code, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(50000),
  });
  if (!response.ok) throw Error('Unavailable');
  return response.json();
}
export function premiumAccess(host, refresh) {
  const dialog = el('dialog', {
    className: 'study-panel premium',
    attrs: { 'aria-label': 'Premium song studio' },
  });
  host.append(dialog);
  // GitHub Pages serves static files and cannot validate Premium invites.
  if (location.hostname.endsWith('.github.io')) {
    dialog.append(
      el('button', { textContent: 'Close', className: 'bar-button', onclick: () => dialog.close() }),
      el('h2', { textContent: 'Premium song studio' }),
      el('p', {
        textContent: 'New personal imports and AI coaching are unavailable on this site. You can still play your saved scores and use Teach me on any library song.',
      }),
    );
    return () => dialog.showModal();
  }
  const status = el('p', { attrs: { role: 'status' } });
  const field = el('input', {
    type: 'password',
    autocomplete: 'off',
    placeholder: 'Private coach invite',
    attrs: { 'aria-label': 'Private coach invite' },
  });
  const granted = () => {
    field.value = '';
    dialog.close();
    refresh();
  };
  const unlock = el('button', {
    className: 'bar-button',
    textContent: 'Check invite',
    onclick: async () => {
      const code = field.value.trim();
      if (!code) return;
      unlock.disabled = true;
      try {
        if (!(await call(code, { check: true })).active) throw Error();
        if (dialog.open) {
          invite = code;
          granted();
        }
      } catch {
        status.textContent =
          'Check your invite or coach service.' + (preview ? ' Local beta access does not require a code.' : '');
      } finally {
        unlock.disabled = false;
      }
    },
  });
  dialog.replaceChildren(
    el('button', { textContent: 'Close', className: 'bar-button', onclick: () => dialog.close() }),
    el('div', { className: 'eyebrow', textContent: 'Premium' }),
    el('h2', { textContent: 'Learn your own music' }),
    el('p', {
      textContent:
        'Import a MIDI or MusicXML score you have permission to use. Keep the original, try simpler and fuller arrangements, and learn a few bars at a time.',
    }),
    ...(preview
      ? [
          el('button', {
            className: 'primary',
            textContent: 'Try Premium locally',
            onclick: () => {
              unlocked = true;
              granted();
            },
          }),
          el('p', {
            textContent:
              'Private beta · Free until reload. Local arrangements and lessons use score analysis. No account or upload.',
          }),
        ]
      : []),
    el('h3', { textContent: 'Optional AI coach' }),
    el('p', {
      textContent:
        'Invite only. Enable separately for each import in My music. Only numerical bar summaries go to the coach service and OpenAI.',
    }),
    field,
    unlock,
    status,
  );
  return () => {
    status.textContent = '';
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
