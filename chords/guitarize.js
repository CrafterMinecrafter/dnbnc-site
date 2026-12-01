// Кнопка «Гитарные аккорды»: аппликатуры для всей прогрессии с выбором вариантов
// Использует track, change, preview, makeButton (track.js), findVoicings (voicings.js), drawShape (shapes.js)

const guitarButton = document.getElementById("guitar-button");
const guitarPanel = document.getElementById("guitar-chords");

// Строй берётся из настроек грифа вверху страницы
function currentTuning() {
    try {
        const saved = JSON.parse(localStorage.getItem("dnbncGuitar"));
        if (Array.isArray(saved?.tuning) && saved.tuning.length === 6 && saved.tuning.every(Number.isInteger)) {
            return saved.tuning;
        }
    } catch (error) {
        console.error("Could not read the tuning:", error);
    }
    return STANDARD_TUNING;
}

function applyVoicing(index, voicing) {
    const { root, type } = track[index];
    change(() => (track[index] = { root, type, midi: voicing.midi }));
    preview(track[index]);
}

function renderGuitarChords() {
    if (guitarPanel.hidden) return;
    guitarPanel.innerHTML = "";
    if (!track.length) {
        element("p", t("Add chords to the progression first."), guitarPanel);
        return;
    }
    const tuning = currentTuning();
    element("p", t("Tuning: {0}. Choose a variant with the arrows: it is used for playback and MIDI.",
        tuning.map((midi) => CHROMATIC[midi % 12]).join(" ")), guitarPanel).className = "hint";
    const row = element("div", "", guitarPanel);
    row.className = "row";
    const summary = [];

    track.forEach((chord, index) => {
        const card = element("div", "", row);
        card.className = "shape-card";
        element("strong", `${index + 1}. ${chordName(chord)}`, card);
        const variants = findVoicings(chord, tuning);
        if (!variants.length) {
            element("small", t("No playable shape in this tuning."), card);
            return;
        }
        const chosen = chord.midi ? variants.findIndex((v) => v.midi.join() === chord.midi.join()) : -1;
        const shown = variants[Math.max(chosen, 0)];
        drawShape(card, shown.frets, tuning);
        element("code", shapeText(shown.frets), card);
        summary.push(`${shortName(chord).padEnd(8)} ${shapeText(shown.frets)}`);

        const controls = element("div", "", card);
        const step = (delta) => () => {
            // Первое нажатие на невыбранной карточке применяет показанный вариант
            const next = chosen < 0 ? (delta > 0 ? 0 : variants.length - 1)
                : (chosen + delta + variants.length) % variants.length;
            applyVoicing(index, variants[next]);
        };
        makeButton(controls, "◀", step(-1), t("Previous variant"));
        element("span", `${chosen < 0 ? "–" : chosen + 1} / ${variants.length}`, controls);
        makeButton(controls, "▶", step(1), t("Next variant"));
        makeButton(card, t("▶ Play"), () => preview({ ...chord, midi: shown.midi }));
        if (chosen < 0) {
            element("small", t(chord.midi ? "Your own shape is used for playback." : "Not applied yet."), card);
            makeButton(card, t("Use this shape"), () => applyVoicing(index, shown));
        }
    });
    element("pre", summary.join("\n"), guitarPanel);
}

guitarButton.addEventListener("click", () => {
    guitarPanel.hidden = !guitarPanel.hidden;
    guitarButton.setAttribute("aria-expanded", String(!guitarPanel.hidden));
    if (guitarPanel.hidden) return;
    // Аккордам без аппликатуры сразу ставится самая удобная
    const tuning = currentTuning();
    if (track.some((chord) => !chord.midi)) {
        change(() => (track = track.map((chord) => {
            const best = chord.midi ? null : findVoicings(chord, tuning, 1)[0];
            return best ? { ...chord, midi: best.midi } : chord;
        })));
    } else {
        renderGuitarChords();
    }
    guitarPanel.scrollIntoView({ block: "nearest" });
});
// Строй поменяли на грифе — пересчитываем варианты
window.addEventListener("storage", (event) => {
    if (event.key === "dnbncGuitar") renderGuitarChords();
});
document.addEventListener("chords-loaded", () => (guitarButton.disabled = false));
