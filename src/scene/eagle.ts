import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EAGLE } from '../app/config';
import { clamp } from '../utils/misc';

export interface EagleRig {
  /** Корневая группа беркута: её трансформирует полёт в experience. */
  root: THREE.Group;
  clipName: string | null;
  clipDuration: number;
  /** Реальные секунды; внутри mixer.timeScale = animationSpeed (0.25). */
  update(dt: number): void;
  /** Материалы для назначения envMap / отладки. */
  materials: THREE.MeshStandardMaterial[];
  dispose(): void;
}

/**
 * Бесшовный цикл для клипа с неидеальным стыком (motion4, ≈6,65°):
 * два действия AnimationAction идут с перекрытием, вес плавно перетекает
 * от затухающего действия к новому. Скорость обоих = animationSpeed.
 */
class CrossfadeLoop {
  private active: THREE.AnimationAction;
  private standby: THREE.AnimationAction;
  private fading = false;
  private readonly fade: number;
  private readonly duration: number;

  constructor(mixer: THREE.AnimationMixer, clip: THREE.AnimationClip, fadeClipSeconds: number) {
    this.duration = clip.duration;
    this.fade = Math.max(0.2, Math.min(fadeClipSeconds, clip.duration * 0.3));
    const a = mixer.clipAction(clip);
    const b = mixer.clipAction(clip);
    for (const action of [a, b]) {
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = false;
    }
    a.reset();
    a.play();
    a.setEffectiveWeight(1);
    b.reset();
    b.play();
    b.setEffectiveWeight(0);
    b.enabled = false;
    this.active = a;
    this.standby = b;
  }

  update(): void {
    if (!this.fading) {
      if (this.active.time >= this.duration - this.fade) {
        this.standby.reset();
        this.standby.enabled = true;
        this.standby.play();
        this.standby.setEffectiveWeight(0);
        this.fading = true;
      }
      return;
    }

    const start = this.duration - this.fade;
    const progress = clamp((this.active.time - start) / this.fade, 0, 1);
    const eased = progress * progress * (3 - 2 * progress);
    this.active.setEffectiveWeight(1 - eased);
    this.standby.setEffectiveWeight(eased);

    if (progress >= 1 || this.active.time >= this.duration - 1e-3) {
      this.active.setEffectiveWeight(0);
      this.active.enabled = false;
      const previous = this.active;
      this.active = this.standby;
      this.standby = previous;
      this.active.setEffectiveWeight(1);
      this.fading = false;
    }
  }
}

/**
 * Загружает public/models/eagle.glb, нормализует размер и ориентацию
 * (исходная модель смотрит в -Z, размах крыльев — по X) и запускает
 * замедленную анимацию motion4. Реальные габариты измерены в браузере:
 * 143.6 × 82.2 × 95.0 единиц, центр (−100, 100.6, 91.8).
 */
export async function loadEagle(): Promise<EagleRig> {
  const gltf = await new GLTFLoader().loadAsync(EAGLE.modelUrl);
  gltf.scene.updateMatrixWorld(true);

  const bounds = new THREE.Box3().setFromObject(gltf.scene);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const span = Math.max(size.x, size.z, 0.0001);
  const scale = EAGLE.wingspan / span;

  // Центрируем и разворачиваем «лицом» к +Z.
  gltf.scene.position.set(-center.x, -center.y, -center.z);
  const model = new THREE.Group();
  model.name = 'EagleModel';
  model.rotation.y = Math.PI;
  model.scale.setScalar(scale);
  model.add(gltf.scene);

  const root = new THREE.Group();
  root.name = 'Eagle';
  root.add(model);
  root.visible = false;

  const materials: THREE.MeshStandardMaterial[] = [];
  gltf.scene.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isMesh) return;
    mesh.frustumCulled = false;
    // Рисуем беркута после мира портала и орнамента (но до аддитивных частиц):
    // иначе содержимое портала со stencil-маской перекрывает его цвет.
    mesh.renderOrder = 60;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const source of list) {
      const material = source as THREE.MeshStandardMaterial;
      if (!material || !('isMeshStandardMaterial' in material)) continue;
      // Исходный материал включён в alphaMode BLEND; для стабильной сортировки
      // и отсутствия «ореолов» переводим прозрачность в alphaTest.
      material.transparent = false;
      material.alphaTest = 0.36;
      material.depthWrite = true;
      material.side = THREE.DoubleSide;
      material.roughness = 0.82;
      material.metalness = 0.04;
      material.envMapIntensity = 0.55;
      material.emissive = new THREE.Color(0x1b1308);
      material.emissiveIntensity = 0.32;
      if (material.map) material.map.anisotropy = 4;
      material.needsUpdate = true;
      materials.push(material);
    }
  });

  const clip = gltf.animations.find((item) => item.name === EAGLE.clipName) ?? gltf.animations[0] ?? null;
  let mixer: THREE.AnimationMixer | null = null;
  let loop: CrossfadeLoop | null = null;
  let clipDuration = 0;

  if (clip) {
    clipDuration = clip.duration;
    mixer = new THREE.AnimationMixer(gltf.scene);
    mixer.timeScale = EAGLE.animationSpeed;
    loop = new CrossfadeLoop(mixer, clip, EAGLE.loopCrossfadeClipSeconds);
    // Первый кадр позы, чтобы до старта не мелькал bind pose.
    mixer.update(0);
  }

  return {
    root,
    clipName: clip?.name ?? null,
    clipDuration,
    materials,
    update(dt: number) {
      if (!mixer) return;
      mixer.update(dt);
      loop?.update();
    },
    dispose() {
      if (mixer) {
        mixer.stopAllAction();
        mixer.uncacheRoot(gltf.scene);
        mixer = null;
        loop = null;
      }
      const seenGeometry = new Set<THREE.BufferGeometry>();
      const seenMaterial = new Set<THREE.Material>();
      const seenTexture = new Set<THREE.Texture>();
      gltf.scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry && !seenGeometry.has(mesh.geometry)) {
          seenGeometry.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of list) {
          if (!material || seenMaterial.has(material)) continue;
          seenMaterial.add(material);
          for (const value of Object.values(material)) {
            if (value && (value as THREE.Texture).isTexture) {
              const texture = value as THREE.Texture;
              if (!seenTexture.has(texture)) {
                seenTexture.add(texture);
                texture.dispose();
              }
            }
          }
          material.dispose();
        }
      });
      root.removeFromParent();
    },
  };
}
