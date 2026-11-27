// Точка входа: холст, игровой цикл, экраны и сохранение прогресса.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);
const ui = {
  top: $('top'), bottom: $('bottom'), levelTitle: $('level-title'), levelSub: $('level-sub'), hearts: $('hearts'),
  toast: $('toast'), menu: $('menu'), levels: $('levels'), levelGrid: $('level-grid'),
  chapters: $('chapters'), chapterList: $('chapter-list'), chapterTitle: $('chapter-title'),
  album: $('album'), albumGrid: $('album-grid'), albumCount: $('album-count'),
  daily: $('daily'), dailyStreak: $('daily-streak'), calendar: $('calendar'), dailyText: $('daily-text'),
  reward: $('reward'), rewardCanvas: $('reward-canvas'), rewardName: $('reward-name'),
  rewardCaption: $('reward-caption'), rewardStars: $('reward-stars'),
  win: $('win'), winStars: $('win-stars'), winText: $('win-text'), next: $('next-btn'),
  lose: $('lose'), loseTitle: $('lose-title'), loseText: $('lose-text'),
  playLevel: $('play-level'), mute: $('mute'), streak: $('streak'), dailyBtn: $('daily-btn'),
};
const SCREENS = ['menu', 'levels', 'chapters', 'album', 'daily', 'reward', 'win', 'lose'];
function showOnly(name) {
  for (const k of SCREENS) show(ui[k], k === name);
  const playing = name === null;
  show(ui.top, playing);
  show(ui.bottom, playing);
  if (!playing) show(ui.toast, false);
}

// ---------- Прогресс ----------
let unlocked = Number(Store.get('cw-unlocked', 1)) || 1; // самый дальний открытый уровень
let stars = {};
try {
  stars = JSON.parse(Store.get('cw-stars', '{}')) || {};
} catch (e) {
  stars = {};
}
function saveProgress() {
  Store.set('cw-unlocked', unlocked);
  Store.set('cw-stars', JSON.stringify(stars));
}

// ---------- Состояние ----------
let state = 'menu';   // 'menu' | 'levels' | 'play' | 'end'
let levelN = unlocked;
let mode = 'level';   // 'level' — обычный уровень, 'daily' — уровень дня
let board = null;
let base = { ox: 0, oy: 0, cs: 40, top: 0, bottom: 0 }; // поле целиком на экране
let view = { z: 1, x: 0, y: 0 };                          // зум и сдвиг поверх этого
let layout = { ox: 0, oy: 0, cs: 40 };                    // итог: где рисовать поле
let W = 0;
let H = 0;
let time = 0;
let toastTimer = 0;

function show(el, visible) {
  el.classList.toggle('hidden', !visible);
}

// ---------- Размеры ----------
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  computeLayout();
}

// Подбираем размер клетки, чтобы поле влезло между верхней и нижней панелью
function computeLayout() {
  if (!board) return;
  const top = ui.top.getBoundingClientRect().bottom + 8;
  const bottom = ui.bottom.getBoundingClientRect().top - 8;
  const availW = W - 24;
  const availH = Math.max(100, bottom - top);
  const cs = Math.min(availW / board.cols, availH / board.rows, 40);
  base = {
    cs,
    ox: (W - cs * board.cols) / 2,
    oy: top + (availH - cs * board.rows) / 2,
    top,
    bottom,
  };
  applyView();
}

// ---------- Зум и перетаскивание ----------
// Экранная точка = точка «базового» поля × z + сдвиг (x, y)
function maxZoom() {
  return Math.max(1, 38 / base.cs); // приближаем, пока клетка не станет ~38px
}

// Держим поле в кадре: маленькое — по центру, большое — без пустых краёв
function clampAxis(lo, size, z, off, viewLo, viewHi) {
  const s = size * z;
  if (s <= viewHi - viewLo) return (viewLo + viewHi) / 2 - (lo + size / 2) * z;
  return clamp(off, viewHi - (lo + size) * z, viewLo - lo * z);
}

