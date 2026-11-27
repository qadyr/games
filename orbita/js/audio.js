// Звуки генерируем прямо в коде через Web Audio API — никаких mp3-файлов.
// Браузеры разрешают звук только после первого касания, поэтому есть unlock().

const Sound = {
  ctx: null,
  muted: Store.get('orbita-muted', '0') === '1',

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
    Store.set('orbita-muted', this.muted ? '1' : '0');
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

  jump() {
    this.tone(440, 0.14, { type: 'triangle', to: 880, vol: 0.12 });
  },

  // Чем больше счёт, тем выше звук захвата — приятное ощущение прогресса
  capture(score) {
    const f = 330 * Math.pow(1.05, Math.min(score, 20));
    this.tone(f, 0.2, { vol: 0.16, to: f * 2 });
  },

  star() {
    this.tone(988, 0.09, { type: 'square', vol: 0.05 });
    this.tone(1319, 0.14, { type: 'square', vol: 0.05, delay: 0.07 });
  },

  crash() {
    this.noise(0.6, 0.4);
    this.tone(160, 0.5, { type: 'sawtooth', to: 40, vol: 0.12 });
  },
};
