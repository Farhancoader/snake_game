"use client";

import { useEffect, useRef, useState } from "react";

const GRID = 16;
const SIZE = 480;
const CELL = SIZE / GRID;
const BEST_KEY = "viper-best";
const SOUND_KEY = "viper-sound";
const NAME_KEY = "viper-name";
const MAX_SPIKES = 8;

function loadBest() {
  try { return Math.max(0, parseInt(localStorage.getItem(BEST_KEY), 10) || 0); } catch { return 0; }
}
function saveBest(v) { try { localStorage.setItem(BEST_KEY, String(v)); } catch {} }
function loadSound() { try { return localStorage.getItem(SOUND_KEY) !== "off"; } catch { return true; } }
function saveSound(v) { try { localStorage.setItem(SOUND_KEY, v ? "on" : "off"); } catch {} }
function loadName() { try { return localStorage.getItem(NAME_KEY) || ""; } catch { return ""; } }
function saveName(v) { try { localStorage.setItem(NAME_KEY, v); } catch {} }

const DIRS = {
  ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 }, ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
  w: { x: 0, y: -1 }, s: { x: 0, y: 1 }, a: { x: -1, y: 0 }, d: { x: 1, y: 0 },
  W: { x: 0, y: -1 }, S: { x: 0, y: 1 }, A: { x: -1, y: 0 }, D: { x: 1, y: 0 },
};

function pickOverMsg(s) {
  if (s === 0) return "The fruit was right there. Respectfully, what happened?";
  if (s < 5) return "A humble beginning. The snake believes in you (barely).";
  if (s < 10) return "Not bad. You and the snake are getting acquainted.";
  if (s < 20) return "Okay, you can actually drive this thing. Keep going.";
  if (s < 35) return "Legit snake skills. The fruit is nervous now.";
  return "Absolute serpent mastery. You ARE the viper.";
}

