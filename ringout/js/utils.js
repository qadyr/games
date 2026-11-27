// Небольшие помощники, которые нужны во всех остальных файлах.

const TAU = Math.PI * 2; // полный круг в радианах

// Случайное число от a до b
function rand(a, b) {
  return a + Math.random() * (b - a);
}

// Зажать значение v между a и b
function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

// Плавно сдвинуть a в сторону b на долю t (0..1)
function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Квадрат расстояния: быстрее, чем Math.hypot, для проверки столкновений
function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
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
    } catch (e) { /* ничего страшного */ }
  },
};

// Вибрация телефона (работает на Android, iPhone её не поддерживает)
function buzz(pattern) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch (e) { /* нет вибрации — и ладно */ }
}
