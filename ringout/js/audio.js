// Звуки генерируем прямо в коде через Web Audio API — никаких mp3-файлов.
// Браузеры разрешают звук только после первого касания, поэтому есть unlock().

const Sound = {
  ctx: null,
  muted: Store.get('ro-muted', '0') === '1',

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
    Store.set('ro-muted', this.muted ? '1' : '0');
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

  // Кольцо повернулось: короткий «щелчок»
  turn() {
    this.tone(520, 0.06, { type: 'triangle', vol: 0.1 });
  },

  // Сосед соскользнул с замка
  release() {
    this.tone(660, 0.12, { type: 'triangle', to: 990, vol: 0.09, delay: 0.05 });
  },

  // Кольцо улетело: чем меньше колец осталось, тем выше нота
  pop(left) {
    const f = 440 + Math.max(0, 20 - left) * 18;
    this.tone(f, 0.16, { type: 'sine', to: f * 1.8, vol: 0.13 });
  },

  bump() {
    this.tone(150, 0.18, { type: 'square', to: 80, vol: 0.06 });
  },

  win() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.25, { type: 'triangle', vol: 0.12, delay: i * 0.09 }));
  },
};
