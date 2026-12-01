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

// Ритм задан шестнадцатыми (16 шагов в такте). volume 0..1, length — в долях
const RHYTHMS = {
    "Beat": (step) => (step % 4 ? null : { volume: 0.8, length: 0.9 }),
    "Strum down-up": (step) => {
        if (step % 2) return null;
        const up = step % 4 === 2;
        const accent = step % 16 === 4 || step % 16 === 12;
        return { up, volume: accent ? 1 : up ? 0.5 : 0.7, length: accent ? 0.9 : 0.5 };
    },
    // Рисунок Amen break: четвёртый такт отличается; тихие удары — «призрачные»
    "Amen break": (step) => {
        const fill = Math.floor(step / 16) % 4 === 3;
        const s = step % 16;
        if ((fill ? [2, 3, 10] : [0, 2, 10]).includes(s)) return { volume: 0.75, length: 0.45 };
        if ((fill ? [4, 6, 12, 14] : [4, 12]).includes(s)) return { up: true, volume: 1, length: 0.5 };
        if ((fill ? [9, 15] : [7, 9, 15]).includes(s)) return { up: true, volume: 0.3, length: 0.2 };
        return null;
    },
};

// Все удары дорожки: какой аккорд, на каком шаге и сколько звучит (в долях)
function rhythmHits(chordCount, beats, rhythm) {
    const total = chordCount * beats * 4;
    const hits = [];
    for (let step = 0; step < total; step++) {
        const hit = RHYTHMS[rhythm](step);
        if (hit) hits.push({ ...hit, step, chord: Math.floor(step / (beats * 4)) });
    }
    hits.forEach((hit, i) => {
        const next = i + 1 < hits.length ? hits[i + 1].step : total;
        hit.length = Math.min(hit.length, (next - hit.step) / 4);
    });
    return hits;
}

/**
 * @param {Array<Array<integer>>} progression - MIDI pitches of every chord in order.
 * @param {integer} bpm - Tempo.
 * @param {integer} beats - Beats per chord.
 * @param {string} rhythm - Key of RHYTHMS.
 * @returns {Uint8Array} File contents.
 */
function buildMidi(progression, bpm, beats, rhythm = "Beat") {
    const tempo = Math.round(60000000 / bpm); // микросекунды на четверть
    const events = [
        0, 0xff, 0x51, 0x03, (tempo >> 16) & 0xff, (tempo >> 8) & 0xff, tempo & 0xff,
        0, 0xff, 0x58, 0x04, 4, 2, 24, 8, // размер 4/4
        0, 0xc0, 24, // акустическая гитара
    ];
    let time = 0;
    const push = (tick, ...bytes) => {
        events.push(...midiVarLength(tick - time), ...bytes);
        time = tick;
    };

    rhythmHits(progression.length, beats, rhythm).forEach((hit) => {
        const start = hit.step * (MIDI_TICKS / 4);
        const end = start + Math.round(hit.length * MIDI_TICKS * 0.95);
        const velocity = Math.max(1, Math.round(hit.volume * 110));
        progression[hit.chord].forEach((pitch) => push(start, 0x90, pitch, velocity));
        progression[hit.chord].forEach((pitch) => push(end, 0x80, pitch, 0));
    });
    // Конец дорожки после последней доли, чтобы луп был ровным
    push(progression.length * beats * MIDI_TICKS, 0xff, 0x2f, 0x00);

    const size = events.length;
    return new Uint8Array([
        0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, MIDI_TICKS >> 8, MIDI_TICKS & 0xff, // MThd
        0x4d, 0x54, 0x72, 0x6b, (size >>> 24) & 0xff, (size >> 16) & 0xff, (size >> 8) & 0xff, size & 0xff, // MTrk
        ...events,
    ]);
}