export default function Home() {
  const canvasRef = useRef(null);
  const g = useRef(null); // game mutable state
  const audioRef = useRef(null);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [level, setLevel] = useState(1);
  const [soundOn, setSoundOn] = useState(true);
  const [overlay, setOverlay] = useState({ show: true, eyebrow: "READY WHEN YOU ARE", title: "VIPER", msg: "Eat the fruit, dodge the spikes, and use the walls to slip around. Simple, until it isn't.", score: null, newBest: false, btn: "Play" });
  const [paused, setPaused] = useState(false);
  const [running, setRunning] = useState(false);
  const [scorePop, setScorePop] = useState(false);
  const [playerName, setPlayerName] = useState("");
  const nameRef = useRef("");
  const [loginInput, setLoginInput] = useState("");
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginMsg, setLoginMsg] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [board, setBoard] = useState({ scores: [], total: 0, error: null, loading: true });
  const [submitMsg, setSubmitMsg] = useState("");

  // init once
  useEffect(() => {
    const b = loadBest();
    const s = loadSound();
    const n = loadName();
    setBest(b);
    setSoundOn(s);
    setPlayerName(n);
    nameRef.current = n;
    setLoginInput(n);
    setLoginOpen(!n);
    g.current = makeGame(b, s);
    fetchBoard();
    const onVis = () => {
      const game = g.current;
      if (document.hidden && game.running && !game.paused && !game.gameOver) doPause();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fetchBoard() {
    try {
      const res = await fetch("/api/scores", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load scoreboard");
      setBoard({ scores: data.scores || [], total: data.total || 0, error: null, loading: false });
    } catch (err) {
      setBoard(b => ({ ...b, error: err.message || "Scoreboard unavailable", loading: false }));
    }
  }

  async function postScore(name, score) {
    const res = await fetch("/api/scores", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, score }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Could not save score");
    return data;
  }

  async function loginUser() {
    const name = loginInput.trim().replace(/\s+/g, " ").slice(0, 20);
    setLoginBusy(true);
    setLoginMsg("");
    try {
      const data = await postScore(name, 0);
      saveName(name);
      setPlayerName(name);
      nameRef.current = name;
      setLoginOpen(false);
      setLoginMsg("");
      if (data.best > 0) setSubmitMsg(`Logged in as ${name} — your best is ${data.best}.`);
      fetchBoard();
    } catch (err) {
      setLoginMsg(err.message || "Could not log in");
    } finally {
      setLoginBusy(false);
    }
  }

  async function submitScore(score) {
    const name = nameRef.current;
    if (!name) { setSubmitMsg("Log in with a username to save your score."); setLoginOpen(true); return; }
    try {
      const data = await postScore(name, score);
      setSubmitMsg(data.newBest ? `New personal best: ${data.best}!` : `Score saved — best stays ${data.best}.`);
      fetchBoard();
    } catch (err) {
      setSubmitMsg(err.message || "Could not save score");
    }
  }

  function makeGame(b, sOn) {
    const mid = Math.floor(GRID / 2);
    const snake = [{ x: mid + 1, y: mid }, { x: mid, y: mid }, { x: mid - 1, y: mid }];
    return {
      snake,
      prevSnake: snake.map(p => ({ ...p })),
      dir: { x: 1, y: 0 },
      nextDir: { x: 1, y: 0 },
      food: { x: mid + 4, y: mid },
      spikes: [],
      score: 0,
      best: b,
      level: 1,
      stepMs: 145,
      acc: 0,
      lastTime: 0,
      running: false,
      paused: false,
      gameOver: false,
      soundOn: sOn,
      particles: [],
      popRings: [],
      foodPulse: 0,
      shake: 0,
    };
  }

  function ensureAudio() {
    if (!audioRef.current) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioRef.current = new Ctx();
    }
    if (audioRef.current && audioRef.current.state === "suspended") audioRef.current.resume().catch(() => {});
  }
  function beep(freq, dur, type = "sine", vol = 0.05) {
    const game = g.current;
    if (!game || !game.soundOn) return;
    ensureAudio();
    const ctx = audioRef.current;
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(vol, ctx.currentTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + dur + 0.02);
    } catch {}
  }

  function placeFood(game) {
    const taken = new Set(game.snake.map(s => s.x + "," + s.y));
    game.spikes.forEach(s => taken.add(s.x + "," + s.y));
    const free = [];
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) if (!taken.has(x + "," + y)) free.push({ x, y });
    game.food = free.length ? free[Math.floor(Math.random() * free.length)] : { x: 0, y: 0 };
  }

  function addSpike(game) {
    if (game.spikes.length >= MAX_SPIKES) return;
    const taken = new Set(game.snake.map(s => s.x + "," + s.y));
    game.spikes.forEach(s => taken.add(s.x + "," + s.y));
    if (game.food) taken.add(game.food.x + "," + game.food.y);
    const head = game.snake[0];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      taken.add(((head.x + dx + GRID) % GRID) + "," + ((head.y + dy + GRID) % GRID));
    }
    const free = [];
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) if (!taken.has(x + "," + y)) free.push({ x, y });
    if (free.length) game.spikes.push(free[Math.floor(Math.random() * free.length)]);
  }

  function spawnEatFX(game, gx, gy) {
    const cx = gx * CELL + CELL / 2;
    const cy = gy * CELL + CELL / 2;
    for (let i = 0; i < 12; i++) {
      const a = (Math.PI * 2 * i) / 12 + Math.random() * 0.4;
      const sp = 1.2 + Math.random() * 2.4;
      game.particles.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, decay: 0.018 + Math.random() * 0.018, size: 2 + Math.random() * 2.8, color: Math.random() > 0.3 ? "#B8FF4D" : "#E8FFD0" });
    }
    game.popRings.push({ x: cx, y: cy, r: 4, maxR: 24, life: 1 });
  }

  function syncHud(game) {
    setScore(game.score);
    setBest(game.best);
    setLevel(game.level);
  }

  function resetGameState(game) {
    const mid = Math.floor(GRID / 2);
    game.snake = [{ x: mid + 1, y: mid }, { x: mid, y: mid }, { x: mid - 1, y: mid }];
    game.prevSnake = game.snake.map(p => ({ ...p }));
    game.dir = { x: 1, y: 0 };
    game.nextDir = { x: 1, y: 0 };
    game.food = { x: 0, y: 0 };
    game.spikes = [];
    game.score = 0;
    game.level = 1;
    game.stepMs = 145;
    game.acc = 0;
    game.particles = [];
    game.popRings = [];
    game.shake = 0;
    placeFood(game);
  }

  function startGame() {
    const game = g.current;
    if (!game) return;
    ensureAudio();
    resetGameState(game);
    game.running = true;
    game.paused = false;
    game.gameOver = false;
    setRunning(true);
    setPaused(false);
    setSubmitMsg("");
    setOverlay(o => ({ ...o, show: false }));
    syncHud(game);
    beep(330, 0.06, "sine", 0.04);
  }

  function doPause() {
    const game = g.current;
    if (!game || !game.running || game.gameOver) return;
    game.paused = !game.paused;
    setPaused(game.paused);
    if (game.paused) {
      setOverlay({ show: true, eyebrow: "TAKING A BREATH", title: "Paused", msg: "The snake will wait. Your dignity might not.", score: null, newBest: false, btn: "Resume" });
      beep(220, 0.05, "sine", 0.03);
    } else {
      setOverlay(o => ({ ...o, show: false }));
      beep(330, 0.05, "sine", 0.03);
    }
  }

  function endGame(game) {
    game.running = false;
    game.gameOver = true;
    game.paused = false;
    game.shake = 8;
    setRunning(false);
    setPaused(false);
    setSubmitMsg("");
    const isNewBest = game.score > 0 && game.score === game.best;
    setOverlay({ show: true, eyebrow: "GAME OVER", title: game.score >= 20 ? "So close." : "Ouch.", msg: pickOverMsg(game.score), score: game.score, newBest: isNewBest, btn: "Play again" });
    submitScore(game.score);
    beep(110, 0.18, "sawtooth", 0.05);
    setTimeout(() => beep(80, 0.22, "sawtooth", 0.04), 80);
  }

  function turn(nd) {
    const game = g.current;
    if (!game) return;
    if (nd.x === -game.dir.x && nd.y === -game.dir.y) return;
    const neck = game.snake[1];
    if (neck && game.snake[0].x + nd.x === neck.x && game.snake[0].y + nd.y === neck.y) return;
    game.nextDir = nd;
    if (!game.running && !game.gameOver) startGame();
  }

  function handleAction() {
    const game = g.current;
    if (!game) return;
    if (game.gameOver || !game.running) startGame();
    else doPause();
  }
  // main loop
  useEffect(() => {
    let raf = 0;
    const loop = (ts) => {
      const game = g.current;
      const canvas = canvasRef.current;
      if (game && canvas) {
        const ctx = canvas.getContext("2d");
        const dt = Math.min(50, ts - (game.lastTime || ts));
        game.lastTime = ts;
        if (game.running && !game.paused) {
          game.acc += dt;
          while (game.acc >= game.stepMs) {
            step(game);
            game.acc -= game.stepMs;
            if (!game.running) { game.acc = 0; break; }
          }
        }
        updateFx(game);
        draw(ctx, game);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function step(game) {
    // save previous positions for interpolation
    game.prevSnake = game.snake.map(p => ({ ...p }));
    game.dir = game.nextDir;
    const head = { x: (game.snake[0].x + game.dir.x + GRID) % GRID, y: (game.snake[0].y + game.dir.y + GRID) % GRID };

    if (game.snake.some(s => s.x === head.x && s.y === head.y)) { endGame(game); return; }
    if (game.spikes.some(s => s.x === head.x && s.y === head.y)) { endGame(game); return; }

    game.snake.unshift(head);
    if (head.x === game.food.x && head.y === game.food.y) {
      game.score += 1;
      if (game.score > game.best) { game.best = game.score; saveBest(game.best); }
      spawnEatFX(game, head.x, head.y);
      beep(660, 0.07, "sine", 0.06);
      setTimeout(() => beep(880, 0.07, "sine", 0.04), 40);
      addSpike(game);
      placeFood(game);
      const newLevel = Math.min(5, 1 + Math.floor(game.score / 4));
      if (newLevel !== game.level) {
        game.level = newLevel;
        game.stepMs = Math.max(85, 145 - (game.level - 1) * 14);
        beep(520, 0.08, "sine", 0.05);
      }
      setScore(game.score);
      setBest(game.best);
      setLevel(game.level);
      setScorePop(true);
      setTimeout(() => setScorePop(false), 120);
    } else {
      game.snake.pop();
      // keep prevSnake same length for interpolation
      if (game.prevSnake.length < game.snake.length) game.prevSnake.push({ ...game.prevSnake[game.prevSnake.length - 1] });
    }
  }

  function updateFx(game) {
    for (let i = game.particles.length - 1; i >= 0; i--) {
      const p = game.particles[i];
      p.x += p.vx; p.y += p.vy; p.vx *= 0.96; p.vy *= 0.96; p.life -= p.decay;
      if (p.life <= 0) game.particles.splice(i, 1);
    }
    for (let i = game.popRings.length - 1; i >= 0; i--) {
      const r = game.popRings[i];
      r.r += (r.maxR - r.r) * 0.2; r.life -= 0.04;
      if (r.life <= 0) game.popRings.splice(i, 1);
    }
    game.foodPulse += 0.06;
    if (game.shake > 0) game.shake *= 0.85;
    if (game.shake < 0.3) game.shake = 0;
  }

  // interpolation helper: handles wrap-around so segments slide, not teleport
  function lerpPos(prev, curr, t) {
    let dx = curr.x - prev.x;
    let dy = curr.y - prev.y;
    if (dx > GRID / 2) dx -= GRID;
    if (dx < -GRID / 2) dx += GRID;
    if (dy > GRID / 2) dy -= GRID;
    if (dy < -GRID / 2) dy += GRID;
    return { x: prev.x + dx * t, y: prev.y + dy * t };
  }

  function draw(ctx, game) {
    const w = SIZE, h = SIZE;
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    // shake on death
    if (game.shake > 0) ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);

    // bg
    ctx.fillStyle = "#0F1412";
    ctx.fillRect(-5, -5, w + 10, h + 10);

    // grid
    ctx.strokeStyle = "rgba(184, 255, 77, 0.045)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= GRID; i++) { const p = i * CELL + 0.5; ctx.moveTo(p, 0); ctx.lineTo(p, h); ctx.moveTo(0, p); ctx.lineTo(w, p); }
    ctx.stroke();

    // vignette
    const vg = ctx.createRadialGradient(w/2, h/2, CELL*4, w/2, h/2, w*0.75);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.28)");
    ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);

    drawSpikes(ctx, game);
    drawFood(ctx, game);
    drawSnake(ctx, game);
    drawFx(ctx, game);
    ctx.restore();
  }

  function drawSpikes(ctx, game) {
    game.spikes.forEach(s => {
      const x = s.x * CELL, y = s.y * CELL, pad = 4, cx = x + CELL/2, cy = y + CELL/2;
      const gGlow = ctx.createRadialGradient(cx, cy, 2, cx, cy, CELL * 0.9);
      gGlow.addColorStop(0, "rgba(255,107,107,0.28)"); gGlow.addColorStop(1, "rgba(255,107,107,0)");
      ctx.fillStyle = gGlow; ctx.fillRect(x, y, CELL, CELL);
      ctx.fillStyle = "#FF6B6B";
      ctx.beginPath(); ctx.moveTo(cx, y+pad); ctx.lineTo(x+CELL-pad, cy); ctx.lineTo(cx, y+CELL-pad); ctx.lineTo(x+pad, cy); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "rgba(20,10,10,0.45)"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx, y+pad+7); ctx.lineTo(cx, y+CELL-pad-7); ctx.moveTo(x+pad+7, cy); ctx.lineTo(x+CELL-pad-7, cy); ctx.stroke();
    });
  }

  function drawFood(ctx, game) {
    const f = game.food; if (!f) return;
    const cx = f.x * CELL + CELL/2, cy = f.y * CELL + CELL/2;
    const pulse = 1 + Math.sin(game.foodPulse) * 0.12;
    const r = CELL * 0.32 * pulse;
    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, CELL * 1.2);
    glow.addColorStop(0, "rgba(184,255,77,0.55)"); glow.addColorStop(0.4, "rgba(184,255,77,0.18)"); glow.addColorStop(1, "rgba(184,255,77,0)");
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, CELL*1.2, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = "#B8FF4D"; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.beginPath(); ctx.arc(cx - r*0.3, cy - r*0.3, r*0.35, 0, Math.PI*2); ctx.fill();
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w/2, h/2);
    ctx.beginPath(); ctx.moveTo(x+rr, y); ctx.arcTo(x+w, y, x+w, y+h, rr); ctx.arcTo(x+w, y+h, x, y+h, rr); ctx.arcTo(x, y+h, x, y, rr); ctx.arcTo(x, y, x+w, y, rr); ctx.closePath();
  }

  function drawSnake(ctx, game) {
    const n = game.snake.length; if (!n) return;
    // interpolation factor: how far we are between logic ticks
    const t = (game.running && !game.paused) ? Math.min(1, game.acc / game.stepMs) : 1;
    // build interpolated points
    const pts = game.snake.map((seg, i) => {
      const prev = game.prevSnake[i] || seg;
      return lerpPos(prev, seg, t);
    });

    // draw body segments as rounded rects at interpolated positions
    for (let i = n - 1; i >= 0; i--) {
      const p = pts[i];
      // handle wrap drawing: if interpolated crosses edge, draw on wrapped side too
      drawSegment(ctx, p.x, p.y, i, n);
    }

    // eyes on interpolated head
    const head = pts[0];
    drawEyes(ctx, head.x * CELL + CELL/2, head.y * CELL + CELL/2, game.dir);
  }

  function drawSegment(ctx, gx, gy, i, n) {
    // draw at gx,gy and also wrapped copies when near edges
    const positions = [{x: gx, y: gy}];
    if (gx < 0) positions.push({x: gx + GRID, y: gy});
    if (gx > GRID - 1) positions.push({x: gx - GRID, y: gy});
    if (gy < 0) positions.push({x: gx, y: gy + GRID});
    if (gy > GRID - 1) positions.push({x: gx, y: gy - GRID});
    // corners
    if (positions.length > 1) {
      const base = positions[0];
      if (base.x < 0 && base.y < 0) positions.push({x: base.x+GRID, y: base.y+GRID});
      if (base.x < 0 && base.y > GRID-1) positions.push({x: base.x+GRID, y: base.y-GRID});
      if (base.x > GRID-1 && base.y < 0) positions.push({x: base.x-GRID, y: base.y+GRID});
      if (base.x > GRID-1 && base.y > GRID-1) positions.push({x: base.x-GRID, y: base.y-GRID});
    }
    positions.forEach(pos => {
      const tseg = n > 1 ? i / (n - 1) : 1;
      const pad = i === 0 ? 1.5 : 2.5;
      const x = pos.x * CELL + pad;
      const y = pos.y * CELL + pad;
      const size = CELL - pad * 2;
      const radius = i === 0 ? 8 : 6;
      const gC = Math.round(130 + tseg * 125);
      const rC = Math.round(60 + tseg * 90);
      const bC = Math.round(40 + tseg * 30);
      ctx.fillStyle = i === 0 ? "#B8FF4D" : `rgb(${rC},${gC},${bC})`;
      roundRect(ctx, x, y, size, size, radius);
      ctx.fill();
      if (i === 0) {
        ctx.fillStyle = "rgba(255,255,255,0.22)";
        roundRect(ctx, x + 2, y + 2, size - 10, size * 0.38, 3);
        ctx.fill();
      }
    });
  }

  function drawEyes(ctx, cx, cy, d) {
    let e1, e2;
    const spread = 4.8, forward = 3.8, eyeR = 2.8, pupilR = 1.3;
    if (d.x === 1) { e1 = {x: cx+forward, y: cy-spread}; e2 = {x: cx+forward, y: cy+spread}; }
    else if (d.x === -1) { e1 = {x: cx-forward, y: cy-spread}; e2 = {x: cx-forward, y: cy+spread}; }
    else if (d.y === -1) { e1 = {x: cx-spread, y: cy-forward}; e2 = {x: cx+spread, y: cy-forward}; }
    else { e1 = {x: cx-spread, y: cy+forward}; e2 = {x: cx+spread, y: cy+forward}; }
    [e1, e2].forEach(e => {
      ctx.fillStyle = "#141A17"; ctx.beginPath(); ctx.arc(e.x, e.y, eyeR, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = "#F2F5F1"; ctx.beginPath(); ctx.arc(e.x + d.x*0.7 - d.y*0.4, e.y + d.y*0.7 + d.x*0.4, pupilR, 0, Math.PI*2); ctx.fill();
    });
  }

  function drawFx(ctx, game) {
    game.popRings.forEach(ring => {
      ctx.strokeStyle = `rgba(184,255,77,${ring.life * 0.6})`;
      ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI*2); ctx.stroke();
    });
    game.particles.forEach(p => {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI*2); ctx.fill();
    });
    ctx.globalAlpha = 1;
  }
  // keyboard
  useEffect(() => {
    const onKey = (e) => {
      const el = e.target;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      if (DIRS[e.key]) { e.preventDefault(); turn(DIRS[e.key]); return; }
      if (e.key === " " || e.code === "Space") { e.preventDefault(); handleAction(); return; }
      if (e.key === "Enter") { const game = g.current; if (game && (!game.running || game.gameOver)) { e.preventDefault(); startGame(); } }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // touch swipe on canvas
  useEffect(() => {
    const el = canvasRef.current; if (!el) return;
    let start = null;
    const onStart = (e) => { const t = e.changedTouches[0]; start = { x: t.clientX, y: t.clientY }; };
    const onEnd = (e) => {
      if (!start) return;
      const t = e.changedTouches[0]; const dx = t.clientX - start.x; const dy = t.clientY - start.y; start = null;
      const ax = Math.abs(dx), ay = Math.abs(dy); if (Math.max(ax, ay) < 18) return;
      if (ax > ay) turn(dx > 0 ? {x:1,y:0} : {x:-1,y:0}); else turn(dy > 0 ? {x:0,y:1} : {x:0,y:-1});
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchend", onEnd, { passive: true });
    return () => { el.removeEventListener("touchstart", onStart); el.removeEventListener("touchend", onEnd); };
  });

  // unlock audio
  useEffect(() => {
    const unlock = () => ensureAudio();
    window.addEventListener("pointerdown", unlock, { once: true, passive: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => { window.removeEventListener("pointerdown", unlock); window.removeEventListener("keydown", unlock); };
  }, []);

  function onSoundToggle() {
    const next = !soundOn;
    setSoundOn(next);
    if (g.current) g.current.soundOn = next;
    saveSound(next);
    if (next) { ensureAudio(); beep(440, 0.05, "sine", 0.04); }
  }

  const dirBtns = [
    { dir: "up", label: "Move up", cls: "dpad-up", d: {x:0,y:-1}, svg: <path d="m18 15-6-6-6 6"/> },
    { dir: "left", label: "Move left", cls: "dpad-left", d: {x:-1,y:0}, svg: <path d="m15 18-6-6 6-6"/> },
    { dir: "right", label: "Move right", cls: "dpad-right", d: {x:1,y:0}, svg: <path d="m9 18 6-6-6-6"/> },
    { dir: "down", label: "Move down", cls: "dpad-down", d: {x:0,y:1}, svg: <path d="m6 9 6 6 6-6"/> },
  ];

  return (
    <>
      <div className="page-bg" aria-hidden="true">
        <span className="glow glow-a"></span>
        <span className="glow glow-b"></span>
      </div>
      <div className="app">
        <header className="topbar">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" width="28" height="28">
                <path d="M4 7h10a3 3 0 1 1 0 6H9a2 2 0 1 0 0 4h11" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/>
                <circle cx="19" cy="17" r="1.5" fill="#B8FF4D"/>
              </svg>
            </div>
            <div>
              <p className="brand-name">SNAKE</p>
              <p className="brand-tag">by Farhan &middot; a little snake, a lot of nerve</p>
            </div>
          </div>
          <div className="topbar-actions">
            <button className={`icon-btn ${!soundOn ? "muted" : ""}`} onClick={onSoundToggle} aria-label="Toggle sound" aria-pressed={soundOn} title={soundOn ? "Mute sound" : "Turn sound on"}>
              <svg viewBox="0 0 24 24" fill="none" width="20" height="20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 5 6 9H2v6h4l5 4V5z"/>
                {soundOn ? (<><path d="M15 9a4 4 0 0 1 0 6"/><path d="M18.5 5.5a8 8 0 0 1 0 13"/></>) : (<><path d="m17 9 5 5"/><path d="m22 9-5 5"/></>)}
              </svg>
            </button>
          </div>
        </header>

        <main className="main">
          <section className="game-panel">
            <div className="hud">
              <div className="stat">
                <span className="stat-label">SCORE</span>
                <span className={`stat-value ${scorePop ? "pop" : ""}`}>{score}</span>
              </div>
              <div className="stat stat-accent">
                <span className="stat-label">BEST</span>
                <span className="stat-value">{best}</span>
              </div>
              <div className="stat">
                <span className="stat-label">SPEED</span>
                <span className="stat-value stat-value-small">{level}</span>
              </div>
            </div>

            <div className="board-wrap">
              <canvas ref={canvasRef} className="board-canvas" width={SIZE} height={SIZE} aria-label="Snake game board" role="img" />
              <div className={`overlay ${overlay.show ? "" : "hidden"}`}>
                <div className="overlay-card">
                  <p className="overlay-eyebrow">{overlay.eyebrow}</p>
                  <h1 className="overlay-title">{overlay.title}</h1>
                  <p className="overlay-msg">{overlay.msg}</p>
                  {overlay.score !== null && (
                    <div className="overlay-score">
                      <span className="overlay-score-label">YOUR SCORE</span>
                      <span className="overlay-score-value">{overlay.score}</span>
                      {overlay.newBest && <span className="overlay-new-best">NEW BEST!</span>}
                    </div>
                  )}
                  {overlay.score !== null && submitMsg && <p className="submit-msg">{submitMsg}</p>}
                  <button className="btn-primary" onClick={handleAction}>
                    <span>{overlay.btn}</span>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
                  </button>
                  <p className="overlay-hint desktop-hint">Arrow keys or WASD to move &middot; Space to pause</p>
                  <p className="overlay-hint mobile-hint">Use the pad below &middot; Tap pause anytime</p>
                </div>
              </div>
            </div>

            <div className="controls-bar">
              <button className="btn-secondary" onClick={doPause} disabled={!running}>
                {paused ? (
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><polygon points="6,4 20,12 6,20"/></svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="3" height="16" rx="1"/><rect x="15" y="4" width="3" height="16" rx="1"/></svg>
                )}
                <span>{paused ? "Resume" : "Pause"}</span>
              </button>
              <button className="btn-secondary btn-ghost" onClick={startGame}>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
                <span>Restart</span>
              </button>
            </div>

            <div className="touch-controls" aria-label="Touch controls">
              <div className="dpad">
                <button className="dpad-btn dpad-up" aria-label="Move up" onPointerDown={(e)=>{e.preventDefault(); turn({x:0,y:-1});}}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m18 15-6-6-6 6"/></svg></button>
                <button className="dpad-btn dpad-left" aria-label="Move left" onPointerDown={(e)=>{e.preventDefault(); turn({x:-1,y:0});}}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg></button>
                <button className="dpad-btn dpad-center" aria-label="Pause or play" onClick={handleAction}>
                  {paused || !running ? (
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><polygon points="8,5 20,12 8,19"/></svg>
                  ) : (
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="3" height="14" rx="1"/><rect x="15" y="5" width="3" height="14" rx="1"/></svg>
                  )}
                </button>
                <button className="dpad-btn dpad-right" aria-label="Move right" onPointerDown={(e)=>{e.preventDefault(); turn({x:1,y:0});}}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6"/></svg></button>
                <button className="dpad-btn dpad-down" aria-label="Move down" onPointerDown={(e)=>{e.preventDefault(); turn({x:0,y:1});}}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg></button>
              </div>
            </div>
          </section>

          <aside className="side-panel">
            <div className="info-card">
              <div className="board-head">
                <p className="info-label" style={{marginBottom:0}}>PLAYER LOGIN</p>
                {playerName && !loginOpen && <button className="link-btn" onClick={() => { setLoginInput(playerName); setLoginMsg(""); setLoginOpen(true); }}>Change</button>}
              </div>
              {playerName && !loginOpen ? (
                <p className="board-note">Playing as <strong className="player-name">{playerName}</strong> &middot; scores save automatically.</p>
              ) : (
                <>
                  <p className="board-note" style={{marginBottom:10}}>Pick a unique username. Your best score updates on the global board automatically.</p>
                  <div className="submit-row">
                    <input className="name-input" value={loginInput} onChange={(e) => setLoginInput(e.target.value.slice(0,20))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); loginUser(); } }} placeholder="Your username" maxLength={20} autoComplete="username" />
                    <button className="btn-secondary btn-save" onClick={loginUser} disabled={loginBusy}>{loginBusy ? "..." : "Log in"}</button>
                  </div>
                  {loginMsg && <p className="submit-msg" style={{marginBottom:0}}>{loginMsg}</p>}
                </>
              )}
            </div>
            <div className="info-card">
              <p className="info-label">HOW TO PLAY</p>
              <ul className="info-list">
                <li><span className="keycap">&larr; &uarr; &rarr; &darr;</span> or <span className="keycap">WASD</span> to steer</li>
                <li><span className="keycap">Space</span> to pause / resume</li>
                <li>Eat the glowing fruit to grow</li>
                <li>Go through a wall to pop out the other side</li>
                <li>Dodge the red spikes &mdash; they hurt</li>
                <li>Don&apos;t bite yourself</li>
              </ul>
            </div>
            <div className="info-card">
              <div className="board-head">
                <p className="info-label" style={{marginBottom:0}}>GLOBAL SCOREBOARD</p>
                <span className="board-total">{board.total} players</span>
              </div>
              {board.loading && <p className="board-note">Loading scores...</p>}
              {!board.loading && board.error && <p className="board-note board-note-error">{board.error}</p>}
              {!board.loading && !board.error && board.scores.length === 0 && <p className="board-note">No scores yet. Be the first.</p>}
              {!board.loading && !board.error && board.scores.length > 0 && (
                <ol className="score-list">
                  {board.scores.map((s, i) => (
                    <li key={i} className="score-row">
                      <span className="score-rank">{i + 1}</span>
                      <span className="score-name">{s.name}</span>
                      <span className="score-val">{s.score}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div className="info-card info-card-muted">
              <p className="info-label">THE DEAL</p>
              <p className="info-text">Every bite makes you longer. Every level makes you faster. How long can you keep it together?</p>
              <div className="level-pips" aria-label="Speed levels">
                {[1,2,3,4,5].map(n => <span key={n} className={`pip ${n <= level ? "active" : ""}`}></span>)}
              </div>
              <p className="info-small">speed climbs as you score</p>
            </div>
          </aside>
        </main>

        <footer className="footer">
          <p>Built for the fun of it. <span className="footer-dot" aria-hidden="true"></span> <span className="footer-muted">Your best score stays on this device.</span></p>
        </footer>
      </div>
    </>
  );
}
