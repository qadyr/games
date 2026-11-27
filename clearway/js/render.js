// Отрисовка: белый фон, тонкие чёрные змейки-стрелки.

const INK = '#141414';     // обычная стрелка
const RED = '#e85d6a';     // ошибка
const BLUE = '#3b82f6';    // подсказка
const CONFETTI = ['#e85d6a', '#3b82f6', '#f5b942', '#34c37a', '#9b6bff'];

// ---------- Конфетти на победу ----------
const FX = {
  list: [],
  burst(x, y, count, speed, colors) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const s = rand(0.3, 1) * speed;
      this.list.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 120,
        life: rand(0.8, 1.4),
        max: 1.4,
        w: rand(4, 8),
        h: rand(2, 4),
        rot: rand(0, TAU),
        vr: rand(-8, 8),
        color: colors[Math.floor(Math.random() * colors.length)],
      });
    }
  },
  update(dt) {
    for (const p of this.list) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 500 * dt;
      p.vx *= 1 - Math.min(1, dt * 1.5);
      p.rot += p.vr * dt;
      p.life -= dt;
    }
    this.list = this.list.filter((p) => p.life > 0);
  },
  draw(ctx) {
    for (const p of this.list) {
      ctx.globalAlpha = Math.min(1, p.life / 0.4);
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  },
};

function drawBackground(ctx, w, h) {
  ctx.fillStyle = '#fbf3e6'; // тот же кремовый фон, что у Ringout
  ctx.fillRect(0, 0, w, h);
}

// Точка на маршруте при дробном параметре t (в клетках).
// t < 0 — продолжаем линию за хвост, чтобы у змейки был хвостик.
function pointAt(route, t) {
  if (t <= 0) {
    const a = route[0];
    const b = route[1];
    return { x: a.x + (a.x - b.x) * -t, y: a.y + (a.y - b.y) * -t };
  }
  const i = Math.min(Math.floor(t), route.length - 2);
  const f = t - i;
  const a = route[i];
  const b = route[i + 1];
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

function drawSnake(ctx, board, a, L, time) {
  const cs = L.cs;
  const route = a.route;
  const s = a.anim ? a.anim.s : 0;
  const len = a.cells.length;
  const tail = s - 0.3;          // хвост чуть торчит из своей клетки
  const head = s + len - 1;

  // Точки ломаной: хвост, все углы между ними, голова
  const pts = [pointAt(route, tail)];
  for (let i = Math.floor(tail) + 1; i < head; i++) if (i >= 0) pts.push(route[i]);
  const hp = pointAt(route, head);
  pts.push(hp);

  // Направление головы — по отрезку маршрута, на котором она сейчас
  const hi = Math.min(Math.floor(head), route.length - 2);
  const dx = route[hi + 1].x - route[hi].x;
  const dy = route[hi + 1].y - route[hi].y;

  const shake = a.shake > 0 ? Math.sin(time * 80) * a.shake * cs * 0.06 : 0;
  const X = (p) => L.ox + (p.x + 0.5) * cs + shake;
  const Y = (p) => L.oy + (p.y + 0.5) * cs;

  const isHint = board.hintId === a.id;
  let color = INK;
  if (a.flash > 0) color = RED;
  else if (isHint) color = BLUE;
  const lw = Math.max(1.5, cs * 0.15);

  // Точки на экране: хвост, повороты, голова и чуть дальше — под наконечник.
  // Лишние точки на прямых участках убираем, остаются только повороты.
  const raw = pts.map((p) => ({ x: X(p), y: Y(p) }));
  raw.push({ x: X(hp) + dx * cs * 0.1, y: Y(hp) + dy * cs * 0.1 });
  const sp = [raw[0]];
  for (let i = 1; i < raw.length; i++) {
    const p = raw[i];
    const last = sp[sp.length - 1];
    if (Math.abs(p.x - last.x) < 0.01 && Math.abs(p.y - last.y) < 0.01) continue;
    if (sp.length >= 2) {
      const prev = sp[sp.length - 2];
      const cross = (last.x - prev.x) * (p.y - last.y) - (last.y - prev.y) * (p.x - last.x);
      if (Math.abs(cross) < 0.01) sp[sp.length - 1] = p; // та же прямая — сдвигаем конец
      else sp.push(p);
    } else sp.push(p);
  }

  // Скруглённые повороты: на каждом углу дуга радиусом до 0.45 клетки,
  // но не больше половины соседних отрезков, чтобы дуги не наезжали друг на друга
  const R = cs * 0.45;
  const pathLine = () => {
    ctx.beginPath();
    ctx.moveTo(sp[0].x, sp[0].y);
    for (let i = 1; i < sp.length - 1; i++) {
      const a = sp[i - 1];
      const b = sp[i];
      const c = sp[i + 1];
      const la = Math.hypot(b.x - a.x, b.y - a.y) * (i === 1 ? 1 : 0.5);
      const lc = Math.hypot(c.x - b.x, c.y - b.y) * (i === sp.length - 2 ? 1 : 0.5);
      ctx.arcTo(b.x, b.y, c.x, c.y, Math.min(R, la, lc));
    }
    const end = sp[sp.length - 1];
    ctx.lineTo(end.x, end.y);
  };

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Подсказка: мягкий пульсирующий ореол
  if (isHint) {
    const k = 0.5 + 0.5 * Math.sin(time * 7);
    ctx.strokeStyle = `rgba(59, 130, 246, ${0.15 + 0.2 * k})`;
    ctx.lineWidth = lw * 3.2;
    pathLine();
    ctx.stroke();
  }

  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  pathLine();
  ctx.stroke();

  // Наконечник-треугольник
  const px = -dy;
  const py = dx;
  const bx = X(hp) + dx * cs * 0.04;
  const by = Y(hp) + dy * cs * 0.04;
  const half = Math.max(3, cs * 0.21);
  const tip = Math.max(5, cs * 0.38);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(bx + dx * tip, by + dy * tip);
  ctx.lineTo(bx + px * half, by + py * half);
  ctx.lineTo(bx - px * half, by - py * half);
  ctx.closePath();
  ctx.fill();
}

function drawBoard(ctx, board, L, time) {
  // Сначала стоящие, потом уползающие — они поверх
  for (const a of board.arrows) if (a.alive) drawSnake(ctx, board, a, L, time);
  for (const a of board.arrows) if (!a.alive && a.anim) drawSnake(ctx, board, a, L, time);
}
