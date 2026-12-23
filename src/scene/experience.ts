import * as THREE from 'three';
import gsap from 'gsap';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EAGLE, QUALITY, SCENE, TIMELINE, type QualityTier } from '../app/config';
import { createOrnament, type OrnamentRig } from './ornament';
import { createInnerWorld, grassBudget, type InnerWorldRig } from './world';
import { createSparkField, type ParticleField } from './particles';
import { loadEagle, type EagleRig } from './eagle';
import { clamp, lerp, smoothstep } from '../utils/misc';

export type ShowPhase = 'AWAKENING' | 'PORTAL' | 'EAGLE' | 'NEW_WORLD' | 'IDLE';

export type SoundCue = 'chimesSoft' | 'chimes' | 'whoosh' | 'cry' | 'crySoft' | 'swell';

export interface ExperienceCallbacks {
  onPhase?: (phase: ShowPhase) => void;
  onCue?: (cue: SoundCue) => void;
}

export interface ExperienceOptions {
  /** anchor.group в AR или корневая группа сцены в fallback. */
  root: THREE.Group;
  /** Рендерер нужен для PMREM-карты окружения (золото, беркут). */
  renderer: THREE.WebGLRenderer;
  /**
   * Камера только для чтения (никогда не двигается нами): по её положению
   * относительно плаката трава прячется при взгляде снизу вверх.
   */
  camera?: THREE.Camera | null;
  mobile: boolean;
  debug?: boolean;
  callbacks?: ExperienceCallbacks;
}

export interface ExperienceDebugInfo {
  phase: ShowPhase | null;
  timelineTime: number;
  timelineDuration: number;
  eagleClip: string | null;
  eagleClipDuration: number;
  portalOpen: number;
  idleBlend: number;
  /** Видимость травы 0…1 (0 — скрыта при взгляде снизу вверх). */
  grassVisibility: number;
}

const FORWARD = new THREE.Vector3(0, 0, 1);
const _v = new THREE.Vector3();
const _camWorld = new THREE.Vector3();
const _invRoot = new THREE.Matrix4();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _qr = new THREE.Quaternion();

interface FlightState {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  scale: number;
}

interface IdlePose {
  x: number;
  y: number;
  z: number;
  quat: THREE.Quaternion;
}

/**
 * Полная AR/fallback-сцена «BEYOND: ШЕГІ»: кольцо-орнамент, stencil-портал
 * с новым миром (город, степь, трава, всадники), частицы, беркут и таймлайн ~18 с.
 * Все объекты добавляются только в root (в AR это anchor.group).
 */
export class PosterExperience {
  static async create(options: ExperienceOptions): Promise<PosterExperience> {
    const experience = new PosterExperience(options);
    await experience.init();
    return experience;
  }

  readonly root: THREE.Group;
  readonly timeline: gsap.core.Timeline;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera: THREE.Camera | null;
  private readonly mobile: boolean;
  private readonly callbacks: ExperienceCallbacks;
  private readonly debug: boolean;

  private readonly ornament: OrnamentRig;
  private readonly world: InnerWorldRig;
  private readonly sparks: ParticleField;
  private readonly sparkMax: number;
  private readonly mask: THREE.Mesh;
  private readonly maskGeometry: THREE.CircleGeometry;
  private readonly maskMaterial: THREE.MeshBasicMaterial;
  private readonly hemi: THREE.HemisphereLight;
  private readonly key: THREE.DirectionalLight;
  private readonly rim: THREE.DirectionalLight;
  private readonly portalLight: THREE.PointLight;
  private readonly rootItems: THREE.Object3D[] = [];
  private readonly debugGroup: THREE.Group | null = null;
  private readonly envTarget: THREE.WebGLRenderTarget | null = null;

  private eagle: EagleRig | null = null;

  private readonly flight: FlightState;
  private idleActive = false;
  private idleBlend = 0;
  private idleClock = 0;
  private clock = 0;
  private grassVisibility = 1;
  private paused = false;
  private disposed = false;
  private currentPhase: ShowPhase | null = null;

