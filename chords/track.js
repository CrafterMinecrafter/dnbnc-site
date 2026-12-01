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

const volumeInput = document.getElementById("volume");
const shapesInput = document.getElementById("shapes-input");
const SHAPES_KEY = "dnbncShapes";

let track = []; // [{root, type, midi?}] — midi хранит аппликатуру из распознавателя
let history = []; // прежние состояния для Undo
let openOptions = null; // {index, chord} — аккорд, для которого открыт подбор
const typeInput = document.getElementById("type-input");
let playback = null; // {timer, output, uiTimers, index, beat, nextTime}
const followKey = document.getElementById("follow-key");
let shownKey = null; // тональность, в которой сейчас нарисована дорожка

const currentKey = () => ({ tonic: keyTonic.value, mode: keyMode.value });
const clampBpm = (value) => Math.min(240, Math.max(40, parseInt(value, 10) || 120));

function selectChord(root, type) {
    chordSelect.value = root;
    selectedType = type;
    updateChordButtons();
}

function saveTrack() {
    try {
        localStorage.setItem(TRACK_KEY, JSON.stringify({ track, bpm: bpmInput.value, beats: beatsSelect.value, key: currentKey(), volume: volumeInput.value, follow: followKey.checked }));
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
        followKey.checked = saved.follow === true;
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
    // Ступень можно переписать: принимается и ступень, и название аккорда
    const numeral = element("input", "", item);
    numeral.className = "numeral";
    numeral.value = romanNumeral(chord, currentKey());
    numeral.spellcheck = false;
    numeral.setAttribute("aria-label", t("Degree or chord name of #{0}", index + 1));
    numeral.title = t("Type a degree or a chord name and press Enter");
    numeral.addEventListener("change", () => {
        const typed = parseChordInput(numeral.value, currentKey());
        if (!typed) {
            numeral.classList.add("invalid");
            return;
        }
        change(() => (track[index] = typed));
        preview(typed);
    });
    makeButton(item, chordName(chord), () => preview(chord), t("Play {0}", chordName(chord)));
    const notes = chords[chord.root][chord.type];
    const degrees = chordDegrees(notes, chord.type);
    const row = element("div", "", item);
    notes.forEach((note, i) => {
        const cell = element("span", note, row);
        cell.className = "chord-note";
        cell.style.color = noteColors[note];
        element("small", degrees[i], cell);
    });
    element("span", analysis.label + (chord.midi ? ` · ${t("your shape")}` : ""), item).className = "status";

    const tone = element("div", "", item);
    tone.className = "controls";
    makeButton(tone, "−", () => transposeChord(index, -1), t("Chord a semitone down"));
    const select = element("select", "", tone);
    select.setAttribute("aria-label", t("Chord type"));
    Object.keys(chords[chord.root]).forEach((type) => select.add(new Option(t(type), type, false, type === chord.type)));
    select.addEventListener("change", () => {
        change(() => (track[index] = { root: chord.root, type: select.value }));
        preview(track[index]);
    });
    makeButton(tone, "+", () => transposeChord(index, 1), t("Chord a semitone up"));

    const order = element("div", "", item);
    order.className = "controls";
    const move = (to) => () => change(() => track.splice(to, 0, ...track.splice(index, 1)));
    makeButton(order, "◀", move(index - 1), t("Move left")).disabled = index === 0;
    makeButton(order, "▶", move(index + 1), t("Move right")).disabled = index === track.length - 1;
    makeButton(order, "×", () => change(() => track.splice(index, 1)), t("Remove {0}", chordName(chord)));
    makeButton(item, t("Fitting chords"), () => {
        openOptions = openOptions && openOptions.chord === chord ? null : { index, chord };
        renderOptions();
        document.getElementById("chord-options").scrollIntoView({ block: "nearest" });
    });
}

// Панель подбора: чем заменить аккорд и что вставить после него
function renderOptions() {
    const panel = document.getElementById("chord-options");
    panel.innerHTML = "";
    // Аккорд изменили, удалили или переставили — панель закрывается
    if (openOptions && track[openOptions.index] !== openOptions.chord) openOptions = null;
    panel.hidden = !openOptions;
    if (!openOptions) return;
    const { index, chord } = openOptions;
    const key = currentKey();
    [["Replace", false], ["Insert after", true]].forEach(([title, insert]) => {
        element("h4", `${t(title)} #${index + 1} ${chordName(chord)}`, panel);
        const found = chordOptions(track, index, key, insert);
        [["In key", found.ok], ["Colour", found.color]].forEach(([group, list]) => {
            if (!list.length) return;
            const row = element("div", "", panel);
            row.className = "row palette";
            element("span", `${t(group)}:`, row);
            list.forEach(({ chord: option, label }) => {
                const button = makeButton(row, chordName(option), () => {
                    openOptions = null;
                    change(() => track.splice(insert ? index + 1 : index, insert ? 0 : 1, { ...option }));
                    preview(option);
                }, label);
                element("small", romanNumeral(option, key), button);
            });
        });
    });
}

function renderPresets() {
    const container = document.getElementById("presets");
    container.innerHTML = "";
    PRESETS.forEach(([name, steps]) => {
        const list = presetChords(steps, currentKey());
        const button = makeButton(container, t(name), () => {
            change(() => track.push(...list));
        }, t("Add {0}", list.map(chordName).join(", ")));
        const short = { "Major": "", "Minor": "m", "7th": "7", "Maj7": "maj7", "Min7": "m7" };
        element("small", list.map(({ root, type }) => root + short[type]).join(" "), button);
    });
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
            makeButton(buttons, t("Replace #{0} with {1}", target + 1, chordName(suggestion)), () => {
                change(() => (track[target] = { ...suggestion }));
                preview(suggestion);
            });
        });
    });
    if (track.length && !list.children.length) {
        element("li", t("Everything fits the key."), list).className = "ok";
    }
}

