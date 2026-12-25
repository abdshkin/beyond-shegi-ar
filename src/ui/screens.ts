import { TRACKING } from '../app/config';
import type { AppState } from '../app/stateMachine';
import type { ShowPhase } from '../scene/experience';
import type { ErrorCode } from '../utils/environment';

export interface ShellHandlers {
  onStart: () => void;
  onFallback: () => void;
  onStop: () => void;
  onFallbackRestart: () => void;
  onFallbackExit: () => void;
  onToggleMute: () => void;
}

interface ErrorCopy {
  titleRu: string;
  titleKz: string;
  textRu: string;
  textKz: string;
}

interface PhaseCopy {
  ru: string;
  kz: string;
  descRu: string;
  descKz: string;
}

const PHASE_COPY: Record<ShowPhase, PhaseCopy> = {
  AWAKENING: {
    ru: 'Кольцо пробуждается',
    kz: 'Сақина оянуда',
    descRu: 'Орнамент загорается, искры собираются вокруг портала.',
    descKz: 'Орнамент жанады, ұшқындар портал айналасына жиналады.',
  },
  PORTAL: {
    ru: 'Портал открывается',
    kz: 'Портал ашылуда',
    descRu: 'За кольцом рождается новый мир: степь и город будущего.',
    descKz: 'Сақинаның ар жағында жаңа әлем туады: дала мен болашақ қаласы.',
  },
  EAGLE: {
    ru: 'Беркут выходит из портала',
    kz: 'Бүркіт порталдан шығуда',
    descRu: 'Беркут расправляет крылья и вылетает из кольца.',
    descKz: 'Бүркіт қанатын керіп, сақинадан ұшып шығады.',
  },
  NEW_WORLD: {
    ru: 'Новый мир оживает',
    kz: 'Жаңа әлем жандануда',
    descRu: 'Город загорается огнями, степь дышит, беркут парит над плакатом.',
    descKz: 'Қала шамдары жанады, дала тыныстайды, бүркіт плакат үстінде қалықтайды.',
  },
  IDLE: {
    ru: 'Смотрите: плакат живёт',
    kz: 'Қараңыз: плакат тірі',
    descRu: 'Можно двигать телефон и рассматривать сцену с разных сторон.',
    descKz: 'Телефонды қозғап, сахнаны әр жақтан көруге болады.',
  },
};

