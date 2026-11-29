// Рисование, перетаскивание фигур, экраны и сохранение.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);

const TRAY_SCALE = 0.5; // фигуры внизу — в половину клетки

// Размеры (считаются в layout)
let W = 0, H = 0, dpr = 1;
let cell = 40, bx = 0, by = 0, boardS = 320;
let slots = [];

// Состояние партии: { board, tray, score, combo, since }
let state = null;
let best = +Store.get('bf-best', '0') || 0;
let over = false;
let playing = false;

// Анимации
let drag = null;              // фигура в руке
let trayAnim = [null, null, null];
let pops = new Map();         // клетка → время постановки
let fx = [];                  // исчезающие клетки
let parts = [];               // осколки
let floats = [];              // всплывающий текст
let now = performance.now();
const FONT = getComputedStyle(document.body).fontFamily;

// ---------- Цвета блоков: светлый и тёмный оттенок ----------
function mix(hex, to, k) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(lerp(v, to, k)));
  return `rgb(${ch[0]},${ch[1]},${ch[2]})`;
}
const SHADES = COLORS.map((c) => ({ base: c, dark: mix(c, 0, 0.28), light: mix(c, 255, 0.35) }));

function rrect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// Один «объёмный» блок: тёмный низ, основной цвет, светлый блик сверху
function block(x, y, s, color, alpha = 1) {
  const sh = SHADES[color];
  const g = s * 0.05;
  const inner = s - g * 2;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = sh.dark;
  rrect(x + g, y + g, inner, inner, s * 0.16);
  ctx.fill();
  ctx.fillStyle = sh.base;
  rrect(x + g, y + g, inner, inner - s * 0.1, s * 0.16);
  ctx.fill();
  ctx.fillStyle = sh.light;
  rrect(x + g + s * 0.14, y + g + s * 0.08, inner - s * 0.28, s * 0.1, s * 0.05);
  ctx.fill();
  ctx.globalAlpha = 1;
}

// ---------- Размеры ----------
function layout() {
  dpr = Math.min(window.devicePixelRatio || 1, 3);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';

  const topH = $('top').getBoundingClientRect().bottom + 8;
  const bottomPad = 16;
  const availW = Math.min(W - 32, 480);
  const availH = H - topH - bottomPad;
  const TRAY = 3.6; // высота лотка в клетках
  cell = Math.floor(Math.min(availW / N, availH / (N + TRAY)));
  boardS = cell * N;
  bx = Math.round((W - boardS) / 2);
  const total = boardS + cell * TRAY;
  by = Math.round(topH + Math.max(0, (availH - total) / 2));

  const trayY = by + boardS + cell * 0.5;
  slots = [0, 1, 2].map((i) => ({ x: bx + (i * boardS) / 3, y: trayY, w: boardS / 3, h: cell * 3 }));
}

// ---------- Партия ----------
function newGame() {
  state = { board: emptyBoard(), tray: [], score: 0, combo: 0, since: 0 };
  over = false;
  fx = []; parts = []; floats = []; pops.clear();
  dealTray();
  updateScore(false);
  save();
}

function dealTray() {
  state.tray = newTray(state.board);
  trayAnim = state.tray.map((_, i) => ({ kind: 'spawn', t0: now, delay: i * 70, dur: 280 }));
}

function save() {
  if (!state || over) Store.remove('bf-save');
  else Store.set('bf-save', JSON.stringify(state));
}

function load() {
  try {
    const s = JSON.parse(Store.get('bf-save', 'null'));
    if (s && s.board && s.tray) return s;
  } catch (e) {}
  return null;
}

function updateScore(bump = true) {
  $('score').textContent = state ? state.score : 0;
  $('best').textContent = Math.max(best, state ? state.score : 0);
  if (bump) {
    $('score').classList.add('bump');
    setTimeout(() => $('score').classList.remove('bump'), 120);
  }
}

