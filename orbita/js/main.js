// Точка входа: холст, игровой цикл и переключение экранов.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);
const ui = {
  hud: $('hud'),
  score: $('score'),
  menu: $('menu'),
  menuBest: $('menu-best'),
  over: $('gameover'),
  finalScore: $('final-score'),
  overBest: $('over-best'),
  newRecord: $('new-record'),
  play: $('play-btn'),
  retry: $('retry-btn'),
  mute: $('mute'),
};

let state = 'menu';   // 'menu' | 'play' | 'over'
let retryAt = 0;      // чтобы случайный тап не перезапустил игру сразу
let shownScore = -1;

const game = new Game(window.innerWidth, window.innerHeight);

// Подгоняем холст под экран. devicePixelRatio — плотность пикселей:
// на Retina их в 2–3 раза больше, иначе картинка будет мыльной.
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // рисуем в обычных CSS-пикселях
  game.resize(w, h);
  if (state === 'menu') game.reset();
}

function show(el, visible) {
  el.classList.toggle('hidden', !visible);
}

function startGame() {
  Sound.unlock();
  game.reset();
  state = 'play';
  shownScore = -1;
  show(ui.menu, false);
  show(ui.over, false);
  show(ui.hud, true);
}

function showGameOver() {
  state = 'over';
  ui.finalScore.textContent = game.score;
  ui.overBest.textContent = game.best;
  show(ui.newRecord, game.newBest);
  show(ui.hud, false);
  show(ui.over, true);
  retryAt = performance.now() + 600;
}

function onTap() {
  Sound.unlock();
  if (state === 'play') game.jump();
  else if (state === 'menu') startGame();
  else if (state === 'over' && performance.now() > retryAt) startGame();
}

// Игровой цикл: браузер вызывает frame() перед каждой отрисовкой (~60 раз в секунду)
let last = performance.now();
function frame(now) {
  // Ограничиваем dt, чтобы после сворачивания вкладки игрок не «телепортировался»
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;

  game.update(dt, state === 'play');
  if (state === 'play' && game.over && game.overTime > 0.9) showGameOver();

  if (state === 'play' && game.score !== shownScore) {
    shownScore = game.score;
    ui.score.textContent = shownScore;
  }

  game.draw(ctx);
  requestAnimationFrame(frame);
}

// Кнопки
ui.play.addEventListener('click', startGame);
ui.retry.addEventListener('click', () => {
  if (performance.now() > retryAt) startGame();
});
function updateMuteIcon() {
  ui.mute.textContent = Sound.muted ? '🔇' : '🔊';
}
ui.mute.addEventListener('click', () => {
  Sound.unlock();
  Sound.toggle();
  updateMuteIcon();
});

setupInput(onTap);
window.addEventListener('resize', resize);
ui.menuBest.textContent = game.best;
updateMuteIcon();
resize();
requestAnimationFrame(frame);

// Раньше игра была PWA. Удаляем старый service worker и его кэш,
// чтобы у тех, кто уже заходил, не открывалась старая копия.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations()
    .then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
}
if (window.caches) caches.keys().then((ks) => ks.forEach((k) => caches.delete(k))).catch(() => {});
