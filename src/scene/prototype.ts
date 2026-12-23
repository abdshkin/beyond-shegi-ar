import * as THREE from 'three';
import { POSTER } from '../app/config';
import { disposeObjectTree } from '../ar/mindar';

export interface PrototypeRig {
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/**
 * PLACEHOLDER (этап 3): золотой куб на якоре — проверка тракта
 * «камера → маркер → 3D». На этапе 4 заменяется сценой портала.
 */
export function createTrackingPrototype(anchorGroup: THREE.Group): PrototypeRig {
  const root = new THREE.Group();
  root.name = 'PLACEHOLDER_stage3_cube';

  const geometry = new THREE.BoxGeometry(0.18, 0.18, 0.18, 2, 2, 2);
  const material = new THREE.MeshStandardMaterial({
    color: 0xd9a441,
    metalness: 0.2,
    roughness: 0.34,
    emissive: 0x7a430c,
    emissiveIntensity: 0.5,
  });
  const cube = new THREE.Mesh(geometry, material);
  cube.name = 'PLACEHOLDER_cube';
  cube.position.set(0, 0.02, 0.22);
  // Куб не должен проваливаться за near plane камеры даже на близком плане.
  cube.castShadow = false;
  cube.receiveShadow = false;

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    new THREE.LineBasicMaterial({ color: 0xffe2a6, transparent: true, opacity: 0.6 }),
  );
  cube.add(edges);

  // Свет — дети якоря, чтобы двигаться и исчезать вместе с плакатом.
  const hemi = new THREE.HemisphereLight(0xfff4dc, 0x172238, 2.2);
  const key = new THREE.DirectionalLight(0xffc86b, 3.2);
  key.position.set(0.9, 1.3, 1.7);
  const rim = new THREE.DirectionalLight(0x6fb7ff, 2.2);
  rim.position.set(-1.1, 0.5, -0.5);

  root.add(cube);
  anchorGroup.add(hemi, key, rim, root);

  return {
    update(dt, elapsed) {
      cube.rotation.y += dt * 0.75;
      cube.rotation.x = Math.sin(elapsed * 0.7) * 0.16;
      cube.position.y = 0.02 + Math.sin(elapsed * 1.5) * 0.012;
    },
    dispose() {
      disposeObjectTree(cube);
      hemi.dispose();
      key.dispose();
      rim.dispose();
      root.removeFromParent();
    },
  };
}

/** Размеры плаката доступны для проверок и последующих этапов. */
export const POSTER_FRAME = POSTER;
