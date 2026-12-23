import './ui/styles.css';
import {
  STABILIZATION,
  TRACKING,
  type QualityTier,
  type StabilizationPreset,
} from './app/config';
import { StateMachine, type AppState } from './app/stateMachine';
import { PosterAr } from './ar/mindar';
import { FallbackViewer } from './ar/fallbackViewer';
import { Soundscape } from './audio/soundscape';
import {
  PosterExperience,
  type ExperienceCallbacks,
  type ShowPhase,
} from './scene/experience';
import { AppShell } from './ui/screens';
import { AppError, checkEnvironment, hasWebGL, probeCamera } from './utils/environment';
import { isMobileDevice } from './utils/misc';
import { QualityManager } from './utils/quality';

type Mode = 'ar' | 'fallback' | null;

interface DebugSnapshot {
  state: AppState;
  mode: Mode;
  phase: ShowPhase | null;
  timelineTime: number;
  timelineDuration: number;
  eagleClip: string | null;
  eagleClipDuration: number;
  portalOpen: number;
  idleBlend: number;
  tier: QualityTier | null;
  fps: number | null;
  dpr: number | null;
  canvasCount: number;
  videoCount: number;
  stabilizationPreset: StabilizationPreset | null;
  stabilizerPositionOffset: number;
  stabilizerRotationOffsetDeg: number;
  stabilizerActive: boolean;
  grassVisibility: number;
}

interface BeyondDebugApi {
  info(): DebugSnapshot;
  seek(seconds: number, pauseTimeline?: boolean): DebugSnapshot;
  forceQuality(tier: QualityTier): void;
  setStabilization(preset: StabilizationPreset): void;
  /** Только для отладки в консоли/тестах. */
  experience(): PosterExperience | null;
  setAutoRotate(enabled: boolean): void;
}

declare global {
  interface Window {
    __BEYOND_DEBUG__?: BeyondDebugApi;
  }
}

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Не найден корневой контейнер #app');

const params = new URLSearchParams(window.location.search);
const debugMode = params.get('debug') === '1';
// ?debug=1&clean=1 — API и HUD отладки доступны, но 3D-помощники и HUD скрыты
// (удобно для чистых скриншотов и записи демонстрации).
const showDebugUi = debugMode && params.get('clean') !== '1';
const qualityParam = params.get('quality');
const forcedQuality: QualityTier | null =
  qualityParam === 'high' || qualityParam === 'medium' || qualityParam === 'low' ? qualityParam : null;
const autoQuality = !forcedQuality;
const stabParam = params.get('stab');
const stabilizationPreset: StabilizationPreset =
  stabParam === 'off' || stabParam === 'soft' || stabParam === 'balanced' || stabParam === 'strong'
    ? stabParam
    : STABILIZATION.defaultPreset;
const mobile = isMobileDevice();

if (debugMode) document.documentElement.dataset.debug = '1';

const machine = new StateMachine();
const shell = new AppShell(root, {
  onStart: () => void startAr(),
  onFallback: () => void startFallback(),
  onStop: () => stopAr(),
  onFallbackRestart: () => restartFallback(),
  onFallbackExit: () => exitFallback(),
  onToggleMute: () => toggleMute(),
});
machine.on((state) => shell.setState(state));

let mode: Mode = null;
let arSession: PosterAr | null = null;
let arExperience: PosterExperience | null = null;
let arQuality: QualityManager | null = null;
let arShowStarted = false;
let fallbackViewer: FallbackViewer | null = null;
let sound: Soundscape | null = null;
let starting = false;
let sessionToken = 0;
let pausedByVisibility = false;

// ------------------------------------------------------------------ звук

function ensureSound(): Soundscape {
  if (!sound) {
    sound = new Soundscape();
    shell.setMuted(sound.isMuted);
  }
  return sound;
}

function disposeSound(): void {
  if (!sound) return;
  sound.dispose();
  sound = null;
}

function toggleMute(): void {
  const s = ensureSound();
  s.unlock();
  const muted = s.toggleMuted();
  shell.setMuted(muted);
}

// ------------------------------------------------------------------ колбэки сцены

