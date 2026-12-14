const pianoMemory = (() => {
  function create({ node, onComplete }) {
    const game = node('section', 'piano-memory');
    const instructions = node('p', 'piano-memory-intro', 'Watch the keys, then tap them back in the same order. There are six rounds of seven keys, with a new sequence each time. You have two lives for the whole game.');
    const panel = node('div', 'piano-memory-panel');
    const stats = node('div', 'piano-memory-stats');
    const roundLabel = node('span', 'piano-memory-round');
    const livesLabel = node('span', 'piano-memory-lives');
    stats.append(roundLabel, livesLabel);
    const keyboard = node('div', 'piano-memory-keys');
    keyboard.setAttribute('role', 'group');
    keyboard.setAttribute('aria-label', 'Piano keys');
    const keys = Array.from({ length: 5 }, (_, index) => {
      const key = node('button', 'piano-memory-key');
      key.type = 'button';
      key.disabled = true;
      key.setAttribute('aria-label', `Piano key ${index + 1}`);
      keyboard.append(key);
      return key;
    });
    const status = node('p', 'piano-memory-status', 'Ready? Watch carefully!');
    status.setAttribute('role', 'status');
    const actions = node('div', 'piano-memory-actions');
    const start = node('button', 'piano-memory-primary', 'Start game');
    const restart = node('button', 'piano-memory-secondary', 'Start again');
    const open = node('button', 'piano-memory-primary', 'Open day 15');
    start.type = restart.type = open.type = 'button';
    restart.hidden = true;
    open.hidden = true;
    actions.append(start, restart, open);
    panel.append(stats, keyboard, status, actions);
    game.append(instructions, panel);

    const sequenceLength = 7;
    const totalRounds = 6;
    let sequence = [];
    let round = 1;
    let inputIndex = 0;
    let lives = 2;
    let phase = 'ready';
    let generation = 0;
    const pause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
    function setInput(enabled) { keys.forEach((key) => { key.disabled = !enabled; }); }
    function clearKeys() { keys.forEach((key) => key.classList.remove('is-lit')); }
    function updateStats() {
      roundLabel.textContent = phase === 'ready' ? 'Ready to play' : `Round ${round} of ${totalRounds} · ${sequenceLength} keys`;
      livesLabel.textContent = `${'♥ '.repeat(lives)}${'♡ '.repeat(2 - lives)}`.trim();
      livesLabel.setAttribute('aria-label', `${lives} ${lives === 1 ? 'life' : 'lives'} left`);
    }
    function newKey() {
      const random = new Uint8Array(1);
      do { crypto.getRandomValues(random); } while (random[0] >= 256 - (256 % keys.length));
      return random[0] % keys.length;
    }
    async function playSequence() {
      const run = ++generation;
      phase = 'watching';
      inputIndex = 0;
      setInput(false);
      clearKeys();
      updateStats();
      status.textContent = 'Watch the keys…';
      await pause(650);
      for (let i = 0; i < sequenceLength; i++) {
        if (run !== generation || phase !== 'watching') return;
        keys[sequence[i]].classList.add('is-lit');
        await pause(500);
        if (run !== generation || phase !== 'watching') return;
        keys[sequence[i]].classList.remove('is-lit');
        await pause(230);
      }
      if (run !== generation || phase !== 'watching') return;
      phase = 'input';
      setInput(true);
      status.textContent = 'Your turn! Tap the keys in order.';
    }
    function begin() {
      generation++;
      sequence = Array.from({ length: sequenceLength }, newKey);
      round = 1;
      inputIndex = 0;
      lives = 2;
      phase = 'watching';
      start.hidden = true;
      restart.hidden = false;
      open.hidden = true;
      playSequence();
    }
    keys.forEach((key, index) => key.addEventListener('click', async () => {
      if (phase !== 'input') return;
      const run = generation;
      key.classList.add('is-lit');
      setTimeout(() => key.classList.remove('is-lit'), 180);
      if (index !== sequence[inputIndex]) {
        lives--;
        setInput(false);
        phase = lives ? 'retry' : 'lost';
        updateStats();
        if (!lives) {
          status.textContent = 'Out of lives! Start again for another go.';
          return;
        }
        status.textContent = 'Not quite! Watch the same sequence again.';
        await pause(1000);
        if (run === generation && phase === 'retry') playSequence();
        return;
      }
      inputIndex++;
      if (inputIndex < sequenceLength) return;
      setInput(false);
      if (round === totalRounds) {
        phase = 'won';
        status.textContent = 'You remembered every sequence! ♡';
        open.hidden = false;
        open.focus({ preventScroll: true });
        return;
      }
      phase = 'between';
      round++;
      sequence = Array.from({ length: sequenceLength }, newKey);
      status.textContent = 'Lovely! A new sequence is coming…';
      await pause(1000);
      if (run === generation && phase === 'between') playSequence();
    }));
    function onVisibilityChange() {
      if (document.hidden && ['watching', 'retry', 'between'].includes(phase)) {
        generation++;
        phase = 'paused';
        clearKeys();
        setInput(false);
        status.textContent = 'Paused — the sequence will play when you return.';
      } else if (!document.hidden && phase === 'paused') {
        playSequence();
      }
    }
    start.addEventListener('click', begin);
    restart.addEventListener('click', begin);
    open.addEventListener('click', onComplete);
    document.addEventListener('visibilitychange', onVisibilityChange);
    updateStats();
    return {
      element: game,
      destroy() {
        generation++;
        phase = 'closed';
        clearKeys();
        setInput(false);
        document.removeEventListener('visibilitychange', onVisibilityChange);
      },
    };
  }
  return { create };
})();
