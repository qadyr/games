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

  // Участки трассы. w — вес (насколько часто встречается) при данной сложности.
  const parts = [
    {
      w: 2,
      make() { // волна холмов
        const n = 1 + Math.floor(R(1, 3 + 2 * d));
        for (let k = 0; k < n; k++) {
          const amp = R(0.5, 1.2 + 3 * d) * (rnd() < 0.7 ? 1 : -0.6);
          const len = Math.max(R(12 - 5 * d, 18 - 5 * d), (Math.PI * Math.abs(amp)) / maxUp * 1.1);
          shape(len, (t) => amp * bell(t));
        }
      },
    },
    {
      w: 1.5,
      make() { // долгий подъём
        const H = R(1.5, 3 + 7 * d);
        shape(Math.max(R(8, 14), (Math.PI * H) / (2 * maxUp) * 1.1), (t) => H * ease(t));
      },
    },
    {
      w: 1.5,
      make() { // спуск (может быть круче подъёма)
        const H = R(1.5, 3 + 7 * d);
        shape(Math.max(R(5, 10), (Math.PI * H) / (2 * maxDown)), (t) => -H * ease(t));
      },
    },
    {
      w: d > 0.1 ? 1 + d : 0,
      make() { // кочки
        const n = 3 + Math.floor(R(0, 3 + 5 * d));
        for (let k = 0; k < n; k++) {
          const a = R(0.12, 0.25 + 0.3 * d);
          shape(R(1.6, 2.8), (t) => a * bell(t));
        }
      },
    },
    {
      w: d > 0.05 ? 1.2 : 0.4,
      make() { // трамплин: подъём, кромка, обрыв и пологий спуск для приземления
        const r = R(0.6, 1 + 1.2 * d);
        shape(r / (maxUp * R(0.7, 0.95)), (t) => r * t);
        const drop = r + R(0.3, 0.6 + 1.6 * d);
        const from = h.length;
        shape(R(0.5, 1), (t) => -drop * t * 0.6);
        for (let i = from; i < h.length; i++) cliff.add(i);
        shape(R(6, 10), (t) => -drop * 0.4 * ease(t));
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
      w: 0.7,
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

  // Страховка проходимости: ни один шаг вверх не круче maxUp,
  // вниз — не круче maxDown (кроме обрывов за трамплинами)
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

  // Сгладить острые углы (дно ям, переломы склонов), чтобы колёса не цеплялись
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < h.length - 1; i++) h[i] = (h[i - 1] + 2 * h[i] + h[i + 1]) / 4;
  }

  return new Track(h, finishX);
}
