// Анализ последовательности аккордов относительно тональности (без работы со страницей)
// Использует CHROMATIC из theory.js

const MODES = {
    "Major": [0, 2, 4, 5, 7, 9, 11],
    "Minor": [0, 2, 3, 5, 7, 8, 10],
    "Harmonic minor": [0, 2, 3, 5, 7, 8, 11],
    "Dorian": [0, 2, 3, 5, 7, 9, 10],
    "Phrygian": [0, 1, 3, 5, 7, 8, 10],
    "Lydian": [0, 2, 4, 6, 7, 9, 11],
    "Mixolydian": [0, 2, 4, 5, 7, 9, 10],
};

const CHORD_INTERVALS = {
    "Major": [0, 4, 7], "Minor": [0, 3, 7], "Diminished": [0, 3, 6], "Augmented": [0, 4, 8],
    "Sus2": [0, 2, 7], "Sus4": [0, 5, 7], "7th": [0, 4, 7, 10], "Maj7": [0, 4, 7, 11],
    "Min7": [0, 3, 7, 10], "Dim7": [0, 3, 6, 9], "Add9": [0, 4, 7, 2], "6th": [0, 4, 7, 9],
    "m7b5": [0, 3, 6, 10], "5": [0, 7],
};

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];
// Ступени вне гаммы называются относительно мажора
const CHROMATIC_ROMAN = ["I", "♭II", "II", "♭III", "III", "IV", "♯IV", "V", "♭VI", "VI", "♭VII", "VII"];
const SUFFIX = {
    "Major": "", "Minor": "", "Diminished": "°", "Augmented": "+", "Sus2": "sus2", "Sus4": "sus4",
    "7th": "7", "Maj7": "maj7", "Min7": "7", "Dim7": "°7", "Add9": "add9", "6th": "6", "m7b5": "ø7", "5": "5",
};
const LOWERCASE = ["Minor", "Min7", "Diminished", "Dim7", "m7b5"];

// Куда обычно идёт аккорд каждой ступени (номера ступеней с нуля)
const NEXT_STEPS = [[3, 4, 5, 1], [4, 6], [5, 3], [4, 0, 1], [0, 5], [1, 3], [0, 2]];

const pitch = (note) => CHROMATIC.indexOf(note);
const shiftNote = (note, steps) => CHROMATIC[(((pitch(note) + steps) % 12) + 12) % 12];
const chordName = ({ root, type }) => `${root} ${t(type)}`;
const chordPitches = ({ root, type }) => CHORD_INTERVALS[type].map((i) => (pitch(root) + i) % 12);
const scalePitches = (key) => MODES[key.mode].map((i) => (pitch(key.tonic) + i) % 12);
const fitsScale = (chord, key) => chordPitches(chord).every((p) => scalePitches(key).includes(p));
const fromTonic = (root, key) => (pitch(root) - pitch(key.tonic) + 12) % 12;
const isMinorKey = (key) => MODES[key.mode][2] === 3;

function romanNumeral(chord, key) {
    const steps = fromTonic(chord.root, key);
    const degree = MODES[key.mode].indexOf(steps);
    let numeral = degree >= 0 ? ROMAN[degree] : CHROMATIC_ROMAN[steps];
    // ♮: мажорная ступень, которой нет в этом ладу (например, ♮III в миноре)
    if (degree < 0 && ROMAN.includes(numeral)) {
        numeral = `♮${numeral}`;
    }
    if (LOWERCASE.includes(chord.type)) {
        numeral = numeral.toLowerCase();
    }
    return numeral + SUFFIX[chord.type];
}

// Диатонический аккорд на ступени гаммы: трезвучие или септаккорд
function diatonicChord(key, degree, seventh = false) {
    const scale = MODES[key.mode];
    const root = shiftNote(key.tonic, scale[degree]);
    const size = seventh ? 4 : 3;
    const intervals = Array.from({ length: size }, (_, i) =>
        (scale[(degree + i * 2) % 7] - scale[degree] + 12) % 12).join();
    const type = Object.keys(CHORD_INTERVALS).find((name) => CHORD_INTERVALS[name].join() === intervals);
    // В гармоническом миноре бывают аккорды, которых нет в списке (например, minMaj7)
    return type ? { root, type } : diatonicChord(key, degree, false);
}

const keyChords = (key, seventh) => ROMAN.map((_, degree) => diatonicChord(key, degree, seventh));

// Параллельные лады, из которых заимствуют аккорды
function borrowedFrom(chord, key) {
    return Object.keys(MODES).find((mode) => mode !== key.mode && fitsScale(chord, { tonic: key.tonic, mode }));
}