function makeCallbacks(targetMode: 'ar' | 'fallback'): ExperienceCallbacks {
  return {
    onPhase: (phase) => {
      if (targetMode === 'ar') {
        if (mode !== 'ar') return;
        machine.set(phase);
        shell.setPhase(phase);
      } else {
        if (mode !== 'fallback') return;
        // В fallback состояние автомата остаётся FALLBACK, меняется только подпись фазы.
        shell.setPhase(phase);
      }
      updateDebugHud();
    },
    onCue: (cue) => {
      sound?.cue(cue);
    },
  };
}

// ------------------------------------------------------------------ AR

function handleArFound(): void {
  if (mode !== 'ar' || !arSession || !arExperience) return;

  if (!arShowStarted) {
    arShowStarted = true;
    shell.setLost(false);
    shell.setFound(true);
    sound?.startShow();
    arExperience.startShow();
    updateDebugHud();
    return;
  }

  // Возврат маркера после LOST: продолжаем с того же места.
  shell.setLost(false);
  shell.setFound(true);
  arExperience.resume();
  sound?.resume();
  const phase = arExperience.phase ?? 'AWAKENING';
  sound?.setPhase(phase);
  machine.set(phase);
  shell.setPhase(phase);
  updateDebugHud();
}

function handleArLost(): void {
  if (mode !== 'ar' || !arExperience || !arShowStarted) return;
  if (machine.state === 'LOST') return;
  const phase = arExperience.phase;
  if (!phase) return;
  arExperience.pause();
  sound?.pause();
  machine.set('LOST');
  shell.setLost(true);
  updateDebugHud();
}

async function startAr(): Promise<void> {
  if (starting || arSession || fallbackViewer) return;
  starting = true;
  const token = ++sessionToken;
  mode = 'ar';
  arShowStarted = false;

  // Аудиоконтекст разблокируем синхронно в обработчике жеста.
  const s = ensureSound();
  s.unlock();

  machine.set('LOADING');
  shell.showArLayer();
  shell.showLoading();
  shell.setPhase(null);

  let session: PosterAr | null = null;
  let experience: PosterExperience | null = null;
  let quality: QualityManager | null = null;

  try {
    const environmentError = checkEnvironment();
    if (environmentError) throw environmentError;

    // Получаем внятную ошибку доступа заранее; поток сразу освобождается.
    await probeCamera();
    if (token !== sessionToken) return;

    session = new PosterAr({
      container: shell.arLayer,
      imageTargetSrc: TRACKING.targetSrc,
      stabilizationPreset,
      onFound: () => handleArFound(),
      onLost: () => handleArLost(),
      onFrame: (dt, elapsed) => {
        arExperience?.update(dt, elapsed);
        arQuality?.frame(dt);
      },
    });

    const renderer = session.mindar.renderer;
    quality = new QualityManager(
      renderer,
      { mobile, auto: autoQuality, initial: forcedQuality ?? 'high' },
      (tier, dpr) => {
        experience?.applyQuality(tier, dpr);
      },
    );

    // Сцена добавляется в contentRoot — сглаженную дочернюю группу anchor.group.
    experience = await PosterExperience.create({
      root: session.contentRoot,
      renderer,
      camera: session.mindar.camera,
      mobile,
      debug: showDebugUi,
      callbacks: makeCallbacks('ar'),
    });

    if (token !== sessionToken) {
      experience.dispose();
      session.stop();
      return;
    }

    arSession = session;
    arExperience = experience;
    arQuality = quality;

    await session.start();
    if (token !== sessionToken || arSession !== session) return;

    machine.set('SCANNING');
    shell.showScanning();
    // Маркер мог быть найден ещё до отрисовки оверлея сканирования.
    if (session.anchor.visible) handleArFound();
    updateDebugHud();
  } catch (error) {
    console.error('[BEYOND] Не удалось запустить AR:', error);
    if (arSession === session) {
      arSession = null;
      arExperience = null;
      arQuality = null;
    }
    try {
      experience?.dispose();
    } catch (disposeError) {
      console.warn('[BEYOND] Ошибка очистки сцены:', disposeError);
    }
    try {
      session?.stop();
    } catch (stopError) {
      console.warn('[BEYOND] Ошибка остановки MindAR:', stopError);
    }
    if (token === sessionToken) {
      arShowStarted = false;
      mode = null;
      disposeSound();
      const code = error instanceof AppError ? error.code : 'AR_START_FAILED';
      shell.showError(code, hasWebGL() && code !== 'WEBGL_UNAVAILABLE');
      machine.set('ERROR');
    }
  } finally {
    starting = false;
  }
}