const ERROR_COPY: Record<ErrorCode, ErrorCopy> = {
  IN_APP_BROWSER: {
    titleRu: 'Откройте страницу в обычном браузере',
    titleKz: 'Бетті қарапайым браузерде ашыңыз',
    textRu:
      'Встроенный браузер соцсети или мессенджера может блокировать камеру. Нажмите «⋯» → «Открыть в браузере» (Chrome или Safari).',
    textKz:
      'Әлеуметтік желі немесе мессенджердің ішкі браузері камераны бұғаттауы мүмкін. «⋯» → «Браузерде ашу» (Chrome немесе Safari) түймесін басыңыз.',
  },
  INSECURE_CONTEXT: {
    titleRu: 'Нужен защищённый адрес HTTPS',
    titleKz: 'Қауіпсіз HTTPS мекенжайы қажет',
    textRu:
      'Камера в браузере открывается только по HTTPS. Откройте сайт по ссылке https://… или запустите его на localhost.',
    textKz:
      'Браузерде камера тек HTTPS арқылы ашылады. Сайтты https://… сілтемесімен ашыңыз немесе localhost-та іске қосыңыз.',
  },
  WEBGL_UNAVAILABLE: {
    titleRu: 'Браузер не поддерживает WebGL',
    titleKz: 'Браузер WebGL-ді қолдамайды',
    textRu: 'Обновите браузер или включите аппаратное ускорение в его настройках.',
    textKz: 'Браузерді жаңартыңыз немесе оның параметрлерінде аппараттық жеделдетуді қосыңыз.',
  },
  CAMERA_UNSUPPORTED: {
    titleRu: 'Браузер не умеет работать с камерой',
    titleKz: 'Браузер камерамен жұмыс істей алмайды',
    textRu: 'Откройте страницу в актуальной версии Chrome, Safari или Firefox.',
    textKz: 'Бетті Chrome, Safari немесе Firefox-тың өзекті нұсқасында ашыңыз.',
  },
  CAMERA_DENIED: {
    titleRu: 'Нет доступа к камере',
    titleKz: 'Камераға рұқсат жоқ',
    textRu:
      'Разрешите камеру для этого сайта в настройках браузера и нажмите «Повторить».',
    textKz:
      'Браузер параметрлерінде осы сайтқа камераға рұқсат беріп, «Қайталау» түймесін басыңыз.',
  },
  CAMERA_NOT_FOUND: {
    titleRu: 'Камера не найдена',
    titleKz: 'Камера табылмады',
    textRu: 'Подключите камеру или откройте страницу на телефоне.',
    textKz: 'Камераны қосыңыз немесе бетті телефоннан ашыңыз.',
  },
  CAMERA_BUSY: {
    titleRu: 'Камера занята другим приложением',
    titleKz: 'Камераны басқа қосымша алып тұр',
    textRu: 'Закройте другое приложение или вкладку с камерой и нажмите «Повторить».',
    textKz: 'Камераны пайдаланып тұрған қосымшаны немесе қойындыны жауып, «Қайталау» түймесін басыңыз.',
  },
  CAMERA_FAILED: {
    titleRu: 'Не удалось включить камеру',
    titleKz: 'Камераны қосу мүмкін болмады',
    textRu: 'Проверьте разрешение для камеры и попробуйте ещё раз.',
    textKz: 'Камера рұқсатын тексеріп, қайталап көріңіз.',
  },
  AR_START_FAILED: {
    titleRu: 'Не удалось запустить AR-сцену',
    titleKz: 'AR сахнасын іске қосу мүмкін болмады',
    textRu: 'Обновите страницу или откройте её в другом браузере. Можно посмотреть плакат без камеры.',
    textKz: 'Бетті жаңартыңыз немесе басқа браузерде ашыңыз. Плакатты камерасыз да көруге болады.',
  },
  FALLBACK_FAILED: {
    titleRu: 'Не удалось запустить 3D-просмотр',
    titleKz: '3D көріністі іске қосу мүмкін болмады',
    textRu: 'Обновите страницу и попробуйте ещё раз. Для AR-режима откройте сайт по HTTPS и разрешите камеру.',
    textKz: 'Бетті жаңартып, қайталап көріңіз. AR режимі үшін сайтты HTTPS арқылы ашып, камераға рұқсат беріңіз.',
  },
};

const PLACEHOLDER = TRACKING.targetSrcIsPlaceholder;

const TEXTS = {
  scanningRu: PLACEHOLDER ? 'Ищем тестовую карточку <em>PLACEHOLDER</em>' : 'Ищем плакат',
  scanningKz: PLACEHOLDER ? 'PLACEHOLDER сынақ картасын іздеудеміз' : 'Плакатты іздеудеміз',
  foundRu: PLACEHOLDER ? 'Тестовая карточка найдена' : 'Плакат найден',
  foundKz: PLACEHOLDER ? 'Сынақ картасы табылды' : 'Плакат табылды',
  lostRu: PLACEHOLDER ? 'Карточка потеряна из виду' : 'Плакат потерян из виду',
  lostKz: PLACEHOLDER ? 'Карточка көзден таса болды' : 'Плакат көзден таса болды',
  hintScanRu: PLACEHOLDER
    ? 'Наведите камеру на тестовую карточку PLACEHOLDER — она открыта на стартовом экране или во второй вкладке.'
    : 'Наведите камеру на плакат целиком: кольцо должно оказаться в рамке.',
  hintScanKz: PLACEHOLDER
    ? 'PLACEHOLDER сынақ картасын камераға бағыттаңыз — ол бастапқы экранда немесе екінші қойындыда ашық.'
    : 'Камераны плакатқа толық бағыттаңыз: сақина раманың ішінде болуы керек.',
  hintFoundRu: PLACEHOLDER
    ? 'Держите карточку в кадре — представление начнётся само и продлится около 18 секунд.'
    : 'Держите плакат в кадре — представление начнётся само и продлится около 18 секунд.',
  hintFoundKz: PLACEHOLDER
    ? 'Карточканы кадрда ұстаңыз — көрініс өзі басталып, шамамен 18 секундға созылады.'
    : 'Плакатты кадрда ұстаңыз — көрініс өзі басталып, шамамен 18 секундға созылады.',
  hintLostRu: PLACEHOLDER
    ? 'Наведите камеру на карточку снова — представление продолжится с того же места.'
    : 'Наведите камеру на плакат снова — представление продолжится с того же места.',
  hintLostKz: PLACEHOLDER
    ? 'Камераны карточкаға қайта бағыттаңыз — көрініс сол жерден жалғасады.'
    : 'Камераны плакатқа қайта бағыттаңыз — көрініс сол жерден жалғасады.',
  hintPhaseRu: 'Можно отойти на шаг, чтобы плакат поместился в кадр целиком.',
  hintPhaseKz: 'Плакат кадрға толық сыйуы үшін бір қадам артқа шегінуге болады.',
  muteOnTitle: 'Дыбыс қосулы',
  muteOnSmall: 'Звук включён',
  muteOffTitle: 'Дыбыс өшірулі',
  muteOffSmall: 'Звук выключен',
  muteIconOn: '♪',
  muteIconOff: '×',
};

