// Рисование, прицел, полёт шариков, экраны и сохранение.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);
const FONT = getComputedStyle(document.body).fontFamily;

// Цвета
const C = {
  field: '#f3e7d4',
  line: '#2a2118',
  danger: '#ff4757',
  ball: '#4a90e8',
  aim: '#5b9ef0',
  ring: '#3ecf62',
  weak: [247, 170, 140],   // блок почти разбит — лососевый
  strong: [255, 71, 87],   // жизни = номер хода — красный
  tough: [214, 40, 57],    // двойные жизни — тёмно-красный
};

// Размеры (считаются в layout)
let W = 0, H = 0, dpr = 1;
let cs = 50, fx = 0, fy = 0;   // клетка и левый верхний угол поля в пикселях

// phase: 'aim' — ждём выстрел, 'fly' — шарики летят, 'shift' — ряд съезжает, 'over'
let state = null;
let grid = null;
let phase = 'aim';
let best = +Store.get('vo-best', '0') || 0;
let playing = false;

let aim = null;     // { angle, pts } пока палец на экране
let fly = null;     // данные текущего залпа
let shiftT0 = 0;
let newRowT0 = -1e9;
let parts = [];
let floats = [];
let hits = new Map();  // блок → время последнего удара (вспышка)
let now = performance.now();
let last = now;

const px = (x) => fx + x * cs;
const py = (y) => fy + y * cs;

function rgb(a) {
  return `rgb(${a[0] | 0},${a[1] | 0},${a[2] | 0})`;
}
function mixRGB(a, b, k) {
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

// Цвет блока по запасу жизней относительно номера хода
function brickColor(hp) {
  const t = hp / state.turn;
  if (t <= 1) return mixRGB(C.weak, C.strong, Math.pow(t, 0.7));
  return mixRGB(C.strong, C.tough, clamp(t - 1, 0, 1));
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

  const topH = $('top').getBoundingClientRect().bottom + 6;
  const botH = $('bottom').getBoundingClientRect().height + 6;
  const availW = Math.min(W - 16, 480);
  const availH = H - topH - botH;
  cs = Math.floor(Math.min(availW / COLS, availH / ROWS));
  fx = Math.round((W - cs * COLS) / 2);
  fy = Math.round(topH + Math.max(0, (availH - cs * ROWS) / 2));
}

// ---------- Партия ----------
function startGame(s) {
  state = s;
  grid = buildGrid(state);
  phase = 'aim';
  aim = null; fly = null;
  parts = []; floats = []; hits.clear();
  newRowT0 = now;
  updateScore();
  save();
}

function save() {
  if (!state || phase === 'over') Store.remove('vo-save');
  else Store.set('vo-save', JSON.stringify(state));
}

function load() {
  try {
    const s = JSON.parse(Store.get('vo-save', 'null'));
    if (s && s.bricks && s.rings && s.turn) return s;
  } catch (e) {}
  return null;
}

function updateScore() {
  $('score').textContent = state ? state.turn : 1;
  $('best').textContent = Math.max(best, state ? state.turn : 0);
}

// ---------- Прицел ----------
// Палец выше линии запуска — шарик летит в сторону пальца.
// Палец ниже — как рогатка: летит в обратную сторону.
function aimFrom(ex, ey) {
  const lx = px(state.launchX), ly = py(ROWS - BALL_R);
  let dx = ex - lx, dy = ly - ey;
  if (dy < 0) { dx = -dx; dy = -dy; }
  if (Math.hypot(dx, dy) < cs * 0.4) return null;
  const angle = clamp(Math.atan2(dy, dx), MIN_ANGLE, Math.PI - MIN_ANGLE);
  return { angle, pts: traceAim(state.launchX, angle, grid) };
}

let pointerId = null;
canvas.addEventListener('pointerdown', (e) => {
  if (!playing || phase !== 'aim' || pointerId !== null) return;
  Sound.unlock();
  pointerId = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  aim = aimFrom(e.clientX, e.clientY);
});

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== pointerId || phase !== 'aim') return;
  aim = aimFrom(e.clientX, e.clientY);
});