function applyView() {
  view.z = clamp(view.z, 1, maxZoom());
  if (board) {
    view.x = clampAxis(base.ox, base.cs * board.cols, view.z, view.x, 12, W - 12);
    view.y = clampAxis(base.oy, base.cs * board.rows, view.z, view.y, base.top, base.bottom);
  }
  layout = { cs: base.cs * view.z, ox: base.ox * view.z + view.x, oy: base.oy * view.z + view.y };
}

// Приблизить так, чтобы точка (px, py) на экране осталась под пальцем
function zoomAt(px, py, z) {
  const wx = (px - view.x) / view.z;
  const wy = (py - view.y) / view.z;
  view.z = clamp(z, 1, maxZoom());
  view.x = px - wx * view.z;
  view.y = py - wy * view.z;
  applyView();
}

// ---------- Игра ----------
function startLevel(n) {
  mode = 'level';
  levelN = n;
  const p = (n - 1) % CHAPTER_SIZE + 1;
  ui.levelTitle.textContent = 'Level ' + n;
  ui.levelSub.textContent = p === CHAPTER_SIZE
    ? `Chapter ${chapterOf(n)} · finale`
    : `Chapter ${chapterOf(n)} · ${p}/${CHAPTER_SIZE}`;
  play(getLevel(n));
  tutorialFor(n);
}

function startDaily() {
  mode = 'daily';
  const d = dailyInfo();
  ui.levelTitle.textContent = 'Daily puzzle';
  ui.levelSub.textContent = d.label;
  play(getLevel(d.n, { seed: d.seed, shape: d.shape }));
}

function play(level) {
  Sound.unlock();
  board = new Board(level);
  state = 'play';
  updateHearts();
  showOnly(null);
  view = { z: 1, x: 0, y: 0 };
  computeLayout();
}

// Короткие объяснения: правила на 1-м уровне и зум — когда поле стало мелким
function tutorialFor(n) {
  if (n === 1) showToast('Tap an arrow — it slides the way it points.', 2.5);
  else if (base.cs < 22 && Store.get('cw-zoom-tip', '0') !== '1') {
    Store.set('cw-zoom-tip', '1');
    showToast('Bigger board — pinch with two fingers to zoom.', 3);
  }
}

function hideToast() {
  toastTimer = 0;
  show(ui.toast, false);
}

function showToast(text, seconds) {
  ui.toast.textContent = text;
  show(ui.toast, true);
  toastTimer = seconds;
}

function updateHearts() {
  let html = '';
  for (let i = 0; i < 3; i++) html += i < board.hearts ? '♥' : '<span class="lost">♥</span>';
  ui.hearts.innerHTML = html;
}

// ---------- Касания: тап, перетаскивание, щипок ----------
// Ход делаем, когда палец отпущен и почти не сдвинулся, — иначе это жест.
const pointers = new Map();
let gesture = null; // { type: 'tap' | 'pan' | 'pinch' | 'none', ... }

function pinchInfo() {
  const [a, b] = [...pointers.values()];
  return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
}

function onDown(e) {
  if (state !== 'play') return;
  if (e.target.closest && e.target.closest('button')) return;
  e.preventDefault();
  Sound.unlock();
  if (toastTimer > 0) hideToast(); // подсказка исчезает при первом же касании
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) {
    gesture = { type: 'tap', sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY };
  } else if (pointers.size === 2) {
    const p = pinchInfo();
    gesture = { type: 'pinch', d0: p.d, z0: view.z, wx: (p.mx - view.x) / view.z, wy: (p.my - view.y) / view.z };
  }
}

function onMove(e) {
  if (!pointers.has(e.pointerId) || !gesture) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (gesture.type === 'pinch' && pointers.size >= 2) {
    // точка поля между пальцами остаётся между пальцами
    const p = pinchInfo();
    view.z = clamp(gesture.z0 * (p.d / gesture.d0), 1, maxZoom());
    view.x = p.mx - gesture.wx * view.z;
    view.y = p.my - gesture.wy * view.z;
    applyView();
    return;
  }
  if (gesture.type === 'tap' && Math.hypot(e.clientX - gesture.sx, e.clientY - gesture.sy) > 10) {
    gesture.type = view.z > 1.01 ? 'pan' : 'none';
  }
  if (gesture.type === 'pan') {
    view.x += e.clientX - gesture.lx;
    view.y += e.clientY - gesture.ly;
    applyView();
  }
  gesture.lx = e.clientX;
  gesture.ly = e.clientY;
}