function stopAr(): void {
  sessionToken += 1;
  const session = arSession;
  const experience = arExperience;
  arSession = null;
  arExperience = null;
  arQuality = null;
  arShowStarted = false;

  try {
    experience?.dispose();
  } catch (error) {
    console.warn('[BEYOND] Ошибка очистки сцены:', error);
  }
  try {
    session?.stop();
  } catch (error) {
    console.warn('[BEYOND] Ошибка остановки MindAR:', error);
  }
  disposeSound();

  mode = null;
  machine.set('START');
  shell.showStart();
  updateDebugHud();
}

// ------------------------------------------------------------------ fallback

async function startFallback(): Promise<void> {
  if (starting || arSession || fallbackViewer) return;
  starting = true;
  const token = ++sessionToken;
  mode = 'fallback';

  const s = ensureSound();
  s.unlock();

  shell.hideError();
  machine.set('FALLBACK');
  shell.showFallback();

  try {
    if (!hasWebGL()) throw new AppError('WEBGL_UNAVAILABLE');
    const viewer = await FallbackViewer.create({
      container: shell.fallbackStage,
      mobile,
      debug: showDebugUi,
      initialQuality: forcedQuality ?? 'high',
      autoQuality,
      callbacks: makeCallbacks('fallback'),
    });
    if (token !== sessionToken || mode !== 'fallback') {
      viewer.dispose();
      return;
    }
    fallbackViewer = viewer;
    s.startShow();
    viewer.start(true);
    shell.setPhase('AWAKENING');
    updateDebugHud();
  } catch (error) {
    console.error('[BEYOND] Не удалось запустить режим без камеры:', error);
    if (token === sessionToken) {
      const viewer = fallbackViewer;
      fallbackViewer = null;
      try {
        viewer?.dispose();
      } catch {
        // уже очищено
      }
      mode = null;
      disposeSound();
      const code = error instanceof AppError ? error.code : 'FALLBACK_FAILED';
      shell.showError(code, false);
      machine.set('ERROR');
    }
  } finally {
    starting = false;
  }
}

function restartFallback(): void {
  if (mode !== 'fallback' || !fallbackViewer) return;
  shell.setPhase('AWAKENING');
  sound?.startShow();
  fallbackViewer.restart();
  updateDebugHud();
}

function exitFallback(): void {
  sessionToken += 1;
  const viewer = fallbackViewer;
  fallbackViewer = null;
  try {
    viewer?.dispose();
  } catch (error) {
    console.warn('[BEYOND] Ошибка очистки fallback-сцены:', error);
  }
  disposeSound();
  mode = null;
  machine.set('START');
  shell.showStart();
  updateDebugHud();
}

// ------------------------------------------------------------------ видимость вкладки

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (mode === 'ar' && arSession) {
      arSession.setRenderEnabled(false);
      if (arShowStarted && machine.state !== 'LOST') {
        arExperience?.pause();
        sound?.pause();
        pausedByVisibility = true;
      }
    } else if (mode === 'fallback' && fallbackViewer) {
      fallbackViewer.pause();
      sound?.pause();
      pausedByVisibility = true;
    }
    return;
  }

  if (mode === 'ar' && arSession) {
    arSession.setRenderEnabled(true);
    if (pausedByVisibility && machine.state !== 'LOST' && arExperience) {
      arExperience.resume();
      sound?.resume();
    }
    pausedByVisibility = false;
  } else if (mode === 'fallback' && fallbackViewer) {
    if (pausedByVisibility) {
      fallbackViewer.resume();
      sound?.resume();
    }
    pausedByVisibility = false;
  } else {
    pausedByVisibility = false;
  }
});

