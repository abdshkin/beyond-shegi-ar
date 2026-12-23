import './ui/styles.css';
import { TRACKING } from './app/config';
import { StateMachine } from './app/stateMachine';
import { PosterAr } from './ar/mindar';
import { createTrackingPrototype, type PrototypeRig } from './scene/prototype';
import { AppShell } from './ui/screens';
import { AppError, checkEnvironment, probeCamera } from './utils/environment';

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Не найден корневой контейнер #app');

const machine = new StateMachine();
const shell = new AppShell(root, {
  onStart: () => void startAr(),
  onStop: () => stopAr(),
});
machine.on((state) => shell.setState(state));

let ar: PosterAr | null = null;
let rig: PrototypeRig | null = null;
let starting = false;

/**
 * Запуск прототипа AR (этап 3):
 * проверки окружения → запрос камеры → MindAR → куб на якоре.
 * PLACEHOLDER: цель — тестовая карточка, пока нет poster.png.
 */
async function startAr(): Promise<void> {
  if (starting || ar) return;
  starting = true;
  machine.set('LOADING');
  shell.showArLayer();
  shell.showLoading();

  let session: PosterAr | null = null;

  try {
    const environmentError = checkEnvironment();
    if (environmentError) throw environmentError;

    // Получаем внятную ошибку доступа заранее; поток сразу освобождается.
    await probeCamera();

    session = new PosterAr({
      container: shell.arLayer,
      imageTargetSrc: TRACKING.targetSrc,
      onFound: () => shell.setFound(true),
      onLost: () => shell.setFound(false),
      onFrame: (dt, elapsed) => rig?.update(dt, elapsed),
    });
    ar = session;
    rig = createTrackingPrototype(session.anchor.group);

    await session.start();

    // Если за время запуска сессию успели остановить — не показываем сканирование.
    if (ar !== session) return;

    machine.set('SCANNING');
    shell.showScanning();
    // Маркер мог быть найден ещё до отрисовки оверлея.
    if (session.anchor.visible) shell.setFound(true);
  } catch (error) {
    console.error('[BEYOND] Не удалось запустить AR:', error);

    if (ar === session) ar = null;
    rig?.dispose();
    rig = null;
    session?.stop();

    shell.showError(error instanceof AppError ? error.code : 'AR_START_FAILED');
    machine.set('ERROR');
  } finally {
    starting = false;
  }
}

/** Остановка AR, освобождение камеры и возврат на стартовый экран. */
function stopAr(): void {
  const session = ar;
  ar = null;

  rig?.dispose();
  rig = null;
  session?.stop();

  shell.showStart();
  machine.set('START');
}

// Страница могла открыться сразу с ?debug=1 — пока только фиксируем параметр,
// отладочная отрисовка появится на этапе 4.
const debugMode = new URLSearchParams(window.location.search).get('debug') === '1';
if (debugMode) {
  document.documentElement.dataset.debug = '1';
}

// Освобождаем камеру при уходе со страницы (например, кнопка «Назад» в iOS).
window.addEventListener('pagehide', () => {
  if (ar) stopAr();
});
