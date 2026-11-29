// Рисование: фон, трасса, флаги, мотоцикл с гонщиком.
// Мир рисуем в метрах: перед рисованием сдвигаем и масштабируем холст.

const COLORS = {
  sky: '#fbf3e6',
  far: '#f2e4cc',
  ground: '#e6d3b1',
  groundDark: '#d9c39c',
  grass: '#6fa253',
  ink: '#2a2118',
  bike: '#e5484d',
  bikeDark: '#b8343a',
  jacket: '#3b6fe0',
  pants: '#2b3a55',
  helmet: '#f5b942',
  marker: '#b9a383',
};

const Camera = {
  x: 0,
  y: 0,
  scale: 40, // пикселей на метр

  // Размер мира на экране: на телефоне ~10 м в ширину, на компьютере ~22 м
  fit(w, h) {
    this.scale = clamp(Math.min(w / 10, h / 7.5), 26, 70);
    if (w > h) this.scale = clamp(Math.min(w / 22, h / 9), 26, 70);
  },

  // Плавно следовать за мотоциклом, чуть заглядывая вперёд
  follow(bike, w, h, dt, snap) {
    const c = bike.center();
    const tx = c.x + clamp(bike.seat.vx * 0.25, -2, 4) + (w / this.scale) * 0.12;
    const ty = c.y - 0.6;
    const k = snap ? 1 : 1 - Math.exp(-dt * 5);
    this.x += (tx - this.x) * k;
    this.y += (ty - this.y) * k;
  },
};

function drawWorld(ctx, w, h, track, bike, checks = [], reached = 0) {
  const s = Camera.scale;
  ctx.fillStyle = COLORS.sky;
  ctx.fillRect(0, 0, w, h);

  // Дальние холмы: медленный сдвиг создаёт глубину
  ctx.fillStyle = COLORS.far;
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let px = 0; px <= w + 8; px += 8) {
    const wx = (px - w / 2) / s + Camera.x * 0.3;
    const y = Math.sin(wx * 0.21) * 1.3 + Math.sin(wx * 0.07 + 1.7) * 2.2;
    ctx.lineTo(px, h * 0.52 + y * s * 0.5 - Camera.y * s * 0.05);
  }
  ctx.lineTo(w, h);
  ctx.fill();

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(s, s);
  ctx.translate(-Camera.x, -Camera.y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const left = Camera.x - w / 2 / s - 1;
  const right = Camera.x + w / 2 / s + 1;
  const bottom = Camera.y + h / 2 / s + 1;
  const i0 = Math.floor(left / STEP);
  const i1 = Math.ceil(right / STEP);

  // Отметки расстояния каждые 50 м
  ctx.fillStyle = COLORS.marker;
  ctx.font = '700 0.42px Nunito, sans-serif';
  ctx.textAlign = 'center';
  for (let m = Math.ceil(left / 50) * 50; m < right; m += 50) {
    if (m <= 0 || m >= track.finishX - 10 || checks.includes(m)) continue;
    const gy = track.groundY(m);
    ctx.fillRect(m - 0.04, gy - 1.1, 0.08, 1.1);
    ctx.fillText(`${m} m`, m, gy - 1.25);
  }

  // Земля
  ctx.beginPath();
  ctx.moveTo(i0 * STEP, track.yAt(i0));
  for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(i * STEP, track.yAt(i));
  ctx.lineTo(i1 * STEP, bottom + 50);
  ctx.lineTo(i0 * STEP, bottom + 50);
  ctx.closePath();
  ctx.fillStyle = COLORS.ground;
  ctx.fill();

  // Тёмная полоса под травой
  ctx.strokeStyle = COLORS.groundDark;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(i0 * STEP, track.yAt(i0) + 0.3);
  for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(i * STEP, track.yAt(i) + 0.3);
  ctx.stroke();

  // Трава — сама линия трассы
  ctx.strokeStyle = COLORS.grass;
  ctx.lineWidth = 0.16;
  ctx.beginPath();
  ctx.moveTo(i0 * STEP, track.yAt(i0));
  for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(i * STEP, track.yAt(i));
  ctx.stroke();

  drawFlag(ctx, 3, track.groundY(3), false);
  for (const x of checks) {
    if (x > left - 2 && x < right + 2) drawCheck(ctx, x, track.groundY(x), x <= reached);
  }
  drawFlag(ctx, track.finishX, track.groundY(track.finishX), true);

  drawBike(ctx, bike);
  ctx.restore();
}

function drawFlag(ctx, x, gy, finish) {
  ctx.strokeStyle = COLORS.ink;
  ctx.lineWidth = 0.07;
  ctx.beginPath();
  ctx.moveTo(x, gy);
  ctx.lineTo(x, gy - 2.4);
  ctx.stroke();
  const fx = x + 0.04, fy = gy - 2.35, fw = 1.1, fh = 0.7;
  if (finish) {
    // Клетчатый финишный флаг
    const n = 4, m = 3;
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < m; b++) {
        ctx.fillStyle = (a + b) % 2 ? COLORS.ink : '#ffffff';
        ctx.fillRect(fx + (a * fw) / n, fy + (b * fh) / m, fw / n + 0.01, fh / m + 0.01);
      }
    }
  } else {
    ctx.fillStyle = COLORS.grass;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + fw * 0.9, fy + fh / 2);
    ctx.lineTo(fx, fy + fh);
    ctx.fill();
  }
}

