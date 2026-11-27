// Уровни: силуэты, параметры сложности, генератор змеек и решатель.
// Этот файл не трогает экран — только логика, поэтому его легко тестировать.

// Направления: 0 — вверх, 1 — вправо, 2 — вниз, 3 — влево
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// Точка внутри треугольника (для ушей кота)
function inTri(px, py, ax, ay, bx, by, cx, cy) {
  const s1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
  const s2 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
  const s3 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
  return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
}

// Силуэты уровней. inside(u, v): u и v от -1 до 1 (v растёт вниз).
// aspect — отношение ширины к высоте, по нему считаем число строк.
const SHAPES = {
  rect: { aspect: 0.78, inside: () => true },
  circle: { aspect: 1, inside: (u, v) => u * u + v * v <= 1 },
  ring: {
    aspect: 1,
    inside: (u, v) => {
      const r = u * u + v * v;
      return r <= 1 && r >= 0.12;
    },
  },
  heart: {
    aspect: 1.05,
    inside: (u, v) => {
      const x = u * 1.22;
      const y = -v * 1.22 + 0.3;
      const a = x * x + y * y - 1;
      return a * a * a - x * x * y * y * y <= 0;
    },
  },
  diamond: { aspect: 0.8, inside: (u, v) => Math.abs(u) + Math.abs(v) <= 1.02 },
  tree: {
    aspect: 0.8,
    inside: (u, v) => {
      if (v > 0.72) return Math.abs(u) < 0.2;          // ствол
      const t = (v + 1) / 1.72;                         // 0 — макушка, 1 — низ кроны
      const tier = 0.72 + 0.28 * ((t * 3) % 1);         // три яруса «ёлочкой»
      return Math.abs(u) <= (0.1 + 0.9 * t) * tier;
    },
  },
  cat: {
    aspect: 0.9,
    inside: (u, v) => {
      if ((u / 0.88) ** 2 + ((v - 0.22) / 0.78) ** 2 <= 1) return true;
      return inTri(u, v, -0.85, -0.05, -0.7, -1, -0.12, -0.5) || inTri(u, v, 0.85, -0.05, 0.7, -1, 0.12, -0.5);
    },
  },
  leaf: {
    aspect: 0.85,
    inside: (u, v) => {
      const p = (u + v) / Math.SQRT2;   // вдоль диагонали
      const q = (v - u) / Math.SQRT2;   // поперёк
      if ((p / 1.12) ** 2 + (q / 0.6) ** 2 <= 1) return true;
      return p > 1 && p < 1.38 && Math.abs(q) < 0.09;  // черешок
    },
  },
  star: {
    aspect: 1,
    inside: (u, v) => {
      const r = Math.hypot(u, v);
      const a = Math.atan2(v, u) + Math.PI / 2;
      return r <= 0.5 + 0.5 * Math.max(0, Math.cos(5 * a));
    },
  },
  house: {
    aspect: 0.9,
    inside: (u, v) => (v >= -0.1 ? Math.abs(u) <= 0.78 : Math.abs(u) <= ((v + 1) / 0.9) * 1.0),
  },
};
// Все трафареты из shapes.js тоже становятся формами поля
for (const key of Object.keys(STENCILS)) {
  SHAPES[key] = { aspect: stencilAspect(key), inside: stencilInside(key) };
}

