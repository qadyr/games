// Ringout: экраны, ввод, ходы, звёзды, сохранение прогресса.

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');

const ui = {
  top: $('top'),
  bottom: $('bottom'),
  title: $('level-title'),
  sub: $('level-sub'),
  moves: $('moves'),
  movesBox: $('moves-box'),
  toast: $('toast'),
  menu: $('menu'),
  levels: $('levels'),
  win: $('win'),
  mute: $('mute'),
};

let unlocked = Number(Store.get('ro-unlocked', 1)) || 1; // самый дальний открытый уровень
let stars = {}; // лучшие звёзды по уровням: { "3": 2, ... }
try {
  stars = JSON.parse(Store.get('ro-stars', '{}')) || {};
} catch (e) {
  stars = {};
}

let state = 'menu';
let level = null; // { n, board, par, solution } — исходный уровень, не меняется
const game = { board: null, cs: 0, ox: 0, oy: 0, dt: 0, flying: [], flashes: [] };
let levelN = 1;
let moves = 0;
// История для отката: положения до каждого поворота. dead — из положения уже не выйти.
let history = [];
let dead = false;
let blockedCount = 0;
let winTimer = 0;
let toastTimer = 0;

// ---------- Экраны ----------
function show(screen) {
  for (const el of [ui.menu, ui.levels, ui.win]) el.classList.toggle('hidden', el !== screen);
  const playing = screen === null;
  ui.top.classList.toggle('hidden', !playing && screen !== ui.win);
  ui.bottom.classList.toggle('hidden', !playing);
}

function openMenu() {
  state = 'menu';
  $('play-level').textContent = unlocked;
  hideToast();
  show(ui.menu);
}

function starText(n) {
  return '★'.repeat(n) + '☆'.repeat(3 - n);
}

function openLevels() {
  state = 'levels';
  const grid = $('level-grid');
  grid.innerHTML = '';
  const total = Math.max(20, Math.ceil(unlocked / 20) * 20);
  for (let n = 1; n <= total; n++) {
    const b = document.createElement('button');
    b.className = 'lvl' + (n === unlocked ? ' current' : '');
    b.disabled = n > unlocked;
    const s = stars[n] || 0;
    b.innerHTML = `${n}<small>${s ? starText(s) : '&nbsp;'}</small>`;
    b.addEventListener('click', () => startLevel(n));
    grid.appendChild(b);
  }
  show(ui.levels);
  const cur = grid.querySelector('.current');
  if (cur) cur.scrollIntoView({ block: 'center' });
}

// ---------- Уровень ----------
const levelCache = new Map();
function getLevel(n) {
  if (!levelCache.has(n)) levelCache.set(n, makeLevel(n));
  return levelCache.get(n);
}

function startLevel(n) {
  levelN = n;
  level = getLevel(n);
  game.board = level.board.clone();
  for (const r of game.board.cells) if (r) r.va = r.vt = r.g; // углы для анимации
  game.flying = [];
  game.flashes = [];
  game.bounds = ringBounds(game.board);
  history = [];
  dead = false;
  clearPulse();
  updateUndo();
  moves = 0;
  blockedCount = 0;
  winTimer = 0;
  state = 'play';
  ui.title.textContent = `Level ${n}`;
  ui.sub.textContent = `par ${level.par}`;
  updateMoves();
  show(null);
  layout();
  if (n === 1) showToast('Rings hang on the silver pegs and on each other. Tap a ring to turn it — whatever loses its hold falls away.', 6);
  else if (n === 2) showToast('One turn can drop a whole chain. Clear the board in as few moves as you can.', 5);
  else if (n === 6) showToast('Careful: turn a ring too early and it can lock its neighbor for good. Think before you tap!', 6);
  else hideToast();
  // Быстро подготовим следующий уровень, пока игрок думает
  setTimeout(() => getLevel(n + 1), 300);
}

function updateMoves() {
  ui.moves.textContent = moves;
  ui.movesBox.classList.toggle('over', level && moves > level.par);
}

function starsFor(m, par) {
  if (m <= par) return 3;
  if (m <= par + Math.ceil(par * 0.25)) return 2;
  return 1;
}

function finishLevel() {
  state = 'win';
  const s = starsFor(moves, level.par);
  if (s > (stars[levelN] || 0)) {
    stars[levelN] = s;
    Store.set('ro-stars', JSON.stringify(stars));
  }
  if (levelN + 1 > unlocked) {
    unlocked = levelN + 1;
    Store.set('ro-unlocked', unlocked);
  }
  $('win-stars').innerHTML = '★'.repeat(s) + `<span class="off">${'★'.repeat(3 - s)}</span>`;
  $('win-text').textContent =
    moves <= level.par ? `${moves} moves — perfect!` : `${moves} moves · par ${level.par}`;
  Sound.win();
  hideToast();
  show(ui.win);
}

