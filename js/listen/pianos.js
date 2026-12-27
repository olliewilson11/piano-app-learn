import { validProfile } from './profile.js';

// Keep the selected profile at the original key so existing browsers,
// Coach, playback and the listening lab all use the same calibration.
export function pianoList(settings) {
  const all = [settings.pianoProfile, ...(
    Array.isArray(settings.otherPianos) ? settings.otherPianos : []
  )].filter(validProfile);
  return all.map((p, i) => ({ ...p, name: p.name || 'My piano' + (i ? ' ' + (i + 1) : '') }));
}

export function choosePiano(settings, next, others) {
  const current = settings.pianoProfile;
  const manual = settings.tuning ?? 440;
  const baseline = current?.enabled ? current.previousTuning : manual;
  if (!next) return { pianoProfile: null, otherPianos: [],
    tuning: current?.enabled && manual === current.tuning ? baseline : manual };
  const pianoProfile = { ...next, enabled: true, previousTuning: baseline };
  return { pianoProfile, tuning: next.adjustedTuning ?? next.tuning,
    sensitivity: next.sensitivity ?? settings.sensitivity ?? 1,
    otherPianos: others.map(p => ({ ...p, enabled: false })) };
}

// Keep per-piano overrides when leaving a profile, including Coach edits.
export function savedPianos(settings) {
  const [current, ...others] = pianoList(settings);
  if (!current) return [];
  return [{ ...current, sensitivity: settings.sensitivity ?? 1,
    adjustedTuning: current.enabled ? settings.tuning ?? current.tuning : current.adjustedTuning }, ...others];
}
