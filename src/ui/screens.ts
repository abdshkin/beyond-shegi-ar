import type { AppState } from '../app/stateMachine';
import type { ErrorCode } from '../utils/environment';

export interface ShellHandlers {
  onStart: () => void;
  onStop: () => void;
}

interface ErrorCopy {
  titleRu: string;
  titleKz: string;
  textRu: string;
  textKz: string;
}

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
    textRu: 'Обновите страницу или откройте её в другом браузере.',
    textKz: 'Бетті жаңартыңыз немесе басқа браузерде ашыңыз.',
  },
};

const STATUS_SCANNING =
  '<span class="status-pill__ru">Ищем тестовую карточку <em>PLACEHOLDER</em></span>' +
  '<span class="status-pill__kz" lang="kk">PLACEHOLDER сынақ картасын іздеудеміз</span>';

const STATUS_FOUND =
  '<span class="status-pill__ru">Тестовая карточка найдена</span>' +
  '<span class="status-pill__kz" lang="kk">Сынақ картасы табылды</span>';

const HINT_SCANNING = {
  ru: 'Наведите камеру на тестовую карточку PLACEHOLDER — она открыта ниже на стартовом экране.',
  kz: 'PLACEHOLDER сынақ картасын камераға бағыттаңыз — ол бастапқы экранда ашық тұр.',
};

const HINT_FOUND = {
  ru: 'Куб должен оставаться на карточке при движении и наклоне телефона.',
  kz: 'Телефонды қозғалтқанда және еңкейткенде куб картада қалуы керек.',
};

const TEMPLATE = /* html */ `
<div class="app" data-state="START">
  <div class="ar-layer" data-role="ar-layer" hidden></div>

  <section class="start-screen" data-role="start-screen" aria-labelledby="hero-title">
    <div class="ornament-ring" aria-hidden="true"></div>

    <header class="topline">
      <div class="topline__brand">
        <span>DIGITAL</span><span>KAZAKHSTAN</span><span>2026</span>
      </div>
      <div class="topline__badge"><span aria-hidden="true">✦</span> AR EXPERIENCE</div>
    </header>

    <div class="hero">
      <p class="hero__eyebrow">ОЖИВШИЙ ПЛАКАТ <span aria-hidden="true">·</span> ЖАНДАНҒАН ПЛАКАТ</p>
      <h1 class="hero__title" id="hero-title">
        <span class="hero__title-top">BEYOND:</span>
        <span class="hero__title-bottom">ШЕГІ</span>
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
          <button class="btn btn--ghost btn--compact" data-role="dismiss-error" type="button">
            <span class="btn__label"><span>Жабу</span><small>Закрыть</small></span>
          </button>
        </div>
      </div>
    </section>

    <section class="action-card" aria-label="Запуск AR">
      <div class="action-card__intro">
        <p class="action-card__lead">
          <strong>Смотрите, как плакат оживает.</strong>
          Разрешите камеру и наведите телефон на плакат.
        </p>
        <p class="action-card__lead-kz" lang="kk">
          Камераға рұқсат беріп, телефонды плакатқа бағыттаңыз.
        </p>
      </div>

      <button class="btn btn--primary" data-role="start" type="button">
        <span class="btn__star" aria-hidden="true">✦</span>
        <span class="btn__label"><span>AR іске қосу</span><small>Запустить AR</small></span>
      </button>

      <p class="action-card__note">
        Звук включится только после нажатия. Кадры камеры никуда не отправляются и не сохраняются.
      </p>

      <details class="test-card">
        <summary>
          <span class="tag">PLACEHOLDER</span>
          <span>Тестовая карточка этапа 3</span>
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
      <span>AR Experience</span>
    </footer>
  </section>

  <div class="ar-loading" data-role="ar-loading" role="status" aria-live="polite" hidden>
    <div class="ar-loading__spinner" aria-hidden="true"></div>
    <p class="ar-loading__ru">Запрашиваем камеру и готовим сцену…</p>
    <p class="ar-loading__kz" lang="kk">Камера сұранып, сахна дайындалуда…</p>
  </div>

  <div class="scan-ui" data-role="scan-ui" data-found="false" hidden>
    <div class="scan-ui__top">
      <div class="status-pill" role="status" aria-live="polite">
        <span class="status-pill__dot" aria-hidden="true"></span>
        <span class="status-pill__text" data-role="status-text">${STATUS_SCANNING}</span>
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
        <p class="hint-card__ru" data-role="hint-ru">${HINT_SCANNING.ru}</p>
        <p class="hint-card__kz" lang="kk" data-role="hint-kz">${HINT_SCANNING.kz}</p>
      </div>
      <button class="btn btn--ghost btn--stop" data-role="stop" type="button">
        <span class="btn__label"><span>Тоқтату</span><small>Остановить</small></span>
      </button>
    </div>
  </div>
</div>
`;

