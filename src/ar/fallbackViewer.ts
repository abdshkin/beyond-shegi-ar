import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { POSTER, type QualityTier } from '../app/config';
import { PosterExperience, type ExperienceCallbacks, type ExperienceDebugInfo } from '../scene/experience';
import { createPosterBoardTexture } from '../scene/posterBoard';
import { QualityManager } from '../utils/quality';

export interface FallbackViewerOptions {
  container: HTMLElement;
  mobile: boolean;
  debug?: boolean;
  initialQuality?: QualityTier;
  autoQuality?: boolean;
  callbacks?: ExperienceCallbacks;
}

/**
 * Режим просмотра без камеры (FALLBACK): та же сцена и тот же таймлайн,
 * что и в AR, но с собственной камерой и OrbitControls. Это не AR —
 * трекинг и камера устройства не используются.
 */
export class FallbackViewer {
  static async create(options: FallbackViewerOptions): Promise<FallbackViewer> {
    const viewer = new FallbackViewer(options);
    await viewer.init();
    return viewer;
  }

  private readonly container: HTMLElement;
  private readonly mobile: boolean;
  private readonly debug: boolean;
  private readonly callbacks: ExperienceCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly posterRoot: THREE.Group;
  private readonly quality: QualityManager;
  private readonly resizeObserver: ResizeObserver | null = null;

  private experience!: PosterExperience;
  private boardTexture: THREE.CanvasTexture | null = null;
  private boardGeometry: THREE.PlaneGeometry | null = null;
  private boardMaterial: THREE.MeshBasicMaterial | null = null;
  private board: THREE.Mesh | null = null;

  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private running = false;
  private paused = false;
  private disposed = false;

  private constructor(options: FallbackViewerOptions) {
    this.container = options.container;
    this.mobile = options.mobile;
    this.debug = options.debug ?? false;
    this.callbacks = options.callbacks ?? {};

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('aria-label', '3D-сцена плаката BEYOND: ШЕГІ');
    this.container.appendChild(this.renderer.domElement);

    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height, false);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 60);
    this.posterRoot = new THREE.Group();
    this.posterRoot.name = 'FallbackPosterRoot';
    this.scene.add(this.posterRoot);

    const fit = this.computeFitDistance(this.camera.aspect);
    // Цель чуть ниже центра плаката: сам плакат поднимается выше, оставляя
    // место нижней панели с подписями и кнопками.
    this.camera.position.set(0, -0.06 + fit * 0.022, fit);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, -0.09, 0.07);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.65;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.42;
    this.controls.minDistance = Math.max(1.35, fit * 0.62);
    this.controls.maxDistance = fit * 1.45;
    this.controls.minPolarAngle = Math.PI / 2 - 0.55;
    this.controls.maxPolarAngle = Math.PI / 2 + 0.48;
    this.controls.minAzimuthAngle = -0.75;
    this.controls.maxAzimuthAngle = 0.75;
    this.controls.addEventListener('start', () => {
      this.controls.autoRotate = false;
    });
    this.controls.update();

    this.quality = new QualityManager(
      this.renderer,
      {
        mobile: this.mobile,
        auto: options.autoQuality ?? true,
        initial: options.initialQuality ?? 'high',
      },
      (tier, dpr) => this.experience?.applyQuality(tier, dpr),
    );

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this.onWindowResize);
  }

  private async init(): Promise<void> {
    this.experience = await PosterExperience.create({
      root: this.posterRoot,
      renderer: this.renderer,
      camera: this.camera,
      mobile: this.mobile,
      debug: this.debug,
      callbacks: this.callbacks,
    });

    // Подложка-плакат (реальный poster.png, если он есть в public/targets, иначе макет).
    this.boardTexture = await createPosterBoardTexture(this.renderer);
    this.boardGeometry = new THREE.PlaneGeometry(POSTER.width, POSTER.height);
    this.boardMaterial = new THREE.MeshBasicMaterial({
      map: this.boardTexture,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.board = new THREE.Mesh(this.boardGeometry, this.boardMaterial);
    this.board.name = 'FallbackBoard';
    this.board.position.z = -0.012;
    this.board.renderOrder = 0;
    this.posterRoot.add(this.board);
    this.posterRoot.updateMatrixWorld(true);
    this.experience.applyQuality(this.quality.tier, this.quality.dpr);
  }

  private computeFitDistance(aspect: number): number {
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    // Запас по высоте под верхнюю подпись фазы и нижние кнопки.
    const fitHeight = 2.1 / (2 * Math.tan(halfFov));
    const fitWidth = 1.34 / (2 * Math.tan(halfFov) * Math.max(0.3, aspect));
    return Math.max(fitHeight, fitWidth);
  }

  private readonly onWindowResize = (): void => {
    this.resize();
  };

  private resize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /** Запуск/перезапуск шоу и цикла отрисовки. */
  start(restart = false): void {
    if (this.disposed) return;
    if (restart) this.experience.startShow();
    this.paused = false;
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  restart(): void {
    if (this.disposed) return;
    this.experience.startShow();
  }

  /** Пауза (вкладка скрыта): останавливает таймлайн и аудио-контекст вызывает main. */
  pause(): void {
    if (this.disposed) return;
    this.paused = true;
    this.experience.pause();
  }

  resume(): void {
    if (this.disposed) return;
    this.paused = false;
    this.experience.resume();
    this.lastTime = performance.now();
  }

  private readonly loop = (): void => {
    if (!this.running || this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    if (this.paused || document.hidden) return;

    this.elapsed += dt;
    this.controls.update();
    this.experience.update(dt, this.elapsed);
    this.quality.frame(dt);
    this.renderer.render(this.scene, this.camera);
  };

  debugInfo(): ExperienceDebugInfo & { tier: QualityTier; fps: number; dpr: number } {
    return {
      ...this.experience.debugInfo(),
      tier: this.quality.tier,
      fps: this.quality.fps,
      dpr: this.quality.dpr,
    };
  }

  forceQuality(tier: QualityTier): void {
    this.quality.force(tier);
  }

  setAutoRotate(enabled: boolean): void {
    this.controls.autoRotate = enabled;
  }

  get experienceRef(): PosterExperience {
    return this.experience;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.running = false;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onWindowResize);
    this.resizeObserver?.disconnect();
    this.controls.dispose();
    this.experience.dispose();
    this.board?.removeFromParent();
    this.boardGeometry?.dispose();
    this.boardMaterial?.dispose();
    this.boardTexture?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