  private constructor(options: ExperienceOptions) {
    this.root = options.root;
    this.renderer = options.renderer;
    this.camera = options.camera ?? null;
    this.mobile = options.mobile;
    this.callbacks = options.callbacks ?? {};
    this.debug = options.debug ?? false;

    const pc = SCENE.portalCenter;

    // --- Свет (дети якоря, как и все AR-объекты) ---
    this.hemi = new THREE.HemisphereLight(0xfff1d6, 0x161c33, 1.35);
    this.key = new THREE.DirectionalLight(0xffcf85, 2.35);
    this.key.position.set(0.8, 1.2, 1.6);
    this.rim = new THREE.DirectionalLight(0x6fb7ff, 1.5);
    this.rim.position.set(-1.0, 0.35, 0.9);
    this.portalLight = new THREE.PointLight(0xffc86b, 0, 3.2, 2);
    this.portalLight.position.set(pc.x, pc.y, 0.42);
    this.rootItems.push(this.hemi, this.key, this.rim, this.portalLight);
    this.root.add(this.hemi, this.key, this.rim, this.portalLight);

    // --- Карта окружения для металла (золото, купола, беркут) ---
    let envMap: THREE.Texture | null = null;
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const room = new RoomEnvironment();
      this.envTarget = pmrem.fromScene(room, 0.045);
      envMap = this.envTarget.texture;
      room.dispose();
      pmrem.dispose();
    } catch (error) {
      console.warn('[BEYOND] Не удалось построить envMap, используется обычный свет:', error);
    }

    // --- Орнамент и кольцо ---
    this.ornament = createOrnament();
    this.ornament.group.position.set(pc.x, pc.y, pc.z);
    this.environmentTargets(this.ornament.goldMaterial, this.ornament.blueMaterial, envMap);
    this.root.add(this.ornament.group);
    this.rootItems.push(this.ornament.group);

    // Начальное «спящее» состояние орнамента (таймлайн разбудит его).
    for (const mesh of this.ornament.rims) mesh.scale.set(0.86, 0.86, 1);
    for (const mesh of this.ornament.popPieces) {
      const baseRot = (mesh.userData.baseRotZ as number | undefined) ?? 0;
      mesh.scale.set(0.001, 0.001, 0.001);
      mesh.rotation.z = baseRot;
    }
    this.ornament.auraUniforms.uOpacity.value = 0;
    this.ornament.flashUniforms.uOpacity.value = 0;
    this.ornament.goldMaterial.emissiveIntensity = 0.2;

