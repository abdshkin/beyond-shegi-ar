/**
 * Проверки окружения и камеры до запуска MindAR.
 * Нужны, чтобы показывать понятные ошибки на русском и казахском:
 * MindAR внутри отклоняет промис без кода ошибки, поэтому причину
 * отказа камеры определяем сами.
 */
export type ErrorCode =
  | 'IN_APP_BROWSER'
  | 'INSECURE_CONTEXT'
  | 'WEBGL_UNAVAILABLE'
  | 'CAMERA_UNSUPPORTED'
  | 'CAMERA_DENIED'
  | 'CAMERA_NOT_FOUND'
  | 'CAMERA_BUSY'
  | 'CAMERA_FAILED'
  | 'AR_START_FAILED'
  | 'FALLBACK_FAILED';

export class AppError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, cause?: unknown) {
    super(code, cause === undefined ? undefined : { cause });
    this.name = 'AppError';
    this.code = code;
  }
}

/**
 * Встроенные браузеры соцсетей и мессенджеров часто блокируют камеру
 * или WebGL. Список намеренно включает и Android- и iOS-варианты.
 */
const IN_APP_BROWSER_RE =
  /Telegram|TelegramBot|Instagram|FBAN|FBAV|FB_IAB|Line\/|MicroMessenger|Snapchat|TikTok|BytedanceWebview|WhatsApp|VKWebApp|OKApp|MessengerForiOS|Twitter/i;

export function detectInAppBrowser(userAgent = navigator.userAgent): boolean {
  return IN_APP_BROWSER_RE.test(userAgent);
}

export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2') ??
      canvas.getContext('webgl') ??
      canvas.getContext('experimental-webgl');
    if (!gl) return false;
    // Освобождаем тестовый контекст, чтобы не тратить лимит контекстов браузера.
    (gl as WebGLRenderingContext)
      .getExtension('WEBGL_lose_context')
      ?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** Быстрые проверки до запроса камеры. Возвращает ошибку или null. */
export function checkEnvironment(): AppError | null {
  if (detectInAppBrowser()) return new AppError('IN_APP_BROWSER');
  if (!window.isSecureContext) return new AppError('INSECURE_CONTEXT');
  if (!hasWebGL()) return new AppError('WEBGL_UNAVAILABLE');
  if (!navigator.mediaDevices?.getUserMedia) {
    return new AppError('CAMERA_UNSUPPORTED');
  }
  return null;
}

export function classifyCameraError(error: unknown): AppError {
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name?: unknown }).name)
      : '';

  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return new AppError('CAMERA_DENIED', error);
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return new AppError('CAMERA_NOT_FOUND', error);
    case 'NotReadableError':
    case 'TrackStartError':
      return new AppError('CAMERA_BUSY', error);
    case 'SecurityError':
      return new AppError('INSECURE_CONTEXT', error);
    default:
      return new AppError('CAMERA_FAILED', error);
  }
}

/**
 * Запрашивает камеру, чтобы получить внятную ошибку при отказе,
 * и сразу освобождает поток — MindAR откроет камеру сам.
 */
export async function probeCamera(): Promise<void> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new AppError('CAMERA_UNSUPPORTED');
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' } },
    });
    for (const track of stream.getTracks()) track.stop();
  } catch (error) {
    throw classifyCameraError(error);
  }
}