function commit(i, r, c) {
  const p = state.tray[i];
  state.tray[i] = null;
  const res = place(state.board, p, r, c);

  for (const [dr, dc] of p.cells) pops.set((r + dr) * N + (c + dc), now);

  let pts = p.cells.length;
  const cx = bx + (c + p.w / 2) * cell;
  const cy = by + (r + p.h / 2) * cell;

  if (res.lines > 0) {
    state.combo++;
    state.since = 0;
    const bonus = lineBonus(res.lines) * Math.max(1, state.combo);
    pts += bonus;

    // Клетки исчезают волной от места постановки
    const pr = r + p.h / 2, pc = c + p.w / 2;
    for (const q of res.cleared) {
      const delay = Math.hypot(q.r + 0.5 - pr, q.c + 0.5 - pc) * 28;
      fx.push({ ...q, t0: now + delay });
      for (let k = 0; k < 2; k++) {
        parts.push({
          x: bx + (q.c + 0.5) * cell, y: by + (q.r + 0.5) * cell,
          vx: (Math.random() - 0.5) * 6, vy: -Math.random() * 5 - 1,
          s: cell * (0.15 + Math.random() * 0.15), color: q.color,
          t0: now + delay, life: 600,
        });
      }
    }

    floats.push({ text: '+' + bonus, x: cx, y: cy, t0: now, size: 1 });
    if (state.combo >= 2) floats.push({ text: 'Combo ×' + state.combo, x: W / 2, y: by + boardS / 2, t0: now + 120, size: 1.2 });
    if (boardEmpty(state.board)) {
      state.score += CLEAR_BOARD_BONUS;
      floats.push({ text: 'Clean board! +' + CLEAR_BOARD_BONUS, x: W / 2, y: by + boardS * 0.35, t0: now + 250, size: 1.2 });
    }
    Sound.clear(res.lines, state.combo);
  } else {
    state.since++;
    if (state.since >= COMBO_GRACE) state.combo = 0;
    Sound.place();
  }

  state.score += pts;
  updateScore();

  if (state.tray.every((x) => !x)) dealTray();

  if (!state.tray.some((x) => x && canPlace(state.board, x))) gameOver();
  save();
}

function gameOver() {
  over = true;
  const score = state.score;
  const isBest = score > best;
  if (isBest) {
    best = score;
    Store.set('bf-best', String(best));
  }
  Store.remove('bf-save');
  setTimeout(() => {
    Sound.over();
    $('final').textContent = score;
    $('over-text').innerHTML = isBest && score > 0 ? '<b>New best!</b>' : 'Best: ' + best;
    show('over');
  }, 900);
}

// ---------- Экраны ----------
function show(id) {
  ['menu', 'over'].forEach((s) => $(s).classList.toggle('hidden', s !== id));
  playing = id === null;
  $('top').classList.toggle('hidden', id === 'menu');
}

function openMenu() {
  const hasGame = state && !over;
  $('play-btn').textContent = hasGame ? 'Continue' : 'Play';
  $('new-btn').classList.toggle('gone', !hasGame);
  show('menu');
}

$('play-btn').onclick = () => {
  Sound.unlock();
  if (!state || over) newGame();
  show(null);
};
$('new-btn').onclick = () => {
  Sound.unlock();
  newGame();
  show(null);
};
$('again-btn').onclick = () => {
  Sound.unlock();
  newGame();
  show(null);
};
$('over-menu').onclick = openMenu;
$('menu-btn').onclick = openMenu;

function updateMuteLabel() {
  $('mute').textContent = Sound.muted ? '🔇 Sound off' : '🔊 Sound';
}
$('mute').onclick = () => {
  Sound.unlock();
  Sound.toggle();
  updateMuteLabel();
};

// ---------- Перетаскивание ----------
function pieceScale() {
  if (!drag) return TRAY_SCALE;
  const k = clamp((now - drag.t0) / 120, 0, 1);
  return lerp(TRAY_SCALE, 1, easeOut(k));
}

// Насколько фигура поднята над пальцем (плавно в начале)
function liftNow() {
  return drag.lift * easeOut(clamp((now - drag.t0) / 120, 0, 1));
}

// Левый верхний угол фигуры в руке (в пикселях, при полном размере)
function dragTopLeft() {
  const p = drag.piece;
  return {
    x: drag.x - (p.w * cell) / 2,
    y: drag.y - liftNow() - (p.h * cell) / 2,
  };
}

function updateTarget() {
  const tl = dragTopLeft();
  const c = Math.round((tl.x - bx) / cell);
  const r = Math.round((tl.y - by) / cell);
  drag.target = fits(state.board, drag.piece, r, c) ? { r, c } : null;
}

canvas.addEventListener('pointerdown', (e) => {
  if (!playing || over || drag) return;
  Sound.unlock();
  const i = slots.findIndex((s) => e.clientX >= s.x && e.clientX < s.x + s.w && e.clientY >= s.y - cell * 0.4 && e.clientY < s.y + s.h + cell * 0.4);
  if (i < 0 || !state.tray[i]) return;
  // Мышью держим фигуру под курсором, пальцем — над пальцем, чтобы её было видно
  const lift = e.pointerType === 'mouse' ? 0 : cell * 1.6;
  drag = { i, piece: state.tray[i], x: e.clientX, y: e.clientY, lift, t0: now, target: null, id: e.pointerId };
  trayAnim[i] = null;
  canvas.setPointerCapture(e.pointerId);
  updateTarget();
  Sound.pick();
});

canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  drag.x = e.clientX;
  drag.y = e.clientY;
  updateTarget();
});