// ---------- Ход ----------
function onTap(px, py) {
  if (state !== 'play' || winTimer) return;
  const b = game.board;
  const x = Math.floor((px - game.ox) / game.cs);
  const y = Math.floor((py - game.oy) / game.cs);
  const r = b.at(x, y);
  if (!r) return;
  if (toastTimer > 0 && levelN > 2) hideToast();

  const before = b.clone();
  const res = b.tap(x, y);
  moves++;
  if (res.type === 'rotate') {
    history.push({ board: before, dead });
    // Ход из тупика — тоже тупик (из него поле не очистить)
    updateUndo();
  }
  updateMoves();

  if (res.type === 'rotate') {
    r.vt += 1;
    Sound.turn();
    // Всё, что потеряло связь с крючками, улетает волнами — после поворота
    const now = performance.now();
    const ROT_MS = 170;
    const WAVE_MS = 110;
    res.waves.forEach((wave, i) => {
      for (const it of wave) {
        const cx = game.ox + (it.x + 0.5) * game.cs;
        const cy = game.oy + (it.y + 0.5) * game.cs;
        // Улетают от места поворота наружу
        let dx = it.x - x;
        let dy = it.y - y;
        if (!dx && !dy) {
          dx = (it.x + 0.5) / b.w - 0.5;
          dy = (it.y + 0.5) / b.h - 0.5 || -1;
        }
        const len = Math.hypot(dx, dy) || 1;
        game.flying.push({ r: it.r, cx, cy, dx: dx / len, dy: dy / len, t0: now + ROT_MS + i * WAVE_MS });
      }
      setTimeout(() => {
        Sound.pop(b.count + wave.length);
        buzz(8);
      }, ROT_MS + i * WAVE_MS);
    });
    if (res.waves.length) setTimeout(() => Sound.release(), ROT_MS - 40);
    if (b.count === 0) winTimer = (ROT_MS + res.waves.length * WAVE_MS + 450) / 1000;
    else {
      // Не попал ли игрок в тупик? Проверяем, когда всё долетит
      const boardNow = b;
      setTimeout(() => checkStuck(boardNow), ROT_MS + res.waves.length * WAVE_MS + 150);
    }
  } else {
    r.shake = performance.now();
    game.flashes.push({ x: res.at.x, y: res.at.y, t0: performance.now() });
    Sound.bump();
    buzz([20, 40, 20]);
    blockedCount++;
    if (levelN <= 3 || blockedCount === 1) {
      const text = {
        hook: 'This ring is hooked onto the red one. Turn that one first.',
        bump: 'Its stem would hit the red ring. Clear the way first.',
        peg: 'Its stem would hit the peg.',
      };
      showToast(text[res.why], 2.5);
    }
  }
}

// Тупик: ничего нельзя повернуть или поле уже не очистить
function checkStuck(b) {
  if (state !== 'play' || game.board !== b || !b.count) return;
  let canTurn = false;
  for (let y = 0; y < b.h && !canTurn; y++) {
    for (let x = 0; x < b.w; x++) {
      if (b.at(x, y) && b.check(x, y).type === 'rotate') {
        canTurn = true;
        break;
      }
    }
  }
  if (canTurn && canSolve(b)) return;
  const first = !dead;
  dead = true;
  if (!first) return; // уже сказали
  showToast(canTurn ? "Dead end — this board can't be cleared anymore. Tap ↶ to step back." : 'Dead end — nothing can turn. Tap ↶ to step back.', 8);
  $('undo-btn').classList.add('pulse');
  Sound.bump();
}

// ---------- Откат ----------
function updateUndo() {
  $('undo-btn').disabled = history.length === 0;
}

function clearPulse() {
  $('undo-btn').classList.remove('pulse');
  $('restart-btn').classList.remove('pulse');
}

// Шаг назад. Если сейчас тупик — сразу к последнему положению, из которого можно выйти.
// Ходы не вычитаются: ошибка стоит потраченных ходов, но не всего уровня.
function undo() {
  if (state !== 'play' || winTimer || !history.length) return;
  let entry = history.pop();
  if (dead) {
    // Отматываем, пока не найдём положение, из которого уровень ещё проходится
    while (history.length && (entry.dead || !canSolve(entry.board))) entry = history.pop();
  }
  game.board = entry.board.clone();
  for (const r of game.board.cells) {
    if (!r) continue;
    r.va = r.vt = r.g;
    r.shake = 0;
  }
  game.flying = [];
  game.flashes = [];
  dead = false;
  clearPulse();
  hideToast();
  updateUndo();
  Sound.turn();
  checkStuck(game.board); // на всякий случай: вдруг и это положение тупиковое
}