// Как меняется сложность с номером уровня n (начиная с 1).
// g — общий прогресс: растёт быстро в начале и медленно к 2000-му уровню.
// Внутри главы сложность идёт волной: начало легче, к концу труднее,
// последний уровень главы — «босс».
function levelParams(n, shapeOverride) {
  const p = (n - 1) % CHAPTER_SIZE;
  const boss = p === CHAPTER_SIZE - 1;
  // Волна внутри главы: начало легче, к финалу сложнее
  const wave = p < 5 ? 0.8 : boss ? 1.15 : 0.9 + ((p - 5) * 0.15) / 13;

  // Размер поля: быстро растёт до ~26 столбцов к 70-му уровню, дальше медленно до 34
  const early = Math.pow(Math.min(1, n / 70), 0.6);
  const late = Math.min(1, Math.max(0, (n - 70) / 930));
  let cols = Math.round((6 + 20 * early + 8 * late) * wave);
  cols = clamp(cols, 6, 36);
  if (boss) cols = Math.min(cols + 3, 36);
  if (n <= 3) cols = 6;                 // обучение
  const shape = shapeOverride || shapeForLevel(n, cols);
  const rows = Math.max(6, Math.round(cols / SHAPES[shape].aspect));

  // ge — общая «хитрость» уровня, 0..1: быстро растёт до 70-го, дальше плавно
  const ge = Math.min(1, (0.75 * early + 0.25 * late) * wave);

  return {
    n,
    shape,
    boss,
    cols,
    rows,
    maxLen: n <= 3 ? 3 : Math.round(4 + 10 * ge),   // змейки от 4 до 14 клеток
    turnChance: 0.25 + 0.2 * ge,                     // извилистее
    spread: Math.max(1, 12 - 11 * ge),               // меньше — хитрее
    // inward: насколько охотно голова смотрит внутрь фигуры, «на будущих соседей»
    inward: Math.min(ge * 1.6, 1),
    // harden: какую долю свободных змеек пытаемся развернуть внутрь фигуры
    harden: n <= 3 ? 0 : Math.min(0.3 + ge, 0.95),
    tries: 1,
    // lanes: сколько «коридоров» с длинными лучами прокладываем
    lanes: n <= 3 ? 0 : Math.round(2 + ge * cols / 3),
    // rays: насколько генератор ценит длинные лучи (голова смотрит через полполя)
    rays: n <= 3 ? 0 : 10 + 30 * ge,
    // outward: сколько змеек может смотреть «сразу наружу» — это стартовые ходы
    outward: n <= 3 ? 99 : Math.max(1, Math.round(8 - 7 * ge)),
    // optimize: сколько попыток «докрутить» уровень, чтобы вариантов хода было меньше
    optimize: n <= 3 ? 0 : Math.round(60 + 500 * ge),
  };
}