// Чекпоинт: столбик с флажком и цифрой; пройденный — зелёный
function drawCheck(ctx, x, gy, done) {
  ctx.strokeStyle = COLORS.ink;
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  ctx.moveTo(x, gy);
  ctx.lineTo(x, gy - 1.9);
  ctx.stroke();
  ctx.fillStyle = done ? COLORS.grass : COLORS.helmet;
  ctx.beginPath();
  ctx.moveTo(x + 0.03, gy - 1.9);
  ctx.lineTo(x + 0.8, gy - 1.65);
  ctx.lineTo(x + 0.03, gy - 1.4);
  ctx.fill();
  ctx.fillStyle = COLORS.marker;
  ctx.fillText(`${x} m`, x, gy - 2.05);
}

function line(ctx, a, b, width, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

function drawWheel(ctx, p, angle) {
  ctx.strokeStyle = COLORS.ink;
  ctx.lineWidth = 0.09;
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r - 0.045, 0, TAU);
  ctx.stroke();
  ctx.lineWidth = 0.025;
  for (let k = 0; k < 3; k++) {
    const a = angle + (k * TAU) / 3;
    const c = Math.cos(a) * (p.r - 0.08), s = Math.sin(a) * (p.r - 0.08);
    ctx.beginPath();
    ctx.moveTo(p.x - c, p.y - s);
    ctx.lineTo(p.x + c, p.y + s);
    ctx.stroke();
  }
  ctx.fillStyle = COLORS.ink;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 0.06, 0, TAU);
  ctx.fill();
}

function drawBike(ctx, bike) {
  const rw = bike.rear, fw = bike.front, s = bike.seat, hd = bike.head;
  // Оси мотоцикла: u — вперёд вдоль базы, n — «вверх» от рамы
  let ux = fw.x - rw.x, uy = fw.y - rw.y;
  const ul = Math.hypot(ux, uy) || 1;
  ux /= ul;
  uy /= ul;
  const nx = uy, ny = -ux;
  const at = (o, f, up) => ({ x: o.x + ux * f + nx * up, y: o.y + uy * f + ny * up });

  const pivot = at(s, -0.02, -0.3);
  const steer = at(s, 0.55, 0.12);
  const tail = at(s, -0.42, 0.05);
  const hip = at(s, -0.05, 0.12);
  const peg = at(pivot, 0.12, -0.04);

  drawWheel(ctx, rw, bike.angle[0]);
  drawWheel(ctx, fw, bike.angle[1]);

  // Маятник и вилка (их длина меняется — так видно подвеску)
  line(ctx, rw, pivot, 0.1, COLORS.ink);
  line(ctx, fw, steer, 0.08, COLORS.ink);

  // Рама и бак
  ctx.fillStyle = COLORS.bike;
  ctx.beginPath();
  ctx.moveTo(tail.x, tail.y);
  const tankTop = at(s, 0.3, 0.12);
  ctx.lineTo(tankTop.x, tankTop.y);
  ctx.lineTo(steer.x, steer.y);
  ctx.lineTo(pivot.x + ux * 0.35, pivot.y + uy * 0.35);
  ctx.lineTo(pivot.x, pivot.y);
  ctx.closePath();
  ctx.fill();
  const eng = at(pivot, 0.2, 0.06);
  ctx.fillStyle = COLORS.ink;
  ctx.beginPath();
  ctx.arc(eng.x, eng.y, 0.13, 0, TAU);
  ctx.fill();

  // Гонщик
  const sh = { x: hip.x + (hd.x - hip.x) * 0.72, y: hip.y + (hd.y - hip.y) * 0.72 };
  const knee = at(hip, 0.38, 0.02);
  const hand = at(steer, -0.03, 0.06);
  const mid = { x: (sh.x + hand.x) / 2 + nx * 0.06, y: (sh.y + hand.y) / 2 + ny * 0.06 };
  line(ctx, hip, knee, 0.15, COLORS.pants);
  line(ctx, knee, peg, 0.13, COLORS.pants);
  line(ctx, hip, sh, 0.24, COLORS.jacket);
  line(ctx, sh, mid, 0.1, COLORS.jacket);
  line(ctx, mid, hand, 0.1, COLORS.jacket);

  // Шлем с визором
  ctx.fillStyle = COLORS.helmet;
  ctx.beginPath();
  ctx.arc(hd.x, hd.y, 0.19, 0, TAU);
  ctx.fill();
  const v = at(hd, 0.09, -0.01);
  ctx.fillStyle = COLORS.ink;
  ctx.beginPath();
  ctx.arc(v.x, v.y, 0.085, 0, TAU);
  ctx.fill();
}
