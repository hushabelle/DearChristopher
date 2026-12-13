const birthdayCrossword = (() => {
  const letters = (text) => text.toUpperCase().replace(/[^A-Z]/g, "");
  const keyFor = (row, column) => `${row}:${column}`;

  function makeBoard(words, state, onSolved, node) {
    const cells = new Map();
    let width = 0;
    let height = 0;
    let number = 0;
    const entries = [...words].sort((a, b) => a.row - b.row || a.column - b.column);
    for (const entry of entries) {
      const answer = letters(entry.answer);
      const start = keyFor(entry.row, entry.column);
      if (!cells.get(start)?.number) number++;
      entry.number = number;
      entry.cells = [...answer].map((letter, index) => {
        const row = entry.row + (entry.direction === "down" ? index : 0);
        const column = entry.column + (entry.direction === "across" ? index : 0);
        const key = keyFor(row, column);
        const cell = cells.get(key) || { key, row, column, letter, entries: [] };
        if (cell.letter !== letter) throw new Error("Conflicting crossword letters");
        if (!index) cell.number = entry.number;
        cell.entries.push(entry);
        cells.set(key, cell);
        width = Math.max(width, column + 1);
        height = Math.max(height, row + 1);
        return cell;
      });
    }

    const board = node("section", "birthday-crossword");
    const heading = node("h3", "birthday-crossword-heading", "Birthday crossword");
    heading.tabIndex = -1;
    const currentClue = node("p", "birthday-current-clue");
    currentClue.setAttribute("aria-live", "polite");
    const grid = node("div", "birthday-crossword-grid");
    grid.style.setProperty("--crossword-columns", width);
    grid.style.setProperty("--crossword-rows", height);
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", "Crossword grid");
    const status = node("p", "birthday-crossword-status");
    status.setAttribute("role", "status");
    const check = node("button", "action", "Check crossword");
    check.type = "button";
    let active = entries[0];

    function activate(entry) {
      active = entry;
      currentClue.textContent = `${entry.number} ${entry.direction} · ${entry.clue}`;
      for (const cell of cells.values()) {
        cell.tile.classList.toggle("active", cell.entries.includes(entry));
      }
      for (const clue of entries) {
        clue.button.setAttribute("aria-pressed", String(clue === entry));
      }
    }

    function setLetter(cell, value) {
      cell.input.value = value;
      state[cell.key] = value;
      status.textContent = "";
    }

    for (const cell of cells.values()) {
      const tile = node("div", "birthday-crossword-cell");
      tile.style.gridArea = `${cell.row + 1} / ${cell.column + 1}`;
      if (cell.number) {
        const label = node("span", "birthday-cell-number", String(cell.number));
        label.setAttribute("aria-hidden", "true");
        tile.append(label);
      }
      const input = node("input");
      input.type = "text";
      input.autocomplete = "off";
      input.autocapitalize = "characters";
      input.spellcheck = false;
      input.value = state[cell.key] || "";
      const cellLabel = cell.entries.map((entry) => (
        `${entry.number} ${entry.direction}, letter ${entry.cells.indexOf(cell) + 1} of ${entry.cells.length}`
      )).join(", ");
      input.setAttribute("aria-label", cellLabel);
      cell.tile = tile;
      cell.input = input;
      input.addEventListener("focus", () => {
        if (!cell.entries.includes(active)) activate(cell.entries[0]);
        input.select();
      });
      function insert(text) {
        const value = letters(text);
        const word = active.cells;
        const index = word.indexOf(cell);
        if (!value) {
          setLetter(cell, "");
          return;
        }
        const targetCells = word.slice(index, index + value.length);
        targetCells.forEach((target, offset) => setLetter(target, value[offset]));
        word[index + targetCells.length]?.input.focus();
      }
      input.addEventListener("input", (event) => insert(event.data ?? input.value));
      input.addEventListener("paste", (event) => {
        event.preventDefault();
        if (state.solved) return;
        insert(event.clipboardData.getData("text"));
      });
      input.addEventListener("keydown", (event) => {
        if (event.key === "Backspace" && !state.solved && !input.value) {
          const previous = active.cells[active.cells.indexOf(cell) - 1];
          if (previous) {
            event.preventDefault();
            setLetter(previous, "");
            previous.input.focus();
          }
        }
        const offsets = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
        const offset = offsets[event.key];
        if (!offset) return;
        const [dr, dc] = offset;
        const next = cells.get(keyFor(cell.row + dr, cell.column + dc));
        if (!next) return;
        event.preventDefault();
        const direction = dr ? "down" : "across";
        const word = cell.entries.find((entry) => entry.direction === direction && entry.cells.includes(next));
        if (word) activate(word);
        next.input.focus();
      });
      tile.append(input);
      grid.append(tile);
    }

    const clues = node("div", "birthday-crossword-clues");
    for (const direction of ["across", "down"]) {
      const group = node("section", "birthday-clue-group");
      group.append(node("h4", "", direction === "across" ? "Across" : "Down"));
      for (const entry of entries.filter((word) => word.direction === direction)) {
        const clue = node("button", "birthday-clue", `${entry.number} · ${entry.clue}`);
        clue.type = "button";
        clue.addEventListener("click", () => {
          activate(entry);
          const firstBlank = entry.cells.find((cell) => !cell.input.value);
          (firstBlank || entry.cells[0]).input.focus();
        });
        entry.button = clue;
        group.append(clue);
      }
      clues.append(group);
    }
    function complete(celebrate) {
      state.solved = true;
      for (const cell of cells.values()) cell.input.readOnly = true;
      check.hidden = true;
      status.textContent = "You solved it! Happy birthday! ♡";
      status.classList.add("code-puzzle-success");
      if (celebrate) onSolved();
    }
    check.addEventListener("click", () => {
      const filled = [...cells.values()];
      if (filled.some((cell) => !cell.input.value)) {
        status.textContent = "There are still a few blanks to fill.";
      } else if (filled.some((cell) => cell.input.value !== cell.letter)) {
        status.textContent = "Almost! Give the clues another look.";
      } else {
        complete(true);
      }
    });
    const message = node("p", "modal-message", "Hi sweet boy, I thought for your birthday I'd make this crossword filled with words and phrases that are special to us. I love how we bounce off each other and how easily we turn the silliest moments into our own inside jokes. All these clues remind me just how well we fit together, and how much fun we have being ourselves with each other");
    board.append(heading, currentClue, grid, check, status, clues, message);
    activate(entries[0]);
    if (state.solved) complete(false);
    return { board, heading };
  }

  function makeDoor(node, onOpen) {
    const door = node("button", "door gift-gold birthday-door available");
    door.type = "button";
    door.id = "birthday-door";
    door.setAttribute("aria-label", "Open your birthday crossword");
    const label = node("span", "birthday-door-label", "Birthday");
    const verticalRibbon = node("span", "birthday-ribbon birthday-ribbon-vertical");
    const horizontalRibbon = node("span", "birthday-ribbon birthday-ribbon-horizontal");
    verticalRibbon.setAttribute("aria-hidden", "true");
    horizontalRibbon.setAttribute("aria-hidden", "true");
    const bow = node("span", "gift-bow");
    bow.setAttribute("aria-hidden", "true");
    bow.append(node("span", "gift-bow-knot"));
    door.append(verticalRibbon, horizontalRibbon, bow, label);
    door.addEventListener("click", onOpen);
    return door;
  }

  async function revealDoor(door, sparkle) {
    door.scrollIntoView({ block: "nearest", inline: "nearest" });
    door.classList.add("is-revealing");
    const burst = setTimeout(() => {
      if (door.isConnected) sparkle(door);
    }, 260);
    await new Promise((resolve) => setTimeout(resolve, 1300));
    clearTimeout(burst);
    door.classList.remove("is-revealing");
  }

  function makePuzzle({ node, load, state, onSolved }) {
    const section = node("section", "birthday-surprise");
    const status = node("p", "birthday-door-status");
    status.setAttribute("role", "status");
    const retry = node("button", "action", "Try again");
    retry.type = "button";
    section.append(status, retry);
    async function start() {
      retry.hidden = true;
      status.textContent = "Getting your crossword ready…";
      try {
        const words = await load();
        if (!section.isConnected) return;
        if (!Array.isArray(words) || !words.length) throw new Error("Crossword has no clues");
        const { board, heading } = makeBoard(words, state, onSolved, node);
        section.replaceChildren(board);
        heading.focus();
      } catch {
        retry.hidden = false;
        status.textContent = "The crossword couldn’t load.";
      }
    }
    retry.addEventListener("click", start);
    return { element: section, start };
  }

  return { makeDoor, makePuzzle, revealDoor };
})();
