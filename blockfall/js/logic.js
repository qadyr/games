// Правила игры без рисования: поле, фигуры, постановка, очистка линий, очки.

const N = 8; // поле 8×8

// Цвета блоков. В сохранении и на поле хранится номер цвета, -1 = пусто.
const COLORS = ['#e8505b', '#f59f3a', '#f2c040', '#4cbf6b', '#36b9c9', '#3b6fe0', '#8e5ce0', '#e45fa4'];

// Набор фигур: рисунок (строки через «/», # = блок) и вес — как часто выпадает.
// Повороты строятся автоматически; фигуры в игре не вращаются, но выпадают
// в случайном повороте.
const BASE = [
  ['#', 2],              // точка
  ['##', 4],             // линии
  ['###', 5],
  ['####', 4],
  ['#####', 2],
  ['##/##', 5],          // квадрат 2×2
  ['###/###/###', 1.5],  // квадрат 3×3
  ['##/##/##', 2.5],     // прямоугольник 2×3
  ['#./##', 5],          // маленький уголок
  ['#../#../###', 2.5],  // большой уголок
  ['#./#./##', 4],       // L
  ['.#/.#/##', 4],       // J
  ['###/.#.', 4],        // T
  ['.##/##.', 2.5],      // S
  ['##./.##', 2.5],      // Z
];

function normalize(cells) {
  const mr = Math.min(...cells.map((p) => p[0]));
  const mc = Math.min(...cells.map((p) => p[1]));
  return cells
    .map(([r, c]) => [r - mr, c - mc])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

function parseShape(str) {
  const cells = [];
  str.split('/').forEach((row, r) => {
    [...row].forEach((ch, c) => {
      if (ch === '#') cells.push([r, c]);
    });
  });
  return normalize(cells);
}

// Все разные повороты каждой фигуры
const SHAPES = BASE.map(([str, weight]) => {
  const forms = [];
  const seen = new Set();
  let cells = parseShape(str);
  for (let i = 0; i < 4; i++) {
    const key = cells.join(';');
    if (!seen.has(key)) {
      seen.add(key);
      forms.push(cells);
    }
    cells = normalize(cells.map(([r, c]) => [c, -r]));
  }
  return { forms, weight };
});
const TOTAL_WEIGHT = SHAPES.reduce((s, x) => s + x.weight, 0);

function makePiece(cells, color) {
  return {
    cells,
    h: Math.max(...cells.map((p) => p[0])) + 1,
    w: Math.max(...cells.map((p) => p[1])) + 1,
    color,
  };
}

function randomPiece() {
  let t = Math.random() * TOTAL_WEIGHT;
  let shape = SHAPES[SHAPES.length - 1];
  for (const s of SHAPES) {
    t -= s.weight;
    if (t <= 0) {
      shape = s;
      break;
    }
  }
  const cells = shape.forms[Math.floor(Math.random() * shape.forms.length)];
  return makePiece(cells, 0);
}

function emptyBoard() {
  return Array.from({ length: N }, () => Array(N).fill(-1));
}

// Влезает ли фигура, если её левый верхний угол в клетке (r, c)
function fits(board, p, r, c) {
  for (const [dr, dc] of p.cells) {
    const rr = r + dr;
    const cc = c + dc;
    if (rr < 0 || cc < 0 || rr >= N || cc >= N || board[rr][cc] >= 0) return false;
  }
  return true;
}

// Есть ли на поле хоть одно место для фигуры
function canPlace(board, p) {
  for (let r = 0; r <= N - p.h; r++) {
    for (let c = 0; c <= N - p.w; c++) {
      if (fits(board, p, r, c)) return true;
    }
  }
  return false;
}

// Новая тройка фигур. Стараемся, чтобы влезали все три; если не выходит —
// хотя бы одна. Совсем плохой случай — подкидываем точку.
function newTray(board) {
  let tray = null;
  for (let k = 0; k < 60 && !tray; k++) {
    const t = [randomPiece(), randomPiece(), randomPiece()];
    const ok = t.filter((p) => canPlace(board, p)).length;
    if (ok === 3 || (k >= 20 && ok > 0)) tray = t;
  }
  if (!tray) tray = [randomPiece(), randomPiece(), makePiece([[0, 0]], 0)];
  const colors = shuffle(COLORS.map((_, i) => i));
  tray.forEach((p, i) => (p.color = colors[i]));
  return tray;
}

// Поставить фигуру и убрать заполненные строки и столбцы.
// Возвращает, что очистилось (для анимации и очков).
function place(board, p, r, c) {
  for (const [dr, dc] of p.cells) board[r + dr][c + dc] = p.color;

  const rows = [];
  const cols = [];
  for (let i = 0; i < N; i++) {
    if (board[i].every((v) => v >= 0)) rows.push(i);
    if (board.every((row) => row[i] >= 0)) cols.push(i);
  }

  const cleared = [];
  const seen = new Set();
  const take = (rr, cc) => {
    const key = rr * N + cc;
    if (seen.has(key)) return;
    seen.add(key);
    cleared.push({ r: rr, c: cc, color: board[rr][cc] });
  };
  rows.forEach((rr) => { for (let cc = 0; cc < N; cc++) take(rr, cc); });
  cols.forEach((cc) => { for (let rr = 0; rr < N; rr++) take(rr, cc); });
  cleared.forEach(({ r: rr, c: cc }) => (board[rr][cc] = -1));

  return { lines: rows.length + cols.length, cleared };
}

function boardEmpty(board) {
  return board.every((row) => row.every((v) => v < 0));
}

// Очки за линии за один ход: 1 → 10, 2 → 30, 3 → 60, 4 → 100…
function lineBonus(n) {
  return (10 * n * (n + 1)) / 2;
}

// Комбо: каждый ход с очисткой поднимает множитель. Если три хода подряд
// ничего не очистилось — комбо сгорает.
const COMBO_GRACE = 3;
const CLEAR_BOARD_BONUS = 300;