function must<T extends HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Не найден элемент интерфейса: ${selector}`);
  return element;
}

/**
 * Разметка и состояния оверлеев. На этапе 3 намеренно минимальна:
 * стартовый экран, загрузка, сканирование, ошибка. Полный интерфейс — этап 7.
 */
export class AppShell {
  readonly arLayer: HTMLDivElement;

  private readonly root: HTMLElement;
  private readonly app: HTMLDivElement;
  private readonly startScreen: HTMLElement;
  private readonly loading: HTMLDivElement;
  private readonly scanUi: HTMLDivElement;
  private readonly errorPanel: HTMLElement;
  private readonly statusText: HTMLElement;
  private readonly hintRu: HTMLElement;
  private readonly hintKz: HTMLElement;
  private readonly startButton: HTMLButtonElement;

  constructor(root: HTMLElement, handlers: ShellHandlers) {
    this.root = root;
    this.root.innerHTML = TEMPLATE;

    this.app = must<HTMLDivElement>(this.root, '.app');
    this.arLayer = must<HTMLDivElement>(this.root, '[data-role="ar-layer"]');
    this.startScreen = must<HTMLElement>(this.root, '[data-role="start-screen"]');
    this.loading = must<HTMLDivElement>(this.root, '[data-role="ar-loading"]');
    this.scanUi = must<HTMLDivElement>(this.root, '[data-role="scan-ui"]');
    this.errorPanel = must<HTMLElement>(this.root, '[data-role="error-panel"]');
    this.statusText = must<HTMLElement>(this.root, '[data-role="status-text"]');
    this.hintRu = must<HTMLElement>(this.root, '[data-role="hint-ru"]');
    this.hintKz = must<HTMLElement>(this.root, '[data-role="hint-kz"]');
    this.startButton = must<HTMLButtonElement>(this.root, '[data-role="start"]');

    this.startButton.addEventListener('click', () => handlers.onStart());
    must<HTMLButtonElement>(this.root, '[data-role="stop"]').addEventListener('click', () =>
      handlers.onStop(),
    );
    must<HTMLButtonElement>(this.root, '[data-role="retry"]').addEventListener('click', () => {
      this.hideError();
      handlers.onStart();
    });
    must<HTMLButtonElement>(this.root, '[data-role="dismiss-error"]').addEventListener('click', () => {
      this.hideError();
    });
  }

  setState(state: AppState): void {
    this.app.dataset.state = state;
  }

  /** Показать стартовый экран (например, после остановки AR). */
  showStart(clearError = true): void {
    this.startScreen.hidden = false;
    this.loading.hidden = true;
    this.scanUi.hidden = true;
    this.arLayer.hidden = true;
    if (clearError) this.hideError();
  }

  /** Показать слой камеры и скрыть стартовый экран, чтобы не перехватывал жесты. */
  showArLayer(): void {
    this.arLayer.hidden = false;
    this.startScreen.hidden = true;
    this.scanUi.hidden = true;
    this.loading.hidden = true;
  }

  showLoading(): void {
    this.loading.hidden = false;
    this.scanUi.hidden = true;
  }

  showScanning(): void {
    this.loading.hidden = true;
    this.scanUi.hidden = false;
    this.setFound(false);
  }

  setFound(found: boolean): void {
    this.scanUi.dataset.found = String(found);
    this.statusText.innerHTML = found ? STATUS_FOUND : STATUS_SCANNING;
    this.hintRu.textContent = found ? HINT_FOUND.ru : HINT_SCANNING.ru;
    this.hintKz.textContent = found ? HINT_FOUND.kz : HINT_SCANNING.kz;
  }

  showError(code: ErrorCode): void {
    const copy = ERROR_COPY[code];
    this.arLayer.hidden = true;
    this.loading.hidden = true;
    this.scanUi.hidden = true;
    this.startScreen.hidden = false;

    must<HTMLElement>(this.root, '[data-role="error-title-ru"]').textContent = copy.titleRu;
    must<HTMLElement>(this.root, '[data-role="error-title-kz"]').textContent = copy.titleKz;
    must<HTMLElement>(this.root, '[data-role="error-text-ru"]').textContent = copy.textRu;
    must<HTMLElement>(this.root, '[data-role="error-text-kz"]').textContent = copy.textKz;
    must<HTMLElement>(this.root, '[data-role="error-code"]').textContent = `Код: ${code}`;
    this.errorPanel.hidden = false;

    // Прокручиваем к сообщению и переводим фокус на «Повторить» для клавиатуры.
    const retry = must<HTMLButtonElement>(this.root, '[data-role="retry"]');
    this.errorPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    retry.focus({ preventScroll: true });
  }

  hideError(): void {
    this.errorPanel.hidden = true;
  }
}
