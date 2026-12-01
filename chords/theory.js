// Ступени аккордов и окно с объяснением
const CHROMATIC = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
// Название ступени по числу полутонов от тоники
const DEGREE_NAMES = ["1", "♭2", "2", "♭3", "3", "4", "♭5", "5", "♯5", "6", "♭7", "7"];

const semitones = (note, root) => (CHROMATIC.indexOf(note) - CHROMATIC.indexOf(root) + 12) % 12;

function chordDegrees(notes, type) {
    return notes.map((note) => {
        const steps = semitones(note, notes[0]);
        if (type === "Add9" && steps === 2) return "9";
        if (type === "Dim7" && steps === 9) return "♭♭7";
        return DEGREE_NAMES[steps];
    });
}

const SVG_NS = "http://www.w3.org/2000/svg";

function element(tag, text, parent) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
}

function shape(parent, tag, attributes, text) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
    if (text !== undefined) node.textContent = text;
    parent.appendChild(node);
    return node;
}

function label(svg, x, y, text, size = 14, color = "#fff") {
    shape(svg, "text", { x, y, fill: color, "font-size": size, "text-anchor": "middle", "dominant-baseline": "central" }, text);
}

function diagram(parent, width, height, description) {
    const svg = shape(parent, "svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": description });
    svg.style.maxWidth = `${width}px`;
    return svg;
}

// Круг из 12 полутонов: вершины фигуры — ноты аккорда
function drawCircle(parent, notes, degrees) {
    const svg = diagram(parent, 360, 360, t("Chromatic circle with the notes {0}", notes.join(", ")));
    const point = (steps, radius) => {
        const angle = (steps / 12) * 2 * Math.PI - Math.PI / 2;
        return [180 + radius * Math.cos(angle), 180 + radius * Math.sin(angle)];
    };
    shape(svg, "circle", { cx: 180, cy: 180, r: 130, fill: "none", stroke: "#555" });
    const corners = notes.map((note) => semitones(note, notes[0])).sort((a, b) => a - b);
    shape(svg, "polygon", {
        points: corners.map((steps) => point(steps, 130).join(",")).join(" "),
        fill: "rgba(142, 68, 173, 0.35)",
        stroke: "#c77dff",
        "stroke-width": 2,
    });
    for (let steps = 0; steps < 12; steps++) {
        const note = CHROMATIC[(CHROMATIC.indexOf(notes[0]) + steps) % 12];
        const index = notes.indexOf(note);
        const [x, y] = point(steps, 130);
        shape(svg, "circle", { cx: x, cy: y, r: 20, fill: index < 0 ? "#2a2a2a" : steps ? "#8e44ad" : "#00B244" });
        label(svg, x, y, note);
        const [dx, dy] = point(steps, 165);
        label(svg, dx, dy, index < 0 ? DEGREE_NAMES[steps] : degrees[index], 14, index < 0 ? "#777" : "#fff");
    }
}

// Линейка полутонов от тоники до октавы
function drawRuler(parent, notes, degrees) {
    const svg = diagram(parent, 660, 100, t("Semitones from the root and the degrees of the chord"));
    for (let steps = 0; steps <= 12; steps++) {
        const note = CHROMATIC[(CHROMATIC.indexOf(notes[0]) + steps) % 12];
        const index = notes.indexOf(note);
        const x = 5 + steps * 50;
        shape(svg, "rect", {
            x, y: 22, width: 46, height: 46, rx: 6,
            fill: index < 0 ? "#2a2a2a" : steps % 12 ? "#8e44ad" : "#00B244",
        });
        label(svg, x + 23, 10, `+${steps}`, 12, "#999");
        label(svg, x + 23, 45, note, 15);
        label(svg, x + 23, 84, index < 0 ? DEGREE_NAMES[steps % 12] : degrees[index], 14, index < 0 ? "#777" : "#fff");
    }
}

