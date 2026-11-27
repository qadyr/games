// Звуки генерируем прямо в коде через Web Audio API — никаких mp3-файлов.
// Браузеры разрешают звук только после первого касания, поэтому есть unlock().

const Sound = {
  ctx: null,
  muted: Store.get('cw-muted', '0') === '1',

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
    Store.set('cw-muted', this.muted ? '1' : '0');
    return this.muted;
  },

  // Один «пик»: осциллятор + громкость, которая быстро затухает.
  // to — до какой частоты «проскользить» (эффект «вжух»).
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

  // Шум для взрыва: случайные числа, пропущенные через фильтр
  noise(dur, vol) {
    if (this.muted || !this.ctx) return;
    const c = this.ctx;
    const len = Math.floor(c.sampleRate * dur);
    const buffer = c.createBuffer(1, len, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, c.currentTime);
    filter.frequency.exponentialRampToValueAtTime(150, c.currentTime + dur);
    const gain = c.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(c.destination);
    src.start();
  },

  // Стрелка уехала: чем длиннее, тем ниже и «весомее» звук
  whoosh(len) {
    const f = 720 - Math.min(len, 12) * 30;
    this.tone(f, 0.18, { type: 'triangle', to: f * 2.2, vol: 0.12 });
  },

  bump() {
    this.tone(150, 0.2, { type: 'square', to: 70, vol: 0.07 });
    this.noise(0.08, 0.2);
  },

  hint() {
    this.tone(880, 0.12, { vol: 0.08 });
    this.tone(1175, 0.16, { vol: 0.07, delay: 0.1 });
  },

  win() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.25, { type: 'triangle', vol: 0.12, delay: i * 0.09 }));
  },

  lose() {
    this.tone(330, 0.5, { type: 'sawtooth', to: 110, vol: 0.08 });
  },
};
