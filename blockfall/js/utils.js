// Небольшие помощники, которые нужны во всех остальных файлах.

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Плавное замедление к концу (0..1 → 0..1)
function easeOut(t) {
  return 1 - Math.pow(1 - t, 3);
}

// Чуть «перелетает» и возвращается — для появления фигур
function backOut(t) {
  const s = 1.7;
  const u = t - 1;
  return 1 + u * u * ((s + 1) * u + s);
}

// Перемешать массив на месте
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Обёртка над localStorage. В приватном режиме он может падать,
// поэтому всё в try/catch, и игра работает и без него.
const Store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {}
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch (e) {}
  },
};