// Главная идея генератора: строим уровень «с конца».
// Каждую новую змейку ставим так, чтобы путь от её головы до края был
// свободен от уже поставленных. Значит, если убирать змейки в обратном
// порядке, каждая сможет уползти — уровень гарантированно решаемый.
function buildLevel(P, rnd) {
  const { cols, rows } = P;
  const shape = SHAPES[P.shape];
  const N = cols * rows;
  const mask = new Uint8Array(N);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const u = ((x + 0.5) / cols) * 2 - 1;
      const v = ((y + 0.5) / rows) * 2 - 1;
      mask[y * cols + x] = shape.inside(u, v) ? 1 : 0;
    }
  }
  const occ = new Int16Array(N).fill(-1);
  const arrows = [];
  const inGrid = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows;
  const free = (x, y) => inGrid(x, y) && mask[y * cols + x] === 1 && occ[y * cols + x] === -1;

  // Пробуем поставить змейку с головой (hx, hy), смотрящую в d, длиной до L
  function tryPlace(hx, hy, d, L, minLen) {
    if (!free(hx, hy)) return false;
    const [dx, dy] = DIRS[d];
    // Путь от головы до края должен быть пуст. Его клетки тело занимать не может.
    const banned = new Set();
    let x = hx + dx;
    let y = hy + dy;
    while (inGrid(x, y)) {
      if (occ[y * cols + x] !== -1) return false;
      banned.add(y * cols + x);
      x += dx;
      y += dy;
    }

    // Тело растёт от головы назад случайным блужданием
    const body = [{ x: hx, y: hy }];
    const used = new Set([hy * cols + hx]);
    let cx = hx;
    let cy = hy;
    let back = (d + 2) % 4; // направление роста (от головы к хвосту)
    while (body.length < L) {
      let options;
      if (body.length === 1) {
        options = [back]; // первая клетка тела строго позади головы
      } else {
        const l = (back + 3) % 4;
        const r = (back + 1) % 4;
        const sides = rnd() < 0.5 ? [l, r] : [r, l];
        options = rnd() < P.turnChance ? [...sides, back] : [back, ...sides];
      }
      let moved = false;
      for (const nd of options) {
        const nx = cx + DIRS[nd][0];
        const ny = cy + DIRS[nd][1];
        const k = ny * cols + nx;
        if (!free(nx, ny) || used.has(k) || banned.has(k)) continue;
        body.push({ x: nx, y: ny });
        used.add(k);
        cx = nx;
        cy = ny;
        back = nd;
        moved = true;
        break;
      }
      if (!moved) break;
    }
    if (body.length < minLen) return false;

    body.reverse(); // теперь от хвоста к голове
    const id = arrows.length;
    arrows.push({ id, cells: body, dir: d });
    for (const c of body) occ[c.y * cols + c.x] = id;
    return true;
  }

  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  // Длина свободного пути от клетки до края в направлении d (-1 — путь занят).
  // Змейки, смотрящие «через всё поле», потом чаще оказываются перекрыты
  // другими — так в уровне больше зависимостей и интереснее думать.
  // Оценка направления d из клетки (x, y). -1 — путь уже занят.
  // Учитываем длину пути и сколько на нём пустых клеток фигуры:
  // их потом займут другие змейки, и эта стрелка окажется перекрыта.
  const rayScore = (x, y, d) => {
    const [dx, dy] = DIRS[d];
    let len = 0;
    let future = 0;
    x += dx;
    y += dy;
    while (inGrid(x, y)) {
      const k = y * cols + x;
      if (occ[k] !== -1) return -1;
      len++;
      future += mask[k];
      x += dx;
      y += dy;
    }
    // Путь, на котором нет клеток фигуры, ведёт сразу наружу: такую стрелку
    // ничто не перекроет, она будет свободна с начала уровня. Берём в последнюю очередь.
    if (future === 0) return 0;
    return 1000 + len + future * P.inward * 2;
  };
  // Направления от «самого хитрого» к простому (с долей случайности)
  const dirsByRay = (x, y) =>
    [0, 1, 2, 3]
      .map((d) => ({ d, k: rayScore(x, y, d) }))
      .filter((o) => o.k >= 0)
      .map((o) => ({ d: o.d, k: o.k + rnd() * P.spread }))
      .sort((a, b) => b.k - a.k)
      .map((o) => o.d);

  // Лежит ли клетка k на пути змейки, поставленной позже змейки a (или самой a)?
  // Тогда a не может туда вырасти: та змейка уходит раньше и упёрлась бы в a.
  const onLaterRay = (k, a) => {
    const cx = k % cols;
    const cy = Math.floor(k / cols);
    for (let d = 0; d < 4; d++) {
      const [dx, dy] = DIRS[d];
      // идём от клетки против направления d и ищем головы, смотрящие на неё
      let x = cx - dx;
      let y = cy - dy;
      while (inGrid(x, y)) {
        const id = occ[y * cols + x];
        if (id >= a.id) {
          const b = arrows[id];
          const h = b.cells[b.cells.length - 1];
          if (b.dir === d && h.x === x && h.y === y) return true;
        }
        x -= dx;
        y -= dy;
      }
    }
    return false;
  };

  // Удлиняем хвост змейки a в соседнюю пустую клетку (дыры заполняем так,
  // а не новыми короткими стрелками — их путь обычно свободен).
  const growTail = (a, maxLen) => {
    let grew = false;
    while (a.cells.length < maxLen) {
      const t = a.cells[0];
      const n = a.cells[1] || a.cells[0];
      // направление «от тела к хвосту»
      let back = a.cells.length > 1 ? DIRS.findIndex(([dx, dy]) => dx === t.x - n.x && dy === t.y - n.y) : (a.dir + 2) % 4;
      const l = (back + 3) % 4;
      const r = (back + 1) % 4;
      const sides = rnd() < 0.5 ? [l, r] : [r, l];
      const options = rnd() < P.turnChance ? [...sides, back] : [back, ...sides];
      let moved = false;
      for (const d of options) {
        const x = t.x + DIRS[d][0];
        const y = t.y + DIRS[d][1];
        if (!free(x, y)) continue;
        const k = y * cols + x;
        if (onLaterRay(k, a)) continue;
        a.cells.unshift({ x, y });
        occ[k] = a.id;
        moved = true;
        grew = true;
        break;
      }
      if (!moved) break;
    }
    return grew;
  };

  // Смотрит ли голова «сразу наружу»: на пути нет ни одной клетки фигуры.
  // Такую стрелку ничто не перекроет — она свободна с самого начала.
  // Таких разрешаем только несколько (P.outward) — это «стартовые» ходы.
  const outwardRay = (x, y, d) => {
    const [dx, dy] = DIRS[d];
    x += dx;
    y += dy;
    while (inGrid(x, y)) {
      if (mask[y * cols + x]) return false;
      x += dx;
      y += dy;
    }
    return true;
  };
  let outwardUsed = 0;
  const placeDir = (x, y, d, L, minLen) => {
    const out = outwardRay(x, y, d);
    if (out && outwardUsed >= P.outward) return false;
    const ok = tryPlace(x, y, d, L, minLen);
    if (ok && out) outwardUsed++;
    return ok;
  };

  // 0) Коридоры. Выбираем глубокую клетку и направление, где до края
  //    длинный пустой путь по фигуре, и выкладываем вдоль него цепочку змеек,
  //    все головами в одну сторону. Первая (самая глубокая) смотрит через
  //    весь коридор, следующие — через его остаток. Остальное поле потом
  //    заполнится вокруг, и коридор перекроют чужие хвосты — длинный путь
  //    придётся проследить глазами до самого края.
  const laneRun = (x, y, d) => {
    const [dx, dy] = DIRS[d];
    let m = 0;
    x += dx;
    y += dy;
    while (inGrid(x, y)) {
      const k = y * cols + x;
      if (occ[k] !== -1) return -1;
      m += mask[k];
      x += dx;
      y += dy;
    }
    return m;
  };
  const minLane = Math.max(4, Math.round(Math.max(cols, rows) * 0.45));
  for (let lane = 0; lane < P.lanes; lane++) {
    // лучшая из нескольких случайных попыток
    let best = null;
    for (let t = 0; t < 40; t++) {
      const x = Math.floor(rnd() * cols);
      const y = Math.floor(rnd() * rows);
      if (!free(x, y)) continue;
      const d = Math.floor(rnd() * 4);
      const m = laneRun(x, y, d);
      if (m >= minLane && (!best || m > best.m)) best = { x, y, d, m };
    }
    if (!best) continue;
    const [dx, dy] = DIRS[best.d];
    let hx = best.x;
    let hy = best.y;
    // Цепочка: каждая следующая голова на 2–5 клеток ближе к краю
    while (free(hx, hy) && laneRun(hx, hy, best.d) >= 3) {
      if (!placeDir(hx, hy, best.d, P.maxLen, 2)) break;
      const g = 2 + Math.floor(rnd() * 4);
      hx += dx * g;
      hy += dy * g;
    }
  }

  // 1) Длинные змейки в случайных местах
  const half = Math.max(2, Math.ceil(P.maxLen / 2));
  for (let t = 0; t < N * 4; t++) {
    const L = half + Math.floor(rnd() * (P.maxLen - half + 1));
    const x = Math.floor(rnd() * cols);
    const y = Math.floor(rnd() * rows);
    if (!free(x, y)) continue;
    for (const d of dirsByRay(x, y)) {
      if (placeDir(x, y, d, L, 2)) break;
    }
  }

  // 2) Дозаполняем дыры. Сначала пробуем дорастить хвосты соседних змеек,
  //    потом ставим новые. В последнем проходе — даже стрелки в одну клетку.
  const tailCap = Math.max(P.maxLen + 10, 4);
  for (let pass = 0; pass < 4; pass++) {
    for (const a of shuffle(arrows.slice())) growTail(a, tailCap);
    const minLen = pass < 3 ? 2 : 1;
    const cells = shuffle([...Array(N).keys()]);
    for (const k of cells) {
      const x = k % cols;
      const y = Math.floor(k / cols);
      if (!free(x, y)) continue;
      for (const d of dirsByRay(x, y)) {
        if (placeDir(x, y, d, P.maxLen, minLen)) break;
      }
    }
  }

  let maskCount = 0;
  for (let i = 0; i < N; i++) maskCount += mask[i];
  return { cols, rows, arrows, mask, maskCount };
}

