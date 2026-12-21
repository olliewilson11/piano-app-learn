// Standard MIDI file 0/1, PPQN. Quantise to sixteenths and keep one voice per hand.
export function readMidi(buffer) {
  const view = new DataView(buffer);
  let pos = 0,
    end = view.byteLength;
  function check(ok) {
    if (!ok) throw Error('Unsupported MIDI file');
  }
  function byte() {
    check(pos < end);
    return view.getUint8(pos++);
  }
  function word() {
    return byte() * 256 + byte();
  }
  function long() {
    return word() * 65536 + word();
  }
  function variable() {
    let v = 0;
    for (let i = 0; i < 4; i++) {
      const n = byte();
      v = v * 128 + (n & 127);
      if (n < 128) return v;
    }
    throw Error('Invalid MIDI length');
  }
  check(long() === 0x4d546864 && long() === 6 && word() < 2);
  const tracks = word(),
    ppqn = word();
  check(tracks > 0 && tracks <= 128 && ppqn > 0 && ppqn < 32768);
  const notes = [];
  let beats = 4,
    unit = 4;
  for (let i = 0; i < tracks; i++) {
    end = view.byteLength;
    check(long() === 0x4d54726b);
    const length = long();
    check(pos + length <= end);
    end = pos + length;
    let tick = 0,
      status = 0;
    const down = new Map();
    while (pos < end) {
      tick += variable();
      const time = Math.round((tick * 4) / ppqn);
      let code = byte();
      if (code < 128) {
        check(status);
        pos--;
        code = status;
      }
      status = code < 240 ? code : 0;
      if (code === 255 || code === 240 || code === 247) {
        const type = code === 255 ? byte() : -1;
        const len = variable();
        check(pos + len <= end);
        if (type === 88) {
          check(len >= 2);
          const b = view.getUint8(pos),
            u = 2 ** view.getUint8(pos + 1);
          check(b >= 1 && b <= 12 && [2, 4, 8].includes(u) && (!tick || (beats === b && unit === u)));
          beats = b;
          unit = u;
        }
        pos += len;
        continue;
      }
      check(code < 240);
      const event = code >> 4,
        channel = code & 15,
        n = byte(),
        vel = [12, 13].includes(event) ? 0 : byte();
      check(n < 128 && vel < 128);
      if (channel === 9 || ![8, 9].includes(event) || n < 21 || n > 108) continue;
      const key = channel * 128 + n,
        held = down.get(key);
      if (held) {
        held.length = Math.max(1, time - held.time);
        down.delete(key);
      }
      if (event === 9 && vel) {
        check(notes.length < 5000);
        const note = { time, n, length: 1, staff: n >= 60 ? 1 : 2 };
        notes.push(note);
        down.set(key, note);
      }
    }
  }
  check(notes.length);
  return pianoXml(notes, beats, unit);
}
function symbol(n, d, staff, chord) {
  const letter = 'CCDDEFFGGAAB'[n % 12],
    alter = [1, 3, 6, 8, 10].includes(n % 12) ? '<alter>1</alter>' : '';
  const pitch = n
    ? '<pitch><step>' + letter + '</step>' + alter + '<octave>' + (Math.floor(n / 12) - 1) + '</octave></pitch>'
    : '<rest/>';
  const type = {
    1: '16th',
    2: 'eighth',
    3: 'eighth',
    4: 'quarter',
    6: 'quarter',
    8: 'half',
    12: 'half',
    16: 'whole',
  }[d];
  return (
    '<note>' +
    (chord ? '<chord/>' : '') +
    pitch +
    '<duration>' +
    d +
    '</duration><voice>' +
    staff +
    '</voice><type>' +
    type +
    '</type>' +
    ([3, 6, 12].includes(d) ? '<dot/>' : '') +
    '<staff>' +
    staff +
    '</staff></note>'
  );
}
export function pianoXml(notes, beats = 4, unit = 4, measures = null) {
  const width = (beats * 16) / unit;
  const groups = new Map();
  let last = 0;
  for (const { n, time, length, staff } of notes) {
    const id = time * 2 + staff;
    const group = groups.get(id) || { pitches: new Set(), length: 0 };
    group.pitches.add(n);
    group.length = Math.max(group.length, length);
    groups.set(id, group);
    last = Math.max(last, time);
  }
  if (!measures && (last >= 256 * width || last > 5000)) throw Error('Score too long');
  let xml =
    '<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">';
  const bars = measures || Array.from({ length: Math.floor(last / width) + 1 }, () => ({ beats, unit, width }));
  let start = 0;
  for (const [i, bar] of bars.entries()) {
    const { beats, unit, width } = bar;
    const change = !i || beats !== bars[i - 1].beats || unit !== bars[i - 1].unit;
    xml += '<measure number="' + (i + 1) + '"' + (width < (beats * 16) / unit ? ' implicit="yes"' : '') + '>';
    if (change)
      xml +=
        '<attributes>' +
        (i ? '' : '<divisions>4</divisions>') +
        '<time><beats>' +
        beats +
        '</beats><beat-type>' +
        unit +
        '</beat-type></time>' +
        (i
          ? ''
          : '<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>') +
        '</attributes>';
    for (const staff of [1, 2]) {
      if (staff === 2) xml += '<backup><duration>' + width + '</duration></backup>';
      for (let time = start; time < start + width;) {
        const group = groups.get(time * 2 + staff);
        let limit = time + 1;
        while (limit < start + width && !groups.has(limit * 2 + staff)) limit++;
        const duration = [16, 12, 8, 6, 4, 3, 2, 1].find(
          (d) => d <= limit - time && (!group || d <= group.length),
        );
        const pitches = group ? [...group.pitches] : [null];
        xml += pitches.map((n, i) => symbol(n, duration, staff, i)).join('');
        time += duration;
      }
    }
    xml += '</measure>';
    start += width;
  }
  return xml + '</part></score-partwise>';
}
