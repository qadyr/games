// Объекты игрового мира. Координаты «мировые»: чем выше в космос, тем меньше y.

// Планета с орбитой, по которой может крутиться игрок
class Planet {
  constructor(x, y, r, orbitR) {
    this.id = Planet.nextId++;   // порядковый номер: чем больше, тем выше
    this.x = x;
    this.y = y;
    this.r = r;                  // радиус самой планеты
    this.orbitR = orbitR;        // радиус орбиты игрока
    this.ringR = 0;              // радиус пояса астероидов (0 — пояса нет)
    this.hue = (this.id * 47 + 190) % 360; // у каждой планеты свой цвет
    this.hasRing = this.id % 3 === 1;      // кольцо как у Сатурна, для красоты
    this.pulse = 0;              // вспышка при захвате (1 → 0)
  }
}
Planet.nextId = 0;

// Игрок — маленький светящийся спутник
class Player {
  constructor(planet) {
    this.r = 8;
    this.planet = planet;        // вокруг какой планеты крутимся (null — летим)
    this.lastId = -1;            // id планеты, с которой улетели
    this.angle = Math.PI * 0.75;
    this.dir = 1;                // 1 — по часовой стрелке, -1 — против
    this.radius = planet.orbitR;
    this.x = planet.x + Math.cos(this.angle) * this.radius;
    this.y = planet.y + Math.sin(this.angle) * this.radius;
    this.vx = 0;
    this.vy = 0;
    this.flightTime = 0;
    this.trail = [];             // последние позиции — для светящегося хвоста
  }
}

// Звезда-бонус, висит на орбите планеты
class Star {
  constructor(planet, angle) {
    this.x = planet.x + Math.cos(angle) * planet.orbitR;
    this.y = planet.y + Math.sin(angle) * planet.orbitR;
    this.planet = planet;
    this.phase = rand(0, TAU);   // для мерцания
    this.taken = false;
  }
}

// Астероид, который летает по внешнему поясу планеты
class Asteroid {
  constructor(planet, ringR, angle, angSpeed) {
    this.planet = planet;
    this.ringR = ringR;
    this.angle = angle;
    this.angSpeed = angSpeed;    // радиан в секунду
    this.r = rand(9, 12);
    this.rot = 0;
    this.rotSpeed = rand(-3, 3);
    // Неровная форма: 8 вершин на разном расстоянии от центра
    this.shape = Array.from({ length: 8 }, () => rand(0.7, 1.1));
    this.update(0);
  }

  update(dt) {
    this.angle += this.angSpeed * dt;
    this.rot += this.rotSpeed * dt;
    this.x = this.planet.x + Math.cos(this.angle) * this.ringR;
    this.y = this.planet.y + Math.sin(this.angle) * this.ringR;
  }
}

// Частица для взрывов и искр
class Particle {
  constructor(x, y, vx, vy, life, size, color) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.life = life;
    this.max = life;
    this.size = size;
    this.color = color;
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const drag = 1 - Math.min(1, dt * 2.5); // постепенно тормозим
    this.vx *= drag;
    this.vy *= drag;
    this.life -= dt;
  }
}