// Аккорд, к которому ведёт побочная доминанта (на квинту ниже)
function dominantTarget(chord, key) {
    if (chord.type !== "Major" && chord.type !== "7th") return null;
    const targetRoot = shiftNote(chord.root, 5);
    return keyChords(key, false).find((target, degree) =>
        degree !== 0 && target.root === targetRoot && (target.type === "Major" || target.type === "Minor")) || null;
}

// Диатонические замены: сначала та же ступень, затем больше всего общих нот
function substitutes(chord, key, count = 3) {
    const notes = chordPitches(chord);
    const score = (candidate) => chordPitches(candidate).filter((p) => notes.includes(p)).length * 2 +
        (candidate.root === chord.root ? 3 : 0);
    return keyChords(key, notes.length > 3)
        .filter((candidate) => candidate.root !== chord.root || candidate.type !== chord.type)
        .sort((a, b) => score(b) - score(a))
        .slice(0, count);
}

/**
 * @returns {{status: string, label: string, text: string, suggestions: Array}}
 * status: "ok" — в тональности, "color" — вне тональности, но объяснимо, "out" — звучит чужеродно
 */
function analyzeChord(track, index, key) {
    const chord = track[index];
    const next = track.length > 1 ? track[(index + 1) % track.length] : null;
    // kind — английское название для логики, label — переведённое для экрана
    const result = (status, kind, text, suggestions = [], ...args) =>
        ({ status, kind, label: t(kind, ...args), text, suggestions });

    if (fitsScale(chord, key)) {
        const degree = MODES[key.mode].indexOf(fromTonic(chord.root, key));
        const dominant = degree === 4 && (chord.type === "Major" || chord.type === "7th");
        if (dominant && next && fitsScale(next, key) && [1, 3].includes(MODES[key.mode].indexOf(fromTonic(next.root, key)))) {
            return result("ok", "In key",
                t("The dominant usually resolves to the tonic. Moving to {0} sounds weaker, which may be intended.", chordName(next)),
                [diatonicChord(key, 0), diatonicChord(key, 5)]);
        }
        return result("ok", "In key", t("All notes belong to the key."));
    }

    if (isMinorKey(key) && key.mode !== "Harmonic minor" && fitsScale(chord, { tonic: key.tonic, mode: "Harmonic minor" })) {
        return result("color", "Harmonic minor",
            t("Uses the raised 7th degree. It pulls strongly to the tonic and is standard in minor keys."));
    }

    const target = dominantTarget(chord, key);
    if (target && next && next.root === target.root) {
        return result("color", "Secondary dominant V/{0}",
            t("Works well: it leads into {0}.", chordName(next)), [], romanNumeral(target, key));
    }

    // Тритоновая замена: доминантсептаккорд на полутон выше цели
    if (chord.type === "7th" && next && next.root === shiftNote(chord.root, -1)) {
        return result("color", "Tritone substitution", t("Slides down a semitone into {0}.", chordName(next)));
    }

    const passing = ["Diminished", "Dim7"].includes(chord.type) && next && next.root === shiftNote(chord.root, 1);
    if (passing) {
        return result("color", "Passing diminished", t("Leads up a semitone into {0}.", chordName(next)));
    }

    const mode = borrowedFrom(chord, key);
    if (mode) {
        return result("color", "Borrowed from {0} {1}",
            t("Modal interchange: a colour from a parallel key. It sounds best between chords of the main key."),
            substitutes(chord, key, 2), key.tonic, t(mode).toLowerCase());
    }

    if (target) {
        return result("color", "Secondary dominant V/{0}",
            t("It wants to resolve to {0}, but that chord does not follow. Add it next or replace this one.", chordName(target)),
            substitutes(chord, key, 2), romanNumeral(target, key));
    }

    const foreign = chordPitches(chord)
        .filter((p) => !scalePitches(key).includes(p))
        .map((p) => CHROMATIC[p]);
    return result("out", "Out of key",
        t("Not in {0} {1}: {2}. The next chord does not explain it, so it will probably sound foreign. Try:",
            key.tonic, t(key.mode).toLowerCase(), foreign.join(", ")),
        substitutes(chord, key));
}

// Подсказки ко всей последовательности
function analyzeProgression(track, key) {
    if (!track.length) return [];
    const tips = [];
    if (!track.some((chord) => chord.root === key.tonic)) {
        tips.push(t("There is no tonic chord, so the key may be unclear. Add I, or choose another key (see “Detect key”)."));
    }
    return tips;
}

// Что хорошо поставить после последнего аккорда
function nextChords(track, key) {
    const last = track[track.length - 1];
    if (!last) return [diatonicChord(key, 0)];
    const target = dominantTarget(last, key);
    if (target && !fitsScale(last, key)) return [target];
    const degree = MODES[key.mode].indexOf(fromTonic(last.root, key));
    return (degree < 0 ? [0, 4] : NEXT_STEPS[degree]).map((step) => diatonicChord(key, step));
}

