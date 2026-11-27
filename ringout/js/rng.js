// Генератор случайных чисел с «зерном» (seed).
// Одно и то же зерно всегда даёт одну и ту же последовательность,
// поэтому уровень 12 у всех игроков одинаковый.
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
