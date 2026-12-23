import { AUDIO } from '../app/config';
import type { ShowPhase, SoundCue } from '../scene/experience';

const STORAGE_KEY = 'beyond-shegi-sound';

interface LayerGains {
  pad: GainNode;
  wind: GainNode;
  shimmer: GainNode;
  city: GainNode;
}

const PHASE_MIX: Record<ShowPhase, { pad: number; wind: number; shimmer: number; city: number }> = {
  AWAKENING: { pad: 0.12, wind: 0.035, shimmer: 0.006, city: 0.0 },
  PORTAL: { pad: 0.15, wind: 0.05, shimmer: 0.03, city: 0.028 },
  EAGLE: { pad: 0.16, wind: 0.07, shimmer: 0.028, city: 0.042 },
  NEW_WORLD: { pad: 0.17, wind: 0.055, shimmer: 0.036, city: 0.075 },
  IDLE: { pad: 0.14, wind: 0.06, shimmer: 0.028, city: 0.055 },
};

/**
 * Весь звук синтезируется через Web Audio API: внешних аудиофайлов нет.
 * Контекст создаётся только после жеста пользователя (нажатие кнопки),
 * звук привязан к фазам таймлайна; при потере маркера контекст приостанавливается.
 */
export class Soundscape {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private layers: LayerGains | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private started = false;
  private paused = false;
  private disposed = false;
  private muted: boolean;

