// Дорожка аккордов (играет по кругу в заданном темпе), экспорт MIDI и окно помощи
const addChordButton = document.getElementById("add-chord-button");
const trackPlayButton = document.getElementById("track-play-button");
const trackClearButton = document.getElementById("track-clear-button");
const midiButton = document.getElementById("midi-button");
const bpmInput = document.getElementById("bpm");
const beatsSelect = document.getElementById("beats");
const trackList = document.getElementById("track-list");
const helpButton = document.getElementById("help-button");
const helpDialog = document.getElementById("help-dialog");
const TRACK_KEY = "dnbncTrack";

const keyTonic = document.getElementById("key-tonic");
const keyMode = document.getElementById("key-mode");
const sevenths = document.getElementById("sevenths");
const detectButton = document.getElementById("detect-key-button");
const undoButton = document.getElementById("undo-button");
const transposeButtons = [-1, 1].map((steps) => [
    document.getElementById(steps < 0 ? "transpose-down-button" : "transpose-up-button"), steps,
]);

const rhythmSelect = document.getElementById("rhythm");
const volumeInput = document.getElementById("volume");
const shapesInput = document.getElementById("shapes-input");
const SHAPES_KEY = "dnbncShapes";

let track = []; // [{root, type, midi?}] — midi хранит аппликатуру из распознавателя
let history = []; // прежние состояния для Undo
let playback = null; // {timer, output, uiTimers, index, beat, nextTime}

const currentKey = () => ({ tonic: keyTonic.value, mode: keyMode.value });
const clampBpm = (value) => Math.min(240, Math.max(40, parseInt(value, 10) || 120));

function selectChord(root, type) {
    chordSelect.value = root;
    selectedType = type;
    updateChordButtons();
}

function saveTrack() {
    try {
        localStorage.setItem(TRACK_KEY, JSON.stringify({ track, bpm: bpmInput.value, beats: beatsSelect.value, key: currentKey(),
            rhythm: rhythmSelect.value, volume: volumeInput.value }));
    } catch (error) {
        console.error("Could not save the track:", error);
    }
}

function loadTrack() {
    try {
        const saved = JSON.parse(localStorage.getItem(TRACK_KEY));
        if (!saved) return;
        track = saved.track.filter((item) => chords[item.root] && chords[item.root][item.type]);
        if (saved.key && CHROMATIC.includes(saved.key.tonic) && MODES[saved.key.mode]) {
            keyTonic.value = saved.key.tonic;
            keyMode.value = saved.key.mode;
        }
        track.forEach((item) => {
            const valid = Array.isArray(item.midi) && item.midi.length &&
                item.midi.every((n) => Number.isInteger(n) && n >= 0 && n <= 127);
            if (!valid) delete item.midi;
        });
        if (RHYTHMS[saved.rhythm]) rhythmSelect.value = saved.rhythm;
        if (saved.volume >= 0 && saved.volume <= 1) volumeInput.value = saved.volume;
        bpmInput.value = clampBpm(saved.bpm);
        if ([...beatsSelect.options].some((option) => option.value === saved.beats)) {
            beatsSelect.value = saved.beats;
        }
    } catch (error) {
        console.error("Could not load the track:", error);
    }
}

// Любое изменение дорожки или тональности: запоминаем прежнее состояние и перерисовываем
function change(action) {
    history.push(JSON.stringify({ track, key: currentKey() }));
    history = history.slice(-50);
    action();
    refresh();
}

function refresh() {
    if (!track.length) stopTrack();
    saveTrack();
    renderTrack();
}

function undo() {
    const previous = JSON.parse(history.pop());
    track = previous.track;
    keyTonic.value = previous.key.tonic;
    keyMode.value = previous.key.mode;
    refresh();
}

const pitches = (chord) => chord.midi || midiNotes(chords[chord.root][chord.type]);

// Сдвиг на полутоны сохраняет аппликатуру
function transposed({ root, type, midi }, steps) {
    const result = { root: shiftNote(root, steps), type };
    if (midi) result.midi = midi.map((note) => note + steps);
    return result;
}

function preview(chord) {
    selectChord(chord.root, chord.type);
    getPlayer().strum(pitches(chord), { duration: 0.6, volume: Number(volumeInput.value) });
}

function makeButton(parent, text, onClick, label) {
    const button = element("button", text, parent);
    button.type = "button";
    if (label) {
        button.setAttribute("aria-label", label);
        button.title = label;
    }
    button.addEventListener("click", onClick);
    return button;
}

function transposeChord(index, steps) {
    change(() => (track[index] = transposed(track[index], steps)));
    preview(track[index]);
}

