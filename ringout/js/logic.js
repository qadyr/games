// Правила Ringout и генератор уровней.
//
// Поле — сетка клеток. В клетке может стоять кольцо:
//   g — куда смотрит прорезь (0 вверх, 1 вправо, 2 вниз, 3 влево);
//   k — где ножка относительно прорези (1..3 шага по часовой).
// Ножка кольца заканчивается замком на дуге соседа. Замок держит,
// пока к нему не повернётся прорезь соседа.
// По краю поля стоят неподвижные крючки: крючок держит дугу кольца,
// пока к нему не повернётся прорезь этого кольца.
//
// Конструкция висит на крючках. Кольцо остаётся на поле, пока через
// цепочку замков связано хотя бы с одним крючком. Потеряло связь — улетает.
//
// Тап по кольцу поворачивает его на 90° по часовой — если может:
// нельзя, когда его ножка зацеплена, или после поворота ножка упрётся
// в соседа или в крючок. Всё, что после поворота потеряло связь, улетает.

const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const opp = (d) => (d + 2) % 4;

class Board {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.cells = new Array(w * h).fill(null);
    this.pegs = new Set(); // крючки: "x,y,d" — на кольце в клетке (x,y), со стороны d
  }

  clone() {
    const b = new Board(this.w, this.h);
    b.cells = this.cells.map((r) => (r ? { ...r } : null));
    b.pegs = new Set(this.pegs);
    return b;
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  at(x, y) {
    return this.inside(x, y) ? this.cells[y * this.w + x] : null;
  }

  set(x, y, r) {
    this.cells[y * this.w + x] = r;
  }

  get count() {
    let n = 0;
    for (const r of this.cells) if (r) n++;
    return n;
  }

  hasPeg(x, y, d) {
    return this.pegs.has(`${x},${y},${d}`);
  }

  // Список крючков: [{x, y, d}]
  pegList() {
    return [...this.pegs].map((s) => {
      const [x, y, d] = s.split(',').map(Number);
      return { x, y, d };
    });
  }

  // Куда смотрит ножка кольца
  stemDir(r) {
    return (r.g + r.k) % 4;
  }

  // За кого зацеплена ножка кольца (x,y)? Вернёт клетку соседа или null.
  holder(x, y) {
    const r = this.at(x, y);
    const s = this.stemDir(r);
    const nx = x + DX[s];
    const ny = y + DY[s];
    const b = this.at(nx, ny);
    if (b && b.g !== opp(s)) return { x: nx, y: ny };
    return null;
  }

  // Какие кольца связаны с крючками. Вернёт массив true/false по клеткам.
  attached() {
    const { w, h } = this;
    const seen = new Array(w * h).fill(false);
    const queue = [];
    for (const p of this.pegList()) {
      const r = this.at(p.x, p.y);
      if (r && r.g !== p.d && !seen[p.y * w + p.x]) {
        seen[p.y * w + p.x] = true;
        queue.push(p);
      }
    }
    // Связи между кольцами: ножка A зацеплена за B (в обе стороны)
    const links = (x, y) => {
      const out = [];
      const r = this.at(x, y);
      const hd = this.holder(x, y);
      if (hd) out.push(hd);
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d];
        const ny = y + DY[d];
        const n = this.at(nx, ny);
        if (n && this.stemDir(n) === opp(d) && r.g !== d) out.push({ x: nx, y: ny });
      }
      return out;
    };
    while (queue.length) {
      const p = queue.pop();
      for (const q of links(p.x, p.y)) {
        const i = q.y * w + q.x;
        if (!seen[i]) {
          seen[i] = true;
          queue.push(q);
        }
      }
    }
    return seen;
  }

  // Есть ли кольца без связи с крючками (в спокойном положении их быть не должно)
  hasLoose() {
    const seen = this.attached();
    return this.cells.some((r, i) => r && !seen[i]);
  }

  // Можно ли повернуть. Ничего не меняет — только отвечает.
  check(x, y) {
    const h = this.holder(x, y);
    if (h) return { type: 'blocked', why: 'hook', at: h };
    const r = this.at(x, y);
    const nd = (this.stemDir(r) + 1) % 4; // куда встанет ножка после поворота
    if (this.hasPeg(x, y, nd)) return { type: 'blocked', why: 'peg', at: { x, y } };
    const bx = x + DX[nd];
    const by = y + DY[nd];
    if (this.at(bx, by)) return { type: 'blocked', why: 'bump', at: { x: bx, y: by } };
    return { type: 'rotate' };
  }

  // Убрать все кольца без связи с крючками.
  // Волны — по удалённости от кольца, которое повернули: так видно «цепочку».
  cascade(fx, fy) {
    const seen = this.attached();
    const loose = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.at(x, y) && !seen[y * this.w + x]) loose.push({ x, y, r: this.at(x, y) });
      }
    }
    const waves = [];
    for (const it of loose) {
      const dist = Math.abs(it.x - fx) + Math.abs(it.y - fy);
      (waves[dist] = waves[dist] || []).push(it);
      this.set(it.x, it.y, null);
    }
    return waves.filter(Boolean);
  }

  // Сделать тап: поворот + всё, что отвалилось
  tap(x, y) {
    const res = this.check(x, y);
    if (res.type === 'rotate') {
      this.at(x, y).g = (this.at(x, y).g + 1) % 4;
      res.waves = this.cascade(x, y);
    }
    return res;
  }
}

