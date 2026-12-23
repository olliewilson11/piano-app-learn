// Chord sequences from the initial build plan, stored as [strike time in seconds, MIDI notes].
export const REC1 = [
  [1.70, [60, 64, 67]], [5.32, [67, 71, 74]], [9.39, [71, 74, 78]], [14.27, [53, 59, 62, 65]], [17.62, [55, 59, 64]],
];

export const REC3_HELD = [
  [5.27, [60, 64, 67]], [9.51, [60, 64, 67, 72]], [16.38, [55, 59, 64]], [20.44, [55, 59, 64, 67]],
  [30.19, [53, 59, 62]], [34.13, [53, 59, 62, 65]], [55.05, [48, 60, 64, 67]], [59.80, [48, 64, 67]],
];

// From 72 s: C major and F major alternating quickly, six times each, C first.
export const REC3_FAST_FROM = 72.0;
export const REC3_FAST = Array.from({ length: 12 }, (_, i) => (i % 2 === 0 ? [60, 64, 67] : [53, 57, 60]));
