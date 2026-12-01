// Распознавание аппликатур: строй и лады текстом -> название аккорда и диаграмма
// Использует CHROMATIC, chordDegrees, element, shape, label, diagram (theory.js) и CHORD_INTERVALS (harmony.js)

// Неполные аккорды: у них есть название, но их нет в списке типов
const PARTIAL_CHORDS = [
    [[0, 7, 10], "7(no3)", "Seventh chord without the third: neither major nor minor."],
    [[0, 4, 10], "7(no5)", "Seventh chord without the fifth."],
    [[0, 4], "(M3)", "Two notes: root and major third."],
    [[0, 3], "(m3)", "Two notes: root and minor third."],
    [[0, 8], "(♯5)", "Two notes: root and raised fifth, tense."],
    [[0, 6], "(♭5)", "Two notes: root and tritone, the tensest interval."],
];

// Первая (низкая) струна берётся во 2-й октаве, каждая следующая — выше предыдущей
function parseTuning(line) {
    const text = line.trim();
    const tokens = /\s/.test(text) ? text.split(/\s+/) : text.match(/[a-gA-G]#?|./g);
    const strings = [];
    for (const token of tokens || []) {
        const match = /^([a-gA-G])(#|b|♭)?$/.exec(token);
        if (!match) return null;
        const shift = match[2] ? (match[2] === "#" ? 1 : -1) : 0;
        const pc = (CHROMATIC.indexOf(match[1].toUpperCase()) + shift + 12) % 12;
        let midi = 36 + pc;
        while (strings.length && midi <= strings[strings.length - 1]) midi += 12;
        strings.push(midi);
    }
    return strings.length >= 2 && strings.length <= 12 ? strings : null;
}

// "x02210" или "x 10 12 12 x x": символ на струну, x — не играет
function parseShape(line, count) {
    const text = line.trim();
    const tokens = /\s/.test(text) ? text.split(/\s+/) : text.split("");
    if (tokens.length !== count) return null;
    const frets = tokens.map((token) =>
        /^x$/i.test(token) ? null : /^\d{1,2}$/.test(token) && Number(token) <= 30 ? Number(token) : undefined);
    return frets.includes(undefined) || frets.every((fret) => fret === null) ? null : frets;
}

function detectChord(midis) {
    const sorted = [...midis].sort((a, b) => a - b);
    const bass = sorted[0] % 12;
    const set = [...new Set(sorted.map((midi) => midi % 12))];
    const known = Object.entries(CHORD_INTERVALS)
        .map(([type, intervals]) => [intervals, type, true])
        .concat(PARTIAL_CHORDS.map(([intervals, suffix, text]) => [intervals, suffix, false, text]));
    // Сначала пробуем бас как тонику, иначе это обращение (C/E)
    for (const root of [bass, ...set.filter((pc) => pc !== bass)]) {
        const found = set.map((pc) => (pc - root + 12) % 12).sort((a, b) => a - b).join();
        const match = known.find(([intervals]) => [...intervals].sort((a, b) => a - b).join() === found);
        if (!match) continue;
        const [, type, supported, text] = match;
        const slash = root === bass ? "" : `/${CHROMATIC[bass]}`;
        return {
            root: CHROMATIC[root],
            type: supported ? type : null,
            name: `${CHROMATIC[root]}${supported ? ` ${t(type)}` : type}${slash}`,
            text: text || "",
            midi: sorted,
        };
    }
    return {
        root: CHROMATIC[bass], type: null, name: `${CHROMATIC[bass]}?`,
        text: "No common name for this set of notes.", midi: sorted,
    };
}

// Диаграмма аккорда: струны вертикально, низкая слева
function drawShape(parent, frets, tuning) {
    const pressed = frets.filter((fret) => fret > 0);
    const high = pressed.length ? Math.max(...pressed) : 0;
    const start = high <= 4 ? 1 : Math.min(...pressed);
    const rows = Math.max(5, high - start + 1);
    const gapX = 24;
    const gapY = 26;
    const left = 30;
    const top = 30;
    const right = left + gapX * (frets.length - 1);
    const svg = diagram(parent, right + 18, top + gapY * rows + 8, t("Chord shape {0}", frets.map((f) => f ?? "x").join(" ")));
    for (let i = 0; i <= rows; i++) {
        const y = top + i * gapY;
        shape(svg, "line", { x1: left, x2: right, y1: y, y2: y, stroke: "#777", "stroke-width": i === 0 && start === 1 ? 5 : 1.5 });
    }
    if (start > 1) label(svg, left - 18, top + gapY / 2, String(start), 12, "#aaa");
    frets.forEach((fret, i) => {
        const x = left + i * gapX;
        shape(svg, "line", { x1: x, x2: x, y1: top, y2: top + rows * gapY, stroke: "#bbb", "stroke-width": 1 });
        if (fret === null) {
            label(svg, x, top - 14, "×", 16, "#aaa");
        } else if (fret === 0) {
            shape(svg, "circle", { cx: x, cy: top - 14, r: 5, fill: "none", stroke: "#aaa" });
        } else {
            const y = top + (fret - start + 0.5) * gapY;
            shape(svg, "circle", { cx: x, cy: y, r: 11, fill: "#c77dff" });
            label(svg, x, y, CHROMATIC[(tuning[i] + fret) % 12], 11, "#000");
        }
    });
}

/**
 * @param {string} text - Tuning on the first line, one shape per next line.
 * @param {HTMLElement} output - Container for the cards.
 * @param {Function} onPlay - Called with the detected chord.
 * @param {Function} onAdd - Called with the detected chord (supported types only).
 */
function renderShapes(text, output, onPlay, onAdd) {
    output.innerHTML = "";
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    if (!lines.length) return;
    const tuning = parseTuning(lines[0]);
    if (!tuning) {
        element("p", t("The first line must be the tuning, for example: E A D G B E"), output);
        return;
    }
    lines.slice(1).forEach((line) => {
        const card = element("div", "", output);
        card.className = "shape-card";
        const frets = parseShape(line, tuning.length);
        if (!frets) {
            element("p", t("{0}: expected {1} frets or x", line.trim(), tuning.length), card);
            return;
        }
        const chord = detectChord(frets.flatMap((fret, i) => (fret === null ? [] : [tuning[i] + fret])));
        drawShape(card, frets, tuning);
        element("strong", chord.name, card);
        const notes = [...new Set(chord.midi.map((midi) => CHROMATIC[midi % 12]))];
        const degrees = chordDegrees([chord.root, ...notes], chord.type).slice(1);
        element("small", notes.map((note, i) => `${note} (${degrees[i]})`).join("  "), card);
        if (chord.text) element("small", t(chord.text), card);
        const buttons = element("div", "", card);
        const play = element("button", t("▶ Play"), buttons);
        play.type = "button";
        play.addEventListener("click", () => onPlay(chord));
        if (chord.type) {
            const add = element("button", t("+ Add"), buttons);
            add.type = "button";
            add.addEventListener("click", () => onAdd(chord));
        }
    });
}