function onUp(e, cancelled) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (!cancelled && gesture && gesture.type === 'tap' && pointers.size === 0) tapAt(gesture.sx, gesture.sy);
  if (pointers.size === 0) {
    gesture = null;
  } else if (gesture && gesture.type === 'pinch') {
    // убрал один палец после щипка — оставшимся можно двигать поле
    const [p] = [...pointers.values()];
    gesture = { type: 'pan', lx: p.x, ly: p.y };
  }
}

// Колесо мыши / щипок на трекпаде (на компьютере)
function onWheel(e) {
  if (state !== 'play') return;
  e.preventDefault();
  zoomAt(e.clientX, e.clientY, view.z * Math.exp(-e.deltaY * 0.003));
}

// Перевод точки на экране в клетку поля и ход
function tapAt(clientX, clientY) {
  if (state !== 'play') return;
  // Координаты пальца в клетках (дробные) — для тапа с допуском
  const fx = (clientX - layout.ox) / layout.cs;
  const fy = (clientY - layout.oy) / layout.cs;
  const id = board.pick(fx, fy);
  if (id < 0) return;

  const a = board.arrows[id];
  const res = board.tap(id);

  if (res.kind === 'exit') {
    Sound.whoosh(a.cells.length);
    buzz(10);
    if (board.cleared) {
      state = 'end';
      setTimeout(winLevel, 650);
    } else if (!board.hasMove()) {
      state = 'end';
      setTimeout(() => loseLevel('Stuck', 'No arrow can move. Try a different order.'), 600);
    }
  } else if (res.kind === 'bump') {
    Sound.bump();
    buzz([30, 30, 30]);
    updateHearts();
    ui.hearts.classList.remove('hit');
    void ui.hearts.offsetWidth; // перезапуск CSS-анимации
    ui.hearts.classList.add('hit');
    if (board.hearts <= 0) {
      state = 'end';
      setTimeout(() => loseLevel('Out of hearts', 'Check where the tip points: the path to the edge must be clear.'), 700);
    }
  }
}

// ---------- Победа и поражение ----------
function winLevel() {
  const earned = Math.max(1, 3 - board.mistakes - board.hints);
  let html = '';
  for (let i = 0; i < 3; i++) html += i < earned ? '★' : '<span class="off">★</span>';
  ui.winStars.innerHTML = html;
  const parts = [`Moves: ${board.moves}`];
  if (board.mistakes) parts.push(`mistakes: ${board.mistakes}`);
  if (board.hints) parts.push(`hints: ${board.hints}`);

  Sound.win();
  buzz([20, 40, 20]);
  for (let i = 0; i < 4; i++) {
    FX.burst(rand(W * 0.2, W * 0.8), rand(H * 0.2, H * 0.5), 30, 320, CONFETTI);
  }

  if (mode === 'daily') {
    const d = dailyInfo();
    const wasDone = dailyDone.has(d.key);
    dailyDone.add(d.key);
    saveDaily();
    const streak = currentStreak();
    parts.push(`🔥 streak: ${streak} ${dayWord(streak)}`);
    ui.winText.textContent = parts.join(' · ');
    ui.next.textContent = 'Done';
    // Весь месяц пройден — медаль в альбом
    const m = d.key.slice(0, 7);
    if (!wasDone && monthComplete(m)) {
      showReward('Medal for the whole month!', 'trophy', monthName(m), '');
      return;
    }
    showOnly('win');
    return;
  }

  const firstTime = levelN >= unlocked;
  stars[levelN] = Math.max(stars[levelN] || 0, earned);
  unlocked = Math.max(unlocked, levelN + 1);
  saveProgress();
  ui.winText.textContent = parts.join(' · ');
  ui.next.textContent = 'Next';

  // Последний уровень главы — новая картинка в альбом
  if (levelN % CHAPTER_SIZE === 0 && firstTime) {
    const ch = chapterOf(levelN);
    showReward(`Chapter ${ch} complete! New picture in your album`, chapterShape(ch), chapterName(ch), chapterStarsText(ch));
    return;
  }
  showOnly('win');
}

