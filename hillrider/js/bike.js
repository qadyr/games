// Физика мотоцикла.
//
// Мотоцикл — четыре точки с массой:
//   заднее колесо, переднее колесо, седло (рама + тело гонщика), голова.
// Колёса соединены жёсткой связью (база не меняется).
// Седло держится на колёсах мягкими пружинами — это подвеска.
// Голова жёстко стоит над седлом и пружинами тянется к колёсам.
//
// Управление — две кнопки, как в Hill Climb Racing:
//   газ — разгон; если хоть одно колесо в воздухе, ещё и задирает нос;
//   тормоз — торможение; если хоть одно колесо в воздухе, опускает нос.
//   Стоя на месте, тормоз даёт задний ход.
//
// Колёса — круги, которые катятся по трассе: у них есть скорость вращения,
// а трение с землёй превращает вращение в движение (и наоборот).
// Голова коснулась земли — падение.
//
// Единицы: метры и секунды. Ось y смотрит вниз, как на экране.

const BIKE = {
  gravity: 13,
  wheelR: 0.34,
  wheelbase: 1.4,
  motor: 18, // крутящий момент заднего колеса
  maxSpin: 60, // предельная скорость вращения колеса (≈ 20 м/с)
  brake: 140, // насколько быстро тормоз гасит вращение колёс
  reverse: 14, // предел заднего хода (обороты колеса)
  grip: 1.3, // сцепление шин с землёй
  suspK: 380, // жёсткость подвески
  suspC: 16, // гашение подвески
  riderK: 520, // как крепко гонщик держит позу
  riderC: 14,
  lean: 14, // насколько быстро срабатывает поворот после нажатия
  leanTwist: 14, // как резко газ крутит мотоцикл в воздухе (нос вверх)
  brakeTwist: 30, // как резко тормоз крутит в воздухе (нос вниз) — сильнее и сразу
  oneWheel: 0.32, // на одном колесе — эта доля (держать «свечку»)
  oneWheelMax: 2.2, // и вращение на одном колесе медленнее (рад/с)
  maxTwist: 6, // предел скорости вращения от газа/тормоза (рад/с)
  airRamp: 0.45, // за столько секунд полёта вращение от газа набирает полную силу
  airDamp: 7, // в воздухе без кнопок вращение затухает — легче поймать угол
  wheelie: 0.3, // насколько газ поднимает переднее колесо
};

const RW = 0;
const FW = 1;
const SEAT = 2;
const HEAD = 3;

class Bike {
  // x — где поставить заднее колесо, track — чтобы поставить на землю
  constructor(x, track) {
    const r = BIKE.wheelR;
    // Встать по наклону земли под колёсами (важно для чекпоинтов на склонах)
    const wb = BIKE.wheelbase;
    const ang = Math.atan2(track.groundY(x + wb) - track.groundY(x), wb);
    const cos = Math.cos(ang), sin = Math.sin(ang);
    const nx = sin, ny = -cos; // «вверх» от склона
    const y = track.groundY(x);
    const pt = (dx, dy, m, rad) => {
      const up = -dy + r + 0.03; // высота над землёй
      return {
        x: x + dx * cos + nx * up, y: y + dx * sin + ny * up,
        vx: 0, vy: 0, px: 0, py: 0, m, r: rad,
      };
    };
    this.p = [
      pt(0, 0, 1, r),
      pt(BIKE.wheelbase, 0, 1, r),
      pt(0.65, -0.56, 2.4, 0.22),
      pt(0.78, -1.28, 1.1, 0.17),
    ];
    const [rw, fw, s, hd] = this.p;
    const len = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    // Жёсткие связи: [a, b, длина]
    this.rods = [
      [RW, FW, len(rw, fw)],
      [SEAT, HEAD, len(s, hd)],
    ];
    // Пружины: [a, b, длина, жёсткость, гашение]
    this.springs = [
      [SEAT, RW, len(s, rw), BIKE.suspK, BIKE.suspC],
      [SEAT, FW, len(s, fw), BIKE.suspK, BIKE.suspC],
      [HEAD, RW, len(hd, rw), BIKE.riderK, BIKE.riderC],
      [HEAD, FW, len(hd, fw), BIKE.riderK, BIKE.riderC],
    ];
    this.baseHR = len(hd, rw);
    this.baseHF = len(hd, fw);

    this.spin = [0, 0]; // скорость вращения колёс (рад/с), + значит катится вперёд
    this.angle = [0, 0]; // угол колёс — только для рисования спиц
    this.lean = 0; // -1 назад … +1 вперёд
    this.crashed = false;
    this.contact = [null, null]; // касание колёс с землёй на последнем шаге
    this.onGround = false;
    this.airTime = 0; // сколько секунд оба колеса в воздухе
    this.throttle = 0; // для звука мотора
  }

