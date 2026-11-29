// Звуки генерируем в коде через Web Audio API — без файлов.
// Мотор — непрерывный «пилообразный» тон: высота зависит от оборотов колеса.

const Sound = {
  ctx: null,
  engine: null,
  muted: Store.get('hr-muted', '0') === '1',

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 50;
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      gain.gain.value = 0;
      osc.connect(filter).connect(gain).connect(this.ctx.destination);
      osc.start();
      this.engine = { osc, gain };
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },

  toggle() {
    this.muted = !this.muted;
    Store.set('hr-muted', this.muted ? '1' : '0');
    return this.muted;
  },

  // Обновлять каждый кадр: spin — обороты заднего колеса, on — идёт ли заезд
  motor(spin, throttle, on) {
    if (!this.engine) return;
    const t = this.ctx.currentTime;
    const vol = this.muted || !on ? 0 : 0.035 + 0.035 * throttle;
    this.engine.gain.gain.setTargetAtTime(vol, t, 0.05);
    this.engine.osc.frequency.setTargetAtTime(48 + Math.abs(spin) * 2.4 + throttle * 12, t, 0.06);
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

  checkpoint() {
    this.tone(784, 0.12, { type: 'triangle', vol: 0.1 });
    this.tone(1047, 0.18, { type: 'triangle', vol: 0.1, delay: 0.08 });
  },

  crash() {
    this.tone(180, 0.35, { type: 'square', to: 50, vol: 0.08 });
  },

  win() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.25, { type: 'triangle', vol: 0.12, delay: i * 0.09 }));
  },
};
