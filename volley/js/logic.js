// Правила и физика Volley: поле, новые ряды, полёт шарика.
// Все расстояния — в клетках поля (1 = одна клетка), время — в секундах.

const COLS = 7;
const ROWS = 11;          // ряды поля; блок, дошедший до последнего ряда, = конец игры
const BALL_R = 0.13;      // радиус шарика
const RING_R = 0.3;       // радиус зелёного кольца (+1 шарик)
const GAP = 0.04;         // зазор между блоками (с каждой стороны)
const SPEED = 18;         // скорость шарика, клеток в секунду
const STEP = 1 / 240;     // шаг физики
const FIRE_GAP = 0.07;    // пауза между шариками в залпе
const MIN_ANGLE = 0.12;   // самый пологий выстрел (рад, ~7°)
const MIN_VY = Math.sin(0.14); // шарик не летает почти горизонтально

function randInt(n) {
  return Math.floor(Math.random() * n);
}

// Новая партия
function newState() {
  const s = { turn: 1, balls: 1, launchX: COLS / 2, bricks: [], rings: [] };
  addRow(s);
  return s;
}

// Новый ряд сверху (ряд 1; ряд 0 всегда пустой — место для отскоков).
// Одно кольцо всегда, блоков от 1 до 6, у блоков жизни = номер хода,
// с какого-то момента иногда вдвое больше.
function addRow(s) {
  const cols = shuffle([0, 1, 2, 3, 4, 5, 6]);
  s.rings.push({ c: cols[0], r: 1 });

  let k;
  if (s.turn <= 3) k = 1 + randInt(3);
  else {
    const roll = Math.random();
    k = roll < 0.12 ? 2 : roll < 0.42 ? 3 : roll < 0.78 ? 4 : roll < 0.95 ? 5 : 6;
  }
  const dbl = s.turn < 8 ? 0 : Math.min(0.3, s.turn / 120);
  for (let i = 1; i <= k; i++) {
    const hp = Math.random() < dbl ? s.turn * 2 : s.turn;
    s.bricks.push({ c: cols[i], r: 1, hp });
  }
}

// Конец хода: всё съезжает на ряд вниз.
// Возвращает { over, rings } — конец игры и сколько колец «доехало» до низа.
function shiftDown(s) {
  for (const b of s.bricks) b.r++;
  for (const g of s.rings) g.r++;
  // Кольцо, доехавшее до низа, засчитываем — не пропадать же
  const low = s.rings.filter((g) => g.r >= ROWS - 1).length;
  s.rings = s.rings.filter((g) => g.r < ROWS - 1);
  s.balls += low;
  const over = s.bricks.some((b) => b.r >= ROWS - 1);
  return { over, rings: low };
}

// Сетка для быстрого поиска блока по клетке
function buildGrid(s) {
  const g = new Array(ROWS * COLS).fill(null);
  for (const b of s.bricks) g[b.r * COLS + b.c] = b;
  return g;
}

// Есть ли блок в предпоследнем ряду (следующий ход — проигрыш)
function inDanger(s) {
  return s.bricks.some((b) => b.r >= ROWS - 2);
}

// Один шаг полёта шарика: движение, стены, блоки.
// onBrick(brick) вызывается при ударе о блок. Возвращает true, если был отскок.
function moveBall(b, dt, grid, onBrick) {
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  let hit = false;

  if (b.x < BALL_R) { b.x = BALL_R; b.vx = Math.abs(b.vx); hit = true; }
  else if (b.x > COLS - BALL_R) { b.x = COLS - BALL_R; b.vx = -Math.abs(b.vx); hit = true; }
  if (b.y < BALL_R) { b.y = BALL_R; b.vy = Math.abs(b.vy); hit = true; }

  const c0 = Math.max(0, Math.floor(b.x - BALL_R));
  const c1 = Math.min(COLS - 1, Math.floor(b.x + BALL_R));
  const r0 = Math.max(0, Math.floor(b.y - BALL_R));
  const r1 = Math.min(ROWS - 1, Math.floor(b.y + BALL_R));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const br = grid[r * COLS + c];
      if (!br) continue;
      // Ближайшая к центру шарика точка блока
      const px = clamp(b.x, c + GAP, c + 1 - GAP);
      const py = clamp(b.y, r + GAP, r + 1 - GAP);
      let dx = b.x - px, dy = b.y - py;
      let d = Math.hypot(dx, dy);
      if (d >= BALL_R) continue;
      if (d < 1e-9) { dx = -b.vx; dy = -b.vy; d = Math.hypot(dx, dy); }
      const nx = dx / d, ny = dy / d;
      b.x = px + nx * BALL_R;
      b.y = py + ny * BALL_R;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        b.vx -= 2 * vn * nx;
        b.vy -= 2 * vn * ny;
        hit = true;
        if (onBrick) onBrick(br);
      }
    }
  }

  // Не даём шарику застрять, летая почти горизонтально
  if (hit) {
    const sp = Math.hypot(b.vx, b.vy);
    if (Math.abs(b.vy) < sp * MIN_VY) {
      b.vy = (b.vy < 0 ? -1 : 1) * sp * MIN_VY;
      b.vx = (b.vx < 0 ? -1 : 1) * Math.sqrt(sp * sp - b.vy * b.vy);
    }
  }
  return hit;
}

// Линия прицела: путь шарика до первого отскока и немного после.
function traceAim(x, angle, grid) {
  const b = { x, y: ROWS - BALL_R, vx: Math.cos(angle), vy: -Math.sin(angle) };
  const pts = [{ x: b.x, y: b.y }];
  const dt = 0.02;
  let after = -1;
  for (let i = 0; i < 3000; i++) {
    const hit = moveBall(b, dt, grid, null);
    pts.push({ x: b.x, y: b.y });
    if (after < 0 && hit) after = 0;
    if (after >= 0 && (after += dt) > 2.2) break;
    if (b.y > ROWS - BALL_R && b.vy > 0) break;
  }
  return pts;
}
