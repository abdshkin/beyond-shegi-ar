/**
 * Единая конфигурация сцены и приложения.
 * Координаты — в единицах плаката: ширина = 1, высота ≈ 1.414 (A3),
 * начало координат в центре плаката, +X вправо, +Y вверх, +Z к зрителю.
 */
export const POSTER = {
  /** Ширина маркера в мировых единицах MindAR. */
  width: 1,
  /** A3: 420 / 297 = 1.4141. */
  aspect: 420 / 297,
  height: 420 / 297,
  /**
   * Фон для fallback-режима (без камеры): уменьшенная копия финального
   * плаката public/targets/poster.png (1240×1754). Если файл недоступен
   * или здесь null — рисуется процедурный макет-заглушка (PLACEHOLDER).
   */
  fallbackBoardTexture: './targets/poster.png' as string | null,
} as const;

export const APP = {
  title: 'BEYOND: ШЕГІ',
  sloganKz: 'Өткеннен — болашаққа',
  sloganRu: 'Из прошлого — в будущее',
  taglineRu: 'Оживший плакат',
  taglineKz: 'Жанданған плакат',
  event: 'Digital Kazakhstan 2026',
  experience: 'AR Experience',
} as const;

export const TRACKING = {
  /**
   * Финальный маркер, скомпилированный из assets-src/poster.png (2480×3508)
   * официальным компилятором MindAR. При любом изменении плаката перекомпилировать!
   */
  targetSrc: './targets/poster.mind',
  targetSrcIsPlaceholder: false,
  maxTrack: 1,
  // Сглаживание one-euro фильтра MindAR. Подбирается на реальных устройствах.
  filterMinCF: 0.0001,
  filterBeta: 1000,
  warmupTolerance: 5,
  missTolerance: 5,
} as const;

export const SCENE = {
  /**
   * Координаты кольца-портала на плакате BEYOND: ШЕГІ (в единицах ширины
   * плаката = 1). Согласованы с дизайном assets-src/poster.png: при
   * изменении положения кольца в макете обновить и эти значения.
   */
  portalCenter: { x: 0, y: 0.085, z: 0 },
  /** Внешний декоративный радиус кольца. */
  portalRadius: 0.405,
  /** Радиус «окна» портала (граница stencil-маски). */
  portalInnerRadius: 0.285,
  /** Высота линии горизонта внутри портала (локально от центра портала). */
  horizonLocalY: -0.075,
  /**
   * Трава прячется, когда зритель смотрит на плакат снизу вверх.
   * Порог по высоте камеры в локальных координатах плаката (1 = ширина
   * плаката, 0 = центр плаката): при y <= hideBelowY трава полностью скрыта,
   * при y >= showAboveY видна полностью, между — плавно «уходит в землю».
   */
  grassView: {
    hideBelowY: -0.3,
    showAboveY: -0.1,
    smoothingSeconds: 0.1,
  },
} as const;

export type StabilizationPreset = 'off' | 'soft' | 'balanced' | 'strong';

export interface StabilizationTuning {
  /** Частота среза one-euro в покое (Гц): меньше — сильнее гасится дрожание. */
  positionMinCutoff: number;
  /** Прибавка частоты среза на единицу скорости (единицы плаката/с). */
  positionBeta: number;
  /** Частота среза поворота в покое (Гц). */
  rotationMinCutoff: number;
  /** Прибавка частоты среза поворота на рад/с. */
  rotationBeta: number;
  /** Частота среза масштаба (Гц). */
  scaleMinCutoff: number;
  /** Скачок положения (единицы плаката), после которого фильтр мгновенно «прилипает». */
  snapDistance: number;
  /** Скачок поворота (рад), после которого фильтр мгновенно «прилипает». */
  snapAngle: number;
}

/**
 * Внешняя стабилизация позы якоря поверх one-euro фильтра MindAR.
 * Работает только с дочерней группой внутри anchor.group; камера MindAR
 * не изменяется. Пресет по умолчанию можно переопределить через ?stab=...
 */
export const STABILIZATION: {
  defaultPreset: StabilizationPreset;
  presets: Record<Exclude<StabilizationPreset, 'off'>, StabilizationTuning>;
  /** Частота среза фильтра производной (Гц). */
  dCutoff: number;
  maxDeltaSeconds: number;
  minDeltaSeconds: number;
} = {
  defaultPreset: 'balanced',
  presets: {
    soft: {
      positionMinCutoff: 0.85,
      positionBeta: 8,
      rotationMinCutoff: 0.55,
      rotationBeta: 4,
      scaleMinCutoff: 0.6,
      snapDistance: 0.35,
      snapAngle: 0.55,
    },
    balanced: {
      positionMinCutoff: 0.55,
      positionBeta: 8,
      rotationMinCutoff: 0.32,
      rotationBeta: 3.5,
      scaleMinCutoff: 0.4,
      snapDistance: 0.3,
      snapAngle: 0.5,
    },
    strong: {
      positionMinCutoff: 0.28,
      positionBeta: 7,
      rotationMinCutoff: 0.18,
      rotationBeta: 3.0,
      scaleMinCutoff: 0.25,
      snapDistance: 0.28,
      snapAngle: 0.45,
    },
  },
  dCutoff: 1.0,
  maxDeltaSeconds: 0.05,
  minDeltaSeconds: 1 / 240,
};

export const EAGLE = {
  modelUrl: './models/eagle.glb',
  /** Замедление штатной анимации модели (только AnimationMixer, не полёт). */
  animationSpeed: 0.25,
  /** Имя клипа из файла animated_eagle.glb (проверено на этапе 1). */
  clipName: 'motion4',
  /** Размах крыльев в единицах плаката после нормализации модели. */
  wingspan: 0.48,
  /**
   * Длина перекрытия на стыке цикла (в секундах клипа). Клип motion4
   * замыкается не идеально (≈6,65°), поэтому хвост и начало плавно
   * перекрещиваются двумя действиями AnimationMixer.
   */
  loopCrossfadeClipSeconds: 1.5,
  /** Скорость облёта кольца в IDLE, рад/с. */
  idleOrbitSpeed: 0.42,
  /** Начальный угол орбиты IDLE (рад). */
  idleStartAngle: 0.6,
} as const;

export const TIMELINE = {
  /** Полная длительность основного таймлайна, с. */
  total: 18,
  /** Метки фаз (с). */
  marks: {
    awakening: 0.001,
    portal: 4,
    eagle: 8,
    newWorld: 13.5,
    idle: 17.98,
  },
} as const;

export const AUDIO = {
  masterVolume: 0.55,
} as const;

export const QUALITY = {
  /** Потолок pixelRatio на телефонах. */
  maxPixelRatioMobile: 1.5,
  maxPixelRatioDesktop: 2,
  /** Всего частиц: искры вокруг плаката + огоньки внутри портала. */
  particlesMobile: 700,
  particlesDesktop: 2000,
  sparksMobile: 520,
  sparksDesktop: 1500,
  motesMobile: 180,
  motesDesktop: 500,
  bladesMobile: 650,
  bladesDesktop: 1500,
  /** Порог FPS, ниже которого автоматически снижается качество. */
  lowFpsThreshold: 26,
  /** Порог FPS для возврата к высокому качеству. */
  highFpsThreshold: 52,
  /** Окно замера FPS, с. */
  sampleSeconds: 1.6,
} as const;

export type QualityTier = 'high' | 'medium' | 'low';
