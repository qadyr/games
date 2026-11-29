// Hillrider: экраны, управление, игровой цикл, прогресс.

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');

const LEVELS = 30;
const DT = 1 / 240; // шаг физики: всегда одинаковый, чтобы езда не зависела от экрана

const ui = {
  top: $('top'),
  pads: $('pads'),
  title: $('level-title'),
  progress: $('progress-fill'),
  dist: $('dist'),
  toast: $('toast'),
  menu: $('menu'),
  levels: $('levels'),
  win: $('win'),
  mute: $('mute'),
};

let unlocked = clamp(Number(Store.get('hr-unlocked', 1)) || 1, 1, LEVELS);
let level = unlocked;
let seed = 1;
let track = null;
let bike = null;
let state = 'menu'; // menu | play | crashed | win
let raceTime = 0;
let crashTimer = 0;
let started = false; // поехал ли игрок (до этого время не идёт)
let acc = 0; // накопленное время для шагов физики
const CHECK = 100; // чекпоинт каждые 100 м
let checkpoint = 5; // откуда продолжать после падения

// ---------- Управление ----------
const input = { gas: false, brake: false };
const keys = new Set();
const pointers = new Map(); // палец → координаты

const KEYMAP = {
  ArrowUp: 'gas', KeyW: 'gas', ArrowRight: 'gas', KeyD: 'gas',
  ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'brake', KeyA: 'brake',
};

const padEls = [...document.querySelectorAll('.pad')];

// Какие кнопки сейчас зажаты: клавиши + пальцы над экранными кнопками.
// Палец можно вести с кнопки на кнопку — нажатие переедет за ним.
function updateInput() {
  for (const k of Object.keys(input)) input[k] = false;
  for (const code of keys) if (KEYMAP[code]) input[KEYMAP[code]] = true;
  for (const el of padEls) {
    const r = el.getBoundingClientRect();
    let on = false;
    for (const p of pointers.values()) {
      if (p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom) on = true;
    }
    el.classList.toggle('on', on);
    if (on) input[el.dataset.act] = true;
  }
}

window.addEventListener('keydown', (e) => {
  if (KEYMAP[e.code]) e.preventDefault();
  Sound.unlock();
  if (e.repeat) return;
  if (state === 'play' || state === 'crashed') {
    if (e.code === 'KeyR') return restart();
    if (e.code === 'Escape') return showMenu();
  } else if (state === 'win' && (e.code === 'Enter' || e.code === 'Space')) {
    return nextLevel();
  }
  keys.add(e.code);
  updateInput();
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  updateInput();
});
window.addEventListener('blur', () => {
  keys.clear();
  pointers.clear();
  updateInput();
});

ui.pads.addEventListener('pointerdown', (e) => {
  Sound.unlock();
  e.preventDefault();
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  updateInput();
});
window.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  updateInput();
});
for (const ev of ['pointerup', 'pointercancel']) {
  window.addEventListener(ev, (e) => {
    pointers.delete(e.pointerId);
    updateInput();
  });
}

// ---------- Заезд ----------
function startLevel(n, keepTrack) {
  level = n;
  if (!keepTrack) seed = (Math.random() * 2 ** 31) | 0; // новая трасса при каждом заходе
  track = makeTrack(level, seed);
  bike = new Bike(5, track);
  checkpoint = 5;
  raceTime = 0;
  started = false;
  state = 'play';
  ui.title.textContent = `Level ${level}`;
  hide(ui.menu, ui.levels, ui.win);
  show(ui.top, ui.pads);
  Camera.follow(bike, innerWidth, innerHeight, 0, true);
  if (level === 1 && !keepTrack) {
    toast('In the air: gas tilts back, brake tilts forward. Let go of gas to stop spinning!', 4500);
  }
}

// Кнопка ↺ и клавиша R — та же трасса с самого начала
function restart() {
  startLevel(level, true);
}

// После падения — с последнего чекпоинта; время заезда идёт дальше
function respawn() {
  bike = new Bike(checkpoint, track);
  state = 'play';
  Camera.follow(bike, innerWidth, innerHeight, 0, true);
}

// Чекпоинты: каждые CHECK метров, но не у самого финиша
function checkpointsOf(t) {
  const list = [];
  for (let x = CHECK; x < t.finishX - 30; x += CHECK) list.push(x);
  return list;
}

function nextLevel() {
  startLevel(Math.min(level + 1, LEVELS));
}

function crash() {
  state = 'crashed';
  crashTimer = 1.4;
  Sound.crash();
  buzz(60);
  toast('Crashed!', 1200);
}

