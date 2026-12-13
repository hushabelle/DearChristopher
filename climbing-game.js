const climbingGame = (() => {
  const holds = 'ABCDEFGHIJKLMNOPQRST'.split('');
  const routes = 'MI IE MN NO OP NJ OK PL LK KJ FG GH HD IJ FB GC QM RN SO TP QR RS ST'.split(' ');
  const positions = Object.fromEntries(holds.map((hold, index) => [hold, { column: index % 4, row: Math.floor(index / 4) }]));
  const moveLimit = 18;
  const timeLimit = 25;
  const fragileHolds = new Set(['I', 'J', 'N']);

  function movesFor(position, partner, crumbled = []) {
    const moves = routes.flatMap((route) => {
      if (route[0] === position) return [route[1]];
      if (route[1] === position) return [route[0]];
      return [];
    });
    if (partner === 'F' && position === 'E') moves.push('A');
    if (partner === 'F' && position === 'A') moves.push('E');
    if (partner === 'K' && position === 'J') moves.push('F');
    if (partner === 'K' && position === 'F') moves.push('J');
    return moves.filter((hold) => hold !== partner && !crumbled.includes(hold));
  }

  function create({ node, onComplete }) {
    const game = node('section', 'climb-game');
    const instruction = node('p', 'climb-instructions', 'Get both climbers to the stars in 18 moves and 25 seconds. Choose a climber, then tap a glowing hold along the lines. The timer starts with your first move. You have two undos.');
    const boostNote = node('p', 'climb-boost-note', 'To climb a dashed line, put one climber on the gold hold immediately to the right of its lower end. Then move the other climber up the dashed line.');
    const crumbleNote = node('p', 'climb-boost-note', 'Striped holds crumble after a climber leaves them, so neither climber can use them again.');
    const toolbar = node('div', 'climb-toolbar');
    const selector = node('div', 'climb-selectors');
    selector.setAttribute('aria-label', 'Choose a climber');
    const counter = node('p', 'climb-counter');
    counter.setAttribute('aria-live', 'polite');
    const clock = node('p', 'climb-clock');
    const board = node('div', 'climb-board');
    board.setAttribute('role', 'group');
    board.setAttribute('aria-label', 'Climbing wall. Lines show the routes between holds.');
    const status = node('p', 'climb-status');
    status.setAttribute('role', 'status');
    const controls = node('div', 'climb-controls');
    const undo = node('button', 'climb-secondary', 'Undo');
    const restart = node('button', 'climb-secondary', 'Restart');
    undo.type = restart.type = 'button';
    controls.append(undo, restart);
    const climbers = [
      { name: 'Anna', colour: 'anna' },
      { name: 'Christopher', colour: 'chris' },
    ];
    const choices = climbers.map((climber, index) => {
      const button = node('button', `climb-person climb-person-${climber.colour}`, climber.name);
      button.type = 'button';
      button.addEventListener('click', () => { active = index; draw(); });
      selector.append(button);
      return button;
    });
    const stats = node('div', 'climb-stats');
    stats.append(counter, clock);
    toolbar.append(selector, stats);
    const left = (column) => 12.5 + column * 25;
    const top = (row) => 10 + row * 20;
    function line(from, to, boosted = false) {
      const start = positions[from];
      const end = positions[to];
      const dx = left(end.column) - left(start.column);
      const dy = top(end.row) - top(start.row);
      const segment = node('span', `climb-route${boosted ? ' climb-route-boost' : ''}`);
      segment.setAttribute('aria-hidden', 'true');
      segment.style.left = `${left(start.column)}%`;
      segment.style.top = `${top(start.row)}%`;
      segment.style.width = `${Math.hypot(dx, dy)}%`;
      segment.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
      board.append(segment);
    }
    routes.forEach((route) => line(route[0], route[1]));
    line('E', 'A', true);
    line('J', 'F', true);
    const buttons = new Map();
    let state = { locations: ['Q', 'T'], moves: 0, crumbled: [] };
    let history = [];
    let undosRemaining = 2;
    let active = 0;
    let finished = false;
    let winOverlay;
    let deadline = null;
    let timer = null;
    function stopTimer() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    }
    function startTimer() {
      if (deadline !== null) return;
      deadline = Date.now() + timeLimit * 1000;
      timer = setInterval(() => {
        if (!game.isConnected) { stopTimer(); return; }
        draw();
      }, 250);
    }
    for (const hold of holds) {
      const button = node('button', 'climb-hold');
      const point = positions[hold];
      button.type = 'button';
      button.style.left = `${left(point.column)}%`;
      button.style.top = `${top(point.row)}%`;
      if (hold === 'A' || hold === 'D') button.classList.add('climb-finish');
      if (hold === 'F' || hold === 'K') button.classList.add('climb-boost-hold');
      if (fragileHolds.has(hold)) button.classList.add('climb-fragile');
      button.addEventListener('click', () => {
        if (finished) return;
        if (deadline !== null && Date.now() >= deadline) { draw(); return; }
        const occupant = state.locations.indexOf(hold);
        if (occupant !== -1) { active = occupant; draw(); return; }
        if (state.moves >= moveLimit || !movesFor(state.locations[active], state.locations[1 - active], state.crumbled).includes(hold)) return;
        startTimer();
        history.push({ locations: [...state.locations], moves: state.moves, crumbled: [...state.crumbled] });
        if (fragileHolds.has(state.locations[active])) state.crumbled.push(state.locations[active]);
        state.locations[active] = hold;
        state.moves++;
        draw();
      });
      board.append(button);
      buttons.set(hold, button);
    }
    function draw() {
      const won = state.locations.includes('A') && state.locations.includes('D');
      const secondsLeft = deadline === null ? timeLimit : Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      const timedOut = secondsLeft === 0;
      const remaining = moveLimit - state.moves;
      finished = won || timedOut;
      if (finished) stopTimer();
      const reachable = finished || !remaining ? [] : movesFor(state.locations[active], state.locations[1 - active], state.crumbled);
      choices.forEach((button, index) => button.setAttribute('aria-pressed', String(index === active)));
      counter.textContent = `${remaining} ${remaining === 1 ? 'move' : 'moves'} left`;
      clock.textContent = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;
      clock.setAttribute('aria-label', `${secondsLeft} seconds remaining`);
      clock.classList.toggle('is-low', secondsLeft <= 15);
      for (const [hold, button] of buttons) {
        const occupant = state.locations.indexOf(hold);
        button.replaceChildren();
        button.classList.toggle('is-reachable', reachable.includes(hold));
        button.classList.toggle('is-occupied', occupant !== -1);
        button.classList.toggle('is-crumbled', state.crumbled.includes(hold));
        button.disabled = finished || state.crumbled.includes(hold) || (!remaining && occupant === -1);
        let label = `Hold ${hold}`;
        if (hold === 'A' || hold === 'D') label += ', top hold';
        if (hold === 'F' || hold === 'K') label += ', boost position';
        if (fragileHolds.has(hold)) label += state.crumbled.includes(hold) ? ', crumbled' : ', crumbles after use';
        if (occupant !== -1) {
          const climber = climbers[occupant];
          const marker = node('span', `climb-marker climb-marker-${climber.colour}`);
          marker.setAttribute('aria-hidden', 'true');
          button.append(marker);
          label += `, ${climber.name}`;
        } else if (reachable.includes(hold)) label += ', reachable';
        button.setAttribute('aria-label', label);
      }
      undo.textContent = `Undo (${undosRemaining} left)`;
      undo.disabled = !history.length || finished || !undosRemaining;
      status.textContent = won ? 'You both made it to the top! ♡' : timedOut ? 'Time’s up! Restart and try again.' : !remaining ? (undosRemaining ? 'Out of moves! Undo or try again.' : 'Out of moves! Restart and try again.') : '';
      if (won && !winOverlay) {
        winOverlay = node('div', 'climb-win-overlay');
        const heading = node('strong', 'climb-win-heading', 'You did it! ✨');
        const message = node('p', 'climb-win-message', 'You both made it to the top! ♡');
        const next = node('button', 'action climb-open', 'Open day 14');
        next.type = 'button';
        next.addEventListener('click', onComplete);
        winOverlay.append(heading, message, next);
        board.append(winOverlay);
        next.focus({ preventScroll: true });
      }
    }
    undo.addEventListener('click', () => {
      if (!history.length || finished || !undosRemaining) return;
      state = history.pop();
      undosRemaining--;
      draw();
    });
    restart.addEventListener('click', () => {
      stopTimer();
      deadline = null;
      state = { locations: ['Q', 'T'], moves: 0, crumbled: [] };
      history = [];
      undosRemaining = 2;
      active = 0;
      finished = false;
      winOverlay?.remove();
      winOverlay = null;
      draw();
    });
    game.append(instruction, boostNote, crumbleNote, toolbar, board, controls, status);
    draw();
    return game;
  }
  return { create, movesFor, moveLimit };
})();