// Освобождаем камеру/рендерер при уходе со страницы (например, кнопка «Назад» в iOS).
window.addEventListener('pagehide', () => {
  if (mode === 'ar') stopAr();
  else if (mode === 'fallback') exitFallback();
});

// ------------------------------------------------------------------ отладка (?debug=1)

function collectDebug(): DebugSnapshot {
  const experience = arExperience ?? fallbackViewer?.experienceRef ?? null;
  const info = experience?.debugInfo() ?? null;
  const fb = fallbackViewer?.debugInfo() ?? null;
  const stab = arSession?.stabilizerMetrics ?? null;
  return {
    state: machine.state,
    mode,
    phase: info?.phase ?? null,
    timelineTime: info?.timelineTime ?? 0,
    timelineDuration: info?.timelineDuration ?? 0,
    eagleClip: info?.eagleClip ?? null,
    eagleClipDuration: info?.eagleClipDuration ?? 0,
    portalOpen: info?.portalOpen ?? 0,
    idleBlend: info?.idleBlend ?? 0,
    tier: arQuality?.tier ?? fb?.tier ?? null,
    fps: arQuality?.fps ?? fb?.fps ?? null,
    dpr: arQuality?.dpr ?? fb?.dpr ?? null,
    canvasCount: shell.arLayer.querySelectorAll('canvas').length,
    videoCount: shell.arLayer.querySelectorAll('video').length,
    stabilizationPreset: stab?.preset ?? null,
    stabilizerPositionOffset: stab?.positionOffset ?? 0,
    stabilizerRotationOffsetDeg: stab?.rotationOffsetDeg ?? 0,
    stabilizerActive: stab?.active ?? false,
    grassVisibility: info?.grassVisibility ?? 0,
  };
}

function updateDebugHud(): void {
  if (!debugMode) return;
  const info = collectDebug();
  const lines = [
    `state ${info.state} · mode ${info.mode ?? '-'} · phase ${info.phase ?? '-'}`,
    `t ${info.timelineTime.toFixed(2)} / ${info.timelineDuration.toFixed(1)} s · portal ${info.portalOpen.toFixed(2)} · idle ${info.idleBlend.toFixed(2)} · grass ${info.grassVisibility.toFixed(2)}`,
    `eagle ${info.eagleClip ?? '-'} (${info.eagleClipDuration.toFixed(2)} s) · quality ${info.tier ?? '-'} dpr ${info.dpr?.toFixed(2) ?? '-'} fps ${info.fps?.toFixed(1) ?? '-'}`,
    `stab ${info.stabilizationPreset ?? '-'} · dP ${info.stabilizerPositionOffset.toFixed(4)} · dR ${info.stabilizerRotationOffsetDeg.toFixed(2)}°${info.stabilizerActive ? '' : ' (off)'}`,
  ];
  shell.setDebugText(lines.join('\n'));
}

if (showDebugUi) {
  shell.showDebugHud(true);
}

if (debugMode) {
  window.setInterval(updateDebugHud, 250);
  window.__BEYOND_DEBUG__ = {
    info: () => collectDebug(),
    seek: (seconds: number, pauseTimeline = false) => {
      const experience = arExperience ?? fallbackViewer?.experienceRef ?? null;
      if (experience) {
        experience.seek(seconds, pauseTimeline);
        if (experience.phase) {
          shell.setPhase(experience.phase);
          if (mode === 'ar') machine.set(experience.phase);
        }
      }
      updateDebugHud();
      return collectDebug();
    },
    forceQuality: (tier: QualityTier) => {
      arQuality?.force(tier);
      fallbackViewer?.forceQuality(tier);
      updateDebugHud();
    },
    setStabilization: (preset: StabilizationPreset) => {
      arSession?.setStabilizationPreset(preset);
      updateDebugHud();
    },
    experience: () => arExperience ?? fallbackViewer?.experienceRef ?? null,
    setAutoRotate: (enabled: boolean) => {
      fallbackViewer?.setAutoRotate(enabled);
    },
  };
}