function renderCard(chord, index, analysis) {
    const item = element("li", "", trackList);
    item.className = analysis.status;
    const numeral = element("span", romanNumeral(chord, currentKey()), item);
    numeral.className = "numeral";
    makeButton(item, chordName(chord), () => preview(chord), `Play ${chordName(chord)}`);
    const notes = chords[chord.root][chord.type];
    const degrees = chordDegrees(notes, chord.type);
    const row = element("div", "", item);
    notes.forEach((note, i) => {
        const cell = element("span", note, row);
        cell.className = "chord-note";
        cell.style.color = noteColors[note];
        element("small", degrees[i], cell);
    });
    element("span", analysis.label + (chord.midi ? " · your shape" : ""), item).className = "status";

    const tone = element("div", "", item);
    tone.className = "controls";
    makeButton(tone, "−", () => transposeChord(index, -1), "Chord a semitone down");
    const select = element("select", "", tone);
    select.setAttribute("aria-label", "Chord type");
    Object.keys(chords[chord.root]).forEach((type) => select.add(new Option(type, type, false, type === chord.type)));
    select.addEventListener("change", () => {
        change(() => (track[index] = { root: chord.root, type: select.value }));
        preview(track[index]);
    });
    makeButton(tone, "+", () => transposeChord(index, 1), "Chord a semitone up");

    const order = element("div", "", item);
    order.className = "controls";
    const move = (to) => () => change(() => track.splice(to, 0, ...track.splice(index, 1)));
    makeButton(order, "◀", move(index - 1), "Move left").disabled = index === 0;
    makeButton(order, "▶", move(index + 1), "Move right").disabled = index === track.length - 1;
    makeButton(order, "×", () => change(() => track.splice(index, 1)), `Remove ${chordName(chord)}`);
}

function renderTips(analyses) {
    const list = document.getElementById("track-tips");
    list.innerHTML = "";
    analyzeProgression(track, currentKey()).forEach((tip) => element("li", tip, list));
    analyses.forEach((analysis, index) => {
        if (analysis.status === "ok" && !analysis.suggestions.length) return;
        const item = element("li", "", list);
        item.className = analysis.status;
        element("strong", `${index + 1}. ${chordName(track[index])} — ${analysis.label}. `, item);
        element("span", analysis.text, item);
        const buttons = element("div", "", item);
        analysis.suggestions.forEach((suggestion) => {
            // Совет о разрешении доминанты относится к следующему аккорду
            const target = analysis.status === "ok" ? (index + 1) % track.length : index;
            makeButton(buttons, `Replace #${target + 1} with ${chordName(suggestion)}`, () => {
                change(() => (track[target] = { ...suggestion }));
                preview(suggestion);
            });
        });
    });
    if (track.length && !list.children.length) {
        element("li", "Everything fits the key.", list).className = "ok";
    }
}

function renderPalette(id, list) {
    const container = document.getElementById(id);
    container.innerHTML = "";
    list.forEach((chord) => {
        const button = makeButton(container, chordName(chord), () => {
            change(() => track.push({ ...chord }));
            preview(chord);
        }, `Add ${chordName(chord)} to the progression`);
        element("small", romanNumeral(chord, currentKey()), button);
    });
}

function renderTrack() {
    const key = currentKey();
    const analyses = track.map((_, index) => analyzeChord(track, index, key));
    trackList.innerHTML = "";
    track.forEach((chord, index) => renderCard(chord, index, analyses[index]));
    renderTips(analyses);
    renderPalette("key-chords", keyChords(key, sevenths.checked));
    renderPalette("next-chords", nextChords(track, key));
    renderPalette("color-chords", colorChords(key));
    trackPlayButton.disabled = trackClearButton.disabled = detectButton.disabled = track.length === 0;
    undoButton.disabled = history.length === 0;
    transposeButtons.forEach(([button]) => (button.disabled = false));
}

// Планируем шестнадцатые чуть заранее по часам AudioContext, чтобы темп не плавал
function scheduleSteps() {
    const { context } = player;
    // После долгой паузы (фоновая вкладка) не проигрываем пропущенное разом
    playback.nextTime = Math.max(playback.nextTime, context.currentTime);
    while (playback.nextTime < context.currentTime + 0.2) {
        const beatLength = 60 / clampBpm(bpmInput.value);
        const perChord = Number(beatsSelect.value) * 4;
        if (playback.inChord >= perChord) {
            playback.inChord = 0;
            playback.index += 1;
        }
        playback.index %= track.length; // дорожку могли укоротить во время игры
        const hit = RHYTHMS[rhythmSelect.value](playback.step);
        if (hit) {
            player.strum(pitches(track[playback.index]), {
                start: playback.nextTime,
                duration: Math.max(0.08, Math.min(0.5, hit.length * beatLength)),
                volume: hit.volume,
                up: hit.up,
                destination: playback.output,
            });
        }
        if (playback.inChord === 0) {
            const index = playback.index;
            const delay = (playback.nextTime - context.currentTime) * 1000;
            playback.uiTimers.push(setTimeout(() => showPlaying(index), delay));
        }
        playback.step += 1;
        playback.inChord += 1;
        playback.nextTime += beatLength / 4;
    }
}

