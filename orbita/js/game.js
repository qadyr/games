// Вся логика игры: генерация мира, движение, столкновения, счёт и отрисовка.

class Game {
  constructor(w, h) {
    this.best = Number(Store.get('orbita-best', 0)) || 0;
    this.resize(w, h);
    this.reset();
  }

  // Размер экрана. Игровое поле не шире 480px, чтобы на компьютере
  // планеты не разлетались слишком далеко друг от друга.
  resize(w, h) {
    this.w = w;
    this.h = h;
    this.worldW = Math.min(w, 480);
    this.ox = (w - this.worldW) / 2; // отступ слева, чтобы поле было по центру
    this.bg = null;                  // фон перерисуем под новый размер

    // Фоновые звёздочки. depth — насколько медленно они едут (параллакс)
    this.dust = [];
    const count = Math.round((w * h) / 4500);
    for (let i = 0; i < count; i++) {
      this.dust.push({
        x: rand(0, w),
        y: rand(0, h),
        size: rand(0.6, 1.8),
        depth: rand(0.05, 0.35),
        tw: rand(0, TAU),
      });
    }
  }

  // Скорость игрока растёт со счётом — так игра постепенно усложняется
  get speed() {
    return Math.min(230 + this.score * 4, 380);
  }

  reset() {
    Planet.nextId = 0;
    this.planets = [];
    this.stars = [];
    this.asteroids = [];
    this.particles = [];
    this.floaters = [];   // всплывающие надписи «+1»
    this.score = 0;
    this.time = 0;
    this.shake = 0;       // сила тряски экрана
    this.over = false;
    this.overTime = 0;
    this.newBest = false;

    const first = new Planet(this.worldW / 2, 0, 24, 82);
    this.planets.push(first);
    this.player = new Player(first);
    this.camY = first.y - this.h * 0.62; // мировая координата верхнего края экрана
    this.generate();
  }

  // Добавляем планеты выше экрана, пока их хватает с запасом
  generate() {
    while (this.planets[this.planets.length - 1].y > this.camY - this.h * 0.6) {
      this.addPlanet();
    }
  }

  addPlanet() {
    const prev = this.planets[this.planets.length - 1];
    const n = Planet.nextId;          // номер новой планеты
    const k = Math.min(n / 40, 1);    // сложность от 0 до 1

    const orbitR = rand(72, 88) - k * 20;   // орбиты становятся меньше
    const r = orbitR * rand(0.24, 0.32);
    const margin = 14;
    const minX = orbitR + margin;
    const maxX = this.worldW - orbitR - margin;
    const x = maxX > minX
      ? clamp(rand(minX, maxX), prev.x - 220, prev.x + 220)
      : this.worldW / 2;

    // Пустое пространство между орбитами. Не меньше 60px,
    // чтобы пояс астероидов не задевал соседнюю орбиту.
    const gap = rand(60, 130) + k * 30;
    const d = prev.orbitR + orbitR + gap;
    const dx = x - prev.x;
    const dy = Math.max(Math.sqrt(Math.max(d * d - dx * dx, 0)), 110);

    const p = new Planet(x, prev.y - dy, r, orbitR);
    this.planets.push(p);

    // Звёзды на орбите
    if (n > 0 && Math.random() < 0.75) {
      const count = 1 + Math.floor(Math.random() * 3);
      const base = rand(0, TAU);
      for (let i = 0; i < count; i++) this.stars.push(new Star(p, base + i * 0.42));
    }

    // Астероиды на внешнем поясе (с 4-й планеты, чем дальше — тем чаще)
    if (n >= 3 && Math.random() < 0.3 + k * 0.55) {
      const ringR = orbitR + 28;
      const v = Math.min(230 + n * 5, 380) * rand(0.35, 0.6);
      const dir = Math.random() < 0.5 ? 1 : -1;
      const a0 = rand(0, TAU);
      const count = n >= 15 && Math.random() < k ? 2 : 1;
      for (let i = 0; i < count; i++) {
        this.asteroids.push(new Asteroid(p, ringR, a0 + i * Math.PI, (dir * v) / ringR));
      }
      p.ringR = ringR;
    }
  }

