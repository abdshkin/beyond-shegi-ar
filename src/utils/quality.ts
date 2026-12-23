import type * as THREE from 'three';
import { QUALITY, type QualityTier } from '../app/config';

/**
 * Адаптивное качество: следит за FPS и при просадке ниже порога
 * снижает pixelRatio и бюджеты частиц/травы. Возврат к высокому качеству —
 * только после нескольких стабильных окон подряд, чтобы не было «качелей».
 */
export class QualityManager {
  tier: QualityTier = 'high';
  dpr = 1;

  private readonly mobile: boolean;
  private readonly auto: boolean;
  private elapsed = 0;
  private frames = 0;
  private lowStreak = 0;
  private highStreak = 0;
  private lastFps = 60;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    options: { mobile: boolean; auto?: boolean; initial?: QualityTier },
    private readonly onChange: (tier: QualityTier, dpr: number) => void,
  ) {
    this.mobile = options.mobile;
    this.auto = options.auto ?? true;
    this.apply(options.initial ?? 'high');
  }

  get fps(): number {
    return this.lastFps;
  }

  private maxDpr(): number {
    return Math.min(
      window.devicePixelRatio || 1,
      this.mobile ? QUALITY.maxPixelRatioMobile : QUALITY.maxPixelRatioDesktop,
    );
  }

  dprFor(tier: QualityTier): number {
    const max = this.maxDpr();
    if (tier === 'high') return max;
    if (tier === 'medium') return Math.min(max, this.mobile ? 1.2 : 1.5);
    return 1;
  }

  apply(tier: QualityTier): void {
    this.tier = tier;
    this.dpr = this.dprFor(tier);
    this.renderer.setPixelRatio(this.dpr);
    this.onChange(tier, this.dpr);
  }

  /** Принудительно выбрать ступень (например, ?quality=high для отладки). */
  force(tier: QualityTier): void {
    this.lowStreak = 0;
    this.highStreak = 0;
    this.apply(tier);
  }

  /** Вызывать каждый отрисованный кадр. */
  frame(dt: number): void {
    if (!this.auto) return;
    this.elapsed += dt;
    this.frames += 1;
    if (this.elapsed < QUALITY.sampleSeconds) return;

    const fps = this.frames / this.elapsed;
    this.lastFps = fps;
    this.elapsed = 0;
    this.frames = 0;

    if (fps < QUALITY.lowFpsThreshold) {
      this.highStreak = 0;
      this.lowStreak += 1;
      // Первую ступень снижаем после двух окон подряд, вторую — сразу.
      if (this.lowStreak >= 2 && this.tier === 'high') this.apply('medium');
      else if (this.lowStreak >= 1 && this.tier === 'medium') this.apply('low');
    } else if (fps > QUALITY.highFpsThreshold) {
      this.lowStreak = 0;
      this.highStreak += 1;
      if (this.highStreak >= 4) {
        this.highStreak = 0;
        if (this.tier === 'low') this.apply('medium');
        else if (this.tier === 'medium') this.apply('high');
      }
    } else {
      this.lowStreak = 0;
      this.highStreak = 0;
    }
  }
}