function showPlaying(index) {
    if (!track[index]) return;
    [...trackList.children].forEach((item, i) => item.classList.toggle("playing", i === index));
    sendChordToGuitar(track[index].root, track[index].type);
}

function startTrack() {
    const { context } = getPlayer();
    const output = context.createGain();
    output.gain.value = Number(volumeInput.value);
    output.connect(context.destination);
    playback = { output, uiTimers: [], index: 0, step: 0, inChord: 0, nextTime: context.currentTime + 0.05 };
    scheduleSteps();
    playback.timer = setInterval(scheduleSteps, 25);
    trackPlayButton.textContent = "Stop";
}

function stopTrack() {
    if (!playback) return;
    clearInterval(playback.timer);
    playback.uiTimers.forEach(clearTimeout);
    playback.output.disconnect(); // глушим уже запланированные удары
    playback = null;
    trackPlayButton.textContent = "Play Track";
    [...trackList.children].forEach((item) => item.classList.remove("playing"));
    sendChordToGuitar();
}

// MIDI-файл повторяет то, что играет дорожка. Пустая дорожка: выбранный аккорд
function exportMidi() {
    const items = track.length ? track : [{ root: chordSelect.value, type: selectedType }];
    const bpm = clampBpm(bpmInput.value);
    const bytes = buildMidi(items.map(pitches), bpm, Number(beatsSelect.value), rhythmSelect.value);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([bytes], { type: "audio/midi" }));
    const names = items.slice(0, 4).map(({ root, type }) => `${root}-${type}`).join("_");
    link.download = `dnbnc_${names.replace(/#/g, "sharp")}_${bpm}bpm.mid`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

addChordButton.addEventListener("click", () => {
    change(() => track.push({ root: chordSelect.value, type: selectedType }));
});
trackPlayButton.addEventListener("click", () => (playback ? stopTrack() : startTrack()));
trackClearButton.addEventListener("click", () => change(() => (track = [])));
undoButton.addEventListener("click", undo);
detectButton.addEventListener("click", () => change(() => {
    const key = detectKey(track);
    keyTonic.value = key.tonic;
    keyMode.value = key.mode;
}));
// Транспонирование сдвигает и аккорды, и тональность, поэтому ступени не меняются
transposeButtons.forEach(([button, steps]) => button.addEventListener("click", () => change(() => {
    track = track.map((chord) => transposed(chord, steps));
    keyTonic.value = shiftNote(keyTonic.value, steps);
})));
CHROMATIC.forEach((note) => keyTonic.add(new Option(note, note)));
Object.keys(MODES).forEach((mode) => keyMode.add(new Option(mode, mode)));
[keyTonic, keyMode].forEach((select) => {
    let previous;
    select.addEventListener("focus", () => (previous = currentKey()));
    select.addEventListener("change", () => {
        history.push(JSON.stringify({ track, key: previous || currentKey() }));
        previous = currentKey();
        refresh();
    });
});
sevenths.addEventListener("change", renderTrack);
midiButton.addEventListener("click", exportMidi);
Object.keys(RHYTHMS).forEach((name) => rhythmSelect.add(new Option(name, name)));
rhythmSelect.addEventListener("change", saveTrack);
volumeInput.addEventListener("input", () => {
    if (playback) playback.output.gain.value = Number(volumeInput.value);
    saveTrack();
});

function showShapes() {
    renderShapes(shapesInput.value, document.getElementById("shapes-output"),
        (chord) => {
            getPlayer().strum(chord.midi, { duration: 0.9, volume: Number(volumeInput.value) });
            if (chord.type) selectChord(chord.root, chord.type);
        },
        ({ root, type, midi }) => change(() => track.push({ root, type, midi })));
}
shapesInput.addEventListener("input", () => {
    try {
        localStorage.setItem(SHAPES_KEY, shapesInput.value);
    } catch (error) {
        console.error("Could not save the shapes:", error);
    }
    showShapes();
});
bpmInput.addEventListener("change", () => {
    bpmInput.value = clampBpm(bpmInput.value);
    saveTrack();
});
beatsSelect.addEventListener("change", saveTrack);

helpButton.addEventListener("click", () => {
    renderHelp(document.getElementById("help-body"), chords, chordSelect.value, selectedType, (root, type) => {
        helpDialog.close();
        selectChord(root, type);
    });
    helpDialog.showModal();
    helpDialog.scrollTop = 0;
});
document.getElementById("help-close").addEventListener("click", () => helpDialog.close());

document.addEventListener("chords-loaded", () => {
    loadTrack();
    try {
        shapesInput.value = localStorage.getItem(SHAPES_KEY) ?? shapesInput.value;
    } catch (error) {
        console.error("Could not load the shapes:", error);
    }
    showShapes();
    addChordButton.disabled = midiButton.disabled = helpButton.disabled = false;
    renderTrack();
});