  // Тап: срываемся с орбиты по касательной
  jump() {
    const pl = this.player;
    if (!pl.planet || this.over) return false;
    // Касательная к окружности в точке angle: (-sin, cos), с учётом направления
    const tx = -Math.sin(pl.angle) * pl.dir;
    const ty = Math.cos(pl.angle) * pl.dir;
    const v = this.speed * 1.35;
    pl.vx = tx * v;
    pl.vy = ty * v;
    pl.lastId = pl.planet.id;
    pl.planet = null;
    pl.flightTime = 0;
    this.burst(pl.x, pl.y, 8, 90, ['#6ef3ff', '#ffffff']);
    Sound.jump();
    return true;
  }

  // Игрок влетел в орбиту планеты p
  capture(p, dx, dy, d) {
    const pl = this.player;
    // Векторное произведение подсказывает, в какую сторону крутиться,
    // чтобы движение продолжилось плавно, без резкого разворота
    const cross = dx * pl.vy - dy * pl.vx;
    pl.dir = cross > 0 ? 1 : -1;
    pl.angle = Math.atan2(dy, dx);
    pl.radius = d;
    pl.planet = p;

    // Перепрыгнул через планету — получи больше очков
    const gained = p.id - pl.lastId;
    this.addScore(gained, pl.x, pl.y - 18, gained > 1 ? `+${gained} long jump!` : '+1', '#6ef3ff');
    p.pulse = 1;
    this.burst(pl.x, pl.y, 14, 140, [`hsl(${p.hue}, 100%, 70%)`, '#ffffff']);
    Sound.capture(this.score);
    buzz(15);
  }

  addScore(n, x, y, text, color) {
    this.score += n;
    this.floaters.push({ x, y, text, color, life: 1 });
  }

  die() {
    if (this.over) return;
    this.over = true;
    this.overTime = 0;
    const pl = this.player;
    pl.planet = null;
    pl.vx = 0;
    pl.vy = 0;
    this.burst(pl.x, pl.y, 50, 260, ['#ff8a8a', '#ffd86b', '#ffffff', '#6ef3ff']);
    this.shake = 16;
    Sound.crash();
    buzz([80, 40, 160]);
    if (this.score > this.best) {
      this.best = this.score;
      this.newBest = true;
      Store.set('orbita-best', this.best);
    }
  }