// Мажорная гамма: тон, тон, полутон, тон, тон, тон, полутон
function drawScale(parent, root) {
    const svg = diagram(parent, 660, 110, t("{0} major scale", root));
    const steps = [0, 2, 4, 5, 7, 9, 11, 12];
    steps.forEach((step, i) => {
        const x = 30 + i * 85;
        shape(svg, "circle", { cx: x, cy: 55, r: 22, fill: i % 7 ? "#8e44ad" : "#00B244" });
        label(svg, x, 55, CHROMATIC[(CHROMATIC.indexOf(root) + step) % 12], 15);
        label(svg, x, 96, String((i % 7) + 1));
        if (i < 7) {
            const whole = steps[i + 1] - step === 2;
            label(svg, x + 42, 20, t(whole ? "T" : "S"), 15, whole ? "#fff" : "#FFD43B");
            shape(svg, "path", { d: `M${x + 10} 33 Q${x + 42} 18 ${x + 75} 33`, fill: "none", stroke: "#777" });
        }
    });
}

const DIATONIC = [
    ["I", 0, "Major"], ["ii", 2, "Minor"], ["iii", 4, "Minor"], ["IV", 5, "Major"],
    ["V", 7, "Major"], ["vi", 9, "Minor"], ["vii°", 11, "Diminished"],
];

function table(parent, header, rows) {
    const wrapper = element("div", "", parent);
    wrapper.className = "table-scroll";
    const node = element("table", "", wrapper);
    const head = element("tr", "", node);
    header.forEach((text) => element("th", text, head));
    return rows.map((cells) => {
        const row = element("tr", "", node);
        cells.forEach((text) => element("td", text, row));
        return row;
    });
}

/**
 * @param {HTMLElement} body - Container to fill.
 * @param {Object} chords - Contents of chords.json.
 * @param {string} root - Selected root note.
 * @param {string} type - Selected chord type.
 * @param {Function} onPick - Called with (root, type) when a chord of the key is chosen.
 */
function renderHelp(body, chords, root, type, onPick) {
    const notes = chords[root][type];
    const degrees = chordDegrees(notes, type);
    body.innerHTML = "";

    element("p", t("A degree is the position of a note counted from the root (1). Numbers come from the major scale; ♭ lowers a degree by one semitone, ♯ raises it."), body);

    element("h3", t("1. {0} major scale", root), body);
    drawScale(body, root);
    element("p", t("T = whole tone (2 frets), S = semitone (1 fret)."), body);

    element("h3", `2. ${root} ${t(type)}: ${degrees.join(" – ")}`, body);
    drawCircle(body, notes, degrees);
    drawRuler(body, notes, degrees);
    element("p", t("Green is the root, purple are the other chord notes. One semitone equals one fret."), body);

    element("h3", t("3. Chord formulas"), body);
    const types = Object.keys(chords[root]);
    const rows = table(body, [t("Chord"), t("Degrees"), t("Notes from {0}", root)], types.map((name) => [
        t(name),
        chordDegrees(chords[root][name], name).join("  "),
        chords[root][name].join("  "),
    ]));
    rows[types.indexOf(type)].className = "current";

    element("h3", t("4. Chords on the degrees of {0} major", root), body);
    element("p", t("Roman numerals show which scale degree a chord is built on: capitals are major, small letters minor, ° diminished. Click a chord to select it."), body);
    const row = element("div", "", body);
    row.className = "row";
    DIATONIC.forEach(([numeral, step, quality]) => {
        const chordRoot = CHROMATIC[(CHROMATIC.indexOf(root) + step) % 12];
        const button = element("button", `${numeral}: ${chordRoot} ${t(quality)}`, row);
        button.type = "button";
        button.addEventListener("click", () => onPick(chordRoot, quality));
    });
    element("p", t("Popular progressions: I – V – vi – IV, ii – V – I, I – IV – V."), body);
}
