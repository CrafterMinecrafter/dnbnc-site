// Минимальный генератор Standard MIDI File (формат 0, одна дорожка)
const MIDI_TICKS = 480; // на четверть
const MIDI_ROOT_C = 48; // C3 — та же октава, что звучит на странице

// Длина в MIDI записывается группами по 7 бит
function midiVarLength(value) {
    const bytes = [value & 0x7f];
    while ((value >>= 7)) {
        bytes.unshift((value & 0x7f) | 0x80);
    }
    return bytes;
}

// Ноты аккорда вверх от тоники
function midiNotes(notes) {
    const root = CHROMATIC.indexOf(notes[0]);
    return notes.map((note) => {
        const index = CHROMATIC.indexOf(note);
        return MIDI_ROOT_C + index + (index < root ? 12 : 0);
    });
}

/**
 * @param {Array<Array<string>>} progression - Notes of every chord in order.
 * @param {integer} bpm - Tempo.
 * @param {integer} beats - Hits per chord, one per beat.
 * @returns {Uint8Array} File contents.
 */
function buildMidi(progression, bpm, beats) {
    const tempo = Math.round(60000000 / bpm); // микросекунды на четверть
    const events = [
        0, 0xff, 0x51, 0x03, (tempo >> 16) & 0xff, (tempo >> 8) & 0xff, tempo & 0xff,
        0, 0xff, 0x58, 0x04, 4, 2, 24, 8, // размер 4/4
        0, 0xc0, 24, // акустическая гитара
    ];
    const length = Math.round(MIDI_TICKS * 0.9);
    let rest = 0; // пауза перед следующим событием

    progression.forEach((chord) => {
        const pitches = midiNotes(chord);
        for (let beat = 0; beat < beats; beat++) {
            pitches.forEach((pitch, i) => {
                events.push(...midiVarLength(i ? 0 : rest), 0x90, pitch, 90);
            });
            pitches.forEach((pitch, i) => {
                events.push(...midiVarLength(i ? 0 : length), 0x80, pitch, 0);
            });
            rest = MIDI_TICKS - length;
        }
    });
    // Конец дорожки после последней доли, чтобы луп был ровным
    events.push(...midiVarLength(rest), 0xff, 0x2f, 0x00);

    const size = events.length;
    return new Uint8Array([
        0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, MIDI_TICKS >> 8, MIDI_TICKS & 0xff, // MThd
        0x4d, 0x54, 0x72, 0x6b, (size >>> 24) & 0xff, (size >> 16) & 0xff, (size >> 8) & 0xff, size & 0xff, // MTrk
        ...events,
    ]);
}
