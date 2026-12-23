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
   * PLACEHOLDER: фон для fallback-режима (без камеры). Пока здесь null —
   * рисуется процедурный макет-заглушка. После получения плаката положите
   * уменьшенный poster.png в public/targets/ и укажите './targets/poster.png'.
   */
  fallbackBoardTexture: null as string | null,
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
   * PLACEHOLDER: до получения assets-src/poster.png используется тестовая
   * карточка из примеров MindAR. После компиляции плаката заменить на './targets/poster.mind'.
   */
  targetSrc: './targets/PLACEHOLDER-card.mind',
  targetSrcIsPlaceholder: true,
  maxTrack: 1,
  // Сглаживание one-euro фильтра MindAR. Подбирается на реальных устройствах.
  filterMinCF: 0.0001,
  filterBeta: 1000,
  warmupTolerance: 5,
  missTolerance: 5,
} as const;

export const SCENE = {
  /**
   * PLACEHOLDER координат: кольцо-портал на макете плаката. После получения
   * финального poster.png сверить центр и радиусы с печатным кольцом.
   */
  portalCenter: { x: 0, y: 0.085, z: 0 },
  /** Внешний декоративный радиус кольца. */
  portalRadius: 0.405,
  /** Радиус «окна» портала (граница stencil-маски). */
  portalInnerRadius: 0.285,
  /** Высота линии горизонта внутри портала (локально от центра портала). */
  horizonLocalY: -0.075,
} as const;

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