function loseLevel(title, text) {
  ui.loseTitle.textContent = title;
  ui.loseText.textContent = text;
  Sound.lose();
  buzz(120);
  showOnly('lose');
}

function showReward(caption, shape, name, starsText) {
  state = 'end';
  ui.rewardCaption.textContent = caption;
  ui.rewardName.textContent = name;
  ui.rewardStars.textContent = starsText;
  showOnly('reward');
  requestAnimationFrame(() => drawShapePreview(ui.rewardCanvas, shape, '#141414'));
}

// ---------- Меню ----------
function openMenu() {
  state = 'menu';
  board = null;
  ui.playLevel.textContent = unlocked;
  const streak = currentStreak();
  ui.streak.textContent = streak > 0 ? `🔥 Streak: ${streak} ${dayWord(streak)}` : '';
  ui.dailyBtn.textContent = dailyDone.has(dailyInfo().key) ? 'Daily puzzle ✓' : 'Daily puzzle';
  showOnly('menu');
}

// ---------- Главы ----------
function chapterStars(ch) {
  let sum = 0;
  for (let n = (ch - 1) * CHAPTER_SIZE + 1; n <= ch * CHAPTER_SIZE; n++) sum += stars[n] || 0;
  return sum;
}
function chapterStarsText(ch) {
  return `★ ${chapterStars(ch)} / ${CHAPTER_SIZE * 3}`;
}

function openChapters() {
  state = 'chapters';
  const current = chapterOf(unlocked);
  ui.chapterList.innerHTML = '';
  for (let ch = 1; ch <= current + 1; ch++) {
    const b = document.createElement('button');
    const done = ch < current;
    b.className = 'chapter' + (ch === current ? ' current' : '');
    b.disabled = ch > current;
    const c = document.createElement('canvas');
    const info = document.createElement('div');
    info.className = 'info';
    const from = (ch - 1) * CHAPTER_SIZE + 1;
    info.innerHTML = `<b>Chapter ${ch} · ${done ? chapterName(ch) : '???'}</b>` +
      `<small>Levels ${from}–${from + CHAPTER_SIZE - 1} · ${ch > current ? '🔒' : chapterStarsText(ch)}</small>`;
    b.append(c, info);
    b.addEventListener('click', () => openChapter(ch));
    ui.chapterList.appendChild(b);
    drawLater(c, chapterShape(ch), done ? '#141414' : '#e2e2e2');
  }
  showOnly('chapters');
  const cur = ui.chapterList.querySelector('.current');
  if (cur) cur.scrollIntoView({ block: 'center' });
}

function openChapter(ch) {
  state = 'levels';
  ui.chapterTitle.textContent = `Chapter ${ch}`;
  ui.levelGrid.innerHTML = '';
  const from = (ch - 1) * CHAPTER_SIZE + 1;
  for (let n = from; n < from + CHAPTER_SIZE; n++) {
    const b = document.createElement('button');
    b.className = 'lvl' + (n === unlocked ? ' current' : '');
    const s = stars[n] || 0;
    b.innerHTML = `${n}<small>${n < unlocked ? '★'.repeat(s) + '☆'.repeat(3 - s) : ''}</small>`;
    b.disabled = n > unlocked;
    b.addEventListener('click', () => startLevel(n));
    ui.levelGrid.appendChild(b);
  }
  showOnly('levels');
}

// Холст получает размер только когда экран показан — рисуем в следующем кадре
function drawLater(canvas, shape, color) {
  requestAnimationFrame(() => drawShapePreview(canvas, shape, color));
}