// ---------- Генератор ----------
// Строим уровень «с конца»: начинаем с пустого поля и делаем обратные шаги.
// Шаг = вернуть на поле группу колец + повернуть одно кольцо против часовой.
// Шаг годится, только если вперёд всё сходится:
//   • все кольца на поле связаны с крючками (иначе они бы уже улетели);
//   • поворот разрешён правилами;
//   • после поворота улетают ровно возвращённые кольца.
// Значит, проиграв шаги вперёд, игрок точно очистит поле, и каждый шаг — один тап.

function randInt(rng, n) {
  return Math.floor(rng() * n);
}

// Придумать случайный обратный шаг (без проверки).
// Группа строится деревом: каждое новое кольцо цепляется ножкой за «родителя»,
// а вся группа висит на кольце X. Повернул X — группа потеряла опору и улетела.
function proposeStep(b, rng, maxGroup) {
  const empty = [];
  const occupied = [];
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) (b.at(x, y) ? occupied : empty).push({ x, y });
  }
  if (!empty.length) return null;

  const key = (p) => p.y * b.w + p.x;
  const taken = new Set();
  // Направления к старым кольцам, чьи ножки смотрят в клетку p (их замок ляжет на кольцо в p)
  const pointers = (p) => [0, 1, 2, 3].filter((d) => {
    const n = b.at(p.x + DX[d], p.y + DY[d]);
    return n && b.stemDir(n) === opp(d);
  });
  const borderSides = (p) => [0, 1, 2, 3].filter((d) => !b.inside(p.x + DX[d], p.y + DY[d]));

  const rings = []; // новые кольца
  let X;
  let peg = null;
  const parents = []; // { p, g, s } — к кому можно цеплять следующих
  let forcedDir = null; // для старого X: первый ребёнок строго напротив его прорези

  const newPool = empty.filter((p) => pointers(p).length || borderSides(p).length);
  const xIsNew = !occupied.length || (newPool.length && rng() < 0.4);
  if (xIsNew) {
    if (!newPool.length) return null;
    X = newPool[randInt(rng, newPool.length)];
    const ptr = pointers(X);
    const sides = borderSides(X);
    // Чем держится X: чужой ножкой (лучше) или крючком на краю
    let hold;
    if (ptr.length && (!sides.length || rng() < 0.75)) hold = ptr[randInt(rng, ptr.length)];
    else if (sides.length) {
      hold = sides[randInt(rng, sides.length)];
      peg = hold;
    } else return null;
    if (pointers(X).length > 1) return null; // лишние замки на X помешали бы ему улететь
    const g = (hold + 3) % 4; // один поворот — и прорезь у того, кто держит
    const ks = [1, 2, 3].filter((k) => (g + k) % 4 !== hold);
    // Ловушка: ножку X кладём в прорезь старого кольца. Повернёт игрок то кольцо
    // раньше времени — дуга въедет в замок X, и X окажется заперт.
    const resting = ks.filter((kk) => {
      const sd = (g + kk) % 4;
      const n = b.at(X.x + DX[sd], X.y + DY[sd]);
      return n && n.g === opp(sd);
    });
    // Иначе чаще ставим ножку напротив прорези (k = 2): такое кольцо потом может
    // стать «приманкой» — его можно крутить, не задевая соседа в прорези
    const opposite = ks.filter((kk) => kk === 2);
    let pool = ks;
    if (resting.length && rng() < 0.8) pool = resting;
    else if (opposite.length && rng() < 0.7) pool = opposite;
    const k = pool[randInt(rng, pool.length)];
    rings.push({ x: X.x, y: X.y, g, k });
    taken.add(key(X));
    parents.push({ p: X, g, s: (g + k) % 4, hold });
  } else {
    X = occupied[randInt(rng, occupied.length)];
    forcedDir = b.at(X.x, X.y).g;
  }

  const size = randInt(rng, maxGroup + 1);
  for (let i = 0; i < size; i++) {
    // Варианты: (родитель, направление) с пустой подходящей клеткой
    const opts = [];
    const consider = (par, d) => {
      const q = { x: par.p.x + DX[d], y: par.p.y + DY[d] };
      if (!b.inside(q.x, q.y) || b.at(q.x, q.y) || taken.has(key(q))) return;
      if (pointers(q).length) return; // чужая ножка зацепила бы кольцо — и оно бы не улетело
      opts.push({ par, d, q });
    };
    if (forcedDir !== null && rings.length === 0) {
      consider({ p: X }, forcedDir);
    } else {
      for (const par of parents) {
        for (let d = 0; d < 4; d++) {
          if (d === par.g || d === par.s || d === par.hold) continue;
          consider(par, d);
        }
      }
    }
    if (!opts.length) break;
    const o = opts[randInt(rng, opts.length)];
    const s = opp(o.d); // ножка ребёнка смотрит на родителя
    const k = randInt(rng, 3) + 1;
    const g = (s - k + 4) % 4;
    rings.push({ x: o.q.x, y: o.q.y, g, k });
    taken.add(key(o.q));
    parents.push({ p: o.q, g, s, hold: s });
  }

  return { X, xIsNew, peg, rings };
}