function release(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag;
  drag = null;
  if (d.target && !over) {
    commit(d.i, d.target.r, d.target.c);
  } else {
    // Вернуть фигуру в лоток
    const s = lerp(TRAY_SCALE, 1, easeOut(clamp((now - d.t0) / 120, 0, 1)));
    trayAnim[d.i] = { kind: 'return', t0: now, dur: 180, fx: d.x, fy: d.y - d.lift * easeOut(clamp((now - d.t0) / 120, 0, 1)), fs: s };
    if (e.type === 'pointerup') Sound.back();
  }
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

// ---------- Рисование ----------
function drawPiece(p, cx, cy, scale, alpha) {
  const s = cell * scale;
  const x0 = cx - (p.w * s) / 2;
  const y0 = cy - (p.h * s) / 2;
  for (const [r, c] of p.cells) block(x0 + c * s, y0 + r * s, s, p.color, alpha);
}

function drawBoard() {
  const pad = Math.max(4, cell * 0.12);
  ctx.fillStyle = '#2d2520';
  rrect(bx - pad, by - pad, boardS + pad * 2, boardS + pad * 2, cell * 0.3);
  ctx.fill();

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const x = bx + c * cell;
      const y = by + r * cell;
      const v = state.board[r][c];
      if (v < 0) {
        ctx.fillStyle = '#3a312a';
        rrect(x + cell * 0.05, y + cell * 0.05, cell * 0.9, cell * 0.9, cell * 0.14);
        ctx.fill();
        continue;
      }
      // Только что поставленный блок слегка «подпрыгивает»
      const t0 = pops.get(r * N + c);
      let s = cell;
      if (t0 !== undefined) {
        const k = (now - t0) / 200;
        if (k >= 1) pops.delete(r * N + c);
        else s = cell * (1 + 0.1 * Math.sin(Math.PI * k));
      }
      block(x + (cell - s) / 2, y + (cell - s) / 2, s, v);
    }
  }
}

function drawFx() {
  fx = fx.filter((f) => now - f.t0 < 260);
  for (const f of fx) {
    const k = clamp((now - f.t0) / 260, 0, 1);
    const s = cell * (1 - k * k);
    if (s <= 0) continue;
    const x = bx + (f.c + 0.5) * cell - s / 2;
    const y = by + (f.r + 0.5) * cell - s / 2;
    block(x, y, s, f.color, 1 - k * 0.5);
  }

  parts = parts.filter((p) => now - p.t0 < p.life);
  for (const p of parts) {
    const t = (now - p.t0) / 16.7;
    if (t < 0) continue;
    const k = (now - p.t0) / p.life;
    const x = p.x + p.vx * t;
    const y = p.y + p.vy * t + 0.15 * t * t;
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = SHADES[p.color].base;
    rrect(x - p.s / 2, y - p.s / 2, p.s, p.s, p.s * 0.2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFloats() {
  floats = floats.filter((f) => now - f.t0 < 900);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const f of floats) {
    const k = (now - f.t0) / 900;
    if (k < 0) continue;
    const size = Math.round(cell * 0.6 * f.size * (k < 0.15 ? backOut(k / 0.15) : 1));
    const y = f.y - easeOut(k) * cell * 0.9;
    ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
    ctx.font = `900 ${size}px ${FONT}`;
    ctx.lineWidth = size * 0.22;
    ctx.strokeStyle = '#2a2118';
    ctx.strokeText(f.text, f.x, y);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(f.text, f.x, y);
  }
  ctx.globalAlpha = 1;
}

function drawTray() {
  state.tray.forEach((p, i) => {
    if (!p || (drag && drag.i === i)) return;
    const s = slots[i];
    let cx = s.x + s.w / 2;
    let cy = s.y + s.h / 2;
    let sc = TRAY_SCALE;
    const a = trayAnim[i];
    if (a) {
      const k = clamp((now - a.t0 - (a.delay || 0)) / a.dur, 0, 1);
      if (a.kind === 'spawn') {
        sc = TRAY_SCALE * backOut(k);
      } else {
        const e = easeOut(k);
        cx = lerp(a.fx, cx, e);
        cy = lerp(a.fy, cy, e);
        sc = lerp(a.fs, TRAY_SCALE, e);
      }
      if (k >= 1) trayAnim[i] = null;
    }
    if (sc <= 0.01) return;
    // Фигура, которой некуда встать, бледнеет
    const alpha = canPlace(state.board, p) ? 1 : 0.3;
    drawPiece(p, cx, cy, sc, alpha);
  });
}

function drawDrag() {
  if (!drag) return;
  const p = drag.piece;
  if (drag.target) {
    // Тень на поле — куда встанет фигура
    for (const [r, c] of p.cells) {
      block(bx + (drag.target.c + c) * cell, by + (drag.target.r + r) * cell, cell, p.color, 0.35);
    }
  }
  updateTarget();
  drawPiece(p, drag.x, drag.y - liftNow(), pieceScale(), 1);
}

function frame(t) {
  now = t;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (state) {
    drawBoard();
    drawFx();
    drawTray();
    drawDrag();
    drawFloats();
  }
  requestAnimationFrame(frame);
}

// ---------- Запуск ----------
window.addEventListener('resize', layout);
layout();
updateMuteLabel();

state = load(); // незаконченная партия, если была
updateScore(false);
openMenu();
requestAnimationFrame(frame);
