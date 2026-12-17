export class TacticalAudio {
  constructor(volume = .55) {
    this.volume = volume;
    this.context = null;
    this.master = null;
    this.lastStep = 0;
  }

  async init() {
    if (!this.context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.context.destination);
      this.#ambientBed();
    }
    if (this.context.state === 'suspended') await this.context.resume();
  }

  setVolume(value) {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.master && this.context) this.master.gain.setTargetAtTime(this.volume, this.context.currentTime, .04);
  }

  #noise(duration = .08) {
    if (!this.context) return null;
    const buffer = this.context.createBuffer(1, Math.max(1, Math.floor(this.context.sampleRate * duration)), this.context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
    const source = this.context.createBufferSource(); source.buffer = buffer;
    return source;
  }

  #ambientBed() {
    if (!this.context || !this.master) return;
    const noise = this.context.createBufferSource();
    const buffer = this.context.createBuffer(1, this.context.sampleRate * 2, this.context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * .13;
    noise.buffer = buffer; noise.loop = true;
    const filter = this.context.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 620;
    const gain = this.context.createGain(); gain.gain.value = .075;
    noise.connect(filter).connect(gain).connect(this.master); noise.start();
  }

  shoot(id = 'car4') {
    if (!this.context || !this.master) return;
    const now = this.context.currentTime;
    const noise = this.#noise(id === 'scout' ? .2 : .1);
    const filter = this.context.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.setValueAtTime(id === 'scout' ? 800 : 1400, now); filter.frequency.exponentialRampToValueAtTime(120, now + .16);
    const gain = this.context.createGain(); gain.gain.setValueAtTime(id === 'scout' ? .8 : .55, now); gain.gain.exponentialRampToValueAtTime(.001, now + .18);
    noise.connect(filter).connect(gain).connect(this.master); noise.start(now); noise.stop(now + .19);
    const osc = this.context.createOscillator(); osc.type = 'triangle'; osc.frequency.setValueAtTime(id === 'scout' ? 106 : 74, now); osc.frequency.exponentialRampToValueAtTime(28, now + .14);
    const boom = this.context.createGain(); boom.gain.setValueAtTime(.28, now); boom.gain.exponentialRampToValueAtTime(.001, now + .16);
    osc.connect(boom).connect(this.master); osc.start(now); osc.stop(now + .17);
  }

  hit() {
    if (!this.context || !this.master) return;
    const now = this.context.currentTime;
    const osc = this.context.createOscillator(); osc.type = 'sine'; osc.frequency.setValueAtTime(760, now); osc.frequency.exponentialRampToValueAtTime(440, now + .06);
    const gain = this.context.createGain(); gain.gain.setValueAtTime(.16, now); gain.gain.exponentialRampToValueAtTime(.001, now + .09);
    osc.connect(gain).connect(this.master); osc.start(now); osc.stop(now + .1);
  }

  footstep(surface = 'concrete') {
    if (!this.context || !this.master) return;
    const now = this.context.currentTime;
    if (now - this.lastStep < .12) return;
    this.lastStep = now;
    const noise = this.#noise(.07);
    const filter = this.context.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = surface === 'metal' ? 1900 : 650;
    const gain = this.context.createGain(); gain.gain.setValueAtTime(surface === 'metal' ? .15 : .2, now); gain.gain.exponentialRampToValueAtTime(.001, now + .08);
    noise.connect(filter).connect(gain).connect(this.master); noise.start(now); noise.stop(now + .08);
  }

  reload() { this.#tone(320, 170, .08, .15, 'square'); }
  plant() { this.#tone(440, 760, .38, .18, 'sine'); }
  roundEnd(won) { this.#tone(won ? 560 : 240, won ? 920 : 150, .55, .22, 'triangle'); }
  explosion() { this.#tone(120, 35, .8, .58, 'sawtooth'); }
  grenade() { this.#tone(320, 80, .38, .26, 'triangle'); }

  #tone(startHz, endHz, duration, gainValue, type) {
    if (!this.context || !this.master) return;
    const now = this.context.currentTime;
    const osc = this.context.createOscillator(); osc.type = type; osc.frequency.setValueAtTime(startHz, now); osc.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), now + duration);
    const gain = this.context.createGain(); gain.gain.setValueAtTime(gainValue, now); gain.gain.exponentialRampToValueAtTime(.001, now + duration);
    osc.connect(gain).connect(this.master); osc.start(now); osc.stop(now + duration + .02);
  }
}