// Решатель. Свободную стрелку убрать всегда безопасно (это только освобождает
// место), поэтому хватает жадного алгоритма: убираем свободные, пока можем.
// Возвращает порядок ходов (id стрелок) или null, если решения нет.
function solveLevel(lvl, alive0) {
  const { cols, rows, arrows } = lvl;
  const alive = alive0.slice();
  const occ = new Int16Array(cols * rows).fill(-1);
  for (const a of arrows) if (alive[a.id]) for (const c of a.cells) occ[c.y * cols + c.x] = a.id;

  const isFree = (a) => {
    const h = a.cells[a.cells.length - 1];
    const [dx, dy] = DIRS[a.dir];
    let x = h.x + dx;
    let y = h.y + dy;
    while (x >= 0 && y >= 0 && x < cols && y < rows) {
      if (occ[y * cols + x] !== -1) return false;
      x += dx;
      y += dy;
    }
    return true;
  };

  const order = [];
  let progress = true;
  while (progress) {
    progress = false;
    for (const a of arrows) {
      if (alive[a.id] && isFree(a)) {
        alive[a.id] = false;
        for (const c of a.cells) occ[c.y * cols + c.x] = -1;
        order.push(a.id);
        progress = true;
      }
    }
  }
  return alive.some(Boolean) ? null : order;
}