  get rear() { return this.p[RW]; }
  get front() { return this.p[FW]; }
  get seat() { return this.p[SEAT]; }
  get head() { return this.p[HEAD]; }

  // Центр масс
  center() {
    let m = 0, x = 0, y = 0;
    for (const p of this.p) {
      m += p.m;
      x += p.x * p.m;
      y += p.y * p.m;
    }
    return { x: x / m, y: y / m, m };
  }

  speed() {
    const s = this.seat;
    return Math.hypot(s.vx, s.vy);
  }

  // Скорость вращения всей конструкции (+ значит нос вниз)
  angVel() {
    const c = this.center();
    let L = 0, I = 0;
    for (const p of this.p) {
      const rx = p.x - c.x, ry = p.y - c.y;
      L += p.m * (rx * p.vy - ry * p.vx);
      I += p.m * (rx * rx + ry * ry);
    }
    return L / I;
  }

  // Повернуть всю конструкцию: alpha — угловое ускорение (+ значит нос вниз).
  // Скорость вращения от этого не растёт выше limit.
  twist(alpha, dt, limit) {
    const c = this.center();
    const w = this.angVel();
    let dw = alpha * dt;
    if (limit) {
      if (dw > 0) dw = Math.max(0, Math.min(dw, limit - w));
      else dw = Math.min(0, Math.max(dw, -limit - w));
    }
    for (const p of this.p) {
      p.vx -= dw * (p.y - c.y);
      p.vy += dw * (p.x - c.x);
    }
  }

