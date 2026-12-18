// Names for notes, as a pianist says them: middle C is C4.

const LETTERS = ['C', 'C\u266f', 'D', 'D\u266f', 'E', 'F', 'F\u266f', 'G', 'G\u266f', 'A', 'A\u266f', 'B'];

/** MIDI number to a name such as 'C4' or 'F♯3'. */
export const noteName = (midi) => `${LETTERS[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;

/** Several MIDI numbers as one line, low to high. */
export const noteNames = (midis) => [...midis].sort((a, b) => a - b).map(noteName).join(' ');
