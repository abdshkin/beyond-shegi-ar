import * as THREE from 'three';
import { MindARThree, type MindARAnchor } from 'mindar-three';
import {
  QUALITY,
  STABILIZATION,
  TRACKING,
  type StabilizationPreset,
} from '../app/config';
import { AnchorStabilizer, type StabilizerMetrics } from './stabilizer';

export interface PosterArCallbacks {
  onFound?: () => void;
  onLost?: () => void;
  /** Вызывается перед render каждый кадр: dt и время с момента запуска, секунды. */
  onFrame?: (dt: number, elapsed: number) => void;
}

export interface PosterArOptions extends PosterArCallbacks {
  container: HTMLElement;
  imageTargetSrc: string;
  filterMinCF?: number;
  filterBeta?: number;
  warmupTolerance?: number;
  missTolerance?: number;
  /** Пресет внешней стабилизации позы (по умолчанию из STABILIZATION.defaultPreset). */
  stabilizationPreset?: StabilizationPreset;
}

/**
 * Обёртка над MindARThree из mind-ar@1.2.5.
 * Камера полностью принадлежит MindAR: мы только добавляем объекты
 * в anchor.group и рендерим сцену её камерой.
 */
export class PosterAr {
  readonly mindar: MindARThree;
  readonly anchor: MindARAnchor;
  /**
   * Корень AR-сцены: дочерняя группа anchor.group, поза которой сглаживается
   * стабилизатором. Сцена и все AR-объекты добавляются сюда (оставаясь
   * детьми anchor.group); камера MindAR не изменяется.
   */
  readonly contentRoot: THREE.Group;
  private readonly stabilizer: AnchorStabilizer;
  private readonly callbacks: PosterArCallbacks;
  private rafId = 0;
  private running = false;
  private started = false;
  private startedAt = 0;
  private lastAt = 0;
  private renderEnabled = true;

  constructor(options: PosterArOptions) {
    this.callbacks = options;
    this.mindar = new MindARThree({
      container: options.container,
      imageTargetSrc: options.imageTargetSrc,
      maxTrack: TRACKING.maxTrack,
      // Свои оверлеи вместо встроенных: у MindAR они без текста и без учёта safe-area.
      uiLoading: 'no',
      uiScanning: 'no',
      uiError: 'no',
      filterMinCF: options.filterMinCF ?? TRACKING.filterMinCF,
      filterBeta: options.filterBeta ?? TRACKING.filterBeta,
      warmupTolerance: options.warmupTolerance ?? TRACKING.warmupTolerance,
      missTolerance: options.missTolerance ?? TRACKING.missTolerance,
    });

    this.mindar.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, QUALITY.maxPixelRatioMobile),
    );

    this.anchor = this.mindar.addAnchor(0);

    // Внешняя стабилизация позы: сглаженная группа-обёртка внутри anchor.group.
    this.contentRoot = new THREE.Group();
    this.contentRoot.name = 'StabilizedContent';
    this.stabilizer = new AnchorStabilizer(
      this.anchor.group,
      this.contentRoot,
      options.stabilizationPreset ?? STABILIZATION.defaultPreset,
    );

    this.anchor.onTargetFound = () => {
      // После LOST/перезахвата MindAR может выдать скачок позы — сбрасываем
      // фильтр, чтобы сцена сразу «прилипла» к плакату без плавного переезда.
      this.stabilizer.reset();
      if (this.running) this.callbacks.onFound?.();
    };
    this.anchor.onTargetLost = () => {
      this.stabilizer.reset();
      if (this.running) this.callbacks.onLost?.();
    };
  }

  /** Сменить пресет стабилизации на лету. */
  setStabilizationPreset(preset: StabilizationPreset): void {
    this.stabilizer.setPreset(preset);
  }

  /** Метрики стабилизатора для HUD/отладки. */
  get stabilizerMetrics(): StabilizerMetrics {
    return this.stabilizer.metrics;
  }

  async start(): Promise<void> {
    await this.mindar.start();
    this.started = true;
    this.running = true;
    // Пересчитываем размеры после запуска видео и обновляем pixelRatio.
    this.mindar.resize();
    this.startedAt = performance.now();
    this.lastAt = this.startedAt;
    this.scheduleFrame();
  }

  /** Приостановить/возобновить отрисовку и колбэки (например, вкладка скрыта). */
  setRenderEnabled(enabled: boolean): void {
    if (enabled && !this.renderEnabled) {
      // После паузы не тянем сглаживание через большой разрыв времени.
      this.stabilizer.reset();
    }
    this.renderEnabled = enabled;
    this.lastAt = performance.now();
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;

    if (this.started) {
      try {
        this.mindar.stop();
      } catch (error) {
        console.warn('[PosterAr] stop() завершился с ошибкой:', error);
      }
      this.started = false;
    }

    // MindAR не удаляет свои DOM-элементы — чистим контейнер целиком,
    // чтобы повторный запуск не оставлял дубликаты (canvas, video, CSS3D-слой).
    const renderer = this.mindar.renderer;
    renderer.dispose();
    renderer.forceContextLoss();
    this.mindar.container.replaceChildren();

    // UI из MindAR при каждом создании добавляет <style> в <head>,
    // даже когда встроенные оверлеи отключены. Удаляем только его стиль.
    for (const style of Array.from(document.head.querySelectorAll('style'))) {
      if (style.textContent?.includes('.mindar-ui-overlay')) style.remove();
    }

    // Отвязываем video, чтобы оставшийся resize-слушатель MindAR стал no-op.
    (this.mindar as unknown as { video: HTMLVideoElement | null }).video = null;
  }

  private scheduleFrame(): void {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.frame);
  }

  private readonly frame = (): void => {
    if (!this.running) return;
    this.scheduleFrame();

    const now = performance.now();
    if (!this.renderEnabled || document.hidden) {
      // Вкладка скрыта: не тратим батарею и не накапливаем dt.
      this.lastAt = now;
      return;
    }
    const dt = Math.min(0.05, Math.max(0, (now - this.lastAt) / 1000));
    this.lastAt = now;
    const elapsed = (now - this.startedAt) / 1000;

    // Сглаживаем позу якоря до обновления сцены и отрисовки.
    this.stabilizer.update(now);
    this.callbacks.onFrame?.(dt, elapsed);
    this.mindar.renderer.render(this.mindar.scene, this.mindar.camera);
  };
}

/** Удобный доступ к сцене для отладочной отрисовки. */
export function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh & {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) {
      for (const item of material) item.dispose();
    } else {
      material?.dispose();
    }
  });
  root.removeFromParent();
}