const levelCache = new Map();

// Доля стрелок, которые можно убрать сразу (чем меньше, тем сложнее)
function freeRatio(lvl) {
  const { cols, rows, arrows } = lvl;
  const occ = new Int16Array(cols * rows).fill(-1);
  for (const a of arrows) for (const c of a.cells) occ[c.y * cols + c.x] = a.id;
  let free = 0;
  for (const a of arrows) {
    const h = a.cells[a.cells.length - 1];
    const [dx, dy] = DIRS[a.dir];
    let x = h.x + dx;
    let y = h.y + dy;
    let ok = true;
    while (x >= 0 && y >= 0 && x < cols && y < rows) {
      if (occ[y * cols + x] !== -1) { ok = false; break; }
      x += dx;
      y += dy;
    }
    if (ok) free++;
  }
  return free / arrows.length;
}

// Усложнение готового уровня: разворачиваем свободные змейки (хвост ↔ голова),
// чтобы они смотрели внутрь фигуры и зависели от других. Каждый разворот
// проверяем решателем — если уровень перестал решаться, откатываем.
function hardenLevel(lvl, P, rnd) {
  const { arrows, cols, rows } = lvl;
  const all = arrows.map(() => true);

  // Свободна ли змейка a при текущей расстановке
  const isFree = (a) => {
    const occ = new Int16Array(cols * rows).fill(-1);
    for (const b of arrows) for (const c of b.cells) occ[c.y * cols + c.x] = b.id;
    const h = a.cells[a.cells.length - 1];
    const [dx, dy] = DIRS[a.dir];
    let x = h.x + dx;
    let y = h.y + dy;
    while (x >= 0 && y >= 0 && x < cols && y < rows) {
      if (occ[y * cols + x] !== -1) return false;
      x += dx;
      y += dy;
    }
    return true;
  };

  for (let round = 0; round < 3; round++) {
    const free = arrows.filter(isFree);
    for (const a of free) {
      if (rnd() > P.harden) continue;
      const saved = { cells: a.cells, dir: a.dir };
      // Варианты: развернуть змейку, а одиночную стрелку — повернуть
      const variants = [];
      if (a.cells.length > 1) {
        const cells = a.cells.slice().reverse();
        const h = cells[cells.length - 1];
        const p = cells[cells.length - 2];
        variants.push({ cells, dir: DIRS.findIndex(([dx, dy]) => dx === h.x - p.x && dy === h.y - p.y) });
      } else {
        for (let d = 0; d < 4; d++) if (d !== a.dir) variants.push({ cells: a.cells, dir: d });
      }
      let kept = false;
      for (const v of variants) {
        a.cells = v.cells;
        a.dir = v.dir;
        // Смысл есть, только если стрелка стала зависимой, а уровень решаем
        if (!isFree(a) && solveLevel(lvl, all)) {
          kept = true;
          break;
        }
      }
      if (!kept) {
        a.cells = saved.cells;
        a.dir = saved.dir;
      }
    }
  }
}