  constructor() {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(STORAGE_KEY);
    } catch {
      stored = null;
    }
    this.muted = stored === 'off';
  }

  get isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed) return null;
    if (this.ctx) return this.ctx;
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      const ctx = new Ctor({ latencyHint: 'interactive' });
      const master = ctx.createGain();
      master.gain.value = 0;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 18;
      compressor.ratio.value = 5;
      compressor.attack.value = 0.01;
      compressor.release.value = 0.25;
      master.connect(compressor);
      compressor.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;

      // Буфер белого шума для ветра, вихря и крика.
      const length = Math.floor(ctx.sampleRate * 2.2);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buffer;
      return ctx;
    } catch (error) {
      console.warn('[BEYOND] Web Audio недоступен:', error);
      return null;
    }
  }

  /** Разблокировать звук в обработчике жеста (создать/возобновить контекст). */
  unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended' && !this.paused) {
      void ctx.resume().catch(() => undefined);
    }
  }

  private buildLayers(ctx: AudioContext, master: GainNode): void {
    const pad = ctx.createGain();
    pad.gain.value = 0;
    pad.connect(master);
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 560;
    padFilter.Q.value = 0.7;
    padFilter.connect(pad);
    for (const [freq, type, detune, level] of [
      [110, 'sine', -5, 0.5],
      [164.81, 'triangle', 4, 0.32],
      [220, 'sine', 7, 0.24],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = detune;
      const gain = ctx.createGain();
      gain.gain.value = level;
      osc.connect(gain);
      gain.connect(padFilter);
      osc.start();
      this.connectLfo(ctx, 0.07, 140, padFilter.frequency);
    }

    const wind = ctx.createGain();
    wind.gain.value = 0;
    wind.connect(master);
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      noise.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 480;
      band.Q.value = 0.75;
      noise.connect(band);
      band.connect(wind);
      noise.start();
      this.connectLfo(ctx, 0.09, 190, band.frequency);
    }

    const shimmer = ctx.createGain();
    shimmer.gain.value = 0;
    shimmer.connect(master);
    for (const [freq, level] of [
      [880, 0.45],
      [1318.51, 0.3],
      [1760, 0.16],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.value = level;
      osc.connect(gain);
      gain.connect(shimmer);
      osc.start();
    }
    this.connectLfo(ctx, 0.19, 0.012, shimmer.gain);

    const city = ctx.createGain();
    city.gain.value = 0;
    city.connect(master);
    const cityFilter = ctx.createBiquadFilter();
    cityFilter.type = 'lowpass';
    cityFilter.frequency.value = 240;
    cityFilter.Q.value = 1.1;
    cityFilter.connect(city);
    for (const [freq, level] of [
      [73.42, 0.5],
      [73.92, 0.4],
      [110, 0.2],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.value = level;
      osc.connect(gain);
      gain.connect(cityFilter);
      osc.start();
    }

    this.layers = { pad, wind, shimmer, city };
  }

  private connectLfo(ctx: AudioContext, frequency: number, depth: number, target: AudioParam): void {
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = frequency;
    const gain = ctx.createGain();
    gain.gain.value = depth;
    lfo.connect(gain);
    gain.connect(target);
    lfo.start();
  }

  /** Начать (или перезапустить) звуковое сопровождение с фазы пробуждения. */
  startShow(): void {
    if (this.disposed) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    if (ctx.state === 'suspended' && !this.paused) void ctx.resume().catch(() => undefined);
    if (!this.started) {
      this.buildLayers(ctx, this.master);
      this.started = true;
    }
    const now = ctx.currentTime;
    const target = this.muted ? 0 : AUDIO.masterVolume;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(0, now);
    this.master.gain.linearRampToValueAtTime(target, now + 1.2);
    this.setPhase('AWAKENING');
  }

  setPhase(phase: ShowPhase): void {
    if (this.disposed || !this.ctx || !this.layers) return;
    const mix = PHASE_MIX[phase];
    const now = this.ctx.currentTime;
    const tau = phase === 'AWAKENING' ? 1.1 : 0.7;
    this.layers.pad.gain.setTargetAtTime(mix.pad, now, tau);
    this.layers.wind.gain.setTargetAtTime(mix.wind, now, tau);
    // У shimmer базовый уровень + LFO-модуляция, поэтому тянем к mix ± 0.012.
    this.layers.shimmer.gain.setTargetAtTime(mix.shimmer, now, tau);
    this.layers.city.gain.setTargetAtTime(mix.city, now, tau);
  }

  pause(): void {
    this.paused = true;
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => undefined);
    }
  }

  resume(): void {
    this.paused = false;
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem(STORAGE_KEY, muted ? 'off' : 'on');
    } catch {
      // Приватный режим может запрещать localStorage — просто игнорируем.
    }
    if (this.master && this.ctx) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(muted ? 0 : AUDIO.masterVolume, now, 0.06);
    }
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  // ------------------------------------------------------------------ реплики

  cue(cue: SoundCue): void {
    if (this.disposed || !this.ctx || !this.master) return;
    if (this.ctx.state !== 'running') return;
    switch (cue) {
      case 'chimesSoft':
        this.chimes(4, 0.045, 0);
        break;
      case 'chimes':
        this.chimes(7, 0.065, 0.1);
        break;
      case 'whoosh':
        this.whoosh();
        break;
      case 'cry':
        this.cry(0.11);
        break;
      case 'crySoft':
        this.cry(0.06);
        break;
      case 'swell':
        this.swell();
        break;
    }
  }

  private chimes(count: number, peak: number, delay: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const scale = [880, 987.77, 1318.51, 1567.98, 1760, 1975.53, 2637.02];
    const now = ctx.currentTime;
    for (let i = 0; i < count; i += 1) {
      const base = scale[i % scale.length] ?? 880;
      const freq = i >= scale.length ? base * 2 : base;
      const start = now + delay + i * 0.14 + Math.random() * 0.05;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const overtone = ctx.createOscillator();
      overtone.type = 'sine';
      overtone.frequency.value = freq * 2.01;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.5);
      const overtoneGain = ctx.createGain();
      overtoneGain.gain.value = 0.22;
      osc.connect(gain);
      overtone.connect(overtoneGain);
      overtoneGain.connect(gain);
      gain.connect(master);
      osc.start(start);
      overtone.start(start);
      osc.stop(start + 1.6);
      overtone.stop(start + 1.6);
    }
  }

  private whoosh(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.exponentialRampToValueAtTime(3400, now + 0.85);
    filter.frequency.exponentialRampToValueAtTime(760, now + 1.9);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.22, now + 0.55);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.0);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(now);
    source.stop(now + 2.1);
  }

  private cry(level: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(2450, now);
    osc.frequency.exponentialRampToValueAtTime(1650, now + 0.22);
    osc.frequency.exponentialRampToValueAtTime(2080, now + 0.42);

    // Быстрая вибрация, характерная для клекота.
    const vibrato = ctx.createOscillator();
    vibrato.type = 'sine';
    vibrato.frequency.value = 34;
    const vibratoGain = ctx.createGain();
    vibratoGain.gain.value = 55;
    vibrato.connect(vibratoGain);
    vibratoGain.connect(osc.frequency);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2300;
    filter.Q.value = 1.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(level, now + 0.035);
    gain.gain.setValueAtTime(level, now + 0.24);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    osc.start(now);
    vibrato.start(now);
    osc.stop(now + 0.55);
    vibrato.stop(now + 0.55);

    // Воздушный шумовой акцент.
    if (this.noiseBuffer) {
      const air = ctx.createBufferSource();
      air.buffer = this.noiseBuffer;
      const airFilter = ctx.createBiquadFilter();
      airFilter.type = 'bandpass';
      airFilter.frequency.value = 2600;
      airFilter.Q.value = 1.2;
      const airGain = ctx.createGain();
      airGain.gain.setValueAtTime(0.0001, now);
      airGain.gain.exponentialRampToValueAtTime(level * 0.35, now + 0.05);
      airGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
      air.connect(airFilter);
      airFilter.connect(airGain);
      airGain.connect(master);
      air.start(now);
      air.stop(now + 0.45);
    }
  }

  private swell(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(196, now);
    osc.frequency.exponentialRampToValueAtTime(784, now + 1.2);
    osc.frequency.exponentialRampToValueAtTime(392, now + 2.2);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.085, now + 0.7);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.3);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 2.4);
  }

  /** Полная остановка и освобождение аудиоконтекста. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.started = false;
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    this.layers = null;
    this.noiseBuffer = null;
    if (ctx) {
      try {
        void ctx.close().catch(() => undefined);
      } catch {
        // Контекст уже закрыт.
      }
    }
  }
}