function release(e) {
  if (e.pointerId !== pointerId) return;
  pointerId = null;
  const a = aim;
  aim = null;
  if (e.type === 'pointerup' && a && phase === 'aim' && playing) shoot(a.angle);
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

// ---------- Полёт ----------
function shoot(angle) {
  phase = 'fly';
  fly = {
    angle,
    balls: [],
    toLaunch: state.balls,
    timer: 0,
    firstX: null,
    gained: 0,
    t: 0,
    speed: 1,
    acc: 0,
  };
  Sound.shoot();
}

function onBrick(br) {
  br.hp--;
  hits.set(br, now);
  if (br.hp > 0) { Sound.hit(); return; }
  grid[br.r * COLS + br.c] = null;
  state.bricks = state.bricks.filter((b) => b !== br);
  const col = brickColor(1);
  for (let k = 0; k < 8; k++) {
    parts.push({
      x: br.c + 0.5, y: br.r + 0.5,
      vx: (Math.random() - 0.5) * 6, vy: (Math.random() - 0.8) * 6,
      s: 0.1 + Math.random() * 0.12, color: rgb(col), t0: now, life: 500,
    });
  }
  Sound.brk();
}

function land(b) {
  b.state = 'land';
  if (fly.firstX === null) fly.firstX = clamp(b.x, BALL_R, COLS - BALL_R);
}

function simStep() {
  const f = fly;
  f.t += STEP;

  // Выпускаем шарики по одному
  if (f.toLaunch > 0) {
    f.timer -= STEP;
    if (f.timer <= 0) {
      f.balls.push({
        x: state.launchX, y: ROWS - BALL_R,
        vx: Math.cos(f.angle) * SPEED, vy: -Math.sin(f.angle) * SPEED,
        state: 'fly',
      });
      f.toLaunch--;
      f.timer = FIRE_GAP;
    }
  }

  for (const b of f.balls) {
    if (b.state === 'fly') {
      moveBall(b, STEP, grid, onBrick);
      // Кольца
      for (let i = state.rings.length - 1; i >= 0; i--) {
        const g = state.rings[i];
        if (Math.hypot(b.x - (g.c + 0.5), b.y - (g.r + 0.5)) < RING_R + BALL_R) {
          state.rings.splice(i, 1);
          f.gained++;
          floats.push({ text: '+1', x: g.c + 0.5, y: g.r + 0.5, t0: now, color: C.ring });
          parts.push({ ring: true, x: g.c + 0.5, y: g.r + 0.5, t0: now, life: 350 });
          Sound.ring();
        }
      }
      if (b.y >= ROWS - BALL_R && b.vy > 0) {
        b.y = ROWS - BALL_R;
        land(b);
      }
    } else {
      // Упавший шарик катится к месту следующего выстрела
      const tx = fly.firstX, ty = ROWS - BALL_R;
      const dx = tx - b.x, dy = ty - b.y;
      const d = Math.hypot(dx, dy);
      const v = 14 * STEP;
      if (d <= v) { b.x = tx; b.y = ty; }
      else { b.x += (dx / d) * v; b.y += (dy / d) * v; }
    }
  }

  if (f.toLaunch === 0 && f.balls.every((b) => b.state === 'land')) endTurn();
}

// Вернуть все шарики сразу
function recall() {
  if (phase !== 'fly') return;
  if (fly.firstX === null) fly.firstX = state.launchX;
  fly.toLaunch = 0;
  for (const b of fly.balls) b.state = 'land';
  endTurn();
}

function endTurn() {
  const f = fly;
  state.launchX = f.firstX ?? state.launchX;
  state.balls += f.gained;
  const res = shiftDown(state);
  if (res.rings) {
    floats.push({ text: '+' + res.rings, x: state.launchX, y: ROWS - 1, t0: now, color: C.ring });
  }
  grid = buildGrid(state);
  shiftT0 = now;
  phase = 'shift';
  Sound.shift();

  if (res.over) {
    gameOver();
    return;
  }
  state.turn++;
  addRow(state);
  grid = buildGrid(state);
  newRowT0 = now;
  updateScore();
  save();
}

function gameOver() {
  phase = 'over';
  const score = state.turn;
  const isBest = score > best;
  if (isBest) {
    best = score;
    Store.set('vo-best', String(best));
  }
  Store.remove('vo-save');
  updateScore();
  setTimeout(() => {
    Sound.over();
    $('final').textContent = score;
    $('over-text').innerHTML = isBest ? '<b>New best!</b>' : 'Best: ' + best;
    show('over');
  }, 900);
}

function update(dt) {
  if (phase === 'fly') {
    // Долгий залп ускоряется сам; кнопка Faster — ещё быстрее
    if (fly.t > 7) fly.speed = Math.max(fly.speed, 2);
    if (fly.t > 15) fly.speed = Math.max(fly.speed, 3);
    fly.acc += dt * fly.speed;
    let n = 0;
    while (fly.acc >= STEP && phase === 'fly' && n++ < 4000) {
      fly.acc -= STEP;
      simStep();
    }
  } else if (phase === 'shift') {
    // Шарики докатываются к месту следующего выстрела
    for (const b of fly.balls) {
      const dx = state.launchX - b.x, dy = ROWS - BALL_R - b.y;
      const d = Math.hypot(dx, dy), v = 40 * dt;
      if (d <= v) { b.x += dx; b.y += dy; } else { b.x += (dx / d) * v; b.y += (dy / d) * v; }
    }
    if (now - shiftT0 > 260) {
      phase = 'aim';
      fly = null;
    }
  }
  // Кнопки внизу видны, только пока шарики летают (и не в самом начале)
  const showBar = playing && phase === 'fly' && fly.t > 1;
  $('bottom').classList.toggle('hidden', !showBar);
  $('fast-btn').classList.toggle('on', !!fly && fly.speed >= 3);
}

// ---------- Экраны ----------
function show(id) {
  ['menu', 'over'].forEach((s) => $(s).classList.toggle('hidden', s !== id));
  playing = id === null;
  $('top').classList.toggle('hidden', id === 'menu');
}

function openMenu() {
  const hasGame = state && phase !== 'over';
  $('play-btn').textContent = hasGame ? 'Continue' : 'Play';
  $('new-btn').classList.toggle('gone', !hasGame);
  show('menu');
}

$('play-btn').onclick = () => {
  Sound.unlock();
  if (!state || phase === 'over') startGame(newState());
  show(null);
};
$('new-btn').onclick = () => {
  Sound.unlock();
  startGame(newState());
  show(null);
};
$('again-btn').onclick = () => {
  Sound.unlock();
  startGame(newState());
  show(null);
};
$('over-menu').onclick = openMenu;
$('menu-btn').onclick = openMenu;
$('fast-btn').onclick = () => {
  if (fly) fly.speed = Math.min(fly.speed * 2, 4);
};
$('recall-btn').onclick = recall;

function updateMuteLabel() {
  $('mute').textContent = Sound.muted ? '🔇 Sound off' : '🔊 Sound';
}
$('mute').onclick = () => {
  Sound.unlock();
  Sound.toggle();
  updateMuteLabel();
};

// ---------- Рисование ----------
function drawField() {
  const w = cs * COLS, h = cs * ROWS;
  ctx.fillStyle = C.field;
  ctx.fillRect(fx, fy, w, h);
  const lw = Math.max(3, Math.round(cs * 0.08));
  ctx.fillStyle = C.line;
  ctx.fillRect(fx - lw, fy - lw, w + lw * 2, lw);
  // Нижняя линия краснеет, если блоки в шаге от неё
  const danger = phase !== 'over' && inDanger(state);
  ctx.fillStyle = danger ? C.danger : C.line;
  if (danger) ctx.globalAlpha = 0.6 + 0.4 * Math.sin(now / 150);
  ctx.fillRect(fx - lw, fy + h, w + lw * 2, lw);
  ctx.globalAlpha = 1;
}

// Сдвиг вниз: все предметы съезжают на клетку
function shiftOffset() {
  if (phase !== 'shift' && phase !== 'over') return 0;
  const k = clamp((now - shiftT0) / 240, 0, 1);
  return -(1 - easeOut(k));
}

function drawBricks() {
  const off = shiftOffset();
  const pop = clamp((now - newRowT0) / 260, 0, 1);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const b of state.bricks) {
    let s = 1 - GAP * 2;
    const h = hits.get(b);
    let flash = 0;
    if (h !== undefined) {
      const k = (now - h) / 120;
      if (k >= 1) hits.delete(b);
      else { flash = 1 - k; s *= 1 - 0.06 * flash; }
    }
    // Новый ряд «выпрыгивает»
    if (b.r === 1 && pop < 1) s *= backOut(pop);
    if (s <= 0) continue;
    const cx = px(b.c + 0.5), cy = py(b.r + 0.5 + (b.r === 1 ? 0 : off));
    const size = s * cs;
    let col = brickColor(b.hp);
    if (flash) col = mixRGB(col, [255, 255, 255], 0.35 * flash);
    ctx.fillStyle = rgb(col);
    ctx.beginPath();
    ctx.roundRect(cx - size / 2, cy - size / 2, size, size, cs * 0.06);
    ctx.fill();

    const txt = String(b.hp);
    const fs = Math.round(cs * (txt.length >= 4 ? 0.3 : txt.length === 3 ? 0.36 : 0.42) * (size / cs));
    ctx.font = `800 ${fs}px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(txt, cx, cy + fs * 0.04);
  }
}

function drawRings() {
  const off = shiftOffset();
  const pop = clamp((now - newRowT0) / 260, 0, 1);
  for (const g of state.rings) {
    let k = 1 + 0.06 * Math.sin(now / 220 + g.c);
    if (g.r === 1 && pop < 1) k *= backOut(pop);
    if (k <= 0) continue;
    const cx = px(g.c + 0.5), cy = py(g.r + 0.5 + (g.r === 1 ? 0 : off));
    ctx.strokeStyle = C.ring;
    ctx.lineWidth = cs * 0.06;
    ctx.beginPath();
    ctx.arc(cx, cy, cs * 0.26 * k, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = C.ring;
    ctx.beginPath();
    ctx.arc(cx, cy, cs * 0.15 * k, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBall(x, y) {
  ctx.beginPath();
  ctx.arc(px(x), py(y), cs * BALL_R, 0, Math.PI * 2);
  ctx.fill();
}

function drawBalls() {
  ctx.fillStyle = C.ball;
  let count = 0, cx = state.launchX;
  if (phase === 'fly' || phase === 'shift') {
    for (const b of fly.balls) drawBall(b.x, b.y);
    if (fly.toLaunch > 0) { drawBall(state.launchX, ROWS - BALL_R); count = fly.toLaunch; }
  } else if (phase === 'aim') {
    drawBall(state.launchX, ROWS - BALL_R);
    count = state.balls;
  }
  // «×12» сбоку от шарика (у правой стены — слева от него)
  if (count > 0) {
    const fs = Math.round(cs * 0.34);
    ctx.font = `800 ${fs}px ${FONT}`;
    ctx.textBaseline = 'middle';
    const right = cx < COLS - 1.2;
    ctx.textAlign = right ? 'left' : 'right';
    const x = px(cx) + (right ? 1 : -1) * cs * (BALL_R + 0.12);
    ctx.fillText('×' + count, x, py(ROWS - BALL_R) - cs * 0.04);
  }
}

function drawAim() {
  if (!aim || phase !== 'aim') return;
  const pts = aim.pts;
  // Полупрозрачная дорожка
  ctx.strokeStyle = 'rgba(91, 158, 240, 0.25)';
  ctx.lineWidth = cs * 0.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(px(pts[0].x), py(pts[0].y));
  for (const p of pts) ctx.lineTo(px(p.x), py(p.y));
  ctx.stroke();
  // Точки через равные промежутки
  ctx.fillStyle = C.aim;
  const stepD = 0.45;
  let acc = stepD;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    acc += d;
    if (acc >= stepD) {
      acc = 0;
      ctx.beginPath();
      ctx.arc(px(pts[i].x), py(pts[i].y), cs * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawParts() {
  parts = parts.filter((p) => now - p.t0 < p.life);
  for (const p of parts) {
    const k = (now - p.t0) / p.life;
    if (k < 0) continue;
    if (p.ring) {
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = C.ring;
      ctx.lineWidth = cs * 0.06;
      ctx.beginPath();
      ctx.arc(px(p.x), py(p.y), cs * (0.26 + 0.3 * easeOut(k)), 0, Math.PI * 2);
      ctx.stroke();
      continue;
    }
    const t = (now - p.t0) / 1000;
    const x = p.x + p.vx * t;
    const y = p.y + p.vy * t + 9 * t * t;
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = p.color;
    const s = p.s * cs;
    ctx.fillRect(px(x) - s / 2, py(y) - s / 2, s, s);
  }
  ctx.globalAlpha = 1;
}

function drawFloats() {
  floats = floats.filter((f) => now - f.t0 < 700);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const f of floats) {
    const k = (now - f.t0) / 700;
    const fs = Math.round(cs * 0.4);
    ctx.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1;
    ctx.font = `900 ${fs}px ${FONT}`;
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, px(f.x), py(f.y - easeOut(k) * 0.7));
  }
  ctx.globalAlpha = 1;
}

function frame(t) {
  now = t;
  const dt = Math.min((t - last) / 1000, 0.05);
  last = t;
  if (state && playing) update(dt);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (state) {
    drawField();
    drawAim();
    drawRings();
    drawBricks();
    drawParts();
    drawBalls();
    drawFloats();
  }
  requestAnimationFrame(frame);
}

// ---------- Запуск ----------
window.addEventListener('resize', layout);
layout();
updateMuteLabel();

const saved = load(); // незаконченная партия, если была
if (saved) startGame(saved);
openMenu();
requestAnimationFrame(frame);