// Финальная доводка: заполняем оставшиеся дыры, удлиняя хвосты соседних змеек.
// Каждое удлинение проверяем решателем, так что уровень остаётся решаемым.
function fillHoles(lvl, rnd) {
  const { cols, rows, arrows } = lvl;
  const all = arrows.map(() => true);
  const inMask = (x, y) => lvl.mask[y * cols + x] === 1;
  const occ = new Int16Array(cols * rows).fill(-1);
  for (const a of arrows) for (const c of a.cells) occ[c.y * cols + c.x] = a.id;

  let changed = true;
  for (let pass = 0; pass < 6 && changed; pass++) {
    changed = false;
    for (const a of arrows) {
      const t = a.cells[0];
      for (const [dx, dy] of DIRS) {
        const x = t.x + dx;
        const y = t.y + dy;
        if (x < 0 || y < 0 || x >= cols || y >= rows || occ[y * cols + x] !== -1 || !inMask(x, y)) continue;
        a.cells.unshift({ x, y });
        if (solveLevel(lvl, all)) {
          occ[y * cols + x] = a.id;
          changed = true;
          break;
        }
        a.cells.shift();
      }
    }
  }

  // Оставшиеся дыры заполняем новыми змейками прямо внутри дыры.
  // Путь до края у них не обязан быть свободным — решатель проверит,
  // что уровень по-прежнему проходится.
  const isEmpty = (x, y) =>
    x >= 0 && y >= 0 && x < cols && y < rows && occ[y * cols + x] === -1 && inMask(x, y);
  for (let k = 0; k < cols * rows; k++) {
    const sx = k % cols;
    const sy = Math.floor(k / cols);
    if (!isEmpty(sx, sy)) continue;
    // Тело: случайное блуждание по пустым клеткам дыры (от хвоста к голове)
    const cells = [{ x: sx, y: sy }];
    const used = new Set([k]);
    let dir = Math.floor(rnd() * 4);
    while (cells.length < lvl.params.maxLen) {
      const t = cells[cells.length - 1];
      const l = (dir + 3) % 4;
      const r = (dir + 1) % 4;
      const options = rnd() < lvl.params.turnChance ? [l, r, dir] : [dir, l, r];
      let moved = false;
      for (const d of options) {
        const x = t.x + DIRS[d][0];
        const y = t.y + DIRS[d][1];
        if (!isEmpty(x, y) || used.has(y * cols + x)) continue;
        cells.push({ x, y });
        used.add(y * cols + x);
        dir = d;
        moved = true;
        break;
      }
      if (!moved) break;
    }
    // Голова не должна смотреть «сразу наружу» (иначе это лёгкий ход)
    const outward = (h, d) => {
      const [dx, dy] = DIRS[d];
      let x = h.x + dx;
      let y = h.y + dy;
      while (x >= 0 && y >= 0 && x < cols && y < rows) {
        if (lvl.mask[y * cols + x]) return false;
        x += dx;
        y += dy;
      }
      return true;
    };
    // Пробуем обе ориентации и укорачиваем, пока уровень не станет решаемым
    let placed = false;
    while (cells.length >= 2 && !placed) {
      for (const body of [cells.slice(), cells.slice().reverse()]) {
        const h = body[body.length - 1];
        const d = dirBetween(body[body.length - 2], h);
        if (outward(h, d)) continue;
        const snake = { id: arrows.length, cells: body, dir: d };
        arrows.push(snake);
        all.push(true);
        if (solveLevel(lvl, all)) {
          for (const c of snake.cells) occ[c.y * cols + c.x] = snake.id;
          placed = true;
          break;
        }
        arrows.pop();
        all.pop();
      }
      if (!placed) cells.pop();
    }
  }
}

