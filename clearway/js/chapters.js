// Главы и альбом. Каждые 20 уровней — глава со своим силуэтом.
// Пройдёшь главу — силуэт попадает в альбом.

const CHAPTER_SIZE = 20;

// Силуэты, которые можно собрать в альбом: формульные + все трафареты
const FORMULA_NAMES = { heart: 'Heart', star: 'Star', tree: 'Fir Tree', cat: 'Cat', leaf: 'Leaf', house: 'House' };
const ALBUM_NAMES = { ...FORMULA_NAMES };
for (const k of Object.keys(STENCILS)) ALBUM_NAMES[k] = STENCILS[k].name;

// Порядок глав: перемешан, но всегда одинаковый. Первая глава — сердце.
const ALBUM_ORDER = (() => {
  const arr = Object.keys(ALBUM_NAMES).filter((k) => k !== 'heart');
  const rnd = mulberry32(20261127);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return ['heart', ...arr];
})();

const ROMAN = ['', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII', ' IX', ' X'];

function chapterOf(n) {
  return Math.ceil(n / CHAPTER_SIZE);
}

function chapterShape(ch) {
  return ALBUM_ORDER[(ch - 1) % ALBUM_ORDER.length];
}

// «Кот», а на втором круге — «Кот II»
function chapterName(ch) {
  const cycle = Math.floor((ch - 1) / ALBUM_ORDER.length);
  return ALBUM_NAMES[chapterShape(ch)] + (ROMAN[cycle] ?? ' ' + (cycle + 1));
}

// Форма поля для уровня n.
// Начало главы — простые формы, дальше всё чаще силуэт главы,
// последний уровень («босс») — всегда силуэт главы.
const SIMPLE_SHAPES = ['rect', 'circle', 'diamond', 'ring'];
function shapeForLevel(n, cols) {
  if (n <= 3) return 'rect';
  const ch = chapterOf(n);
  const p = (n - 1) % CHAPTER_SIZE;
  const own = chapterShape(ch);
  if (p === CHAPTER_SIZE - 1) return own;
  const rnd = mulberry32(n * 131 + 7);
  if (cols < 13) return SIMPLE_SHAPES[Math.floor(rnd() * 3)]; // на маленьком поле силуэт не узнать
  const r = rnd();
  if (r < 0.4) return own;
  if (r < 0.7 || ch === 1) return SIMPLE_SHAPES[Math.floor(rnd() * SIMPLE_SHAPES.length)];
  // остальное — силуэты уже собранных глав
  return chapterShape(1 + Math.floor(rnd() * (ch - 1)));
}

// Мини-картинка силуэта на маленьком холсте (для глав и альбома)
function drawShapePreview(canvas, key, color) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = canvas.clientWidth || 64;
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const c = canvas.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, size, size);
  const shape = SHAPES[key];
  const cols = 22;
  const rows = Math.max(6, Math.round(cols / shape.aspect));
  const cell = Math.min(size / cols, size / rows);
  const ox = (size - cell * cols) / 2;
  const oy = (size - cell * rows) / 2;
  c.fillStyle = color;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (shape.inside(((x + 0.5) / cols) * 2 - 1, ((y + 0.5) / rows) * 2 - 1)) {
        c.fillRect(ox + x * cell, oy + y * cell, cell + 0.3, cell + 0.3);
      }
    }
  }
}