// ---------- Альбом ----------
function openAlbum() {
  state = 'album';
  const collected = chapterOf(unlocked) - 1; // пройденные главы
  const total = Math.max(ALBUM_ORDER.length, collected + 1);
  ui.albumCount.textContent = `Collected ${collected} of ${total}`;
  ui.albumGrid.innerHTML = '';
  for (let ch = 1; ch <= total; ch++) {
    const got = ch <= collected;
    const tile = document.createElement('div');
    tile.className = 'tile' + (got ? '' : ' locked');
    const c = document.createElement('canvas');
    tile.append(c, document.createTextNode(got ? chapterName(ch) : '?'));
    ui.albumGrid.appendChild(tile);
    drawLater(c, chapterShape(ch), got ? '#141414' : '#e2e2e2');
  }
  // Медали за полностью пройденные месяцы уровня дня
  const medals = [...new Set([...dailyDone].map((k) => k.slice(0, 7)))].filter(monthComplete).sort();
  if (medals.length) {
    const h = document.createElement('div');
    h.className = 'album-section';
    h.textContent = 'Monthly medals';
    ui.albumGrid.appendChild(h);
    for (const m of medals) {
      const tile = document.createElement('div');
      tile.className = 'tile';
      const c = document.createElement('canvas');
      tile.append(c, document.createTextNode(monthName(m)));
      ui.albumGrid.appendChild(tile);
      drawLater(c, 'trophy', '#e8a33b');
    }
  }
  showOnly('album');
}

// ---------- Уровень дня ----------
let dailyDone = new Set();
try {
  dailyDone = new Set(JSON.parse(Store.get('cw-daily', '[]')) || []);
} catch (e) {
  dailyDone = new Set();
}
function saveDaily() {
  Store.set('cw-daily', JSON.stringify([...dailyDone]));
}