const TEAMPLATE_START = /* html */ `
<div class="app" data-state="START">
  <div class="ar-layer" data-role="ar-layer" hidden></div>
  <div class="hud-frame" aria-hidden="true"><i></i><i></i><i></i><i></i></div>

  <section class="start-screen" data-role="start-screen" aria-labelledby="hero-title">
    <header class="topline">
      <div class="topline__sys"><span class="topline__tick" aria-hidden="true"></span>SYS//BEYOND-2026</div>
      <div class="topline__badge"><span class="topline__dot" aria-hidden="true"></span>AR-02 · ONLINE</div>
    </header>

    <div class="hero">
      <img
        class="hero__emblem"
        src="./ui/emblem.png"
        alt=""
        aria-hidden="true"
        width="1500"
        height="420"
        decoding="async"
      />
      <p class="hero__eyebrow">// ОЖИВШИЙ ПЛАКАТ <span aria-hidden="true">·</span> ЖАНДАНҒАН ПЛАКАТ</p>
      <h1 class="hero__title" id="hero-title" aria-label="BEYOND: ШЕГІ">
        <img
          class="hero__title-top"
          src="./ui/title-beyond.png"
          alt=""
          aria-hidden="true"
          width="678"
          height="125"
          decoding="async"
        />
        <img
          class="hero__title-bottom"
          src="./ui/title-shegi.png"
          alt=""
          aria-hidden="true"
          width="762"
          height="226"
          decoding="async"
        />
      </h1>
      <p class="hero__slogan-kz" lang="kk">Өткеннен — болашаққа</p>
      <p class="hero__slogan-ru">Из прошлого — в будущее</p>
    </div>

    <section class="error-panel" data-role="error-panel" role="alert" hidden>
      <div class="error-panel__icon" aria-hidden="true">!</div>
      <div class="error-panel__body">
        <h2 class="error-panel__title">
          <span data-role="error-title-ru"></span>
          <small lang="kk" data-role="error-title-kz"></small>
        </h2>
        <p class="error-panel__text" data-role="error-text-ru"></p>
        <p class="error-panel__text error-panel__text--kz" lang="kk" data-role="error-text-kz"></p>
        <p class="error-panel__code" data-role="error-code"></p>
        <div class="error-panel__actions">
          <button class="btn btn--primary btn--compact" data-role="retry" type="button">
            <span class="btn__label"><span>Қайталау</span><small>Повторить</small></span>
          </button>
          <button class="btn btn--ghost btn--compact" data-role="error-fallback" type="button" hidden>
            <span class="btn__label"><span>Камерасыз көру</span><small>Без камеры</small></span>
          </button>
          <button class="btn btn--ghost btn--compact" data-role="dismiss-error" type="button">
            <span class="btn__label"><span>Жабу</span><small>Закрыть</small></span>
          </button>
        </div>
      </div>
    </section>

    <section class="action-card" aria-label="Запуск AR">
      <div class="action-card__head">
        <span>// AR PORTAL SYSTEM</span>
        <span>READY · 100%</span>
      </div>
      <div class="stripe-line" aria-hidden="true"></div>
      <div class="action-card__intro">
        <p class="action-card__lead">
          <strong>Смотрите, как плакат оживает.</strong>
          Разрешите камеру и наведите телефон на плакат: кольцо станет порталом, из которого вылетит беркут.
        </p>
        <p class="action-card__lead-kz" lang="kk">
          Камераға рұқсат беріп, телефонды плакатқа бағыттаңыз: сақина порталға айналып, одан бүркіт ұшып шығады.
        </p>
      </div>

      <button class="btn btn--primary" data-role="start" type="button">
        <span class="btn__star" aria-hidden="true">✦</span>
        <span class="btn__label"><span>AR іске қосу</span><small>Запустить AR</small></span>
      </button>

      <button class="btn btn--ghost btn--fallback" data-role="fallback-start" type="button">
        <span class="btn__play" aria-hidden="true">▶</span>
        <span class="btn__label"><span>Камерасыз көру</span><small>Смотреть без камеры</small></span>
      </button>

      <p class="action-card__note">
        Звук включится только после нажатия. Кадры камеры никуда не отправляются и не сохраняются.
      </p>

      <details class="test-card" data-role="test-card" ${PLACEHOLDER ? '' : 'hidden'}>
        <summary>
          <span class="tag">PLACEHOLDER</span>
          <span>Тестовая карточка вместо плаката</span>
          <span class="test-card__chevron" aria-hidden="true">⌄</span>
        </summary>
        <div class="test-card__body">
          <p>
            Финального <code>poster.png</code> пока нет, поэтому прототип распознаёт
            тестовую карточку MindAR. <strong>Это не плакат.</strong>
            Откройте PNG на другом экране или распечатайте.
          </p>
          <a
            class="test-card__image-link"
            href="./targets/PLACEHOLDER-card.png"
            target="_blank"
            rel="noopener"
          >
            <img
              src="./targets/PLACEHOLDER-card.png"
              alt="PLACEHOLDER: тестовая карточка MindAR для проверки трекинга"
              loading="lazy"
              decoding="async"
            />
          </a>
          <a
            class="test-card__link"
            href="./targets/PLACEHOLDER-card.png"
            target="_blank"
            rel="noopener"
          >
            Открыть карточку в новой вкладке ↗
          </a>
        </div>
      </details>
    </section>

    <footer class="footer">
      <span>Digital Kazakhstan 2026</span>
      <button class="footer__link" data-role="about-open" type="button">
        О проекте <span lang="kk">· Жоба туралы</span>
      </button>
    </footer>
  </section>

  <div class="ar-loading" data-role="ar-loading" role="status" aria-live="polite" hidden>
    <div class="ar-loading__badge">// PORTAL LINK · LOADING</div>
    <div class="ar-loading__spinner" aria-hidden="true"></div>
    <div class="loading-bar" aria-hidden="true"><i></i></div>
    <p class="ar-loading__ru">Запрашиваем камеру и готовим сцену…</p>
    <p class="ar-loading__kz" lang="kk">Камера сұранып, сахна дайындалуда…</p>
  </div>

  <div class="scan-ui" data-role="scan-ui" data-found="false" data-lost="false" data-phase="false" hidden>
    <div class="scan-ui__top">
      <div class="status-pill" role="status" aria-live="polite">
        <span class="status-pill__dot" aria-hidden="true"></span>
        <span class="status-pill__text" data-role="status-text"></span>
      </div>
      <div class="phase-pill" data-role="phase-pill" hidden>
        <span class="phase-pill__dot" aria-hidden="true"></span>
        <span class="phase-pill__text">
          <span data-role="phase-ru"></span>
          <small lang="kk" data-role="phase-kz"></small>
        </span>
      </div>
    </div>

    <div class="scan-frame" aria-hidden="true">
      <i class="corner corner--tl"></i>
      <i class="corner corner--tr"></i>
      <i class="corner corner--bl"></i>
      <i class="corner corner--br"></i>
      <div class="scan-frame__glow"></div>
      <div class="scan-frame__line"></div>
    </div>

    <div class="scan-ui__bottom">
      <div class="hint-card">
        <p class="hint-card__ru" data-role="hint-ru"></p>
        <p class="hint-card__kz" lang="kk" data-role="hint-kz"></p>
      </div>
      <div class="scan-controls">
        <button class="btn btn--ghost btn--compact mute-toggle" data-role="mute-toggle" type="button">
          <span class="mute-toggle__icon" aria-hidden="true" data-role="mute-icon">♪</span>
          <span class="btn__label">
            <span data-role="mute-title">Дыбыс қосулы</span>
            <small data-role="mute-small">Звук включён</small>
          </span>
        </button>
        <button class="btn btn--ghost btn--stop" data-role="stop" type="button">
          <span class="btn__label"><span>Тоқтату</span><small>Остановить</small></span>
        </button>
      </div>
    </div>
  </div>

  <section class="fallback-ui" data-role="fallback-ui" aria-label="Просмотр без камеры" hidden>
    <div class="fallback-stage" data-role="fallback-stage"></div>
    <div class="fallback-shade" aria-hidden="true"></div>
    <div class="fallback-top">
      <div class="fallback-badge">
        <span class="tag">FALLBACK</span>
        <span class="fallback-badge__text">Камерасыз · Без камеры</span>
      </div>
      <div class="fallback-phase" role="status" aria-live="polite">
        <p class="fallback-phase__ru" data-role="fallback-phase-ru"></p>
        <p class="fallback-phase__kz" lang="kk" data-role="fallback-phase-kz"></p>
      </div>
    </div>
    <div class="fallback-bottom">
      <p class="fallback-desc" data-role="fallback-desc-ru"></p>
      <p class="fallback-desc fallback-desc--kz" lang="kk" data-role="fallback-desc-kz"></p>
      <div class="fallback-controls">
        <button class="btn btn--ghost btn--compact" data-role="fallback-restart" type="button">
          <span class="btn__label"><span>Қайта бастау</span><small>Заново</small></span>
        </button>
        <button class="btn btn--ghost btn--compact mute-toggle" data-role="mute-toggle" type="button">
          <span class="mute-toggle__icon" aria-hidden="true" data-role="mute-icon">♪</span>
          <span class="btn__label">
            <span data-role="mute-title">Дыбыс қосулы</span>
            <small data-role="mute-small">Звук включён</small>
          </span>
        </button>
        <button class="btn btn--ghost btn--compact" data-role="fallback-exit" type="button">
          <span class="btn__label"><span>Шығу</span><small>Выйти</small></span>
        </button>
      </div>
    </div>
  </section>

  <div class="modal" data-role="about-modal" role="dialog" aria-modal="true" aria-labelledby="about-title" hidden>
    <div class="modal__backdrop" data-role="about-backdrop"></div>
    <div class="modal__panel" role="document">
      <button class="modal__close" data-role="about-close" type="button" aria-label="Закрыть окно «О проекте»">×</button>
      <p class="modal__eyebrow">SYS//BEYOND-2026 · ABOUT</p>
      <h2 class="modal__title" id="about-title">О проекте <small lang="kk">Жоба туралы</small></h2>
      <div class="modal__scroll">
        <p>
          <strong>BEYOND: ШЕГІ</strong> — интерактивный плакат-портал. Наведите камеру на плакат
          (или включите режим без камеры), чтобы орнамент ожил, кольцо открыло портал в степь
          и город будущего, а из портала вылетел беркут — символ свободы и связи времён.
        </p>
        <p lang="kk">
          <strong>BEYOND: ШЕГІ</strong> — интерактивті плакат-портал. Орнамент жанданып, сақина
          дала мен болашақ қаласына портал ашып, одан бостандық пен ұрпақтар байланысының
          символы — бүркіт ұшып шығуы үшін камераны плакатқа бағыттаңыз (немесе камерасыз режимді қосыңыз).
        </p>
        <h3>Как это работает <small lang="kk">Қалай жұмыс істейді</small></h3>
        <ul>
          <li><strong>С камерой:</strong> откройте сайт по HTTPS, разрешите камеру и наведите телефон на плакат. Камера полностью принадлежит MindAR — приложение не двигает её вручную.</li>
          <li><strong>Без камеры:</strong> тот же сценарий и звук в отдельном 3D-просмотре; сцену можно вращать пальцем или мышью.</li>
          <li><strong>Звук</strong> синтезируется в браузере (Web Audio API) и включается только после нажатия кнопки.</li>
        </ul>
        ${
          PLACEHOLDER
            ? `<div class="modal__notice">
          <span class="tag">PLACEHOLDER</span>
          <p>Демо-версия использует тестовую карточку MindAR вместо плаката: финальный <code>poster.png</code> ещё не добавлен. Все временные заглушки перечислены в README проекта.</p>
        </div>`
            : ''
        }
        <h3>Конфиденциальность <small lang="kk">Құпиялылық</small></h3>
        <p>
          Видео с камеры обрабатывается только на устройстве и никуда не отправляется и не сохраняется.
          Регистрации, аналитики и рекламы нет. Настройка звука хранится локально в браузере.
        </p>
        <h3>Авторы и лицензии <small lang="kk">Авторлар мен лицензиялар</small></h3>
        <ul class="modal__credits">
          <li>Модель беркута <em>animated EAGLE</em> — Asim3d, лицензия CC BY 4.0 (Sketchfab).</li>
          <li>MindAR 1.2.5 — © hiukim, MIT; Three.js 0.161.0 — MIT; GSAP 3.13.0 — GreenSock Standard.</li>
          <li>Шрифты Montserrat и Inter — SIL Open Font License 1.1.</li>
          <li>Процедурные город, степь, орнамент, частицы и звук созданы для этого проекта.</li>
          <li>Дизайн плаката и интерфейса — авторская работа в стиле синего ретро-футуристичного HUD.</li>
        </ul>
        <p class="modal__foot">Учебный проект · Digital Kazakhstan 2026</p>
      </div>
    </div>
  </div>

  <pre class="debug-hud" data-role="debug-hud" hidden></pre>
</div>
`;

