const chordSelect = document.getElementById("chord-select");
const chordButtons = document.getElementById("chord-buttons");
const chordOutput = document.getElementById("chord-output");
const playNotesButton = document.getElementById("play-notes-button");
const playChordButton = document.getElementById("play-chord-button");

const noteColors = {
    C: "#FF4D4D", // Bright Red
    "C#": "#FF6600", // Vivid Orange
    D: "#FF8000", // Bright Orange
    "D#": "#FF9900", // Amber
    E: "#FFFF00", // Bright Yellow
    F: "#99FF00", // Bright Lime Green
    "F#": "#66FF33", // Spring Green
    G: "#33FF66", // Medium Spring Green
    "G#": "#00FF99", // Aquamarine
    A: "#00FFFF", // Cyan
    "A#": "#33AAFF", // Dodger Blue
    B: "#8C9BFF", // Light Blue
};

const noteOrder = Object.keys(noteColors);

let chords = {};
let selectedType = "Major";
let player = null;

const guitarFrame = document.getElementById("guitar-frame");

// Показываем аккорд на грифе (по умолчанию выбранный)
function sendChordToGuitar(root = chordSelect.value, type = selectedType) {
    if (!chords[root]) return;
    const notes = chords[root][type];
    guitarFrame.contentWindow.postMessage(
        { type: "chord", name: `${root} ${t(type)}`, notes, degrees: chordDegrees(notes, type) },
        location.origin
    );
}

window.addEventListener("message", (event) => {
    if (event.source !== guitarFrame.contentWindow || event.origin !== location.origin) return;
    if (event.data.type === "guitar-ready") sendChordToGuitar();
    if (event.data.type === "guitar-height") guitarFrame.style.height = `${event.data.height + 30}px`;
});

async function fetchChords() {
    try {
        const response = await fetch("./chords.json");
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        chords = await response.json();
        populateChordSelect();
        updateChordButtons();
        playNotesButton.disabled = false;
        playChordButton.disabled = false;
        document.dispatchEvent(new Event("chords-loaded"));
    } catch (error) {
        console.error("Error loading chords:", error);
        chordOutput.textContent = t("Could not load chords. Please reload the page.");
    }
}

function populateChordSelect() {
    chordSelect.innerHTML = ""; // Clear existing options
    Object.keys(chords).forEach((chord) => {
        const option = document.createElement("option");
        option.value = chord;
        option.textContent = chord;
        chordSelect.appendChild(option);
    });
}

function updateChordButtons() {
    chordButtons.innerHTML = ""; // Clear existing buttons
    const types = Object.keys(chords[chordSelect.value]);
    // Сохраняем выбранный тип при смене тоники
    if (!types.includes(selectedType)) {
        selectedType = types[0];
    }
    types.forEach((type) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = t(type); // Тип аккорда (например, major, minor)
        button.dataset.type = type;
        button.addEventListener("click", () => {
            selectedType = type;
            updateChordOutput();
        });
        chordButtons.appendChild(button);
    });
    updateChordOutput();
}

function selectedNotes() {
    return chords[chordSelect.value][selectedType];
}

function updateChordOutput() {
    for (const button of chordButtons.children) {
        button.classList.toggle("active", button.dataset.type === selectedType);
    }
    // Каждая нота выделяется своим цветом
    // Октавы совпадают с тем, что играет плеер: от тоники в 3-й октаве вверх
    const notes = selectedNotes();
    const rootIndex = noteOrder.indexOf(notes[0]);
    const degrees = chordDegrees(notes, selectedType);
    const coloredNotes = notes
        .map((note, i) => {
            const octave = noteOrder.indexOf(note) < rootIndex ? 4 : 3;
            return `<span class="chord-note" style="color:${noteColors[note]}">${note}${octave}<small>${degrees[i]}</small></span>`;
        })
        .join(" ");
    chordOutput.innerHTML = `${chordSelect.value} ${t(selectedType)} <span style="color:#00B244">|</span> ${t("Notes:")} ${coloredNotes}`;
    sendChordToGuitar();
}

// AudioContext создаётся один раз и только после клика пользователя
function getPlayer() {
    player = player || new NotesPlayer();
    player.context.resume();
    return player;
}

chordSelect.addEventListener("change", updateChordButtons);
playNotesButton.addEventListener("click", () => getPlayer().playMelody(selectedNotes()));
playChordButton.addEventListener("click", () => getPlayer().playChord(selectedNotes(), -1, 60));

// Initial load
fetchChords();
