// Состояние поля во время игры: какие змейки стоят, ходы, сердца, анимации.

class Board {
  constructor(level) {
    this.level = level;
    this.cols = level.cols;
    this.rows = level.rows;
    // Копируем стрелки, чтобы игра не портила сам уровень (его можно перезапустить)
    this.arrows = level.arrows.map((a) => {
      const arrow = {
        id: a.id,
        cells: a.cells.map((c) => ({ x: c.x, y: c.y })),
        dir: a.dir,
        alive: true,
        anim: null,   // { type: 'exit' | 'bump', t, s }
        flash: 0,     // красная подсветка после ошибки
        shake: 0,     // дрожание, когда в змейку врезались
      };
      arrow.route = this.buildRoute(arrow);
      return arrow;
    });
    this.occ = new Int16Array(this.cols * this.rows).fill(-1); // какая змейка в клетке
    for (const a of this.arrows) for (const c of a.cells) this.occ[c.y * this.cols + c.x] = a.id;
    this.hearts = 3;
    this.mistakes = 0;
    this.hints = 0;
    this.moves = 0;
    this.hintId = -1;
  }

  // Маршрут змейки: её клетки от хвоста к голове, а дальше прямая
  // от головы за край поля. Змейка ползёт по этому маршруту:
  // при сдвиге на s клеток её тело — участок маршрута от s до s + длина − 1.
  buildRoute(a) {
    const pts = a.cells.map((c) => ({ x: c.x, y: c.y }));
    const [dx, dy] = DIRS[a.dir];
    const h = a.cells[a.cells.length - 1];
    const extra = a.cells.length + this.cols + this.rows + 3;
    for (let k = 1; k <= extra; k++) pts.push({ x: h.x + dx * k, y: h.y + dy * k });
    return pts;
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.cols && y < this.rows;
  }

  idAt(x, y) {
    return this.inside(x, y) ? this.occ[y * this.cols + x] : -1;
  }

  // Какую змейку имел в виду игрок. fx, fy — координаты в клетках (дробные).
  // Если попал в пустоту, берём ближайшую змейку рядом — пальцы толще клеток.
  pick(fx, fy) {
    const x = Math.floor(fx);
    const y = Math.floor(fy);
    const id = this.idAt(x, y);
    if (id >= 0) return id;
    let best = -1;
    let bestD = 0.8 * 0.8;
    for (let yy = y - 1; yy <= y + 1; yy++) {
      for (let xx = x - 1; xx <= x + 1; xx++) {
        const j = this.idAt(xx, yy);
        if (j < 0) continue;
        const d = (xx + 0.5 - fx) ** 2 + (yy + 0.5 - fy) ** 2;
        if (d < bestD) {
          bestD = d;
          best = j;
        }
      }
    }
    return best;
  }

  // Смотрим вперёд от головы: сколько свободных клеток и во что упрёмся
  ray(a) {
    const [dx, dy] = DIRS[a.dir];
    const h = a.cells[a.cells.length - 1];
    let x = h.x + dx;
    let y = h.y + dy;
    let free = 0;
    while (this.inside(x, y)) {
      const id = this.occ[y * this.cols + x];
      if (id !== -1) return { free, blocker: id };
      free++;
      x += dx;
      y += dy;
    }
    return { free, blocker: -1 };
  }

  // Тап по змейке. Возвращает { kind: 'exit' | 'bump' | 'none' }
  tap(id) {
    const a = this.arrows[id];
    if (!a || !a.alive || a.anim) return { kind: 'none' };

    const r = this.ray(a);
    this.moves++;
    if (r.blocker === -1) {
      // Путь свободен — уползаем. Клетки освобождаем сразу,
      // чтобы можно было тапать следующую, не дожидаясь анимации.
      a.alive = false;
      a.anim = { type: 'exit', t: 0, s: 0 };
      for (const c of a.cells) this.occ[c.y * this.cols + c.x] = -1;
      if (this.hintId === id) this.hintId = -1;
      return { kind: 'exit' };
    }

    // Путь перегорожен — доползаем до препятствия и возвращаемся
    a.anim = {
      type: 'bump',
      t: 0,
      s: 0,
      peak: r.free + 0.08,
      dur: Math.min(0.22 + r.free * 0.035, 0.6),
      blocker: r.blocker,
    };
    a.flash = 1;
    this.hearts--;
    this.mistakes++;
    return { kind: 'bump', blocker: r.blocker };
  }

  get cleared() {
    return this.arrows.every((a) => !a.alive);
  }

  // Есть ли хоть одна змейка, которая может уйти
  hasMove() {
    return this.arrows.some((a) => a.alive && this.ray(a).blocker === -1);
  }

  // Подсказка: любая свободная змейка (убирать свободные всегда безопасно)
  findHint() {
    const a = this.arrows.find((x) => x.alive && !x.anim && this.ray(x).blocker === -1);
    return a ? a.id : -1;
  }

  update(dt) {
    const far = Math.max(this.cols, this.rows) + 2;
    for (const a of this.arrows) {
      const an = a.anim;
      if (an) {
        an.t += dt;
        if (an.type === 'exit') {
          an.s = 22 * an.t + 90 * an.t * an.t; // ползём с разгоном
          if (an.s > a.cells.length + far) a.anim = null;
        } else {
          const k = Math.min(an.t / an.dur, 1);
          an.s = an.peak * Math.sin(Math.PI * k);
          if (k >= 0.5 && !an.hit) {
            an.hit = true;
            this.arrows[an.blocker].shake = 1;
          }
          if (k >= 1) a.anim = null;
        }
      }
      a.flash = Math.max(0, a.flash - dt * 1.4);
      a.shake = Math.max(0, a.shake - dt * 4);
    }
  }
}