// Яркие аккорды вне тональности, которые обычно звучат хорошо
function colorChords(key) {
    const candidates = isMinorKey(key)
        ? [[7, "7th"], [5, "Major"], [1, "Major"], [0, "Major"]]
        : [[5, "Minor"], [10, "Major"], [8, "Major"], [2, "7th"], [4, "7th"], [9, "7th"]];
    return candidates
        .map(([steps, type]) => ({ root: shiftNote(key.tonic, steps), type }))
        .filter((chord) => !fitsScale(chord, key));
}

// Тональность, в которую помещается больше всего аккордов; тоника в начале или конце весит больше
function detectKey(track) {
    let best = null;
    CHROMATIC.forEach((tonic) => {
        ["Major", "Minor"].forEach((mode) => {
            const key = { tonic, mode };
            const tonicType = mode === "Major" ? ["Major", "Maj7", "Add9", "6th"] : ["Minor", "Min7"];
            const isTonic = (chord) => chord && chord.root === tonic && tonicType.includes(chord.type);
            const score = track.filter((chord) => fitsScale(chord, key)).length * 10 +
                (isTonic(track[0]) ? 5 : 0) + (isTonic(track[track.length - 1]) ? 3 : 0) +
                (track.some(isTonic) ? 2 : 0);
            if (!best || score > best.score) best = { key, score };
        });
    });
    return best.key;
}

// ---- Ввод аккордов текстом ----
const TYPE_ALIASES = {
    "": "Major", "maj": "Major", "m": "Minor", "min": "Minor", "-": "Minor",
    "dim": "Diminished", "°": "Diminished", "aug": "Augmented", "+": "Augmented",
    "sus2": "Sus2", "sus4": "Sus4", "sus": "Sus4", "7": "7th",
    "maj7": "Maj7", "M7": "Maj7", "Δ": "Maj7", "Δ7": "Maj7", "m7": "Min7", "min7": "Min7", "-7": "Min7",
    "dim7": "Dim7", "°7": "Dim7", "add9": "Add9", "6": "6th",
    "m7b5": "m7b5", "m7♭5": "m7b5", "ø": "m7b5", "ø7": "m7b5", "5": "5",
};