function renderPalette(id, list) {
    const container = document.getElementById(id);
    container.innerHTML = "";
    list.forEach((chord) => {
        const button = makeButton(container, chordName(chord), () => {
            change(() => track.push({ ...chord }));
            preview(chord);
        }, t("Add {0} to the progression", chordName(chord)));
        element("small", romanNumeral(chord, currentKey()), button);
    });
}

function renderTrack() {
    const key = currentKey();
    shownKey = key;
    const analyses = track.map((_, index) => analyzeChord(track, index, key));
    trackList.innerHTML = "";
    track.forEach((chord, index) => renderCard(chord, index, analyses[index]));
    renderTips(analyses);
    renderOptions();
    renderPresets();
    renderPalette("key-chords", keyChords(key, sevenths.checked));
    renderPalette("next-chords", nextChords(track, key));
    renderPalette("color-chords", colorChords(key));
    trackPlayButton.disabled = trackClearButton.disabled = detectButton.disabled = track.length === 0;
    undoButton.disabled = history.length === 0;
    transposeButtons.forEach(([button]) => (button.disabled = false));
    document.getElementById("type-button").disabled = false;
}

// Планируем удары чуть заранее по часам AudioContext, чтобы темп не плавал
function scheduleBeats() {
    const { context } = player;
    // После долгой паузы (фоновая вкладка) не проигрываем пропущенное разом
    playback.nextTime = Math.max(playback.nextTime, context.currentTime);
    while (playback.nextTime < context.currentTime + 0.2) {
        const beatLength = 60 / clampBpm(bpmInput.value);
        if (playback.beat >= Number(beatsSelect.value)) {
            playback.beat = 0;
            playback.index += 1;
        }
        playback.index %= track.length; // дорожку могли укоротить во время игры
        player.strum(pitches(track[playback.index]), {
            start: playback.nextTime,
            duration: Math.min(0.45, beatLength * 0.9),
            destination: playback.output,
        });
        if (playback.beat === 0) {
            const index = playback.index;
            const delay = (playback.nextTime - context.currentTime) * 1000;
            playback.uiTimers.push(setTimeout(() => showPlaying(index), delay));
        }
        playback.beat += 1;
        playback.nextTime += beatLength;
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
    playback = { output, uiTimers: [], index: 0, beat: 0, nextTime: context.currentTime + 0.05 };
    scheduleBeats();
    playback.timer = setInterval(scheduleBeats, 50);
    trackPlayButton.textContent = t("Stop");
}

function stopTrack() {
    if (!playback) return;
    clearInterval(playback.timer);
    playback.uiTimers.forEach(clearTimeout);
    playback.output.disconnect(); // глушим уже запланированные удары
    playback = null;
    trackPlayButton.textContent = t("Play Track");
    [...trackList.children].forEach((item) => item.classList.remove("playing"));
    sendChordToGuitar();
}

// MIDI-файл повторяет то, что играет дорожка. Пустая дорожка: выбранный аккорд
function exportMidi() {
    const items = track.length ? track : [{ root: chordSelect.value, type: selectedType }];
    const bpm = clampBpm(bpmInput.value);
    const bytes = buildMidi(items.map(pitches), bpm, Number(beatsSelect.value));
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
Object.keys(MODES).forEach((mode) => keyMode.add(new Option(t(mode), mode)));
[keyTonic, keyMode].forEach((select) => select.addEventListener("change", () => {
    const from = shownKey || currentKey();
    history.push(JSON.stringify({ track, key: from }));
    if (followKey.checked) {
        track = track.map((chord) => moveToKey(chord, from, currentKey()));
    }
    refresh();
}));
followKey.addEventListener("change", saveTrack);
sevenths.addEventListener("change", renderTrack);
midiButton.addEventListener("click", exportMidi);
document.getElementById("type-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!Object.keys(chords).length) return;
    const { chords: typed, unknown } = parseProgression(typeInput.value, currentKey());
    if (typed.length) change(() => track.push(...typed));
    // Нераспознанное остаётся в поле, чтобы исправить
    typeInput.value = unknown.join(" ");
    document.getElementById("type-message").textContent = unknown.length
        ? t("Added {0}. Not recognised: {1}", typed.length, unknown.join(", "))
        : t("Added {0}: {1}", typed.length, typed.map(chordName).join(", "));
});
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
    const names = document.getElementById("chord-names");
    CHROMATIC.forEach((root) => ["", "m", "7", "maj7", "m7", "sus2", "sus4", "dim", "m7b5", "add9", "6", "5"]
        .forEach((suffix) => names.appendChild(new Option(root + suffix))));
    try {
        shapesInput.value = localStorage.getItem(SHAPES_KEY) ?? shapesInput.value;
    } catch (error) {
        console.error("Could not load the shapes:", error);
    }
    showShapes();
    addChordButton.disabled = midiButton.disabled = helpButton.disabled = false;
    renderTrack();
});