// Проверить шаг. Вернёт новое поле (до поворота) или null.
function tryStep(b, step) {
  const c = b.clone();
  for (const r of step.rings) c.set(r.x, r.y, { g: r.g, k: r.k });
  if (step.peg !== null) c.pegs.add(`${step.X.x},${step.X.y},${step.peg}`);
  const xr = c.at(step.X.x, step.X.y);
  if (!step.xIsNew) xr.g = (xr.g + 3) % 4; // поворот назад
  // Ножка не может смотреть в свой крючок
  for (const r of step.rings) {
    if (c.hasPeg(r.x, r.y, c.stemDir(c.at(r.x, r.y)))) return null;
  }
  if (c.hasLoose()) return null;
  const sim = c.clone();
  const res = sim.tap(step.X.x, step.X.y);
  if (res.type !== 'rotate') return null;
  if (sim.count !== b.count) return null;
  for (const r of step.rings) if (sim.at(r.x, r.y)) return null;
  // Живая ловушка: ножка X лежит в прорези кольца, которое сейчас можно повернуть
  let trap = false;
  if (step.xIsNew) {
    const sd = c.stemDir(xr);
    const nx = step.X.x + DX[sd];
    const ny = step.X.y + DY[sd];
    const n = c.at(nx, ny);
    trap = !!n && n.g === opp(sd) && c.check(nx, ny).type === 'rotate';
  }
  return { board: c, flew: step.rings.length, trap };
}