    // --- Stencil-маска окна портала ---
    this.maskGeometry = new THREE.CircleGeometry(SCENE.portalInnerRadius, 96);
    this.maskMaterial = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
      depthTest: false,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilFail: THREE.KeepStencilOp,
      stencilZFail: THREE.KeepStencilOp,
      stencilZPass: THREE.ReplaceStencilOp,
    });
    this.mask = new THREE.Mesh(this.maskGeometry, this.maskMaterial);
    this.mask.name = 'PortalStencilMask';
    this.mask.position.set(pc.x, pc.y, 0.0005);
    this.mask.scale.set(0.001, 0.001, 1);
    this.mask.renderOrder = 1;
    this.mask.frustumCulled = false;
    this.root.add(this.mask);
    this.rootItems.push(this.mask);

    // --- Внутренний мир портала ---
    this.world = createInnerWorld({ mobile: this.mobile });
    this.world.group.position.set(pc.x, pc.y, pc.z);
    this.world.group.scale.set(0.86, 0.86, 1);
    this.root.add(this.world.group);
    this.rootItems.push(this.world.group);
    for (const material of this.world.envTargets) this.environmentTargets(material, material, envMap);

    // --- Искры вокруг кольца ---
    const sparkBudget = this.mobile ? QUALITY.sparksMobile : QUALITY.sparksDesktop;
    this.sparkMax = sparkBudget;
    this.sparks = createSparkField({
      count: sparkBudget,
      center: { x: pc.x, y: pc.y, z: 0.04 },
      innerRadius: SCENE.portalInnerRadius * 0.98,
      outerRadius: SCENE.portalRadius + 0.17,
      depth: 0.16,
      colorA: 0xffc86b,
      colorB: 0x6fb7ff,
      pixelSize: 8.5,
      opacity: 0.95,
      seed: 2026,
    });
    this.root.add(this.sparks.points);
    this.rootItems.push(this.sparks.points);

    // --- Беркут (геометрия загрузится в init) ---
    this.flight = {
      x: pc.x,
      y: pc.y + 0.05,
      z: -1.05,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      scale: 0.001,
    };

    // --- Отладочные помощники (?debug=1) ---
    if (this.debug) {
      this.debugGroup = this.createDebugHelpers();
      this.root.add(this.debugGroup);
      this.rootItems.push(this.debugGroup);
    }

    this.timeline = gsap.timeline({ paused: true, defaults: { ease: 'power2.out' } });
    this.buildTimeline();
  }

  private environmentTargets(
    material: THREE.MeshStandardMaterial,
    extra: THREE.MeshStandardMaterial,
    envMap: THREE.Texture | null,
  ): void {
    if (!envMap) return;
    material.envMap = envMap;
    if (extra !== material) extra.envMap = envMap;
  }

  private async init(): Promise<void> {
    try {
      this.eagle = await loadEagle();
      for (const material of this.eagle.materials) {
        const env = this.ornament.goldMaterial.envMap;
        if (env) material.envMap = env;
      }
      this.root.add(this.eagle.root);
      this.rootItems.push(this.eagle.root);
      this.applyFlight(0);
    } catch (error) {
      console.warn('[BEYOND] Не удалось загрузить модель беркута:', error);
      this.eagle = null;
    }
    this.applyQuality('high', 1);
  }

  // ------------------------------------------------------------------ таймлайн

  private quatFromDir(dir: [number, number, number], roll = 0): THREE.Quaternion {
    _v.set(dir[0], dir[1], dir[2]).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(FORWARD, _v);
    if (roll !== 0) {
      _qr.setFromAxisAngle(FORWARD, roll);
      quat.multiply(_qr);
    }
    return quat;
  }

  private addFlightPose(
    tl: gsap.core.Timeline,
    at: number,
    duration: number,
    pos: [number, number, number],
    dir: [number, number, number],
    roll: number,
    scale: number,
    ease: string,
    exactQuat?: THREE.Quaternion,
    prevQ?: THREE.Quaternion,
  ): THREE.Quaternion {
    const quat = exactQuat ? exactQuat.clone() : this.quatFromDir(dir, roll);
    if (prevQ) {
      if (prevQ.dot(quat) < 0) quat.set(-quat.x, -quat.y, -quat.z, -quat.w);
      prevQ.copy(quat);
    }
    tl.to(
      this.flight,
      {
        x: pos[0],
        y: pos[1],
        z: pos[2],
        qx: quat.x,
        qy: quat.y,
        qz: quat.z,
        qw: quat.w,
        scale,
        duration,
        ease,
      },
      at,
    );
    return quat;
  }

  private idlePose(angle: number): IdlePose {
    const pc = SCENE.portalCenter;
    const x = 0.3 * Math.sin(angle);
    // Орбита держится недалеко от плоскости плаката, чтобы беркут не улетал
    // вплотную к камере на близкой дистанции трекинга.
    const z = 0.37 + 0.075 * Math.cos(angle);
    const y = pc.y + 0.055 + 0.035 * Math.sin(2 * angle + 0.4);
    const vx = 0.3 * Math.cos(angle);
    const vy = 0.07 * Math.cos(2 * angle + 0.4) * 0.55;
    const vz = -0.075 * Math.sin(angle);
    _v.set(vx, vy, vz).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(FORWARD, _v);
    // Лёгкий крен в вираже.
    _qr.setFromAxisAngle(FORWARD, -0.26 * Math.cos(angle));
    quat.multiply(_qr);
    return { x, y, z, quat };
  }

  private buildTimeline(): void {
    const tl = this.timeline;
    const pc = SCENE.portalCenter;
    const M = TIMELINE.marks;

    // Начальные значения беркута (внутри портала, ещё не виден).
    const startQuat = this.quatFromDir([0, 0.22, 1], 0);
    this.flight.x = pc.x;
    this.flight.y = pc.y + 0.05;
    this.flight.z = -1.05;
    this.flight.qx = startQuat.x;
    this.flight.qy = startQuat.y;
    this.flight.qz = startQuat.z;
    this.flight.qw = startQuat.w;
    this.flight.scale = 0.001;

    // Фазы и звуковые реплики.
    tl.call(() => this.enterPhase('AWAKENING'), [], M.awakening);
    tl.call(() => this.enterPhase('PORTAL'), [], M.portal);
    tl.call(() => this.enterPhase('EAGLE'), [], M.eagle);
    tl.call(() => this.enterPhase('NEW_WORLD'), [], M.newWorld);
    tl.call(() => this.enterPhase('IDLE'), [], M.idle);

    tl.call(() => this.emitCue('chimesSoft'), [], 0.25);
    tl.call(() => this.emitCue('chimes'), [], 2.25);
    tl.call(() => this.emitCue('whoosh'), [], 3.5);
    tl.call(() => this.emitCue('cry'), [], 9.2);
    tl.call(() => this.emitCue('swell'), [], 13.5);
    tl.call(() => this.emitCue('crySoft'), [], 14.9);

    // --- Пробуждение (0–4 с) ---
    this.ornament.rims.forEach((mesh, index) => {
      tl.to(
        mesh.scale,
        { x: 1, y: 1, z: 1, duration: 1.05, ease: 'back.out(1.6)' },
        0.18 + index * 0.08,
      );
    });

    this.ornament.popPieces.forEach((mesh, index) => {
      const baseRot = (mesh.userData.baseRotZ as number | undefined) ?? 0;
      const baseScale =
        (mesh.userData.baseScale as THREE.Vector3 | undefined) ?? new THREE.Vector3(1, 1, 1);
      const at = 0.32 + Math.min(2.3, index * 0.036);
      tl.to(
        mesh.scale,
        {
          x: baseScale.x,
          y: baseScale.y,
          z: baseScale.z,
          duration: 0.72,
          ease: 'back.out(2.0)',
        },
        at,
      );
      tl.fromTo(
        mesh.rotation,
        { z: baseRot - 0.55 },
        { z: baseRot, duration: 0.78, ease: 'back.out(1.8)' },
        at,
      );
    });

    tl.fromTo(
      this.ornament.goldMaterial,
      { emissiveIntensity: 0.2 },
      { emissiveIntensity: 0.82, duration: 1.3, ease: 'power1.out' },
      0.25,
    );
    tl.to(this.ornament.goldMaterial, { emissiveIntensity: 1.0, duration: 0.9 }, 3.2);
    tl.to(this.ornament.goldMaterial, { emissiveIntensity: 0.86, duration: 2.0 }, 4.6);
    tl.to(this.ornament.goldMaterial, { emissiveIntensity: 1.32, duration: 0.9 }, 13.5);
    tl.to(this.ornament.goldMaterial, { emissiveIntensity: 0.92, duration: 2.8, ease: 'sine.inOut' }, 14.6);

    tl.fromTo(
      this.ornament.blueMaterial,
      { emissiveIntensity: 0.4 },
      { emissiveIntensity: 1.1, duration: 1.8, ease: 'power1.out' },
      0.9,
    );
    tl.to(this.ornament.blueMaterial, { emissiveIntensity: 0.95, duration: 2.0 }, 4.5);
    tl.to(this.ornament.blueMaterial, { emissiveIntensity: 1.4, duration: 0.9 }, 13.5);
    tl.to(this.ornament.blueMaterial, { emissiveIntensity: 1.0, duration: 2.6, ease: 'sine.inOut' }, 14.6);

    tl.to(this.ornament.auraUniforms.uOpacity, { value: 0.85, duration: 1.4, ease: 'power1.out' }, 0.6);
    tl.to(this.ornament.auraUniforms.uOpacity, { value: 0.95, duration: 0.8 }, 3.25);
    tl.to(this.ornament.auraUniforms.uOpacity, { value: 0.55, duration: 1.8, ease: 'sine.inOut' }, 4.7);
    tl.to(this.ornament.auraUniforms.uOpacity, { value: 0.72, duration: 1.1 }, 13.5);
    tl.to(this.ornament.auraUniforms.uOpacity, { value: 0.5, duration: 2.8, ease: 'sine.inOut' }, 14.8);

    tl.fromTo(
      this.sparks.uniforms.uIntensity!,
      { value: 0 },
      { value: 0.9, duration: 2.1, ease: 'power1.out' },
      0.55,
    );
    tl.fromTo(this.sparks.uniforms.uSpeed!, { value: 0.6 }, { value: 1.25, duration: 2.2 }, 1.9);
    tl.to(this.sparks.uniforms.uIntensity!, { value: 1.0, duration: 0.7 }, 3.55);
    tl.to(this.sparks.uniforms.uSpeed!, { value: 1.0, duration: 3.0 }, 4.0);
    tl.to(this.sparks.uniforms.uIntensity!, { value: 1.35, duration: 0.9 }, 13.5);
    tl.to(this.sparks.uniforms.uIntensity!, { value: 0.82, duration: 2.2, ease: 'sine.inOut' }, 14.6);

    tl.fromTo(this.portalLight, { intensity: 0 }, { intensity: 3.0, duration: 1.5, ease: 'power2.out' }, 2.5);
    tl.to(this.portalLight, { intensity: 2.2, duration: 1.6 }, 4.6);
    tl.to(this.portalLight, { intensity: 3.3, duration: 0.9 }, 13.5);
    tl.to(this.portalLight, { intensity: 2.4, duration: 2.8, ease: 'sine.inOut' }, 14.6);

    // --- Открытие портала (2.15–4 с) ---
    tl.fromTo(
      this.mask.scale,
      { x: 0.001, y: 0.001, z: 1 },
      { x: 1, y: 1, z: 1, duration: 1.85, ease: 'power3.inOut' },
      2.15,
    );
    tl.fromTo(
      this.world.group.scale,
      { x: 0.86, y: 0.86, z: 1 },
      { x: 1, y: 1, z: 1, duration: 2.6, ease: 'power2.out' },
      2.15,
    );
    tl.fromTo(
      this.ornament.flash.scale,
      { x: 0.72, y: 0.72, z: 1 },
      { x: 1.35, y: 1.35, z: 1, duration: 1.15, ease: 'power2.out' },
      3.84,
    );
    tl.fromTo(this.ornament.flashUniforms.uOpacity, { value: 0 }, { value: 0.95, duration: 0.16, ease: 'power2.in' }, 3.84);
    tl.to(this.ornament.flashUniforms.uOpacity, { value: 0, duration: 0.95, ease: 'power2.out' }, 4.02);

    // --- Внутренний мир: свет, город, трава (4–8 с) ---
    tl.fromTo(
      this.world.lighting,
      { cityGlow: 0.9, sunGlow: 0.45, streetGlow: 0.1 },
      { sunGlow: 0.82, streetGlow: 0.28, duration: 2.6, ease: 'power2.out' },
      3.6,
    );
    tl.fromTo(
      this.world.motes.uniforms.uIntensity!,
      { value: 0 },
      { value: 0.95, duration: 2.2, ease: 'power2.out' },
      3.7,
    );
    tl.fromTo(
      this.world.tower.scale,
      { x: 0.001, y: 0.001, z: 0.001 },
      { x: 1, y: 1, z: 1, duration: 0.95, ease: 'back.out(1.6)' },
      4.3,
    );
    this.world.buildings.forEach((building, index) => {
      tl.fromTo(
        building.mesh.scale,
        { y: 0.001 },
        { y: building.height, duration: 1.0, ease: 'back.out(1.5)' },
        4.18 + index * 0.07,
      );
    });
    // Крыши и купола — отдельные меши с собственной высотой и задержкой.
    this.world.group.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || (mesh.name !== 'TentRoof' && mesh.name !== 'Dome')) return;
      const target = mesh.userData.targetHeight as number | undefined;
      const delay = (mesh.userData.riseDelay as number | undefined) ?? 0;
      if (target === undefined) return;
      tl.fromTo(
        mesh.scale,
        { y: 0.001 },
        { y: target, duration: 0.75, ease: 'back.out(1.7)' },
        4.62 + delay,
      );
    });
    tl.fromTo(this.world.grassUniforms.uGrowth!, { value: 0 }, { value: 1, duration: 2.8, ease: 'power2.out' }, 4.35);

    // --- Новый мир (13.5–18 с) ---
    tl.to(this.world.lighting, { cityGlow: 1.42, duration: 0.9, ease: 'power2.out' }, 13.5);
    tl.to(this.world.lighting, { cityGlow: 1.18, duration: 2.6, ease: 'sine.inOut' }, 14.5);
    tl.to(this.world.lighting, { sunGlow: 1.05, duration: 1.0 }, 13.5);
    tl.to(this.world.lighting, { sunGlow: 0.86, duration: 2.6, ease: 'sine.inOut' }, 14.6);
    tl.to(this.world.lighting, { streetGlow: 0.55, duration: 0.9 }, 13.5);
    tl.to(this.world.lighting, { streetGlow: 0.42, duration: 2.6, ease: 'sine.inOut' }, 14.6);
    tl.to(this.world.motes.uniforms.uIntensity!, { value: 1.25, duration: 0.9 }, 13.5);
    tl.to(this.world.motes.uniforms.uIntensity!, { value: 0.9, duration: 2.4, ease: 'sine.inOut' }, 14.6);

    // --- Полёт беркута ---
    const prevQ = startQuat.clone();
    const pose = (
      at: number,
      duration: number,
      pos: [number, number, number],
      dir: [number, number, number],
      roll: number,
      scale: number,
      ease: string,
      exactQuat?: THREE.Quaternion,
    ) => {
      this.addFlightPose(tl, at, duration, pos, dir, roll, scale, ease, exactQuat, prevQ);
    };

    // Маленькая птица кружит внутри портала (4.2–8 с).
    pose(4.2, 0.5, [0.0, pc.y + 0.06, -1.05], [0.1, 0.2, 1], 0, 0.36, 'power2.out');
    pose(4.9, 0.9, [0.07, pc.y + 0.09, -1.13], [0.55, 0.12, 0.82], -0.1, 0.37, 'sine.inOut');
    pose(5.8, 0.9, [-0.07, pc.y + 0.11, -1.03], [-0.6, 0.22, 0.76], 0.12, 0.4, 'sine.inOut');
    pose(6.7, 0.8, [0.02, pc.y + 0.075, -0.98], [0.55, 0.04, 0.84], -0.1, 0.42, 'sine.inOut');
    pose(7.5, 0.5, [0.0, pc.y + 0.07, -0.95], [0.1, 0.16, 1], 0, 0.44, 'sine.inOut');

    // Выход из портала (8–10.2 с).
    pose(8.0, 1.1, [-0.05, pc.y + 0.14, -0.45], [0.05, 0.25, 1], 0, 0.6, 'power1.in');
    pose(9.1, 1.1, [-0.11, pc.y + 0.23, 0.14], [-0.4, 0.36, 1], -0.2, 0.82, 'power2.out');

    // Облёт плаката (10.2–16.6 с).
    pose(10.2, 1.0, [-0.29, pc.y + 0.34, 0.33], [-0.05, 0.38, 0.92], -0.35, 1, 'power2.inOut');
    pose(11.2, 1.0, [0.0, pc.y + 0.4, 0.39], [0.95, 0.16, 0.3], -0.22, 1, 'power1.inOut');
    pose(12.2, 1.0, [0.32, pc.y + 0.3, 0.36], [0.72, -0.34, 0.38], 0.3, 1, 'power1.inOut');
    pose(13.2, 1.1, [0.36, pc.y + 0.1, 0.37], [0.35, -0.45, 0.82], 0.34, 1, 'power1.inOut');
    pose(14.3, 1.1, [0.26, pc.y - 0.03, 0.39], [-0.65, -0.08, 0.75], 0.05, 1, 'power1.inOut');
    pose(15.4, 1.2, [0.07, pc.y + 0.05, 0.4], [0.45, 0.3, 0.82], -0.18, 1, 'power1.inOut');

    // Плавно приходим в исходную точку орбиты IDLE.
    const idleStart = this.idlePose(EAGLE.idleStartAngle);
    pose(16.6, 1.4, [idleStart.x, idleStart.y, idleStart.z], [0, 0, 1], 0, 1, 'sine.inOut', idleStart.quat);

    // Гарантированная длительность 18 с.
    tl.set({}, {}, TIMELINE.total);
  }

  // ------------------------------------------------------------------ состояние

  private enterPhase(phase: ShowPhase): void {
    if (this.currentPhase === phase) return;
    this.currentPhase = phase;
    if (phase === 'IDLE') {
      this.idleActive = true;
      this.idleBlend = 0;
      this.idleClock = 0;
    } else {
      this.idleActive = false;
      this.idleBlend = 0;
      this.idleClock = 0;
    }
    this.callbacks.onPhase?.(phase);
  }

  private emitCue(cue: SoundCue): void {
    this.callbacks.onCue?.(cue);
  }

  get phase(): ShowPhase | null {
    return this.currentPhase;
  }

  /** Запуск шоу с нуля (в том числе повторный). */
  startShow(): void {
    if (this.disposed) return;
    this.paused = false;
    this.idleActive = false;
    this.idleBlend = 0;
    this.idleClock = 0;
    this.currentPhase = null;
    this.timeline.play(0);
  }

  pause(): void {
    this.paused = true;
    this.timeline.pause();
  }

  resume(): void {
    if (this.disposed) return;
    this.paused = false;
    if (this.timeline.progress() < 1) this.timeline.resume();
  }

  /** Отладочный переход к моменту времени (секунды). */
  seek(seconds: number, pauseTimeline = false): void {
    const target = clamp(seconds, 0, TIMELINE.total);
    this.currentPhase = null;
    this.idleActive = false;
    this.idleBlend = 0;
    this.idleClock = 0;
    this.timeline.time(target, false);
    if (pauseTimeline) this.timeline.pause();
  }

  applyQuality(tier: QualityTier, dpr: number): void {
    const factor = tier === 'high' ? 1 : tier === 'medium' ? 0.65 : 0.35;
    this.sparks.setCount(this.sparkMax * factor);
    this.sparks.uniforms.uPixelRatio!.value = dpr;
    this.world.setMoteCount(this.world.motes.maxCount * factor);
    this.world.motes.uniforms.uPixelRatio!.value = dpr;
    this.world.setBladeCount(grassBudget(this.mobile, tier));
  }

  /** Каждый кадр: dt в секундах, elapsed — время с запуска (не используется). */
  update(dt: number, _elapsed: number): void {
    if (this.paused || this.disposed) return;
    const step = Math.min(0.05, Math.max(0, dt));
    this.clock += step;
    this.updateGrassView(step);
    this.world.update(this.clock);
    this.sparks.uniforms.uTime!.value = this.clock;
    this.eagle?.update(step);
    this.applyFlight(step);
  }

  /**
   * Трава растёт на склоне долины перед порталом и рассчитана на взгляд
   * спереди/сверху. Если зритель смотрит на плакат снизу вверх (камера ниже
   * центра плаката), травинки плавно уходят в землю и при нулевой видимости
   * не рисуются вовсе; при возврате камеры на уровень плаката — отрастают.
   * Камера при этом только читается, её положение не изменяется.
   */
  private updateGrassView(dt: number): void {
    // Пока якорь скрыт (маркер не найден), траву не трогаем.
    if (!this.camera || (this.root.parent && !this.root.parent.visible)) {
      if (this.grassVisibility !== 1) {
        this.grassVisibility = 1;
        this.world.setGrassViewScale(1);
      }
      return;
    }

    // Положение камеры в локальных координатах плаката (1 = ширина плаката,
    // +Y вверх, 0 — центр плаката).
    this.root.updateWorldMatrix(true, false);
    this.camera.getWorldPosition(_camWorld);
    _invRoot.copy(this.root.matrixWorld).invert();
    _camWorld.applyMatrix4(_invRoot);
    const y = _camWorld.y;

    const { hideBelowY, showAboveY, smoothingSeconds } = SCENE.grassView;
    const target = smoothstep((y - hideBelowY) / (showAboveY - hideBelowY));

    if (dt <= 0) {
      this.grassVisibility = target;
    } else {
      const k = 1 - Math.exp(-dt / Math.max(0.01, smoothingSeconds));
      this.grassVisibility += (target - this.grassVisibility) * k;
      if (Math.abs(target - this.grassVisibility) < 0.002) this.grassVisibility = target;
    }
    this.world.setGrassViewScale(this.grassVisibility);
  }

  private applyFlight(dt: number): void {
    const rig = this.eagle;
    if (!rig) return;

    let x = this.flight.x;
    let y = this.flight.y;
    let z = this.flight.z;
    let qx = this.flight.qx;
    let qy = this.flight.qy;
    let qz = this.flight.qz;
    let qw = this.flight.qw;
    let scale = this.flight.scale;

    if (this.idleActive) {
      this.idleClock += dt;
      this.idleBlend = Math.min(1, this.idleBlend + dt / 2.4);
      const blend = smoothstep(this.idleBlend);
      const target = this.idlePose(EAGLE.idleStartAngle + this.idleClock * EAGLE.idleOrbitSpeed);
      x = lerp(x, target.x, blend);
      y = lerp(y, target.y, blend);
      z = lerp(z, target.z, blend);
      scale = lerp(scale, 1, blend);
      _qa.set(qx, qy, qz, qw).normalize();
      _qb.copy(target.quat);
      _qa.slerp(_qb, blend);
      qx = _qa.x;
      qy = _qa.y;
      qz = _qa.z;
      qw = _qa.w;
    }

    rig.root.position.set(x, y, z);
    rig.root.quaternion.set(qx, qy, qz, qw).normalize();
    rig.root.scale.setScalar(scale);
    rig.root.visible = scale > 0.012;
  }

  debugInfo(): ExperienceDebugInfo {
    return {
      phase: this.currentPhase,
      timelineTime: this.timeline.time(),
      timelineDuration: this.timeline.duration(),
      eagleClip: this.eagle?.clipName ?? null,
      eagleClipDuration: this.eagle?.clipDuration ?? 0,
      portalOpen: this.mask.scale.x,
      idleBlend: this.idleBlend,
      grassVisibility: this.grassVisibility,
    };
  }

  /** Доступ к беркуту для отладки/тестов (не для продакшн-логики). */
  get eagleRig(): EagleRig | null {
    return this.eagle;
  }

  // ------------------------------------------------------------------ отладка

  private createDebugHelpers(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'DebugHelpers';
    const pc = SCENE.portalCenter;
    const addLineLoop = (points: THREE.Vector3[], color: number, name: string) => {
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const material = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9,
        depthTest: false,
        toneMapped: false,
      });
      const loop = new THREE.LineLoop(geometry, material);
      loop.name = name;
      loop.renderOrder = 70;
      loop.frustumCulled = false;
      group.add(loop);
    };

    const z = 0.035;
    addLineLoop(
      [
        new THREE.Vector3(-0.5, -SCENE.portalInnerRadius * 2.5, z),
        new THREE.Vector3(0.5, -SCENE.portalInnerRadius * 2.5, z),
        new THREE.Vector3(0.5, SCENE.portalInnerRadius * 2.5, z),
        new THREE.Vector3(-0.5, SCENE.portalInnerRadius * 2.5, z),
      ],
      0x6fb7ff,
      'DebugPosterFrame',
    );
    for (const radius of [SCENE.portalInnerRadius, SCENE.portalRadius]) {
      const circle: THREE.Vector3[] = [];
      for (let i = 0; i < 96; i += 1) {
        const a = (i / 96) * Math.PI * 2;
        circle.push(new THREE.Vector3(pc.x + Math.cos(a) * radius, pc.y + Math.sin(a) * radius, z));
      }
      addLineLoop(circle, 0xffc86b, `DebugPortalCircle_${radius}`);
    }
    const axes = new THREE.AxesHelper(0.22);
    (axes.material as THREE.LineBasicMaterial).depthTest = false;
    axes.position.z = z;
    axes.renderOrder = 70;
    group.add(axes);
    return group;
  }

  // ------------------------------------------------------------------ очистка

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.timeline.kill();
    this.eagle?.dispose();
    this.eagle = null;
    this.world.dispose();
    this.ornament.dispose();
    this.sparks.dispose();
    this.maskGeometry.dispose();
    this.maskMaterial.dispose();
    this.hemi.dispose();
    this.key.dispose();
    this.rim.dispose();
    this.portalLight.dispose();
    if (this.debugGroup) {
      this.debugGroup.traverse((object) => {
        const mesh = object as THREE.Line | THREE.Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material?.dispose();
      });
    }
    this.envTarget?.dispose();
    for (const item of this.rootItems) item.removeFromParent();
    this.rootItems.length = 0;
  }
}
