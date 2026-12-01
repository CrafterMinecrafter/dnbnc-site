// Поле ввода аккордов как редактор кода: подсветка и список автодополнения, как в VS Code

const SHORT_TYPES = {
    "Major": "", "Minor": "m", "7th": "7", "Maj7": "maj7", "Min7": "m7", "Sus2": "sus2", "Sus4": "sus4",
    "Diminished": "dim", "Augmented": "aug", "Dim7": "dim7", "m7b5": "m7b5", "Add9": "add9", "6th": "6", "5": "5",
};
const shortName = ({ root, type }) => root + SHORT_TYPES[type];
const SEPARATORS = /[\s,;|–—]/;

/**
 * @param {Object} options
 * @param {HTMLInputElement} options.input - Text field.
 * @param {HTMLElement} options.highlight - Layer under the field with coloured text.
 * @param {HTMLElement} options.list - Dropdown (listbox).
 * @param {Function} options.getKey - Returns the selected key.
 * @param {Function} options.getTrack - Returns the current progression.
 * @param {Object} options.colors - Colour of every note.
 */
function setupCompletion({ input, highlight, list, getKey, getTrack, colors }) {
    let items = [];
    let active = 0;

    // Границы слова, в котором стоит курсор
    function currentToken() {
        const end = input.selectionStart;
        let start = end;
        while (start > 0 && !SEPARATORS.test(input.value[start - 1])) start--;
        let stop = end;
        while (stop < input.value.length && !SEPARATORS.test(input.value[stop])) stop++;
        return { start, stop, text: input.value.slice(start, end) };
    }

    function chordItem(chord, kind, insert) {
        const key = getKey();
        const numeral = romanNumeral(chord, key);
        const notes = CHORD_INTERVALS[chord.type].map((step) => shiftNote(chord.root, step)).join(" ");
        return { kind, insert, detail: `${insert === numeral ? shortName(chord) : numeral}  ·  ${notes}` };
    }

    // Все варианты по порядку важности: следующий, тональность, краски, прогрессии, остальные
    function allItems() {
        const key = getKey();
        // Учитываем уже набранные, но ещё не добавленные аккорды
        const typed = parseProgression(input.value.slice(0, currentToken().start), key).chords;
        const ordered = [
            ...nextChords([...getTrack(), ...typed], key).map((chord) => [chord, "next"]),
            ...keyChords(key, false).map((chord) => [chord, "key"]),
            ...keyChords(key, true).map((chord) => [chord, "key"]),
            ...colorChords(key).map((chord) => [chord, "colour"]),
        ];
        const result = [];
        ordered.forEach(([chord, kind]) => {
            result.push(chordItem(chord, kind, shortName(chord)));
            result.push(chordItem(chord, kind, romanNumeral(chord, key)));
        });
        PRESETS.forEach(([name, steps]) => {
            const chords = presetChords(steps, key).map(shortName).join(" ");
            result.push({ kind: "snippet", insert: chords, label: t(name), search: `${name} ${t(name)}`, detail: chords });
        });
        CHROMATIC.forEach((root) => Object.keys(SHORT_TYPES).forEach((type) => {
            result.push(chordItem({ root, type }, "other", shortName({ root, type })));
        }));
        const seen = new Set();
        return result.filter((item) => !seen.has(item.insert) && seen.add(item.insert));
    }

    function matches(item, text) {
        if (!text) return item.kind !== "other";
        // Регистр важен: i и I — разные ступени. Первую букву ноты можно писать маленькой
        const note = /^[a-g]/.test(text) ? text[0].toUpperCase() + text.slice(1) : text;
        const typed = text.replace(/^b(?=[ivIV])/, "♭").replace(/^#(?=[ivIV])/, "♯");
        if (item.insert.startsWith(typed) || item.insert.startsWith(note)) return true;
        return item.kind === "snippet" && text.length > 1 && item.search.toLowerCase().includes(text.toLowerCase());
    }

    function open(force = false) {
        const { text } = currentToken();
        const found = allItems().filter((item) => matches(item, text));
        // Точное совпадение первым
        found.sort((a, b) => (b.insert === text) - (a.insert === text));
        items = found.slice(0, 60);
        active = 0;
        if (!items.length || (!force && document.activeElement !== input)) {
            close();
            return;
        }
        draw(text);
    }

    function draw(text) {
        const letters = { next: "→", key: "K", colour: "C", snippet: "{}", other: "♪" };
        const titles = { next: "Good next chord", key: "In key", colour: "Colour", snippet: "Progression", other: "Chord" };
        list.innerHTML = "";
        items.forEach((item, i) => {
            const row = element("li", "", list);
            row.id = `completion-${i}`;
            row.setAttribute("role", "option");
            const icon = element("span", letters[item.kind], row);
            icon.className = `icon ${item.kind}`;
            icon.title = t(titles[item.kind]);
            const name = element("span", "", row);
            name.className = "name";
            const label = item.label || item.insert;
            const prefix = text && label.toLowerCase().startsWith(text.toLowerCase()) ? text.length : 0;
            if (prefix) element("b", label.slice(0, prefix), name);
            name.append(label.slice(prefix));
            element("span", item.detail, row).className = "detail";
            // mousedown, чтобы поле не потеряло фокус раньше выбора
            row.addEventListener("mousedown", (event) => {
                event.preventDefault();
                accept(i);
            });
        });
        list.hidden = false;
        input.setAttribute("aria-expanded", "true");
        select(0);
    }

    function select(index) {
        active = (index + items.length) % items.length;
        [...list.children].forEach((row, i) => row.setAttribute("aria-selected", String(i === active)));
        input.setAttribute("aria-activedescendant", `completion-${active}`);
        list.children[active].scrollIntoView({ block: "nearest" });
    }

    function close() {
        list.hidden = true;
        input.setAttribute("aria-expanded", "false");
        input.removeAttribute("aria-activedescendant");
    }

    function accept(index) {
        const { start, stop } = currentToken();
        const rest = input.value.slice(stop).replace(/^\s+/, "");
        const head = `${input.value.slice(0, start)}${items[index].insert} `;
        input.value = head + rest;
        input.setSelectionRange(head.length, head.length);
        close();
        paint();
    }

    // Подсветка синтаксиса: нота своим цветом, ступени и суффиксы, ошибки волнистой чертой
    function paint() {
        highlight.innerHTML = "";
        const key = getKey();
        input.value.split(/([\s,;|–—]+)/).forEach((part, i) => {
            if (!part) return;
            const span = element("span", "", highlight);
            if (i % 2) {
                span.textContent = part;
                span.className = "separator";
                return;
            }
            const roman = parseRoman(part, key);
            const chord = roman || parseChordName(part);
            if (!chord) {
                span.textContent = part;
                span.className = "unknown";
                return;
            }
            const head = (roman ? /^[b♭#♯♮]?[ivIV]+/ : /^[A-Ga-g][#♯b♭]?/).exec(part)[0];
            const main = element("span", head, span);
            if (roman) main.className = "roman";
            else main.style.color = colors[chord.root];
            element("span", part.slice(head.length), span).className = "suffix";
        });
        highlight.scrollLeft = input.scrollLeft;
    }

    input.addEventListener("input", () => {
        paint();
        open();
    });
    input.addEventListener("focus", () => open());
    input.addEventListener("click", () => open());
    input.addEventListener("blur", close);
    input.addEventListener("scroll", () => (highlight.scrollLeft = input.scrollLeft));
    input.addEventListener("keyup", () => (highlight.scrollLeft = input.scrollLeft));
    input.addEventListener("keydown", (event) => {
        if (event.ctrlKey && event.code === "Space") {
            event.preventDefault();
            open(true);
            return;
        }
        if (list.hidden) return;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            select(active + (event.key === "ArrowDown" ? 1 : -1));
        } else if (event.key === "Escape") {
            event.preventDefault();
            close();
        } else if ((event.key === "Tab" && !event.shiftKey && currentToken().text) || event.key === "Enter") {
            const { text } = currentToken();
            // Enter на пустом или уже полном слове отправляет форму
            if (event.key === "Enter" && (!text || items[active].insert === text)) {
                close();
                return;
            }
            event.preventDefault();
            accept(active);
        }
    });

    return { paint, close };
}
