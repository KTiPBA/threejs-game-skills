import type { Element } from '../data/cards';

/** Everything is synthesised: no audio files, no network. */
export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode; private sfx!: GainNode; private music!: GainNode; private reverb!: ConvolverNode;
  private noise!: AudioBuffer; private step = 0; private nextNote = 0; private timer = 0;
  intensity = 0; muted = false;

  unlock(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx; this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.8; const comp = c.createDynamicsCompressor(); this.master.connect(comp).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); let s = 1; for (let i = 0; i < d.length; i += 1) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823.5 - 1; }
    const ir = c.createBuffer(2, c.sampleRate * 2.2, c.sampleRate); for (let ch = 0; ch < 2; ch += 1) { const r = ir.getChannelData(ch); for (let i = 0; i < r.length; i += 1) r[i] = d[(i * (ch + 1) + ch * 991) % d.length] * (1 - i / r.length) ** 3; }
    this.reverb = c.createConvolver(); this.reverb.buffer = ir; const wet = c.createGain(); wet.gain.value = 0.22; this.reverb.connect(wet).connect(this.master);
    this.sfx = c.createGain(); this.sfx.gain.value = 0.75; this.sfx.connect(this.master); this.sfx.connect(this.reverb); this.music = c.createGain(); this.music.gain.value = 0.34; this.music.connect(this.master); this.music.connect(this.reverb);
    this.nextNote = c.currentTime + 0.1; this.timer = window.setInterval(() => this.schedule(), 60);
  }
  setMuted(m: boolean): void { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.03); }
  suspend(on: boolean): void { if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()); }
  dispose(): void { window.clearInterval(this.timer); void this.ctx?.close(); }

  private tone(f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine', at = 0, out: AudioNode = this.sfx): void {
    const c = this.ctx; if (!c) return; const t = c.currentTime + at; const o = c.createOscillator(); const g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  private hiss(f0: number, f1: number, dur: number, vol: number, type: BiquadFilterType = 'bandpass', q = 1, at = 0, out: AudioNode = this.sfx): void {
    const c = this.ctx; if (!c) return; const t = c.currentTime + at; const s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, dur * 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f).connect(g).connect(out); s.start(t, (this.step * 0.13) % 1); s.stop(t + dur + 0.02);
  }

  ui(): void { this.tone(660, 990, 0.09, 0.12, 'triangle'); }
  draw(): void { this.hiss(2400, 5200, 0.09, 0.1); }
  deny(): void { this.tone(170, 110, 0.16, 0.2, 'square'); }
  cast(e: Element): void { this.hiss(1800, 4200, 0.1, 0.16); if (e === 'fire') { this.hiss(300, 1600, 0.4, 0.4); this.tone(140, 260, 0.3, 0.2, 'sawtooth'); } else if (e === 'water') { this.tone(500, 1300, 0.28, 0.16); this.hiss(900, 3000, 0.35, 0.22, 'bandpass', 4); } else if (e === 'nature') { this.tone(180, 330, 0.24, 0.24, 'triangle'); this.hiss(700, 300, 0.32, 0.25); } else { this.tone(520, 1040, 0.35, 0.14); this.tone(784, 1568, 0.4, 0.1, 'sine', 0.05); } }
  impact(e: Element, big: boolean): void { const v = big ? 0.75 : 0.45; this.tone(big ? 110 : 160, 38, big ? 0.6 : 0.3, v); if (e === 'fire') this.hiss(2200, 180, big ? 0.9 : 0.45, v * 0.8, 'lowpass'); else if (e === 'water') { this.hiss(4200, 600, 0.5, v * 0.6); this.tone(1500, 900, 0.12, 0.14, 'triangle'); } else this.hiss(900, 160, 0.4, v * 0.8); }
  tick(): void { this.tone(300, 180, 0.09, 0.18, 'triangle'); }
  clash(win: boolean): void { this.hiss(6000, 700, 0.4, 0.5, 'highpass'); this.tone(90, 40, 0.5, 0.7); for (const [i, f] of (win ? [523, 784, 1175] : [392, 370]).entries()) this.tone(f, f * 1.01, 0.5, 0.16, 'triangle', i * 0.045); }
  ward(): void { this.tone(392, 784, 0.3, 0.2, 'triangle'); this.tone(588, 1176, 0.34, 0.1, 'sine', 0.04); }
  reflect(): void { for (const [i, f] of [784, 1175, 1568, 2349].entries()) this.tone(f, f, 0.55, 0.17, 'triangle', i * 0.04); this.tone(120, 50, 0.4, 0.5); }
  block(): void { this.tone(260, 150, 0.22, 0.35, 'square'); this.hiss(3000, 900, 0.2, 0.3); }
  lightning(): void { this.hiss(9000, 200, 0.7, 0.8, 'lowpass'); this.tone(80, 32, 0.7, 0.7, 'sawtooth'); }
  summon(): void { this.tone(70, 210, 0.7, 0.45, 'sawtooth'); this.hiss(200, 2400, 0.7, 0.3); this.tone(294, 440, 0.6, 0.16, 'triangle', 0.25); }
  heal(): void { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.6, 0.12, 'sine', i * 0.07)); }
  dispel(): void { this.tone(900, 45, 0.8, 0.4); this.hiss(4000, 120, 0.8, 0.4); }
  end(win: boolean): void { (win ? [392, 523, 659, 784, 1047] : [392, 349, 294, 196]).forEach((f, i) => { this.tone(f, f, 1, 0.24, 'triangle', i * 0.13); this.tone(f / 2, f / 2, 1.1, 0.16, 'sine', i * 0.13); }); }

  /** Generative score: taiko pulse, plucked pentatonic line and a bass that follows it. */
  private schedule(): void {
    const c = this.ctx; if (!c || c.state !== 'running') return; const beat = 60 / 112 / 2;
    while (this.nextNote < c.currentTime + 0.2) {
      const at = Math.max(0, this.nextNote - c.currentTime); const i = this.step % 32; const bar = Math.floor(this.step / 16) % 8; const root = [146.8, 146.8, 174.6, 130.8, 146.8, 196, 174.6, 130.8][bar]; const scale = [1, 1.2, 1.333, 1.5, 1.8, 2, 2.4]; const n = this.step;
      const pluck = (f: number, v: number) => { this.tone(f, f * 0.998, 0.5, v, 'triangle', at, this.music); this.tone(f * 2, f * 2, 0.16, v * 0.35, 'sine', at, this.music); };
      if ([0, 3, 6, 10, 12, 16, 19, 22, 24, 27, 30].includes(i)) pluck(root * 2 * scale[(n * 5 + bar * 3 + (i >> 2)) % 7], 0.22);
      if (i % 8 === 0) this.tone(root / 2, root / 2, 0.8, 0.5, 'sine', at, this.music);
      if (this.intensity > 0) { if (i % 8 === 0 || i % 16 === 11) { this.tone(115, 45, 0.28, 0.75, 'sine', at, this.music); this.hiss(500, 120, 0.12, 0.3, 'lowpass', 1, at, this.music); } if (i % 4 === 2) this.hiss(7000, 5000, 0.05, 0.13, 'highpass', 1, at, this.music); }
      if (this.intensity > 1) { if (i % 2 === 0) this.tone(root, root, 0.13, 0.17, 'sawtooth', at, this.music); if (i % 8 === 4) this.hiss(1800, 700, 0.14, 0.4, 'bandpass', 1, at, this.music); }
      this.step += 1; this.nextNote += beat;
    }
    if (this.nextNote < c.currentTime) this.nextNote = c.currentTime;
  }
}
