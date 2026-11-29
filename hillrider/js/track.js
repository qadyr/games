// Трасса и её генератор.
//
// Трасса — это высота земли через каждые STEP метров (массив h).
// Высота «вверх» положительная; на экране y смотрит вниз, поэтому y = -h.
// Каждый заход на уровень строит новую трассу по «рецепту» уровня:
// чем дальше уровень, тем выше холмы, круче склоны, больше трамплинов и ям.
// Подъёмы никогда не круче maxUp — так любую трассу можно проехать.

const STEP = 0.5; // метров между точками трассы

// Сложность уровня: 0 на первом, 1 к 25-му
function difficulty(level) {
  return clamp((level - 1) / 24, 0, 1);
}

class Track {
  constructor(h, finishX) {
    this.h = h;
    this.finishX = finishX;
    this.length = (h.length - 1) * STEP;
  }

  // y точки трассы с номером i (за краями трасса ровная)
  yAt(i) {
    return -this.h[clamp(i, 0, this.h.length - 1)];
  }

  // y земли под координатой x
  groundY(x) {
    const f = x / STEP;
    const i = Math.floor(f);
    return lerp(this.yAt(i), this.yAt(i + 1), f - i);
  }

  // Вытолкнуть круг (точку с радиусом r) из земли.
  // Возвращает глубину и нормаль самого сильного касания или null.
  collide(p, r) {
    let hit = null;
    const i0 = Math.floor((p.x - r) / STEP) - 1;
    const i1 = Math.ceil((p.x + r) / STEP) + 1;

    // Центр провалился под землю (бывает на большой скорости) — поднять наверх
    const gy = this.groundY(p.x);
    if (p.y > gy) {
      const d = p.y - gy + r;
      p.y = gy - r;
      hit = { nx: 0, ny: -1, depth: d };
    }

    for (let i = i0; i < i1; i++) {
      const ax = i * STEP;
      const ay = this.yAt(i);
      const bx = ax + STEP;
      const by = this.yAt(i + 1);
      const ex = bx - ax;
      const ey = by - ay;
      const t = clamp(((p.x - ax) * ex + (p.y - ay) * ey) / (ex * ex + ey * ey), 0, 1);
      const qx = ax + ex * t;
      const qy = ay + ey * t;
      const dx = p.x - qx;
      const dy = p.y - qy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r * r) continue;
      const d = Math.sqrt(d2);
      let nx, ny;
      if (d > 1e-6) {
        nx = dx / d;
        ny = dy / d;
      } else {
        const l = Math.hypot(ex, ey);
        nx = ey / l;
        ny = -ex / l;
      }
      const depth = r - d;
      p.x += nx * depth;
      p.y += ny * depth;
      if (!hit || depth > hit.depth) hit = { nx, ny, depth };
    }
    return hit;
  }
}