  // Разлёт частиц во все стороны
  burst(x, y, count, speed, colors) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const s = rand(0.2, 1) * speed;
      const color = colors[Math.floor(Math.random() * colors.length)];
      this.particles.push(new Particle(x, y, Math.cos(a) * s, Math.sin(a) * s, rand(0.4, 0.9), rand(1.5, 3.5), color));
    }
  }

  // dt — сколько секунд прошло с прошлого кадра.
  // playing = false в меню: спутник просто крутится для красоты.
  update(dt, playing) {
    this.time += dt;
    const pl = this.player;

    for (const p of this.planets) p.pulse = Math.max(0, p.pulse - dt * 1.5);
    for (const a of this.asteroids) a.update(dt);
    for (const s of this.stars) s.phase += dt * 3;

    if (!this.over) {
      if (pl.planet) {
        // Крутимся по орбите. Радиус плавно подтягиваем к орбите планеты.
        const p = pl.planet;
        pl.radius = lerp(pl.radius, p.orbitR, Math.min(1, dt * 8));
        pl.angle += pl.dir * (this.speed / p.orbitR) * dt;
        pl.x = p.x + Math.cos(pl.angle) * pl.radius;
        pl.y = p.y + Math.sin(pl.angle) * pl.radius;
      } else {
        // Летим по прямой и ищем орбиту, которая нас поймает
        pl.x += pl.vx * dt;
        pl.y += pl.vy * dt;
        pl.flightTime += dt;
        for (const p of this.planets) {
          if (p.id <= pl.lastId) continue; // ловят только планеты впереди
          const dx = pl.x - p.x;
          const dy = pl.y - p.y;
          const d = Math.hypot(dx, dy);
          if (d <= p.orbitR) {
            this.capture(p, dx, dy, d);
            break;
          }
        }
        // Улетел за экран или слишком долго в пустоте — проиграл
        if (!pl.planet) {
          const sx = pl.x + this.ox;
          const sy = pl.y - this.camY;
          if (sx < -30 || sx > this.w + 30 || sy > this.h + 30 || pl.flightTime > 3) this.die();
        }
      }

      if (playing && !this.over) this.checkCollisions();

      pl.trail.push({ x: pl.x, y: pl.y });
      if (pl.trail.length > 16) pl.trail.shift();
    } else {
      this.overTime += dt;
      if (pl.trail.length) pl.trail.shift();
    }

    // Частицы и всплывающие надписи
    for (const q of this.particles) q.update(dt);
    this.particles = this.particles.filter((q) => q.life > 0);
    for (const f of this.floaters) {
      f.y -= 40 * dt;
      f.life -= dt;
    }
    this.floaters = this.floaters.filter((f) => f.life > 0);
    this.shake = Math.max(0, this.shake - dt * 40);

    // Камера едет за игроком. В полёте — только вверх,
    // так что если улететь вниз, игрок пропадёт с экрана.
    const focusY = pl.planet ? pl.planet.y : pl.y;
    const target = focusY - this.h * 0.62;
    if (pl.planet || target < this.camY) {
      this.camY = lerp(this.camY, target, Math.min(1, dt * 3));
    }

    this.generate();

    // Удаляем то, что давно осталось внизу
    const cut = this.camY + this.h + 250;
    this.planets = this.planets.filter((p) => p.y < cut || p === pl.planet);
    this.stars = this.stars.filter((s) => !s.taken && s.planet.y < cut);
    this.asteroids = this.asteroids.filter((a) => a.planet.y < cut);
  }

  // Простая проверка «круг с кругом»: столкнулись, если расстояние
  // между центрами меньше суммы радиусов
  checkCollisions() {
    const pl = this.player;
    for (const s of this.stars) {
      if (!s.taken && dist2(pl.x, pl.y, s.x, s.y) < (pl.r + 11) ** 2) {
        s.taken = true;
        this.addScore(1, s.x, s.y - 14, '+1 ★', '#ffd86b');
        this.burst(s.x, s.y, 10, 120, ['#ffd86b', '#fff3c4']);
        Sound.star();
      }
    }
    for (const a of this.asteroids) {
      if (dist2(pl.x, pl.y, a.x, a.y) < (pl.r + a.r * 0.85) ** 2) {
        this.die();
        return;
      }
    }
  }

  // ---------- Отрисовка ----------

  draw(ctx) {
    const { w, h } = this;
    const pl = this.player;

    // Фон: тёмно-синий космос с лёгкой туманностью
    if (!this.bg) {
      this.bg = ctx.createRadialGradient(w * 0.5, h * 0.3, 0, w * 0.5, h * 0.3, Math.max(w, h) * 0.9);
      this.bg.addColorStop(0, '#1b1546');
      this.bg.addColorStop(1, '#070b1a');
    }
    ctx.fillStyle = this.bg;
    ctx.fillRect(0, 0, w, h);

    // Мерцающие звёздочки с параллаксом
    ctx.fillStyle = '#cfe3ff';
    for (const d of this.dust) {
      const y = (((d.y - this.camY * d.depth) % h) + h) % h;
      ctx.globalAlpha = 0.35 + 0.35 * Math.sin(this.time * 2 + d.tw);
      ctx.fillRect(d.x, y, d.size, d.size);
    }
    ctx.globalAlpha = 1;

    ctx.save();
    if (this.shake > 0) ctx.translate(rand(-1, 1) * this.shake, rand(-1, 1) * this.shake);
    ctx.translate(this.ox, -this.camY); // дальше рисуем в мировых координатах

    // Орбиты (пунктир) и пояса астероидов
    ctx.lineWidth = 1.5;
    for (const p of this.planets) {
      const current = p === pl.planet;
      ctx.setLineDash([5, 9]);
      ctx.lineDashOffset = -this.time * 15;
      ctx.strokeStyle = `hsla(${p.hue}, 90%, 70%, ${current ? 0.75 : 0.3})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.orbitR, 0, TAU);
      ctx.stroke();

      if (p.ringR) {
        ctx.setLineDash([2, 7]);
        ctx.strokeStyle = 'rgba(255, 110, 110, 0.2)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.ringR, 0, TAU);
        ctx.stroke();
      }

      if (p.pulse > 0) {
        ctx.setLineDash([]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = `hsla(${p.hue}, 100%, 75%, ${p.pulse})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.orbitR + (1 - p.pulse) * 40, 0, TAU);
        ctx.stroke();
        ctx.lineWidth = 1.5;
      }
    }
    ctx.setLineDash([]);

    // Планеты: свечение + шар с объёмом (радиальный градиент)
    for (const p of this.planets) {
      const halo = ctx.createRadialGradient(p.x, p.y, p.r * 0.8, p.x, p.y, p.r * 2.6);
      halo.addColorStop(0, `hsla(${p.hue}, 90%, 60%, 0.35)`);
      halo.addColorStop(1, `hsla(${p.hue}, 90%, 60%, 0)`);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 2.6, 0, TAU);
      ctx.fill();

      const body = ctx.createRadialGradient(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.1, p.x, p.y, p.r);
      body.addColorStop(0, `hsl(${p.hue}, 90%, 78%)`);
      body.addColorStop(1, `hsl(${p.hue}, 70%, 30%)`);
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.fill();

      if (p.hasRing) {
        ctx.strokeStyle = `hsla(${(p.hue + 40) % 360}, 90%, 75%, 0.7)`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.r * 1.7, p.r * 0.45, -0.4, 0, TAU);
        ctx.stroke();
        ctx.lineWidth = 1.5;
      }
    }

    // Звёзды-бонусы
    for (const s of this.stars) {
      const sc = 1 + Math.sin(s.phase) * 0.15;
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#ffd86b';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 15 * sc, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      starPath(ctx, s.x, s.y, 9 * sc, 4 * sc, s.phase * 0.3);
      ctx.fill();
    }

    // Астероиды: неровный многоугольник
    for (const a of this.asteroids) {
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.rot);
      ctx.beginPath();
      a.shape.forEach((m, i) => {
        const ang = (i / a.shape.length) * TAU;
        ctx.lineTo(Math.cos(ang) * a.r * m, Math.sin(ang) * a.r * m);
      });
      ctx.closePath();
      ctx.fillStyle = '#4d5170';
      ctx.fill();
      ctx.strokeStyle = '#ff8a8a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    // Подсказка-прицел для новичков: куда полетишь, если тапнуть сейчас
    if (pl.planet && !this.over && this.score < 5) {
      const tx = -Math.sin(pl.angle) * pl.dir;
      const ty = Math.cos(pl.angle) * pl.dir;
      ctx.setLineDash([3, 6]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.beginPath();
      ctx.moveTo(pl.x, pl.y);
      ctx.lineTo(pl.x + tx * 70, pl.y + ty * 70);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Светящийся хвост
    ctx.lineCap = 'round';
    const t = pl.trail;
    for (let i = 1; i < t.length; i++) {
      const k = i / t.length;
      ctx.strokeStyle = `rgba(110, 243, 255, ${k * 0.6})`;
      ctx.lineWidth = k * pl.r * 1.4;
      ctx.beginPath();
      ctx.moveTo(t[i - 1].x, t[i - 1].y);
      ctx.lineTo(t[i].x, t[i].y);
      ctx.stroke();
    }

    // Сам игрок
    if (!this.over) {
      ctx.shadowColor = '#6ef3ff';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(pl.x, pl.y, pl.r, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Частицы. Режим 'lighter' складывает цвета — получается неон.
    ctx.globalCompositeOperation = 'lighter';
    for (const q of this.particles) {
      const k = q.life / q.max;
      ctx.globalAlpha = k;
      ctx.fillStyle = q.color;
      ctx.beginPath();
      ctx.arc(q.x, q.y, q.size * k + 0.5, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // Всплывающие «+1»
    ctx.font = "700 17px Nunito, system-ui, -apple-system, sans-serif";
    ctx.textAlign = 'center';
    for (const f of this.floaters) {
      ctx.globalAlpha = Math.min(1, f.life * 1.5);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }
}

// Контур пятиконечной звезды: чередуем дальние и ближние вершины
function starPath(ctx, x, y, outer, inner, rot) {
  ctx.fillStyle = '#ffd86b';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + (i * Math.PI) / 5 - Math.PI / 2;
    const r = i % 2 ? inner : outer;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
}
