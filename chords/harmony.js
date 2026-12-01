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
const chordName = ({ root, type }) => `${root} ${type}`;
const chordPitches = ({ root, type }) => CHORD_INTERVALS[type].map((i) => (pitch(root) + i) % 12);
const scalePitches = (key) => MODES[key.mode].map((i) => (pitch(key.tonic) + i) % 12);
const fitsScale = (chord, key) => chordPitches(chord).every((p) => scalePitches(key).includes(p));
const fromTonic = (root, key) => (pitch(root) - pitch(key.tonic) + 12) % 12;
const isMinorKey = (key) => MODES[key.mode][2] === 3;

function romanNumeral(chord, key) {
    const steps = fromTonic(chord.root, key);
    const degree = MODES[key.mode].indexOf(steps);
    let numeral = degree >= 0 ? ROMAN[degree] : CHROMATIC_ROMAN[steps];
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
    const result = (status, label, text, suggestions = []) => ({ status, label, text, suggestions });

    if (fitsScale(chord, key)) {
        const degree = MODES[key.mode].indexOf(fromTonic(chord.root, key));
        const dominant = degree === 4 && (chord.type === "Major" || chord.type === "7th");
        if (dominant && next && fitsScale(next, key) && [1, 3].includes(MODES[key.mode].indexOf(fromTonic(next.root, key)))) {
            return result("ok", "In key",
                `The dominant usually resolves to the tonic. Moving to ${chordName(next)} sounds weaker, which may be intended.`,
                [diatonicChord(key, 0), diatonicChord(key, 5)]);
        }
        return result("ok", "In key", "All notes belong to the key.");
    }

    if (isMinorKey(key) && key.mode !== "Harmonic minor" && fitsScale(chord, { tonic: key.tonic, mode: "Harmonic minor" })) {
        return result("color", "Harmonic minor",
            "Uses the raised 7th degree. It pulls strongly to the tonic and is standard in minor keys.");
    }

    const target = dominantTarget(chord, key);
    if (target && next && next.root === target.root) {
        return result("color", `Secondary dominant V/${romanNumeral(target, key)}`,
            `Works well: it leads into ${chordName(next)}.`);
    }

    // Тритоновая замена: доминантсептаккорд на полутон выше цели
    if (chord.type === "7th" && next && next.root === shiftNote(chord.root, -1)) {
        return result("color", "Tritone substitution", `Slides down a semitone into ${chordName(next)}.`);
    }

    const passing = ["Diminished", "Dim7"].includes(chord.type) && next && next.root === shiftNote(chord.root, 1);
    if (passing) {
        return result("color", "Passing diminished", `Leads up a semitone into ${chordName(next)}.`);
    }

    const mode = borrowedFrom(chord, key);
    if (mode) {
        return result("color", `Borrowed from ${key.tonic} ${mode.toLowerCase()}`,
            "Modal interchange: a colour from a parallel key. It sounds best between chords of the main key.",
            substitutes(chord, key, 2));
    }

    if (target) {
        return result("color", `Secondary dominant V/${romanNumeral(target, key)}`,
            `It wants to resolve to ${chordName(target)}, but that chord does not follow. Add it next or replace this one.`,
            substitutes(chord, key, 2));
    }

    const foreign = chordPitches(chord)
        .filter((p) => !scalePitches(key).includes(p))
        .map((p) => CHROMATIC[p]);
    return result("out", "Out of key",
        `${foreign.join(", ")} ${foreign.length > 1 ? "are" : "is"} not in ${key.tonic} ${key.mode.toLowerCase()} ` +
        "and the next chord does not explain it, so it will probably sound foreign. Try:",
        substitutes(chord, key));
}

// Подсказки ко всей последовательности
function analyzeProgression(track, key) {
    if (!track.length) return [];
    const tips = [];
    if (!track.some((chord) => chord.root === key.tonic)) {
        tips.push("There is no tonic chord, so the key may be unclear. Add I, or choose another key (see “Detect key”).");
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