const pad2 = (x) => String(x).padStart(2, '0');
function dateKey(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function monthName(m) {
  const [y, mm] = m.split('-').map(Number);
  return `${MONTHS[mm - 1]} ${y}`;
}
function dayWord(n) {
  return n === 1 ? 'day' : 'days';
}

// Сегодняшний уровень: зерно — дата, силуэт — по дате,
// сложность — чуть выше текущего прогресса игрока
function dailyInfo() {
  const now = new Date();
  const key = dateKey(now);
  const seed = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
  const base = clamp(unlocked + 30, 40, 2000);
  const n = Math.floor((base - 1) / CHAPTER_SIZE) * CHAPTER_SIZE + 15; // сложная часть главы
  const shape = ALBUM_ORDER[mulberry32(seed)() * ALBUM_ORDER.length | 0];
  return { key, seed, n, shape, label: `${MONTHS[now.getMonth()]} ${now.getDate()}` };
}

// Серия: сколько дней подряд пройден уровень дня (сегодня можно ещё не играть)
function currentStreak() {
  const d = new Date();
  if (!dailyDone.has(dateKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (dailyDone.has(dateKey(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

function monthComplete(m) {
  const [y, mm] = m.split('-').map(Number);
  const days = new Date(y, mm, 0).getDate();
  for (let day = 1; day <= days; day++) if (!dailyDone.has(`${m}-${pad2(day)}`)) return false;
  return true;
}

function openDaily() {
  state = 'daily';
  const d = dailyInfo();
  const streak = currentStreak();
  ui.dailyStreak.textContent = streak ? `🔥 Streak: ${streak} ${dayWord(streak)}` : 'Start your streak today!';
  // Календарь текущего месяца
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const first = (new Date(y, m, 1).getDay() + 6) % 7; // понедельник — первый
  const days = new Date(y, m + 1, 0).getDate();
  let html = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((x) => `<div class="dow">${x}</div>`).join('');
  for (let i = 0; i < first; i++) html += '<div></div>';
  for (let day = 1; day <= days; day++) {
    const key = `${y}-${pad2(m + 1)}-${pad2(day)}`;
    const cls = ['day'];
    if (dailyDone.has(key)) cls.push('done');
    if (day === now.getDate()) cls.push('today');
    if (day > now.getDate()) cls.push('future');
    html += `<div class="${cls.join(' ')}">${day}</div>`;
  }
  ui.calendar.innerHTML = html;
  const done = dailyDone.has(d.key);
  ui.dailyText.textContent = done
    ? 'Solved today! A new puzzle arrives tomorrow. Solve every day of the month to earn a medal.'
    : 'One special puzzle a day — the same for everyone. Keep your streak going!';
  $('daily-play').textContent = done ? 'Play again' : 'Play';
  showOnly('daily');
}

// ---------- Кнопки ----------
$('play-btn').addEventListener('click', () => startLevel(unlocked));
$('daily-btn').addEventListener('click', openDaily);
$('daily-play').addEventListener('click', startDaily);
$('daily-back').addEventListener('click', openMenu);
$('levels-btn').addEventListener('click', openChapters);
$('chapters-back').addEventListener('click', openMenu);
$('levels-back').addEventListener('click', openChapters);
$('album-btn').addEventListener('click', openAlbum);
$('album-back').addEventListener('click', openMenu);
$('menu-btn').addEventListener('click', openMenu);
$('restart-btn').addEventListener('click', () => (mode === 'daily' ? startDaily() : startLevel(levelN)));
$('retry-btn').addEventListener('click', () => (mode === 'daily' ? startDaily() : startLevel(levelN)));
$('next-btn').addEventListener('click', () => (mode === 'daily' ? openMenu() : startLevel(levelN + 1)));
$('reward-next').addEventListener('click', () => (mode === 'daily' ? openMenu() : startLevel(levelN + 1)));
$('win-menu').addEventListener('click', openMenu);
$('lose-menu').addEventListener('click', openMenu);
$('hint-btn').addEventListener('click', () => {
  if (state !== 'play') return;
  const id = board.findHint();
  if (id < 0) {
    showToast('No way out from here — restart the level.', 3);
    return;
  }
  if (board.hintId !== id) board.hints++;
  board.hintId = id;
  Sound.hint();
});

function updateMuteLabel() {
  ui.mute.textContent = Sound.muted ? '🔇 Sound off' : '🔊 Sound';
}
ui.mute.addEventListener('click', () => {
  Sound.unlock();
  Sound.toggle();
  updateMuteLabel();
});

// ---------- Ввод ----------
window.addEventListener('pointerdown', onDown, { passive: false });
window.addEventListener('pointermove', onMove);
window.addEventListener('pointerup', (e) => onUp(e, false));
window.addEventListener('pointercancel', (e) => onUp(e, true));
window.addEventListener('wheel', onWheel, { passive: false });
// Блокируем прокрутку страницы, но разрешаем список уровней
document.addEventListener('touchmove', (e) => {
  if (!e.target.closest('.scroll')) e.preventDefault();
}, { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());
window.addEventListener('resize', resize);

// ---------- Игровой цикл ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;
  time += dt;

  if (board) board.update(dt);
  FX.update(dt);
  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) show(ui.toast, false);
  }

  drawBackground(ctx, W, H);
  if (board) drawBoard(ctx, board, layout, time);
  FX.draw(ctx);
  requestAnimationFrame(frame);
}

updateMuteLabel();
resize();
openMenu();
requestAnimationFrame(frame);

// Быстрый переход к уровню по ссылке: …/clearway/#level=30 (удобно для тестов)
// Срабатывает и при загрузке, и когда #level=… меняют в адресной строке
// уже открытой страницы (браузер её при этом не перезагружает).
function openLevelFromLink() {
  const n = Number((location.hash.match(/level=(\d+)/) || [])[1]);
  if (n > 0) {
    document.body.classList.add('instant'); // без плавного исчезновения меню
    startLevel(n);
  }
}
window.addEventListener('hashchange', openLevelFromLink);
openLevelFromLink();

// Раньше игра была PWA. Удаляем старый service worker и его кэш,
// чтобы у тех, кто уже заходил, не открывалась старая копия.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations()
    .then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
}
if (window.caches) caches.keys().then((ks) => ks.forEach((k) => caches.delete(k))).catch(() => {});
