// Рисование колец. Все размеры — в долях клетки (cs).
// Кольцо рисуем в своей системе координат: прорезь смотрит вверх,
// а затем поворачиваем всё кольцо на нужный угол.

const RING_R = 0.32;   // радиус кольца
const TUBE_W = 0.095;  // толщина трубки
const GAP_HALF = 0.78; // половина прорези, радианы (~45°)
const STEM_END = 1 - RING_R; // ножка заканчивается на дуге соседа
const PEG_LEN = 0.16;   // насколько крючок выходит за край клетки

// Затемнить/осветлить цвет: amt от -1 (чёрный) до 1 (белый)
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c) => Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt);
  const r = mix(n >> 16);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `rgb(${r},${g},${b})`;
}

const Render = {
  // Нарисовать одно кольцо. part: 'shadow' | 'arc' | 'stem'
  ring(ctx, r, cx, cy, cs, ang, part, alpha = 1, scale = 1) {
    const tw = TUBE_W * cs;
    const rad = RING_R * cs;
    const a0 = -Math.PI / 2 + GAP_HALF;
    const a1 = -Math.PI / 2 + TAU - GAP_HALF;
    const phi = -Math.PI / 2 + (r.k * Math.PI) / 2;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';

    // Сдвиг для тени и блика задаём ДО поворота — чтобы свет всегда падал сверху-слева
    const pass = (dx, dy, fn) => {
      ctx.save();
      ctx.translate(cx + dx, cy + dy);
      ctx.rotate(ang);
      ctx.scale(scale, scale);
      fn();
      ctx.restore();
    };
    const arcPath = () => {
      ctx.beginPath();
      ctx.arc(0, 0, rad, a0, a1);
      ctx.stroke();
    };
    const stemPath = () => {
      ctx.beginPath();
      ctx.moveTo(Math.cos(phi) * rad, Math.sin(phi) * rad);
      ctx.lineTo(Math.cos(phi) * STEM_END * cs, Math.sin(phi) * STEM_END * cs);
      ctx.stroke();
    };
    const clamp = (color) => {
      ctx.rotate(phi);
      ctx.fillStyle = color;
      const w = tw * 1.45;
      const h = tw * 2.0;
      ctx.beginPath();
      // roundRect есть не во всех старых браузерах — тогда обычный прямоугольник
      if (ctx.roundRect) ctx.roundRect(STEM_END * cs - w / 2, -h / 2, w, h, tw * 0.3);
      else ctx.rect(STEM_END * cs - w / 2, -h / 2, w, h);
      ctx.fill();
    };

    if (part === 'shadow') {
      ctx.strokeStyle = 'rgba(90, 55, 15, 0.16)';
      ctx.lineWidth = tw;
      pass(0, tw * 0.35, () => {
        arcPath();
        stemPath();
        clamp('rgba(90, 55, 15, 0.16)');
      });
    } else if (part === 'arc') {
      ctx.strokeStyle = r.color;
      ctx.lineWidth = tw;
      pass(0, 0, arcPath);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.lineWidth = tw * 0.3;
      pass(-tw * 0.14, -tw * 0.16, arcPath);
    } else {
      ctx.strokeStyle = r.color;
      ctx.lineWidth = tw * 0.85;
      pass(0, 0, stemPath);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = tw * 0.25;
      pass(-tw * 0.12, -tw * 0.14, stemPath);
      pass(0, 0, () => clamp(shade(r.color, -0.22)));
      pass(-tw * 0.1, -tw * 0.12, () => {
        ctx.globalAlpha = alpha * 0.35;
        ctx.rotate(phi);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(STEM_END * cs - tw * 0.45, -tw * 0.75, tw * 0.25, tw * 1.5);
      });
    }
    ctx.restore();
  },

  // Серебряный крючок на краю поля. part: 'post' (стойка) | 'clamp' (хомут на дуге).
  // Когда кольцо улетело, крючок остаётся, но бледнее.
  peg(ctx, p, [cx, cy], cs, part, ring) {
    const tw = TUBE_W * cs;
    const ang = -Math.PI / 2 + (p.d * Math.PI) / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.globalAlpha = ring ? 1 : 0.35;
    const metal = ctx.createLinearGradient(0, -tw, 0, tw);
    metal.addColorStop(0, '#f4f4f6');
    metal.addColorStop(0.5, '#b9bcc4');
    metal.addColorStop(1, '#8d9099');
    const outer = (0.5 + PEG_LEN) * cs;
    const rad = RING_R * cs;
    if (part === 'post') {
      // Тень, стойка от края к дуге и «шляпка» на краю
      ctx.fillStyle = 'rgba(90, 55, 15, 0.16)';
      ctx.fillRect(rad, -tw * 0.35 + tw * 0.3, outer - rad, tw * 0.7);
      ctx.fillStyle = metal;
      ctx.fillRect(rad, -tw * 0.35, outer - rad, tw * 0.7);
      ctx.beginPath();
      ctx.arc(outer, 0, tw * 0.75, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      const w = tw * 1.5;
      const h = tw * 2.1;
      ctx.fillStyle = metal;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(rad - w / 2, -h / 2, w, h, tw * 0.3);
      else ctx.rect(rad - w / 2, -h / 2, w, h);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  },

  // Весь кадр
  frame(ctx, g, now) {
    const { cs, ox, oy, board } = g;
    const center = (x, y) => [ox + (x + 0.5) * cs, oy + (y + 0.5) * cs];

    // Собираем, что рисовать: живые кольца + улетающие
    const items = [];
    for (let y = 0; y < board.h; y++) {
      for (let x = 0; x < board.w; x++) {
        const r = board.at(x, y);
        if (!r) continue;
        // Плавный поворот к целевому углу
        r.va += (r.vt - r.va) * Math.min(1, g.dt * 18);
        if (Math.abs(r.vt - r.va) < 0.002) r.va = r.vt;
        let ang = (r.va * Math.PI) / 2;
        if (r.shake) {
          const t = (now - r.shake) / 320;
          if (t >= 1) r.shake = 0;
          else ang += Math.sin(t * Math.PI * 5) * 0.12 * (1 - t);
        }
        const [cx, cy] = center(x, y);
        items.push({ r, cx, cy, ang, alpha: 1, scale: 1 });
      }
    }
    g.flying = g.flying.filter((f) => now - f.t0 < 420);
    for (const f of g.flying) {
      // Пока не пришла очередь его волны — кольцо стоит на месте (и докручивается)
      f.r.va += (f.r.vt - f.r.va) * Math.min(1, g.dt * 18);
      const t = Math.max(0, (now - f.t0) / 420);
      const e = t * t;
      items.push({
        r: f.r,
        cx: f.cx + f.dx * e * cs * 2.2,
        cy: f.cy + f.dy * e * cs * 2.2 - Math.sin(t * Math.PI) * cs * 0.25,
        ang: (f.r.va * Math.PI) / 2 + t * 1.2,
        alpha: 1 - t,
        scale: 1 + t * 0.25,
      });
    }

    // Крючки: стойка под кольцами, хомут — поверх дуги
    const pegs = board.pegList();
    for (const p of pegs) this.peg(ctx, p, center(p.x, p.y), cs, 'post', board.at(p.x, p.y));
    for (const part of ['shadow', 'arc', 'stem']) {
      for (const it of items) this.ring(ctx, it.r, it.cx, it.cy, cs, it.ang, part, it.alpha, it.scale);
    }
    for (const p of pegs) this.peg(ctx, p, center(p.x, p.y), cs, 'clamp', board.at(p.x, p.y));

    // Красная вспышка: кто мешает повернуть
    g.flashes = g.flashes.filter((f) => now - f.t0 < 600);
    for (const f of g.flashes) {
      const t = (now - f.t0) / 600;
      const [cx, cy] = center(f.x, f.y);
      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.9;
      ctx.strokeStyle = '#e5484d';
      ctx.lineWidth = TUBE_W * cs * 0.45;
      ctx.beginPath();
      ctx.arc(cx, cy, (RING_R + TUBE_W) * cs * (1 + t * 0.15), 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  },
};