function must<T extends HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Не найден элемент интерфейса: ${selector}`);
  return element;
}

function mustAll<T extends HTMLElement>(root: ParentNode, selector: string): T[] {
  return Array.from(root.querySelectorAll<T>(selector));
}

/**
 * Разметка и состояния интерфейса: стартовый экран, загрузка, сканирование,
 * fallback-просмотр, ошибки и окно «О проекте». Тексты — на русском и казахском.
 */
export class AppShell {
  readonly arLayer: HTMLDivElement;
  readonly fallbackStage: HTMLElement;

  private readonly root: HTMLElement;
  private readonly app: HTMLDivElement;
  private readonly startScreen: HTMLElement;
  private readonly loading: HTMLDivElement;
  private readonly scanUi: HTMLDivElement;
  private readonly fallbackUi: HTMLElement;
  private readonly errorPanel: HTMLElement;
  private readonly statusText: HTMLElement;
  private readonly phasePill: HTMLElement;
  private readonly phaseRu: HTMLElement;
  private readonly phaseKz: HTMLElement;
  private readonly hintRu: HTMLElement;
  private readonly hintKz: HTMLElement;
  private readonly startButton: HTMLButtonElement;
  private readonly errorFallbackButton: HTMLButtonElement;
  private readonly aboutModal: HTMLDivElement;
  private readonly debugHud: HTMLElement;
  private readonly muteButtons: HTMLButtonElement[];
  private readonly fallbackPhaseRu: HTMLElement;
  private readonly fallbackPhaseKz: HTMLElement;
  private readonly fallbackDescRu: HTMLElement;
  private readonly fallbackDescKz: HTMLElement;

  private lastFocused: HTMLElement | null = null;
  private found = false;
  private lost = false;
  private muted = false;
  private currentPhase: ShowPhase | null = null;

  constructor(root: HTMLElement, handlers: ShellHandlers) {
    this.root = root;
    this.root.innerHTML = TEAMPLATE_START;

    this.app = must<HTMLDivElement>(this.root, '.app');
    this.arLayer = must<HTMLDivElement>(this.root, '[data-role="ar-layer"]');
    this.fallbackStage = must<HTMLElement>(this.root, '[data-role="fallback-stage"]');
    this.startScreen = must<HTMLElement>(this.root, '[data-role="start-screen"]');
    this.loading = must<HTMLDivElement>(this.root, '[data-role="ar-loading"]');
    this.scanUi = must<HTMLDivElement>(this.root, '[data-role="scan-ui"]');
    this.fallbackUi = must<HTMLElement>(this.root, '[data-role="fallback-ui"]');
    this.errorPanel = must<HTMLElement>(this.root, '[data-role="error-panel"]');
    this.statusText = must<HTMLElement>(this.root, '[data-role="status-text"]');
    this.phasePill = must<HTMLElement>(this.root, '[data-role="phase-pill"]');
    this.phaseRu = must<HTMLElement>(this.root, '[data-role="phase-ru"]');
    this.phaseKz = must<HTMLElement>(this.root, '[data-role="phase-kz"]');
    this.hintRu = must<HTMLElement>(this.root, '[data-role="hint-ru"]');
    this.hintKz = must<HTMLElement>(this.root, '[data-role="hint-kz"]');
    this.fallbackPhaseRu = must<HTMLElement>(this.root, '[data-role="fallback-phase-ru"]');
    this.fallbackPhaseKz = must<HTMLElement>(this.root, '[data-role="fallback-phase-kz"]');
    this.fallbackDescRu = must<HTMLElement>(this.root, '[data-role="fallback-desc-ru"]');
    this.fallbackDescKz = must<HTMLElement>(this.root, '[data-role="fallback-desc-kz"]');
    this.aboutModal = must<HTMLDivElement>(this.root, '[data-role="about-modal"]');
    this.debugHud = must<HTMLElement>(this.root, '[data-role="debug-hud"]');
    this.muteButtons = mustAll<HTMLButtonElement>(this.root, '[data-role="mute-toggle"]');

    this.startButton = must<HTMLButtonElement>(this.root, '[data-role="start"]');
    this.errorFallbackButton = must<HTMLButtonElement>(this.root, '[data-role="error-fallback"]');

    this.startButton.addEventListener('click', () => handlers.onStart());
    must<HTMLButtonElement>(this.root, '[data-role="fallback-start"]').addEventListener('click', () =>
      handlers.onFallback(),
    );
    this.errorFallbackButton.addEventListener('click', () => {
      this.hideError();
      handlers.onFallback();
    });
    must<HTMLButtonElement>(this.root, '[data-role="stop"]').addEventListener('click', () => handlers.onStop());
    must<HTMLButtonElement>(this.root, '[data-role="retry"]').addEventListener('click', () => {
      this.hideError();
      handlers.onStart();
    });
    must<HTMLButtonElement>(this.root, '[data-role="dismiss-error"]').addEventListener('click', () => {
      this.hideError();
    });
    must<HTMLButtonElement>(this.root, '[data-role="fallback-restart"]').addEventListener('click', () =>
      handlers.onFallbackRestart(),
    );
    must<HTMLButtonElement>(this.root, '[data-role="fallback-exit"]').addEventListener('click', () =>
      handlers.onFallbackExit(),
    );
    for (const button of this.muteButtons) {
      button.addEventListener('click', () => handlers.onToggleMute());
    }

    // Окно «О проекте».
    must<HTMLButtonElement>(this.root, '[data-role="about-open"]').addEventListener('click', () =>
      this.openAbout(),
    );
    must<HTMLButtonElement>(this.root, '[data-role="about-close"]').addEventListener('click', () =>
      this.closeAbout(),
    );
    must<HTMLElement>(this.root, '[data-role="about-backdrop"]').addEventListener('click', () =>
      this.closeAbout(),
    );
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !this.aboutModal.hidden) {
        event.preventDefault();
        this.closeAbout();
      }
    });

    this.setMuted(false);
  }

  setState(state: AppState): void {
    this.app.dataset.state = state;
  }

  /** Стартовый экран (в том числе после остановки AR/fallback). */
  showStart(clearError = true): void {
    this.startScreen.hidden = false;
    this.loading.hidden = true;
    this.scanUi.hidden = true;
    this.fallbackUi.hidden = true;
    this.arLayer.hidden = true;
    this.currentPhase = null;
    this.found = false;
    this.lost = false;
    if (clearError) this.hideError();
  }

  /** AR-слой с камерой; стартовый экран скрывается, чтобы не перехватывал жесты. */
  showArLayer(): void {
    this.arLayer.hidden = false;
    this.startScreen.hidden = true;
    this.scanUi.hidden = true;
    this.loading.hidden = true;
    this.fallbackUi.hidden = true;
  }

  showLoading(): void {
    this.loading.hidden = false;
    this.scanUi.hidden = true;
  }

  showScanning(): void {
    this.loading.hidden = true;
    this.scanUi.hidden = false;
    this.found = false;
    this.lost = false;
    this.currentPhase = null;
    this.phasePill.hidden = true;
    this.scanUi.dataset.found = 'false';
    this.scanUi.dataset.lost = 'false';
    this.scanUi.dataset.phase = 'false';
    this.renderStatus();
  }

  showFallback(): void {
    this.startScreen.hidden = true;
    this.arLayer.hidden = true;
    this.loading.hidden = true;
    this.scanUi.hidden = true;
    this.fallbackUi.hidden = false;
    this.found = false;
    this.lost = false;
    this.currentPhase = null;
    this.setPhaseText(null);
  }

  setFound(found: boolean): void {
    this.found = found;
    if (found) this.lost = false;
    this.scanUi.dataset.found = String(found);
    this.scanUi.dataset.lost = String(this.lost);
    this.renderStatus();
  }

  setLost(lost: boolean): void {
    this.lost = lost;
    if (lost) this.found = false;
    this.scanUi.dataset.lost = String(lost);
    this.scanUi.dataset.found = String(this.found);
    this.renderStatus();
  }

  setPhase(phase: ShowPhase | null): void {
    this.currentPhase = phase;
    this.setPhaseText(phase);
  }

  private setPhaseText(phase: ShowPhase | null): void {
    const copy = phase ? PHASE_COPY[phase] : null;
    if (copy) {
      this.phaseRu.textContent = copy.ru;
      this.phaseKz.textContent = copy.kz;
      this.fallbackPhaseRu.textContent = copy.ru;
      this.fallbackPhaseKz.textContent = copy.kz;
      this.fallbackDescRu.textContent = copy.descRu;
      this.fallbackDescKz.textContent = copy.descKz;
    } else {
      this.phaseRu.textContent = '';
      this.phaseKz.textContent = '';
    }
    this.renderStatus();
  }

  private renderStatus(): void {
    const placeholder = PLACEHOLDER;
    this.phasePill.hidden = !this.found || !this.currentPhase;
    // Когда представление идёт, рамка сканирования почти растворяется.
    this.scanUi.dataset.phase = String(this.found && this.currentPhase !== null);

    if (this.lost) {
      this.statusText.innerHTML =
        `<span class="status-pill__ru">${TEXTS.lostRu}</span>` +
        `<span class="status-pill__kz" lang="kk">${TEXTS.lostKz}</span>`;
      this.hintRu.textContent = TEXTS.hintLostRu;
      this.hintKz.textContent = TEXTS.hintLostKz;
      return;
    }

    if (this.found) {
      this.statusText.innerHTML =
        `<span class="status-pill__ru">${TEXTS.foundRu}</span>` +
        `<span class="status-pill__kz" lang="kk">${TEXTS.foundKz}</span>`;
      const showPhaseHints = this.currentPhase !== null;
      this.hintRu.textContent = showPhaseHints ? TEXTS.hintPhaseRu : TEXTS.hintFoundRu;
      this.hintKz.textContent = showPhaseHints ? TEXTS.hintPhaseKz : TEXTS.hintFoundKz;
      return;
    }

    void placeholder;
    this.statusText.innerHTML =
      `<span class="status-pill__ru">${TEXTS.scanningRu}</span>` +
      `<span class="status-pill__kz" lang="kk">${TEXTS.scanningKz}</span>`;
    this.hintRu.textContent = TEXTS.hintScanRu;
    this.hintKz.textContent = TEXTS.hintScanKz;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    for (const button of this.muteButtons) {
      button.setAttribute('aria-pressed', String(!muted));
      const title = button.querySelector<HTMLElement>('[data-role="mute-title"]');
      const small = button.querySelector<HTMLElement>('[data-role="mute-small"]');
      const icon = button.querySelector<HTMLElement>('[data-role="mute-icon"]');
      if (title) title.textContent = muted ? TEXTS.muteOffTitle : TEXTS.muteOnTitle;
      if (small) small.textContent = muted ? TEXTS.muteOffSmall : TEXTS.muteOnSmall;
      if (icon) icon.textContent = muted ? TEXTS.muteIconOff : TEXTS.muteIconOn;
      button.classList.toggle('is-muted', muted);
    }
  }

  get isMuted(): boolean {
    return this.muted;
  }

  showError(code: ErrorCode, allowFallback: boolean): void {
    const copy = ERROR_COPY[code];
    this.arLayer.hidden = true;
    this.loading.hidden = true;
    this.scanUi.hidden = true;
    this.fallbackUi.hidden = true;
    this.startScreen.hidden = false;

    must<HTMLElement>(this.root, '[data-role="error-title-ru"]').textContent = copy.titleRu;
    must<HTMLElement>(this.root, '[data-role="error-title-kz"]').textContent = copy.titleKz;
    must<HTMLElement>(this.root, '[data-role="error-text-ru"]').textContent = copy.textRu;
    must<HTMLElement>(this.root, '[data-role="error-text-kz"]').textContent = copy.textKz;
    must<HTMLElement>(this.root, '[data-role="error-code"]').textContent = `Код: ${code}`;
    this.errorFallbackButton.hidden = !allowFallback;
    this.errorPanel.hidden = false;

    const retry = must<HTMLButtonElement>(this.root, '[data-role="retry"]');
    this.errorPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    retry.focus({ preventScroll: true });
  }

  hideError(): void {
    this.errorPanel.hidden = true;
  }

  openAbout(): void {
    this.lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.aboutModal.hidden = false;
    document.body.classList.add('modal-open');
    must<HTMLButtonElement>(this.root, '[data-role="about-close"]').focus({ preventScroll: true });
  }

  closeAbout(): void {
    if (this.aboutModal.hidden) return;
    this.aboutModal.hidden = true;
    document.body.classList.remove('modal-open');
    this.lastFocused?.focus({ preventScroll: true });
  }

  showDebugHud(visible: boolean): void {
    this.debugHud.hidden = !visible;
  }

  setDebugText(text: string): void {
    this.debugHud.textContent = text;
  }
}
