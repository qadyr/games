// Звуки генерируем прямо в коде через Web Audio API — никаких mp3-файлов.
// Браузеры разрешают звук только после первого касания, поэтому есть unlock().

const Sound = {
  ctx: null,
  muted: Store.get('bf-muted', '0') === '1',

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
    Store.set('bf-muted', this.muted ? '1' : '0');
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
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  },

  // Взял фигуру
  pick() {
    this.tone(700, 0.05, { type: 'triangle', vol: 0.06 });
  },

  // Поставил фигуру: глухой «тук»
  place() {
    this.tone(240, 0.1, { type: 'triangle', to: 150, vol: 0.16 });
  },

  // Фигура не влезла и вернулась
  back() {
    this.tone(180, 0.12, { type: 'sine', to: 120, vol: 0.08 });
  },

  // Очистка линий: больше линий и выше комбо — длиннее и выше арпеджио
  clear(lines, combo) {
    this.place();
    const base = 440 * Math.pow(2, Math.min(combo, 8) / 12);
    const steps = [1, 1.25, 1.5, 2, 2.5, 3];
    const n = Math.min(lines + 1, steps.length);
    for (let i = 0; i < n; i++) {
      this.tone(base * steps[i], 0.16, { type: 'sine', vol: 0.11, delay: 0.04 + i * 0.06 });
    }
  },

  over() {
    [392, 330, 262].forEach((f, i) => {
      this.tone(f, 0.25, { type: 'triangle', vol: 0.12, delay: i * 0.16 });
    });
  },
};