// Построить трассу для уровня. seed — зерно случайности.
function makeTrack(level, seed) {
  const rnd = mulberry32(seed);
  const R = (a, b) => a + rnd() * (b - a);
  const d = difficulty(level);

  const maxUp = 0.4 + 0.5 * d; // самый крутой подъём (тангенс): ~22° → ~42°
  const maxDown = 0.5 + 0.55 * d; // самый крутой спуск: ~27° → ~46°
  const length = Math.min(450, 160 + level * 15); // метров до финиша

  const h = [];
  const cliff = new Set(); // точки обрыва за трамплином: им можно быть круче
  let cur = 0;
  const push = (v) => {
    h.push(v);
    cur = v;
  };
  const flat = (m) => {
    for (let i = 0; i < m / STEP; i++) push(cur);
  };
  // Кусок трассы длиной len: f(t) — смещение высоты, t от 0 до 1
  const shape = (len, f) => {
    const base = cur;
    const n = Math.max(1, Math.round(len / STEP));
    for (let i = 1; i <= n; i++) push(base + f(i / n));
  };
  const bell = (t) => (1 - Math.cos(TAU * t)) / 2; // плавный бугор 0 → 1 → 0
  const ease = (t) => (1 - Math.cos(Math.PI * t)) / 2; // плавный переход 0 → 1
  const peak = (t) => 1 - Math.abs(2 * t - 1); // острый бугор: прямые склоны и угол наверху
  // Обрыв вниз: этим точкам можно быть круче maxDown
  const drop = (H) => {
    const from = h.length;
    shape(STEP, (t) => -H * t);
    for (let i = from; i < h.length; i++) cliff.add(i);
  };

  // Участки трассы. w — вес (насколько часто встречается) при данной сложности.
  const parts = [
    {
      w: 1.6,
      make() { // холмы: то плавные, то острые
        const n = 1 + Math.floor(R(1, 3 + 2 * d));
        for (let k = 0; k < n; k++) {
          const amp = R(0.4, 0.8 + 3.4 * d) * (rnd() < 0.7 ? 1 : -0.6);
          // Острые холмы — реже на первых уровнях (с гребня легко взлететь)
          if (rnd() > Math.min(0.5, 0.1 + d)) {
            const len = Math.max(R(14 - 8 * d, 20 - 9 * d), (Math.PI * Math.abs(amp)) / maxUp * 1.1);
            shape(len, (t) => amp * bell(t));
          } else {
            const len = Math.max(R(6, 12 - 3 * d), ((2 * Math.abs(amp)) / maxUp) * 1.1);
            shape(len, (t) => amp * peak(t));
          }
        }
      },
    },
    {
      w: 2,
      make() { // ломаный участок: прямые отрезки с резкими переломами
        const n = 3 + Math.floor(R(0, 3 + 3 * d));
        for (let k = 0; k < n; k++) {
          const k2 = R(0.25, 0.9);
          const slope = rnd() < 0.5 ? maxUp * k2 : -maxDown * k2;
          const len = R(2.5, 7 - 2 * d);
          shape(len, (t) => slope * len * t);
        }
      },
    },
    {
      w: 1.3,
      make() { // долгий подъём: плавный или прямой
        const H = R(1.5, 3 + 7 * d);
        if (rnd() < 0.5) shape(Math.max(R(8, 14), (Math.PI * H) / (2 * maxUp) * 1.1), (t) => H * ease(t));
        else shape(Math.max(R(6, 12), (H / maxUp) * 1.05), (t) => H * t);
      },
    },
    {
      w: 1.3,
      make() { // спуск: плавный или прямой
        const H = R(1.5, 3 + 7 * d);
        if (rnd() < 0.5) shape(Math.max(R(5, 10), (Math.PI * H) / (2 * maxDown)), (t) => -H * ease(t));
        else shape(Math.max(R(4, 9), H / maxDown), (t) => -H * t);
      },
    },
    {
      w: d > 0.1 ? 1 + d : 0.3,
      make() { // кочки
        const n = 3 + Math.floor(R(0, 3 + 5 * d));
        for (let k = 0; k < n; k++) {
          const a = R(0.12, 0.25 + 0.3 * d);
          shape(R(1.6, 2.8), (t) => a * (rnd() < 0.5 ? bell(t) : peak(t)));
        }
      },
    },
    {
      w: d > 0.05 ? 1.2 : 0, // на 1–2 уровнях трамплинов нет
      make() { // трамплин: прямой подъём, острая кромка, обрыв и спуск для приземления
        const r = R(0.6, 1 + 1.2 * d);
        shape(r / (maxUp * R(0.75, 1)), (t) => r * t);
        const H = r + R(0.3, 0.6 + 1.6 * d);
        drop(H * 0.6);
        shape(R(6, 10), (t) => -H * 0.4 * ease(t));
      },
    },
    {
      w: d > 0.15 ? 0.9 : 0,
      make() { // ступеньки вниз (ниже радиуса колеса — переезжаются)
        const n = 3 + Math.floor(R(0, 3));
        for (let k = 0; k < n; k++) {
          flat(R(1.5, 3.5));
          drop(R(0.2, 0.3 + 0.3 * d));
        }
      },
    },
    {
      w: d > 0.3 ? 1.5 * d : 0,
      make() { // глубокая яма-овраг: перелететь или скатиться и выбраться
        const D = R(2, 2.5 + 4 * d);
        const down = R(0.75, 1) * maxDown;
        shape(D / down, (t) => -D * t);
        shape(R(1.5, 3), () => -D);
        shape(D / (maxUp * 0.95), (t) => -D + D * t);
      },
    },
    {
      w: 0.6,
      make() { // ровный отдых
        flat(R(3, 8 - 4 * d));
      },
    },
  ];
  const total = parts.reduce((s, p) => s + p.w, 0);

  flat(14);
  let last = -1;
  while (h.length * STEP < length) {
    let pick;
    do {
      let x = rnd() * total;
      pick = 0;
      while (x > parts[pick].w) x -= parts[pick++].w;
    } while (pick === last && parts[pick].w < total * 0.5);
    last = pick;
    parts[pick].make();
  }
  const finishX = h.length * STEP + 4;
  flat(40);

  // Мелкая неровность по всей трассе (кроме старта и финиша), чтобы
  // даже ровные места не были идеальными. Случайные высоты каждые ~2 м,
  // между ними — плавный переход.
  const bumpAmp = 0.05 + 0.1 * d;
  const knots = [];
  for (let k = 0; k * 4 <= h.length + 4; k++) knots.push(R(-bumpAmp, bumpAmp));
  const startN = Math.round(14 / STEP);
  const endN = Math.round(finishX / STEP);
  for (let i = startN; i < endN; i++) {
    const f = i / 4;
    const k = Math.floor(f);
    const fade = Math.min(1, (i - startN) / 10, (endN - i) / 10);
    h[i] += lerp(knots[k], knots[k + 1], ease(f - k)) * fade;
  }

  // Страховка проходимости: ни один шаг вверх не круче maxUp,
  // вниз — не круче maxDown (кроме обрывов)
  let shift = 0;
  for (let i = 1; i < h.length; i++) {
    h[i] += shift;
    const up = h[i] - h[i - 1];
    let fix = 0;
    if (up > maxUp * STEP) fix = maxUp * STEP - up;
    else if (up < -maxDown * STEP && !cliff.has(i)) fix = -maxDown * STEP - up;
    h[i] += fix;
    shift += fix;
  }

  // Скруглить только вогнутые углы (дно ям, переход спуска в подъём):
  // там переднее колесо втыкалось бы как в стену. Выпуклые углы —
  // гребни и кромки трамплинов — остаются острыми: они подбрасывают.
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 1; i < h.length - 1; i++) {
      const c = (h[i - 1] + h[i + 1]) / 2 - h[i];
      if (c > 0) h[i] += c * 0.5;
    }
  }

  return new Track(h, finishX);
}