function finish() {
  state = 'win';
  Sound.win();
  buzz([20, 40, 20]);
  if (level + 1 > unlocked && level < LEVELS) {
    unlocked = level + 1;
    Store.set('hr-unlocked', unlocked);
  }
  $('win-text').textContent = `Level ${level} · ${formatTime(raceTime)}`;
  $('next-btn').style.display = level < LEVELS ? '' : 'none';
  hide(ui.pads);
  show(ui.win);
}

function formatTime(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function update(dt) {
  if (!bike) return;
  if (state === 'play' || state === 'crashed') {
    const inp = state === 'play' ? input : {};
    if (state === 'play' && (input.gas || input.brake)) started = true;
    acc += dt;
    while (acc >= DT) {
      bike.step(DT, inp, track);
      acc -= DT;
    }
    if (started && state === 'play') raceTime += dt;

    // Проехал чекпоинт — запомнить
    if (state === 'play') {
      for (const x of checkpointsOf(track)) {
        if (x > checkpoint && bike.seat.x >= x) {
          checkpoint = x;
          Sound.checkpoint();
          toast('Checkpoint', 1000);
        }
      }
    }

    if (state === 'play' && bike.crashed) crash();
    else if (state === 'play' && bike.seat.x >= track.finishX) finish();

    if (state === 'crashed') {
      crashTimer -= dt;
      if (crashTimer <= 0) respawn();
    }
  }
  const p = clamp((bike.seat.x - 5) / (track.finishX - 5), 0, 1);
  ui.progress.style.width = `${(p * 100).toFixed(1)}%`;
  ui.dist.textContent = `${Math.max(0, Math.round(track.finishX - bike.seat.x))} m`;
  Sound.motor(bike.spin[0], bike.throttle, state === 'play');
}

// ---------- Экраны ----------
function show(...els) {
  for (const el of els) el.classList.remove('hidden');
}
function hide(...els) {
  for (const el of els) el.classList.add('hidden');
}

let toastTimer = 0;
function toast(text, ms) {
  ui.toast.textContent = text;
  show(ui.toast);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => hide(ui.toast), ms);
}

function touchUI() {
  return matchMedia('(hover: none), (pointer: coarse)').matches;
}

function showMenu() {
  state = 'menu';
  $('play-level').textContent = unlocked;
  hide(ui.top, ui.pads, ui.levels, ui.win, ui.toast);
  show(ui.menu);
}

function showLevels() {
  const grid = $('level-grid');
  grid.innerHTML = '';
  for (let n = 1; n <= LEVELS; n++) {
    const b = document.createElement('button');
    b.className = 'lvl' + (n === unlocked ? ' current' : '');
    b.textContent = n;
    b.disabled = n > unlocked;
    b.onclick = () => startLevel(n);
    grid.appendChild(b);
  }
  hide(ui.menu);
  show(ui.levels);
}

$('play-btn').onclick = () => {
  Sound.unlock();
  startLevel(unlocked);
};
$('levels-btn').onclick = showLevels;
$('levels-back').onclick = showMenu;
$('menu-btn').onclick = showMenu;
$('restart-btn').onclick = restart;
$('next-btn').onclick = nextLevel;
$('win-retry').onclick = () => startLevel(level);
$('win-menu').onclick = showMenu;

function renderMute() {
  ui.mute.textContent = Sound.muted ? '🔇 Sound' : '🔊 Sound';
}
ui.mute.onclick = () => {
  Sound.toggle();
  renderMute();
};
renderMute();

// ---------- Холст и цикл ----------
function layout() {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  canvas.style.width = innerWidth + 'px';
  canvas.style.height = innerHeight + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  Camera.fit(innerWidth, innerHeight);
  document.body.classList.toggle('touch', touchUI());
}
window.addEventListener('resize', layout);

let last = 0;
function frame(t) {
  const dt = Math.min((t - last) / 1000 || 0, 0.05);
  last = t;
  update(dt);
  if (bike) Camera.follow(bike, innerWidth, innerHeight, dt);
  if (track) drawWorld(ctx, innerWidth, innerHeight, track, bike, checkpointsOf(track), checkpoint);
  requestAnimationFrame(frame);
}

layout();
// За меню — живой фон: мотоцикл стоит на трассе текущего уровня
track = makeTrack(unlocked, 7);
bike = new Bike(5, track);
Camera.follow(bike, innerWidth, innerHeight, 0, true);
showMenu();
requestAnimationFrame(frame);