// ---------- Тост ----------
function showToast(text, sec) {
  ui.toast.textContent = text;
  ui.toast.classList.remove('hidden');
  toastTimer = sec;
}
function hideToast() {
  ui.toast.classList.add('hidden');
  toastTimer = 0;
}

// ---------- Размеры ----------
// Рамка вокруг колец (в клетках) вместе с ножками, торчащими за клетку.
// По ней центрируем поле, чтобы пустые ряды не сдвигали картинку.
function ringBounds(b) {
  const out = STEM_END + TUBE_W - 0.5; // насколько ножка выходит за свою клетку
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) {
      const r = b.at(x, y);
      if (!r) continue;
      const s = b.stemDir(r);
      x0 = Math.min(x0, x - (s === 3 ? out : 0));
      x1 = Math.max(x1, x + 1 + (s === 1 ? out : 0));
      y0 = Math.min(y0, y - (s === 0 ? out : 0));
      y1 = Math.max(y1, y + 1 + (s === 2 ? out : 0));
    }
  }
  // Крючки торчат за край поля
  const pegOut = 0.5 + PEG_LEN - 0.5;
  for (const p of b.pegList()) {
    if (p.d === 3) x0 = Math.min(x0, p.x - pegOut);
    if (p.d === 1) x1 = Math.max(x1, p.x + 1 + pegOut);
    if (p.d === 0) y0 = Math.min(y0, p.y - pegOut);
    if (p.d === 2) y1 = Math.max(y1, p.y + 1 + pegOut);
  }
  return { x0, y0, x1, y1 };
}

function layout() {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const W = window.innerWidth;
  const H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!game.board) return;
  const topH = ui.top.offsetHeight || 64;
  const botH = ui.bottom.offsetHeight || 90;
  const bb = game.bounds;
  const bw = bb.x1 - bb.x0;
  const bh = bb.y1 - bb.y0;
  const availW = W - 24;
  const availH = H - topH - botH - 24;
  game.cs = Math.floor(Math.min(availW / bw, availH / bh, 130));
  // Центр рамки колец — в центр свободного места
  game.ox = Math.round(W / 2 - (bb.x0 + bw / 2) * game.cs);
  game.oy = Math.round(topH + 12 + availH / 2 - (bb.y0 + bh / 2) * game.cs);
}

// ---------- Цикл ----------
let last = performance.now();
function frame(now) {
  game.dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (game.board && state !== 'menu' && state !== 'levels') Render.frame(ctx, game, now);
  if (toastTimer > 0) {
    toastTimer -= game.dt;
    if (toastTimer <= 0) hideToast();
  }
  if (winTimer > 0) {
    winTimer -= game.dt;
    if (winTimer <= 0) {
      winTimer = 0;
      finishLevel();
    }
  }
  requestAnimationFrame(frame);
}

// ---------- Кнопки и ввод ----------
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  Sound.unlock();
  onTap(e.clientX, e.clientY);
}, { passive: false });
document.addEventListener('touchmove', (e) => {
  if (!e.target.closest('.scroll')) e.preventDefault();
}, { passive: false });

$('play-btn').addEventListener('click', () => { Sound.unlock(); startLevel(unlocked); });
$('levels-btn').addEventListener('click', openLevels);
$('levels-back').addEventListener('click', openMenu);
$('menu-btn').addEventListener('click', openMenu);
$('restart-btn').addEventListener('click', () => startLevel(levelN));
$('undo-btn').addEventListener('click', undo);
$('next-btn').addEventListener('click', () => startLevel(levelN + 1));
$('win-retry').addEventListener('click', () => startLevel(levelN));
$('win-menu').addEventListener('click', openMenu);

function updateMuteLabel() {
  ui.mute.textContent = Sound.muted ? '🔇 Sound off' : '🔊 Sound';
}
ui.mute.addEventListener('click', () => {
  Sound.unlock();
  Sound.toggle();
  updateMuteLabel();
});

window.addEventListener('resize', layout);
updateMuteLabel();
layout();
openMenu();
requestAnimationFrame(frame);

// Открыть уровень по ссылке: ringout/#level=12 (удобно для проверки)
const linkLevel = Number((location.hash.match(/level=(\d+)/) || [])[1]);
if (linkLevel > 0) startLevel(linkLevel);