function buildOnce(w, h, target, rng, trapBonus = 0) {
  let b = new Board(w, h);
  const solution = [];
  let quiet = 0; // шаги подряд, после которых ничего не улетает
  const maxGroup = Math.max(2, Math.round((w * h) / 4)); // самая большая группа за один ход

  for (let guard = 0; guard < 90 && b.count < target; guard++) {
    let best = null;
    let bestScore = -Infinity;
    for (let t = 0; t < 160; t++) {
      const step = proposeStep(b, rng, maxGroup);
      if (!step) continue;
      if (b.count + step.rings.length > target + 1) continue;
      const ok = tryStep(b, step);
      if (!ok) continue;
      // Ценим разные по размеру «отвалы»; крючков поменьше — иначе слишком просто
      let score = ok.flew * 2.5 + rng() * 4 - (step.peg !== null ? 5 : 0) + (ok.trap ? trapBonus : 0);
      if (ok.flew === 0) score -= quiet * 4 + 2;
      if (score > bestScore) {
        bestScore = score;
        best = { step, ok };
      }
    }
    if (!best) break;
    b = best.ok.board;
    quiet = best.ok.flew ? 0 : quiet + 1;
    solution.push({ x: best.step.X.x, y: best.step.X.y });
  }

  solution.reverse();
  return { board: b, solution };
}

// Насколько уровень интересный: длинное решение, мало крючков и ножек «в пустоту»
function rateLevel(lv) {
  const b = lv.board;
  let dangling = 0;
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) {
      const r = b.at(x, y);
      if (!r) continue;
      const s = b.stemDir(r);
      if (!b.at(x + DX[s], y + DY[s])) dangling++;
    }
  }
  return lv.solution.length * 3 - dangling - b.pegs.size * 2;
}

// Параметры уровня по номеру: размер поля и сколько колец
function levelSpec(n) {
  if (n <= 2) return { w: 3, h: 3, rings: 3 + n };
  if (n <= 5) return { w: 3, h: 3, rings: 7 };
  if (n <= 10) return { w: 3, h: 4, rings: 9 + (n % 2) };
  if (n <= 20) return { w: 4, h: 4, rings: 12 + (n % 3) };
  if (n <= 35) return { w: 4, h: 5, rings: 15 + (n % 3) };
  if (n <= 60) return { w: 5, h: 5, rings: 19 + (n % 3) };
  return { w: 5, h: 6, rings: 23 + (n % 4) };
}

const COLORS = ['#e5484d', '#4caf50', '#3b6fe0', '#38a8e8', '#8b4ee0', '#f08a2c', '#2f9e83', '#e05aa0'];

// ---------- Мерка сложности ----------
// Ловушка — момент на пути решения, когда можно повернуть кольцо Y, а в его
// прорези лежит ножка кольца Z. Повернёшь Y раньше Z — дуга въедет в замок Z,
// Z заперт, а Y обратно не повернётся (его ножка упрётся в Z). Тупик.
// Считаем такие моменты вдоль решения генератора: сколько раз можно ошибиться.
function countTraps(board, solution) {
  const b = board.clone();
  const seen = new Set(); // одна и та же пара Y–Z считается один раз
  for (let step = 0; step <= solution.length; step++) {
    for (let y = 0; y < b.h; y++) {
      for (let x = 0; x < b.w; x++) {
        const z = b.at(x, y);
        if (!z) continue;
        const s = b.stemDir(z);
        const yx = x + DX[s];
        const yy = y + DY[s];
        const yr = b.at(yx, yy);
        if (!yr || yr.g !== opp(s) || b.check(yx, yy).type !== 'rotate') continue;
        // Действительно ли поворот Y сейчас ведёт в тупик?
        const c = b.clone();
        c.tap(yx, yy);
        if (c.count && c.at(x, y) && !canSolve(c)) seen.add(`${x},${y}>${yx},${yy}`);
      }
    }
    if (step < solution.length) b.tap(solution[step].x, solution[step].y);
  }
  return seen.size;
}