  // Один шаг физики. input: { gas, brake }
  step(dt, input, track) {
    const P = this.p;
    const alive = !this.crashed;
    const gas = alive && input.gas;
    const brake = alive && input.brake;

    // Куда крутить мотоцикл: газ — нос вверх (-1), тормоз — нос вниз (+1).
    // Гонщик чуть отклоняется в ту же сторону — это видно на рисунке.
    const want = gas ? -1 : brake ? 1 : 0;
    this.lean += clamp(want - this.lean, -BIKE.lean * dt, BIKE.lean * dt);
    this.springs[2][2] = this.baseHR * (1 + 0.06 * this.lean);
    this.springs[3][2] = this.baseHF * (1 - 0.08 * this.lean);

    // Силы: тяжесть и пружины
    for (const p of P) {
      p.fx = 0;
      p.fy = BIKE.gravity * p.m;
    }
    for (const [ai, bi, L0, k, c] of this.springs) {
      const a = P[ai], b = P[bi];
      const dx = b.x - a.x, dy = b.y - a.y;
      const L = Math.hypot(dx, dy) || 1e-6;
      const nx = dx / L, ny = dy / L;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      const f = k * (L - L0) + c * rel;
      a.fx += f * nx; a.fy += f * ny;
      b.fx -= f * nx; b.fy -= f * ny;
    }

    // Мотор крутит заднее колесо; в ответ рама стремится задрать нос
    this.throttle = gas ? 1 : 0;
    if (gas) {
      const free = Math.max(0, 1 - this.spin[0] / BIKE.maxSpin);
      const torque = BIKE.motor * free;
      const I = P[RW].m * BIKE.wheelR * BIKE.wheelR;
      this.spin[0] += (torque / I) * dt;
      if (this.contact[0]) this.twist(-torque * BIKE.wheelie / 2.5, dt);
    }
    // Почти стоим и жмём тормоз — задний ход (чтобы выбраться назад из ямы)
    const along = P[SEAT].vx * (P[FW].x - P[RW].x) + P[SEAT].vy * (P[FW].y - P[RW].y);
    const reversing = brake && this.contact[RW] && along < 1 && this.spin[0] < 1;
    if (reversing) {
      const free = Math.max(0, 1 + this.spin[0] / BIKE.reverse);
      const I = P[RW].m * BIKE.wheelR * BIKE.wheelR;
      this.spin[0] -= ((BIKE.motor * 0.5 * free) / I) * dt;
    } else if (brake) {
      // Тормозит только колесо на земле: в воздухе тормоз лишь опускает нос,
      // и после приземления скорость не потеряна.
      // Задний тормоз сильнее переднего, иначе мотоцикл легко встаёт на нос.
      for (let i = 0; i < 2; i++) {
        if (!this.contact[i]) continue;
        const s = this.spin[i];
        const k = i === RW ? 1 : 0.4;
        this.spin[i] -= Math.sign(s) * Math.min(Math.abs(s), BIKE.brake * k * dt);
      }
    }
    for (let i = 0; i < 2; i++) this.spin[i] *= 1 - 0.15 * dt;

    // Газ/тормоз крутят мотоцикл, если хоть одно колесо оторвалось от земли.
    // На двух колёсах — нет: там они просто разгоняют и тормозят.
    const wheelsDown = (this.contact[0] ? 1 : 0) + (this.contact[1] ? 1 : 0);
    // В полёте сила нарастает постепенно: мелкий подскок на кочке почти
    // не крутит мотоцикл, а на настоящем прыжке управление полное.
    this.airTime = wheelsDown ? 0 : this.airTime + dt;
    // Плавный набор — только для газа: тормоз (нос вниз) нужен сразу,
    // им спасаются от переворота назад.
    const air = this.lean > 0 ? 1 : clamp(this.airTime / BIKE.airRamp, 0.15, 1);
    const k = wheelsDown === 2 ? 0 : wheelsDown === 1 ? BIKE.oneWheel : air;
    const power = this.lean > 0 ? BIKE.brakeTwist : BIKE.leanTwist;
    // На одном колесе кнопка крутит только в сторону, которая возвращает
    // второе колесо на землю (иначе газ сам опрокидывал бы мотоцикл назад).
    const helps = wheelsDown !== 1 || (this.contact[RW] ? this.lean > 0 : this.lean < 0);
    if (this.lean !== 0 && k > 0 && helps) {
      this.twist(this.lean * power * k, dt, wheelsDown ? BIKE.oneWheelMax : BIKE.maxTwist);
    } else if (wheelsDown === 0 && want === 0 && alive) {
      // Отпустил кнопку в полёте — мотоцикл быстро перестаёт крутиться
      this.twist(-this.angVel() * BIKE.airDamp, dt);
    }

    // Движение
    for (const p of P) {
      p.vx += (p.fx / p.m) * dt;
      p.vy += (p.fy / p.m) * dt;
      p.vx *= 1 - 0.02 * dt;
      p.px = p.x;
      p.py = p.y;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    // Жёсткие связи и земля (несколько проходов, чтобы всё сошлось)
    this.contact = [null, null];
    let seatHit = null;
    for (let it = 0; it < 4; it++) {
      for (const [ai, bi, L0] of this.rods) {
        const a = P[ai], b = P[bi];
        const dx = b.x - a.x, dy = b.y - a.y;
        const L = Math.hypot(dx, dy) || 1e-6;
        const wa = 1 / a.m, wb = 1 / b.m;
        const k = (L - L0) / L / (wa + wb);
        a.x += dx * k * wa; a.y += dy * k * wa;
        b.x -= dx * k * wb; b.y -= dy * k * wb;
      }
      for (let i = 0; i < 2; i++) {
        const hit = track.collide(P[i], P[i].r);
        if (hit) {
          const c = this.contact[i];
          this.contact[i] = c ? { nx: hit.nx, ny: hit.ny, depth: c.depth + hit.depth } : hit;
        }
      }
      const sh = track.collide(P[SEAT], P[SEAT].r);
      if (sh) seatHit = sh;
      // Голова коснулась земли — падение
      if (track.collide(P[HEAD], P[HEAD].r)) this.crashed = true;
    }

    // Скорость из сдвига
    for (const p of P) {
      p.vx = (p.x - p.px) / dt;
      p.vy = (p.y - p.py) / dt;
    }

    // Трение шин: катиться без проскальзывания, но не сильнее сцепления
    this.onGround = false;
    for (let i = 0; i < 2; i++) {
      const c = this.contact[i];
      const p = P[i];
      if (c) {
        this.onGround = true;
        const tx = -c.ny, ty = c.nx; // вдоль земли, «вперёд»
        const r = p.r;
        const slip = p.vx * tx + p.vy * ty - this.spin[i] * r;
        const I = p.m * r * r;
        let j = -slip / (1 / p.m + (r * r) / I);
        const jmax = BIKE.grip * p.m * (c.depth / dt + BIKE.gravity * dt * 0.5);
        j = clamp(j, -jmax, jmax);
        p.vx += (j / p.m) * tx;
        p.vy += (j / p.m) * ty;
        this.spin[i] -= (j * r) / I;
      }
      this.angle[i] += this.spin[i] * dt;
    }
    // Рама проезжается по земле с трением
    if (seatHit) {
      const s = P[SEAT];
      const tx = -seatHit.ny, ty = seatHit.nx;
      const vt = s.vx * tx + s.vy * ty;
      s.vx -= vt * tx * 0.3;
      s.vy -= vt * ty * 0.3;
    }
  }
}
