(() => {
  'use strict';

  // --- DOM ---
  const canvas = document.getElementById('board');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('score');
  const bestEl = document.getElementById('best');
  const speedEl = document.getElementById('speed');
  const overlay = document.getElementById('overlay');
  const overlayEyebrow = document.getElementById('overlayEyebrow');
  const overlayTitle = document.getElementById('overlayTitle');
  const overlayMsg = document.getElementById('overlayMsg');
  const overlayScore = document.getElementById('overlayScore');
  const finalScoreEl = document.getElementById('finalScore');
  const newBestEl = document.getElementById('newBest');
  const playBtn = document.getElementById('playBtn');
  const playBtnText = document.getElementById('playBtnText');
  const pauseBtn = document.getElementById('pauseBtn');
  const pauseBtnText = document.getElementById('pauseBtnText');
  const pauseIcon = document.getElementById('pauseIcon');
  const restartBtn = document.getElementById('restartBtn');
  const soundBtn = document.getElementById('soundBtn');
  const soundIcon = document.getElementById('soundIcon');
  const dpadAction = document.getElementById('dpadAction');
  const pips = [1,2,3,4,5].map(n => document.getElementById('pip' + n));

  // --- Config ---
  const GRID = 16;
  const CELL = canvas.width / GRID; // 30
  const BEST_KEY = 'viper-best';
  const SOUND_KEY = 'viper-sound';
  const MAX_SPIKES = 8;

  // --- State ---
  let snake;
  let dir;
  let nextDir;
  let food;
  let spikes;
  let score;
  let best = loadBest();
  let level;
  let stepMs;
  let acc = 0;
  let lastTime = 0;
  let running = false;
  let paused = false;
  let gameOver = false;
  let soundOn = loadSound();
  let audioCtx = null;
  let particles = [];
  let popRings = [];
  let foodPulse = 0;

  // --- Init ---
  bestEl.textContent = String(best);
  syncSoundUI();
  resetGame();
  draw();
  showStart();
  requestAnimationFrame(loop);

  // --- Game setup ---
  function resetGame() {
    const mid = Math.floor(GRID / 2);
    snake = [
      { x: mid + 1, y: mid },
      { x: mid, y: mid },
      { x: mid - 1, y: mid }
    ];
    dir = { x: 1, y: 0 };
    nextDir = { x: 1, y: 0 };
    score = 0;
    level = 1;
    stepMs = 145;
    acc = 0;
    particles = [];
    popRings = [];
    spikes = [];
    placeFood();
    syncHUD();
  }

  function loadBest() {
    try { return Math.max(0, parseInt(localStorage.getItem(BEST_KEY), 10) || 0); }
    catch (_) { return 0; }
  }
  function saveBest(v) {
    try { localStorage.setItem(BEST_KEY, String(v)); } catch (_) { /* storage may be blocked */ }
  }
  function loadSound() {
    try { return localStorage.getItem(SOUND_KEY) !== 'off'; }
    catch (_) { return true; }
  }
  function saveSound(v) {
    try { localStorage.setItem(SOUND_KEY, v ? 'on' : 'off'); } catch (_) { /* ignore */ }
  }

  function placeFood() {
    const taken = new Set(snake.map(s => s.x + ',' + s.y));
    spikes.forEach(s => taken.add(s.x + ',' + s.y));
    const free = [];
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if (!taken.has(x + ',' + y)) free.push({ x, y });
      }
    }
    food = free.length ? free[Math.floor(Math.random() * free.length)] : { x: 0, y: 0 };
  }

  function addSpike() {
    if (spikes.length >= MAX_SPIKES) return;
    const taken = new Set(snake.map(s => s.x + ',' + s.y));
    spikes.forEach(s => taken.add(s.x + ',' + s.y));
    if (food) taken.add(food.x + ',' + food.y);
    // keep a small buffer around the head so a new spike never feels unfair
    const head = snake[0];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        taken.add(((head.x + dx + GRID) % GRID) + ',' + ((head.y + dy + GRID) % GRID));
      }
    }
    const free = [];
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if (!taken.has(x + ',' + y)) free.push({ x, y });
      }
    }
    if (free.length) spikes.push(free[Math.floor(Math.random() * free.length)]);
  }

  function syncHUD() {
    scoreEl.textContent = String(score);
    bestEl.textContent = String(best);
    speedEl.textContent = String(level);
    pips.forEach((p, i) => p.classList.toggle('active', i < level));
  }

  function setLevel() {
    const newLevel = Math.min(5, 1 + Math.floor(score / 4));
    if (newLevel !== level) {
      level = newLevel;
      stepMs = Math.max(85, 145 - (level - 1) * 14);
      syncHUD();
      beep(520, 0.08, 'sine', 0.05);
    }
  }

  // --- Controls ---
  const DIRS = {
    ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
    ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
    w: { x: 0, y: -1 }, s: { x: 0, y: 1 },
    a: { x: -1, y: 0 }, d: { x: 1, y: 0 },
    W: { x: 0, y: -1 }, S: { x: 0, y: 1 },
    A: { x: -1, y: 0 }, D: { x: 1, y: 0 }
  };

  window.addEventListener('keydown', (e) => {
    if (DIRS[e.key]) {
      e.preventDefault();
      turn(DIRS[e.key]);
      return;
    }
    if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      handleAction();
      return;
    }
    if (e.key === 'Enter') {
      if (!running || gameOver) { e.preventDefault(); startGame(); }
    }
  });

  function turn(d) {
    // prevent reversing
    if (d.x === -dir.x && d.y === -dir.y) return;
    // also prevent reversing into the neck on quick double-input
    const neck = snake[1];
    if (neck && snake[0].x + d.x === neck.x && snake[0].y + d.y === neck.y) return;
    nextDir = d;
    if (!running && !gameOver) startGame();
  }

  function handleAction() {
    if (gameOver) { startGame(); return; }
    if (!running) { startGame(); return; }
    togglePause();
  }

  playBtn.addEventListener('click', () => {
    if (gameOver) startGame();
    else if (!running) startGame();
    else togglePause();
  });

  pauseBtn.addEventListener('click', () => { if (running && !gameOver) togglePause(); });
  restartBtn.addEventListener('click', () => startGame());

  soundBtn.addEventListener('click', () => {
    soundOn = !soundOn;
    saveSound(soundOn);
    syncSoundUI();
    if (soundOn) beep(440, 0.05, 'sine', 0.04);
  });

  function syncSoundUI() {
    soundBtn.setAttribute('aria-pressed', String(soundOn));
    soundBtn.classList.toggle('muted', !soundOn);
    soundBtn.title = soundOn ? 'Mute sound' : 'Turn sound on';
    soundIcon.innerHTML = soundOn
      ? '<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15 9a4 4 0 0 1 0 6"/><path d="M18.5 5.5a8 8 0 0 1 0 13"/>'
      : '<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="m17 9 5 5"/><path d="m22 9-5 5"/>';
  }

  // Touch D-pad
  document.querySelectorAll('[data-dir]').forEach(btn => {
    const dirName = btn.getAttribute('data-dir');
    const map = { up: {x:0,y:-1}, down: {x:0,y:1}, left: {x:-1,y:0}, right: {x:1,y:0} };
    const fire = (e) => { e.preventDefault(); btn.classList.add('pressed'); turn(map[dirName]); };
    const release = () => btn.classList.remove('pressed');
    btn.addEventListener('pointerdown', fire);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointerleave', release);
    btn.addEventListener('pointercancel', release);
  });
  dpadAction.addEventListener('click', (e) => { e.preventDefault(); handleAction(); });

  // Swipe on board
  let touchStart = null;
  canvas.addEventListener('touchstart', (e) => {
    const t = e.changedTouches[0];
    touchStart = { x: t.clientX, y: t.clientY };
  }, { passive: true });
  canvas.addEventListener('touchend', (e) => {
    if (!touchStart) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStart.x;
    const dy = t.clientY - touchStart.y;
    touchStart = null;
    const ax = Math.abs(dx), ay = Math.abs(dy);
    if (Math.max(ax, ay) < 18) return;
    if (ax > ay) turn(dx > 0 ? {x:1,y:0} : {x:-1,y:0});
    else turn(dy > 0 ? {x:0,y:1} : {x:0,y:-1});
  }, { passive: true });

  // --- Game flow ---
  function startGame() {
    resetGame();
    running = true;
    paused = false;
    gameOver = false;
    overlay.classList.add('hidden');
    pauseBtn.disabled = false;
    syncPauseUI();
    beep(330, 0.06, 'sine', 0.04);
  }

  function togglePause() {
    paused = !paused;
    if (paused) {
      showPause();
      beep(220, 0.05, 'sine', 0.03);
    } else {
      overlay.classList.add('hidden');
      beep(330, 0.05, 'sine', 0.03);
    }
    syncPauseUI();
  }

  function syncPauseUI() {
    pauseBtnText.textContent = paused ? 'Resume' : 'Pause';
    pauseIcon.innerHTML = paused
      ? '<polygon points="6,4 20,12 6,20" />'
      : '<rect x="6" y="4" width="3" height="16" rx="1"/><rect x="15" y="4" width="3" height="16" rx="1"/>';
    dpadAction.innerHTML = paused
      ? '<polygon points="8,5 20,12 8,19" fill="currentColor"/>'
      : '<rect x="6" y="5" width="3" height="14" rx="1"/><rect x="15" y="5" width="3" height="14" rx="1"/>';
  }

  function showStart() {
    overlayEyebrow.textContent = 'READY WHEN YOU ARE';
    overlayTitle.textContent = 'VIPER';
    overlayMsg.textContent = "Eat the fruit, dodge the spikes, and use the walls to slip around. Simple, until it isn't.";
    overlayScore.hidden = true;
    newBestEl.hidden = true;
    playBtnText.textContent = 'Play';
    overlay.classList.remove('hidden');
    pauseBtn.disabled = true;
    syncPauseUI();
  }

  function showPause() {
    overlayEyebrow.textContent = 'TAKING A BREATH';
    overlayTitle.textContent = 'Paused';
    overlayMsg.textContent = 'The snake will wait. Your dignity might not.';
    overlayScore.hidden = true;
    newBestEl.hidden = true;
    playBtnText.textContent = 'Resume';
    overlay.classList.remove('hidden');
  }

  function endGame() {
    running = false;
    gameOver = true;
    paused = false;
    pauseBtn.disabled = true;
    syncPauseUI();
    const isNewBest = score > 0 && score >= best && score === best;
    overlayEyebrow.textContent = 'GAME OVER';
    overlayTitle.textContent = score >= 20 ? 'So close.' : 'Ouch.';
    overlayMsg.textContent = pickOverMsg(score);
    finalScoreEl.textContent = String(score);
    overlayScore.hidden = false;
    newBestEl.hidden = !isNewBest;
    playBtnText.textContent = 'Play again';
    overlay.classList.remove('hidden');
    beep(110, 0.18, 'sawtooth', 0.05);
    setTimeout(() => beep(80, 0.22, 'sawtooth', 0.04), 80);
  }

  function pickOverMsg(s) {
    if (s === 0) return "The fruit was right there. Respectfully, what happened?";
    if (s < 5) return "A humble beginning. The snake believes in you (barely).";
    if (s < 10) return "Not bad. You and the snake are getting acquainted.";
    if (s < 20) return "Okay, you can actually drive this thing. Keep going.";
    if (s < 35) return "Legit snake skills. The fruit is nervous now.";
    return "Absolute serpent mastery. You ARE the viper.";
  }
  // --- Update ---
  function step() {
    dir = nextDir;
    const head = {
      x: (snake[0].x + dir.x + GRID) % GRID,
      y: (snake[0].y + dir.y + GRID) % GRID
    };

    // self hit
    if (snake.some(s => s.x === head.x && s.y === head.y)) {
      endGame();
      return;
    }
    // spike hit
    if (spikes.some(s => s.x === head.x && s.y === head.y)) {
      endGame();
      return;
    }

    snake.unshift(head);

    if (head.x === food.x && head.y === food.y) {
      score += 1;
      if (score > best) { best = score; saveBest(best); }
      spawnEatFX(head.x, head.y);
      beep(660, 0.07, 'sine', 0.06);
      setTimeout(() => beep(880, 0.07, 'sine', 0.04), 40);
      addSpike();
      placeFood();
      setLevel();
      syncHUD();
    } else {
      snake.pop();
    }
  }

  function spawnEatFX(gx, gy) {
    const cx = gx * CELL + CELL / 2;
    const cy = gy * CELL + CELL / 2;
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI * 2 * i) / 10 + Math.random() * 0.4;
      const sp = 1.2 + Math.random() * 2.2;
      particles.push({
        x: cx, y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 1,
        decay: 0.02 + Math.random() * 0.02,
        size: 2 + Math.random() * 2.5,
        color: Math.random() > 0.3 ? '#B8FF4D' : '#E8FFD0'
      });
    }
    popRings.push({ x: cx, y: cy, r: 4, maxR: 22, life: 1 });
  }

  function updateFx() {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.96;
      p.vy *= 0.96;
      p.life -= p.decay;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = popRings.length - 1; i >= 0; i--) {
      const r = popRings[i];
      r.r += (r.maxR - r.r) * 0.2;
      r.life -= 0.04;
      if (r.life <= 0) popRings.splice(i, 1);
    }
    foodPulse += 0.06;
  }

  // --- Draw ---
  function draw() {
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // board bg
    ctx.fillStyle = '#0F1412';
    ctx.fillRect(0, 0, w, h);

    // subtle grid
    ctx.strokeStyle = 'rgba(184, 255, 77, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= GRID; i++) {
      const p = i * CELL + 0.5;
      ctx.moveTo(p, 0); ctx.lineTo(p, h);
      ctx.moveTo(0, p); ctx.lineTo(w, p);
    }
    ctx.stroke();

    // vignette
    const vg = ctx.createRadialGradient(w/2, h/2, CELL*4, w/2, h/2, w*0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    drawSpikes();
    drawFood();
    drawSnake();
    drawFx();
  }

  function drawSpikes() {
    spikes.forEach(s => {
      const x = s.x * CELL;
      const y = s.y * CELL;
      const pad = 3;
      const cx = x + CELL / 2;
      const cy = y + CELL / 2;

      // danger glow
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, CELL * 0.9);
      g.addColorStop(0, 'rgba(255, 107, 107, 0.28)');
      g.addColorStop(1, 'rgba(255, 107, 107, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, CELL, CELL);

      // diamond spike
      ctx.fillStyle = '#FF6B6B';
      ctx.beginPath();
      ctx.moveTo(cx, y + pad);
      ctx.lineTo(x + CELL - pad, cy);
      ctx.lineTo(cx, y + CELL - pad);
      ctx.lineTo(x + pad, cy);
      ctx.closePath();
      ctx.fill();

      // inner mark
      ctx.strokeStyle = 'rgba(20, 10, 10, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, y + pad + 6);
      ctx.lineTo(cx, y + CELL - pad - 6);
      ctx.moveTo(x + pad + 6, cy);
      ctx.lineTo(x + CELL - pad - 6, cy);
      ctx.stroke();
    });
  }

  function drawFood() {
    if (!food) return;
    const cx = food.x * CELL + CELL / 2;
    const cy = food.y * CELL + CELL / 2;
    const pulse = 1 + Math.sin(foodPulse) * 0.1;
    const r = CELL * 0.32 * pulse;

    // glow
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, CELL * 1.1);
    g.addColorStop(0, 'rgba(184, 255, 77, 0.55)');
    g.addColorStop(0.4, 'rgba(184, 255, 77, 0.18)');
    g.addColorStop(1, 'rgba(184, 255, 77, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, CELL * 1.1, 0, Math.PI * 2);
    ctx.fill();

    // core
    ctx.fillStyle = '#B8FF4D';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // highlight
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.arc(cx - r * 0.3, cy - r * 0.3, r * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawSnake() {
    if (!snake || snake.length === 0) return;
    const n = snake.length;

    // body
    for (let i = n - 1; i >= 0; i--) {
      const seg = snake[i];
      const t = n > 1 ? i / (n - 1) : 1; // 0 tail -> 1 head
      const pad = i === 0 ? 1.5 : 2.2;
      const x = seg.x * CELL + pad;
      const y = seg.y * CELL + pad;
      const size = CELL - pad * 2;
      const radius = i === 0 ? 7 : 5;

      // color: tail dim green -> head bright lime
      const gC = Math.round(140 + t * 115);
      const rC = Math.round(60 + t * 90);
      const bC = Math.round(40 + t * 30);
      ctx.fillStyle = i === 0 ? '#B8FF4D' : `rgb(${rC},${gC},${bC})`;

      roundRect(ctx, x, y, size, size, radius);
      ctx.fill();

      // inner sheen on head
      if (i === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        roundRect(ctx, x + 2, y + 2, size - 8, size * 0.4, 3);
        ctx.fill();
      }
    }

    // eyes
    const head = snake[0];
    const hx = head.x * CELL;
    const hy = head.y * CELL;
    const cx = hx + CELL / 2;
    const cy = hy + CELL / 2;
    const d = dir;
    let e1, e2;
    const spread = 4.2;
    const forward = 3.2;
    const eyeR = 2.4;
    const pupilR = 1.2;

    if (d.x === 1) { e1 = {x: cx+forward, y: cy-spread}; e2 = {x: cx+forward, y: cy+spread}; }
    else if (d.x === -1) { e1 = {x: cx-forward, y: cy-spread}; e2 = {x: cx-forward, y: cy+spread}; }
    else if (d.y === -1) { e1 = {x: cx-spread, y: cy-forward}; e2 = {x: cx+spread, y: cy-forward}; }
    else { e1 = {x: cx-spread, y: cy+forward}; e2 = {x: cx+spread, y: cy+forward}; }

    [e1, e2].forEach(e => {
      ctx.fillStyle = '#141A17';
      ctx.beginPath();
      ctx.arc(e.x, e.y, eyeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F2F5F1';
      ctx.beginPath();
      ctx.arc(e.x + d.x * 0.6 - d.y * 0.4, e.y + d.y * 0.6 + d.x * 0.4, pupilR, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function drawFx() {
    // rings
    popRings.forEach(ring => {
      ctx.strokeStyle = `rgba(184, 255, 77, ${ring.life * 0.6})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
      ctx.stroke();
    });
    // particles
    particles.forEach(p => {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  function roundRect(context, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    context.beginPath();
    context.moveTo(x + rr, y);
    context.arcTo(x + w, y, x + w, y + h, rr);
    context.arcTo(x + w, y + h, x, y + h, rr);
    context.arcTo(x, y + h, x, y, rr);
    context.arcTo(x, y, x + w, y, rr);
    context.closePath();
  }

  // --- Loop ---
  function loop(ts) {
    const dt = Math.min(50, ts - (lastTime || ts));
    lastTime = ts;

    if (running && !paused) {
      acc += dt;
      while (acc >= stepMs) {
        step();
        acc -= stepMs;
        if (!running) { acc = 0; break; }
      }
    }

    updateFx();
    draw();
    requestAnimationFrame(loop);
  }

  // --- Sound (tiny Web Audio beeps, no external files) ---
  function ensureAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }
  function beep(freq, dur, type, vol) {
    if (!soundOn) return;
    ensureAudio();
    if (!audioCtx) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(vol || 0.05, audioCtx.currentTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + dur + 0.02);
    } catch (_) { /* audio not available */ }
  }
  // unlock audio on first gesture
  ['pointerdown', 'keydown', 'touchstart'].forEach(evt => {
    window.addEventListener(evt, ensureAudio, { once: true, passive: true });
  });

  // auto-pause when tab is hidden so you don't come back to a dead snake
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && running && !paused && !gameOver) togglePause();
  });

})();
