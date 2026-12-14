// Звуки генерируем прямо в коде через Web Audio API — никаких mp3-файлов.
// Браузеры разрешают звук только после первого касания, поэтому есть unlock().

const Sound = {
  ctx: null,
  muted: Store.get('vo-muted', '0') === '1',
  lastHit: 0,

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },

  toggle() {
    this.muted = !this.muted;
    Store.set('vo-muted', this.muted ? '1' : '0');
    return this.muted;
  },

  tone(freq, dur, { type = 'sine', vol = 0.15, to = null, delay = 0 } = {}) {
    if (this.muted || !this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  },

  // Залп
  shoot() {
    this.tone(520, 0.08, { type: 'triangle', to: 780, vol: 0.08 });
  },

  // Удар о блок: короткий «тик». Шариков много — не чаще раза в 40 мс
  hit() {
    const t = performance.now();
    if (t - this.lastHit < 40) return;
    this.lastHit = t;
    this.tone(600 + Math.random() * 160, 0.04, { type: 'triangle', vol: 0.05 });
  },

  // Блок разбит
  brk() {
    this.tone(330, 0.12, { type: 'square', to: 160, vol: 0.05 });
    this.tone(990, 0.08, { type: 'sine', vol: 0.06, delay: 0.01 });
  },

  // Кольцо: +1 шарик
  ring() {
    this.tone(880, 0.1, { type: 'sine', vol: 0.1 });
    this.tone(1320, 0.12, { type: 'sine', vol: 0.08, delay: 0.06 });
  },

  // Ряд съехал вниз
  shift() {
    this.tone(200, 0.1, { type: 'triangle', to: 150, vol: 0.08 });
  },

  over() {
    [392, 330, 262].forEach((f, i) => {
      this.tone(f, 0.25, { type: 'triangle', vol: 0.12, delay: i * 0.16 });
    });
  },
};