// Слои зависимостей: слой 1 — змейки, свободные сразу; слой 2 — те, что
// освобождаются после ухода слоя 1, и так далее. Чем меньше змеек в слое,
// тем меньше у игрока вариантов и тем дольше приходится искать ход.
// Возвращает размеры слоёв и номер слоя каждой змейки (или null — нерешаемо).
function levelLayers(lvl) {
  const { cols, rows, arrows } = lvl;
  const occ = new Int16Array(cols * rows).fill(-1);
  for (const a of arrows) for (const c of a.cells) occ[c.y * cols + c.x] = a.id;
  const alive = arrows.map(() => true);
  const layerOf = new Int16Array(arrows.length);
  const isFree = (a) => {
    const h = a.cells[a.cells.length - 1];
    const [dx, dy] = DIRS[a.dir];
    let x = h.x + dx;
    let y = h.y + dy;
    while (x >= 0 && y >= 0 && x < cols && y < rows) {
      if (occ[y * cols + x] !== -1) return false;
      x += dx;
      y += dy;
    }
    return true;
  };
  const sizes = [];
  let left = arrows.length;
  while (left > 0) {
    const free = arrows.filter((a) => alive[a.id] && isFree(a));
    if (!free.length) return null;
    for (const a of free) {
      alive[a.id] = false;
      layerOf[a.id] = sizes.length;
      for (const c of a.cells) occ[c.y * cols + c.x] = -1;
    }
    sizes.push(free.length);
    left -= free.length;
  }
  return { sizes, layerOf };
}

// Оценка уровня: средняя ширина слоя + штраф за много свободных в самом начале.
// Меньше — сложнее.
function layerScore(L) {
  const mean = L.sizes.reduce((s, x) => s + x, 0) / L.sizes.length;
  return mean + 0.5 * L.sizes[0];
}

// Длинные лучи: сколько клеток фигуры лежит между головой и краем поля.
// Чем длиннее луч, тем дальше приходится проверять глазами, свободен ли путь.
function rayLen(lvl, a) {
  const h = a.cells[a.cells.length - 1];
  const [dx, dy] = DIRS[a.dir];
  let x = h.x + dx;
  let y = h.y + dy;
  let m = 0;
  while (x >= 0 && y >= 0 && x < lvl.cols && y < lvl.rows) {
    m += lvl.mask[y * lvl.cols + x];
    x += dx;
    y += dy;
  }
  return m;
}
// Средняя длина луча относительно ширины поля (0..1)
function rayShare(lvl) {
  let sum = 0;
  for (const a of lvl.arrows) sum += rayLen(lvl, a);
  return sum / lvl.arrows.length / Math.max(lvl.cols, lvl.rows);
}

// Развернуть змейку (хвост ↔ голова). Одиночной стрелке — сменить направление.
function reverseSnake(a, rnd) {
  if (a.cells.length === 1) {
    a.dir = (a.dir + 1 + Math.floor(rnd() * 3)) % 4;
    return;
  }
  a.cells = a.cells.slice().reverse();
  const h = a.cells[a.cells.length - 1];
  const p = a.cells[a.cells.length - 2];
  a.dir = DIRS.findIndex(([dx, dy]) => dx === h.x - p.x && dy === h.y - p.y);
}

// Направление от клетки p к соседней клетке h
function dirBetween(p, h) {
  return DIRS.findIndex(([dx, dy]) => dx === h.x - p.x && dy === h.y - p.y);
}
const adjacent = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;