// "Am", "Fmaj7", "Bbm7b5" -> {root, type} или null
function parseChordName(text) {
    const match = /^([A-Ga-g])([#♯b♭]?)(.*)$/.exec(text.trim());
    if (!match) return null;
    const [, letter, accidental, suffix] = match;
    const type = TYPE_ALIASES[suffix] ?? TYPE_ALIASES[suffix.toLowerCase()];
    if (!type) return null;
    const shift = accidental ? (/[#♯]/.test(accidental) ? 1 : -1) : 0;
    return { root: shiftNote(letter.toUpperCase(), shift), type };
}

// Суффиксы после римской цифры; пустой и "7" зависят от регистра цифры
const ROMAN_SUFFIXES = {
    "°": "Diminished", "o": "Diminished", "dim": "Diminished", "+": "Augmented", "aug": "Augmented",
    "sus2": "Sus2", "sus4": "Sus4", "sus": "Sus4", "maj7": "Maj7", "M7": "Maj7", "Δ": "Maj7", "Δ7": "Maj7",
    "°7": "Dim7", "o7": "Dim7", "dim7": "Dim7", "ø": "m7b5", "ø7": "m7b5", "m7b5": "m7b5", "m7♭5": "m7b5",
    "add9": "Add9", "6": "6th", "5": "5",
};

// "VII", "ii7", "bVII", "♯iv°", "V/vi" -> {root, type} в тональности key, иначе null
function parseRoman(text, key) {
    const [head, ...rest] = text.trim().split("/");
    if (rest.length) {
        // Побочная ступень: V/vi — доминанта к аккорду шестой ступени
        const target = parseRoman(rest.join("/"), key);
        return target && parseRoman(head, { tonic: target.root, mode: "Major" });
    }
    const match = /^([b♭#♯♮]?)(VII|VI|V|IV|III|II|I|vii|vi|v|iv|iii|ii|i)(.*)$/.exec(head);
    if (!match) return null;
    const [, accidental, numeral, suffix] = match;
    const lower = numeral === numeral.toLowerCase();
    let type;
    if (suffix === "") type = lower ? "Minor" : "Major";
    else if (suffix === "7") type = lower ? "Min7" : "7th";
    else type = ROMAN_SUFFIXES[suffix];
    if (!type) return null;
    const degree = ROMAN.indexOf(numeral.toUpperCase());
    // Без знака — ступень выбранного лада, со знаком — относительно мажора
    const steps = accidental
        ? MODES["Major"][degree] + ({ "#": 1, "♯": 1, "♮": 0 }[accidental] ?? -1)
        : MODES[key.mode][degree];
    return { root: shiftNote(key.tonic, steps), type };
}

// Название аккорда или ступень
const parseChordInput = (text, key) => parseRoman(text.trim(), key) || parseChordName(text);

// Тот же аккорд в другой тональности: ступень сохраняется
function moveToKey(chord, from, to) {
    const shift = (pitch(to.tonic) - pitch(from.tonic) + 12) % 12;
    const degree = MODES[from.mode].indexOf(fromTonic(chord.root, from));
    let result = { root: shiftNote(chord.root, shift), type: chord.type };
    if (degree >= 0) {
        // Диатонический аккорд меняет и качество вслед за ладом
        const seventh = CHORD_INTERVALS[chord.type].length > 3;
        const diatonic = diatonicChord(from, degree, seventh).type === chord.type;
        result = diatonic
            ? diatonicChord(to, degree, seventh)
            : { root: shiftNote(to.tonic, MODES[to.mode][degree]), type: chord.type };
    }
    // Аппликатура сохраняется, только если аккорд просто сдвинулся
    if (chord.midi && result.type === chord.type && result.root === shiftNote(chord.root, shift)) {
        result.midi = chord.midi.map((note) => note + shift);
    }
    return result;
}

// Разделители: пробелы, запятые, тире и черта такта
function parseProgression(text, key) {
    const chords = [];
    const unknown = [];
    text.split(/[\s,;|–—]+|\s-\s/).filter((token) => token && token !== "-").forEach((token) => {
        const chord = key ? parseChordInput(token, key) : parseChordName(token);
        if (chord) chords.push(chord);
        else unknown.push(token);
    });
    return { chords, unknown };
}

// ---- Популярные в японской музыке прогрессии: полутоны от тоники параллельного мажора ----
const PRESETS = [
    ["Royal road (王道進行)", [[5, "Maj7"], [7, "7th"], [4, "Min7"], [9, "Minor"]]],
    ["Komuro (小室進行)", [[9, "Minor"], [5, "Major"], [7, "Major"], [0, "Major"]]],
    ["Marunouchi (丸の内進行)", [[5, "Maj7"], [4, "7th"], [9, "Min7"], [7, "Min7"], [0, "7th"]]],
    ["Canon (カノン進行)", [[0, "Major"], [7, "Major"], [9, "Minor"], [4, "Minor"], [5, "Major"], [0, "Major"], [5, "Major"], [7, "Major"]]],
    ["Melancholy loop", [[5, "Maj7"], [4, "7th"], [9, "Min7"], [0, "7th"]]],
    ["Minor subdominant", [[5, "Maj7"], [5, "Minor"], [4, "Min7"], [9, "Min7"]]],
    ["Descending minor", [[9, "Minor"], [7, "Major"], [5, "Major"], [4, "7th"]]],
];

function presetChords(steps, key) {
    const major = isMinorKey(key) ? shiftNote(key.tonic, 3) : key.tonic;
    return steps.map(([offset, type]) => ({ root: shiftNote(major, offset), type }));
}

// ---- Что можно поставить на место аккорда index (или вставить после него) ----
function chordOptions(track, index, key, insert = false, limit = 10) {
    const current = track[index];
    const position = insert ? index + 1 : index;
    const next = track[(index + 1) % track.length];
    const neighbours = insert ? [current, next] : [current];
    const shared = (a, b) => chordPitches(a).filter((p) => chordPitches(b).includes(p)).length;
    const usual = insert ? nextChords(track.slice(0, index + 1), key).map((chord) => chord.root) : [];
    const found = { ok: [], color: [] };
    CHROMATIC.forEach((root) => Object.keys(CHORD_INTERVALS).forEach((type) => {
        const chord = { root, type };
        if (!insert && root === current.root && type === current.type) return;
        const trial = [...track];
        trial.splice(position, insert ? 0 : 1, chord);
        const { status, label, kind } = analyzeChord(trial, position, key);
        if (status === "out") return;
        const score = neighbours.reduce((sum, other) => sum + shared(chord, other), 0) +
            (usual.includes(root) ? 4 : 0) + (!insert && root === current.root ? 2 : 0) +
            // Простые аккорды выше редких
            (["Major", "Minor", "7th", "Maj7", "Min7"].includes(type) ? 2 : 0) - (type === "5" ? 2 : 0) +
            // Среди внешних первыми идут те, что объяснены разрешением
            (/Secondary|Tritone|Passing|Harmonic/.test(kind) ? 1 : 0);
        found[status].push({ chord, label, score });
    }));
    Object.values(found).forEach((list) => list.sort((a, b) => b.score - a.score).splice(limit));
    return found;
}