// Решаемо ли положение (перебор с ограничением; при сомнении — «решаемо»)
function canSolve(board, maxStates = 3000) {
  const key = (b) => b.cells.map((r) => (r ? r.g : '.')).join('');
  const stack = [board];
  const seen = new Set([key(board)]);
  while (stack.length) {
    const b = stack.pop();
    for (let y = 0; y < b.h; y++) {
      for (let x = 0; x < b.w; x++) {
        if (!b.at(x, y) || b.check(x, y).type !== 'rotate') continue;
        const nb = b.clone();
        nb.tap(x, y);
        if (!nb.count) return true;
        const k = key(nb);
        if (!seen.has(k)) {
          seen.add(k);
          stack.push(nb);
        }
      }
    }
    if (seen.size > maxStates) return true;
  }
  return false;
}

// Самое короткое решение — перебором в ширину. Если вариантов слишком много,
// вернёт null (тогда par = длина решения генератора).
function shortestSolution(board, maxStates = 40000) {
  const key = (b) => b.cells.map((r) => (r ? r.g : '.')).join('');
  let frontier = [board];
  const seen = new Set([key(board)]);
  for (let d = 1; frontier.length; d++) {
    const next = [];
    for (const b of frontier) {
      for (let y = 0; y < b.h; y++) {
        for (let x = 0; x < b.w; x++) {
          if (!b.at(x, y) || b.check(x, y).type !== 'rotate') continue;
          const nb = b.clone();
          nb.tap(x, y);
          if (!nb.count) return d;
          const k = key(nb);
          if (!seen.has(k)) {
            seen.add(k);
            next.push(nb);
          }
        }
      }
      if (seen.size > maxStates) return null;
    }
    frontier = next;
  }
  return null;
}

// Сколько ловушек нужно уровню n: первые 4 — ни одной, с 5-го — 1,
// с 25-го — 2, с 45-го — 3; каждый 5-й уровень — «передышка» на одну меньше
function targetTraps(n) {
  if (n <= 4) return 0;
  const base = Math.min(3, 1 + Math.floor((n - 5) / 20));
  return n % 5 === 0 ? base - 1 : base;
}

function makeLevel(n) {
  const spec = levelSpec(n);
  const rng = mulberry32(n * 7919 + 1013);
  const want = targetTraps(n);
  let best = null;
  let bestScore = -Infinity;
  const tries = 20 + want * 10; // чем больше ловушек нужно, тем дольше ищем
  for (let i = 0; i < tries; i++) {
    // Разные кандидаты — с разной охотой к ловушкам
    const lv = buildOnce(spec.w, spec.h, spec.rings, rng, want ? 4 + (i % 4) * (4 + want * 3) : 0);
    const enough = lv.board.count >= spec.rings - 1;
    lv.traps = countTraps(lv.board, lv.solution);
    const score = (enough ? 1000 : lv.board.count * 10) - Math.abs(lv.traps - want) * 60 + rateLevel(lv) * 0.2;
    if (score > bestScore) {
      bestScore = score;
      best = lv;
    }
    if (enough && lv.traps === want && i >= 6) break; // нашли подходящий — хватит
  }
  const shortest = shortestSolution(best.board);
  best.par = shortest || best.solution.length;

  // Раскрашиваем: соседние кольца — разными цветами
  const b = best.board;
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) {
      const r = b.at(x, y);
      if (!r) continue;
      const used = new Set();
      for (let d = 0; d < 4; d++) {
        const nb = b.at(x + DX[d], y + DY[d]);
        if (nb && nb.color) used.add(nb.color);
      }
      const options = COLORS.filter((c) => !used.has(c));
      r.color = options[Math.floor(rng() * options.length)];
    }
  }

  return { n, board: b, par: best.par, solution: best.solution, traps: best.traps };
}