// «Докручиваем» уровень, чтобы у игрока было меньше вариантов хода.
// Три приёма, каждый проверяется решателем и остаётся, только если уровень
// решаем и не стал проще:
//  • слияние — свободную змейку приклеиваем к хвосту заблокированной соседки:
//    лёгкий ход исчезает, голова у новой змейки заблокирована;
//  • разрез — длинную змейку режем на прямом участке: задняя часть упирается
//    в переднюю, так цепочка зависимостей становится длиннее;
//  • разворот — змейка меняет голову и хвост местами.
function optimizeLevel(lvl, P, rnd) {
  let cur = levelLayers(lvl);
  if (!cur) return;
  // Итоговая оценка: меньше вариантов хода и длиннее лучи — лучше
  const total = (L) => layerScore(L) - P.rays * rayShare(lvl);
  let score = total(cur);
  const maxMerged = Math.round(P.maxLen * 1.6);
  const targetLen = 4 + 2 * Math.min(1, P.n / 70); // средняя длина змейки, как на эталоне

  const renumber = () => lvl.arrows.forEach((a, i) => (a.id = i));
  const pick = (list) => list[Math.floor(rnd() * list.length)];

  for (let it = 0; it < P.optimize; it++) {
    const arrows = lvl.arrows;
    const snapshot = arrows.map((a) => ({ id: a.id, cells: a.cells, dir: a.dir }));
    const avgLen = arrows.reduce((s, a) => s + a.cells.length, 0) / arrows.length;
    const r = rnd();
    let changed = false;

    if (r < 0.5) {
      // Поглощение: свободную змейку F убираем, а её клетки забирают хвосты
      // соседних змеек (головы у них не меняются, значит лёгкий ход исчезает)
      const free = arrows.filter((a) => cur.layerOf[a.id] === 0);
      const f = pick(free);
      if (f) {
        const others = arrows.filter((a) => a !== f);
        const empty = f.cells.slice();
        let progress = true;
        while (empty.length && progress) {
          progress = false;
          for (const b of others) {
            if (b.cells.length >= maxMerged) continue;
            const i = empty.findIndex((c) => adjacent(c, b.cells[0]));
            if (i < 0) continue;
            b.cells = [empty[i]].concat(b.cells);
            empty.splice(i, 1);
            progress = true;
            if (!empty.length) break;
          }
        }
        if (!empty.length) {
          lvl.arrows = others;
          changed = true;
        } else {
          // не вышло без дыр — откатываем хвосты
          for (const b of others) {
            const orig = snapshot.find((x) => x.id === b.id);
            b.cells = orig.cells;
          }
        }
      }
    } else if (r < 0.75 || avgLen > targetLen) {
      // Разрез длинной змейки на прямом участке
      const longs = arrows.filter((a) => a.cells.length >= 5);
      const a = pick(longs);
      if (a) {
        const ks = [];
        for (let k = 1; k < a.cells.length - 2; k++) {
          if (dirBetween(a.cells[k - 1], a.cells[k]) === dirBetween(a.cells[k], a.cells[k + 1])) ks.push(k);
        }
        const k = pick(ks);
        if (k !== undefined) {
          const back = { id: 0, cells: a.cells.slice(0, k + 1), dir: dirBetween(a.cells[k - 1], a.cells[k]) };
          a.cells = a.cells.slice(k + 1);
          if (a.cells.length === 1) a.dir = a.dir; // голова прежняя — направление то же
          lvl.arrows = arrows.concat([back]);
          changed = true;
        }
      }
    } else {
      // Разворот: чаще змейки из первых слоёв, иногда любая (ради длинных лучей)
      const early = arrows.filter((x) => cur.layerOf[x.id] <= 1);
      const a = rnd() < 0.5 ? pick(early) : pick(arrows);
      if (a) {
        reverseSnake(a, rnd);
        changed = true;
      }
    }
    if (!changed) continue;

    renumber();
    const next = levelLayers(lvl);
    const nextScore = next ? total(next) : Infinity;
    if (nextScore <= score) {
      cur = next;
      score = nextScore;
    } else {
      // откат
      lvl.arrows = snapshot.map((a) => {
        const orig = arrows.find((x) => x.id === a.id) || {};
        orig.cells = a.cells;
        orig.dir = a.dir;
        orig.id = a.id;
        return orig;
      });
    }
  }
}

// Уровень номер n. Всегда одинаковый для одного n.
// opts.seed и opts.shape — для уровня дня (другое зерно и свой силуэт).
function getLevel(n, opts = {}) {
  const key = n + '|' + (opts.seed || '') + '|' + (opts.shape || '');
  if (levelCache.has(key)) return levelCache.get(key);
  const P = levelParams(n, opts.shape);
  const rnd = mulberry32(opts.seed || n * 7919 + 17);
  let lvl = null;
  let best = Infinity;
  for (let i = 0; i < P.tries; i++) {
    const cand = buildLevel(P, rnd);
    hardenLevel(cand, P, rnd);
    const fr = freeRatio(cand);
    if (fr < best) {
      best = fr;
      lvl = cand;
    }
  }
  lvl.n = n;
  lvl.params = P;
  fillHoles(lvl, rnd);
  optimizeLevel(lvl, P, rnd);
  levelCache.set(key, lvl);
  return lvl;
}
