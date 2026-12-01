// Подбор гитарных аппликатур для аккорда в любом строе
// Использует CHORD_INTERVALS, pitch (harmony.js)

const STANDARD_TUNING = [40, 45, 50, 55, 59, 64];

// Сколько пальцев нужно; баррэ на младшем ладу считается одним
function countFingers(frets) {
    const pressed = frets.filter((fret) => fret > 0);
    if (!pressed.length) return { fingers: 0, barre: false };
    const low = Math.min(...pressed);
    const first = frets.indexOf(low);
    const last = frets.lastIndexOf(low);
    // Под баррэ не может быть открытой струны
    const barre = first !== last && frets.slice(first, last + 1).every((fret) => fret === null || fret >= low) &&
        pressed.length > 3;
    return { fingers: barre ? 1 + pressed.filter((fret) => fret > low).length : pressed.length, barre };
}

/**
 * @param {{root: string, type: string}} chord
 * @param {Array<integer>} tuning - MIDI notes of the open strings, lowest first.
 * @param {integer} limit - How many variants to return.
 * @returns {Array<{frets: Array, midi: Array<integer>}>} Best variants first; null fret = muted.
 */
function findVoicings(chord, tuning = STANDARD_TUNING, limit = 12) {
    const root = pitch(chord.root);
    const intervals = CHORD_INTERVALS[chord.type];
    const notes = intervals.map((step) => (root + step) % 12);
    // В четырёхзвучных аккордах квинту можно пропустить
    const required = intervals.length > 3 ? notes.filter((_, i) => intervals[i] !== 7) : notes;
    const power = intervals.length === 2;
    const found = new Map();

    for (let position = 1; position <= 12; position++) {
        const options = tuning.map((open) => {
            const list = [null];
            if (notes.includes(open % 12)) list.push(0);
            for (let fret = position; fret < position + 4; fret++) {
                if (notes.includes((open + fret) % 12)) list.push(fret);
            }
            return list;
        });
        const walk = (frets) => {
            if (frets.length < tuning.length) {
                options[frets.length].forEach((fret) => walk([...frets, fret]));
                return;
            }
            const first = frets.findIndex((fret) => fret !== null);
            if (first < 0) return;
            let last = frets.length - 1;
            while (frets[last] === null) last--;
            const played = frets.slice(first, last + 1);
            // Глушить струны в середине неудобно
            if (played.includes(null) || played.length < (power ? 2 : 3)) return;
            if (power ? played.length > 3 : frets.length - 1 - last > 1) return;
            const midi = frets.flatMap((fret, i) => (fret === null ? [] : [tuning[i] + fret]));
            if (!required.every((note) => midi.some((m) => m % 12 === note))) return;
            const { fingers, barre } = countFingers(frets);
            if (fingers > 4) return;

            const pressed = frets.filter((fret) => fret > 0);
            const low = pressed.length ? Math.min(...pressed) : 0;
            const span = pressed.length ? Math.max(...pressed) - low : 0;
            const open = frets.includes(0);
            // Открытые струны высоко на грифе берут редко
            if (open && low > 4) return;
            const bass = Math.min(...midi) % 12 === root;
            const score = (bass ? 60 : 0) + played.length * (power ? -2 : 7) - low * 3 - span * 3 - fingers * 3 +
                // Привычные открытые аккорды у порожка идут первыми
                (open && low + span <= 3 && !frets.slice(first).includes(null) && countFingers(frets).fingers <= 3 ? 30 : 0) +
                // Открытые струны хороши только рядом с порожком
                (open && low <= 2 ? 8 : 0) - (low > 1 ? frets.filter((fret) => fret === 0).length * 12 : 0) -
                (frets.length - 1 - last) * 12 - (power ? first * 9 : 0) +
                (notes.every((note) => midi.some((m) => m % 12 === note)) ? 8 : 0);
            found.set(frets.join(), { frets, midi, score, low });
        };
        walk([]);
    }

    // Не больше трёх вариантов на одной позиции, чтобы выбор был разным по грифу
    const perPosition = {};
    return [...found.values()]
        .sort((a, b) => b.score - a.score)
        .filter((voicing) => (perPosition[voicing.low] = (perPosition[voicing.low] || 0) + 1) <= 3)
        .slice(0, limit)
        .map(({ frets, midi }) => ({ frets, midi }));
}

// "x32010", а с ладами от 10 — через пробел
function shapeText(frets) {
    return frets.map((fret) => fret ?? "x").join(frets.some((fret) => fret >= 10) ? " " : "");
}
