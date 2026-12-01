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

let track = []; // [{root, type}]
let playback = null; // {timer, output, uiTimers, index, beat, nextTime}

const clampBpm = (value) => Math.min(240, Math.max(40, parseInt(value, 10) || 120));

function selectChord(root, type) {
    chordSelect.value = root;
    selectedType = type;
    updateChordButtons();
}

function saveTrack() {
    try {
        localStorage.setItem(TRACK_KEY, JSON.stringify({ track, bpm: bpmInput.value, beats: beatsSelect.value }));
    } catch (error) {
        console.error("Could not save the track:", error);
    }
}

function loadTrack() {
    try {
        const saved = JSON.parse(localStorage.getItem(TRACK_KEY));
        if (!saved) return;
        track = saved.track.filter((item) => chords[item.root] && chords[item.root][item.type]);
        bpmInput.value = clampBpm(saved.bpm);
        if ([...beatsSelect.options].some((option) => option.value === saved.beats)) {
            beatsSelect.value = saved.beats;
        }
    } catch (error) {
        console.error("Could not load the track:", error);
    }
}

function renderTrack() {
    trackList.innerHTML = "";
    track.forEach(({ root, type }, index) => {
        const item = document.createElement("li");
        const chordButton = document.createElement("button");
        chordButton.type = "button";
        chordButton.textContent = `${root} ${type}`;
        chordButton.addEventListener("click", () => {
            selectChord(root, type);
            getPlayer().playChord(selectedNotes(), -1);
        });
        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.textContent = "×";
        removeButton.setAttribute("aria-label", `Remove ${root} ${type}`);
        removeButton.addEventListener("click", () => {
            stopTrack();
            track.splice(index, 1);
            saveTrack();
            renderTrack();
        });
        item.append(chordButton, removeButton);
        trackList.appendChild(item);
    });
    trackPlayButton.disabled = trackClearButton.disabled = track.length === 0;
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
            playback.index = (playback.index + 1) % track.length;
        }
        const { root, type } = track[playback.index];
        player.playChord(chords[root][type], -1, 60, Math.min(0.45, beatLength * 0.9), playback.nextTime, playback.output);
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
    [...trackList.children].forEach((item, i) => item.classList.toggle("playing", i === index));
    sendChordToGuitar(track[index].root, track[index].type);
}

function startTrack() {
    const { context } = getPlayer();
    const output = context.createGain();
    output.connect(context.destination);
    playback = { output, uiTimers: [], index: 0, beat: 0, nextTime: context.currentTime + 0.05 };
    scheduleBeats();
    playback.timer = setInterval(scheduleBeats, 50);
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
    const bytes = buildMidi(
        items.map(({ root, type }) => chords[root][type]),
        bpm,
        Number(beatsSelect.value)
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([bytes], { type: "audio/midi" }));
    const names = items.slice(0, 4).map(({ root, type }) => `${root}-${type}`).join("_");
    link.download = `dnbnc_${names.replace(/#/g, "sharp")}_${bpm}bpm.mid`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

addChordButton.addEventListener("click", () => {
    track.push({ root: chordSelect.value, type: selectedType });
    saveTrack();
    renderTrack();
});
trackPlayButton.addEventListener("click", () => (playback ? stopTrack() : startTrack()));
trackClearButton.addEventListener("click", () => {
    stopTrack();
    track = [];
    saveTrack();
    renderTrack();
});
midiButton.addEventListener("click", exportMidi);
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
    addChordButton.disabled = midiButton.disabled = helpButton.disabled = false;
    renderTrack();
});
