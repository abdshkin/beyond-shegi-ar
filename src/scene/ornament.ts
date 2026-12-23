import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { SCENE } from '../app/config';

/** Геометрия из SVG-контура (ExtrudeGeometry по shapes из SVGLoader). */
function extrudeSvgPath(
  pathData: string,
  options: { depth: number; bevel?: number; curveSegments?: number },
): THREE.BufferGeometry[] {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 2 2"><path d="${pathData}"/></svg>`;
  const data = new SVGLoader().parse(svg);
  const geometries: THREE.BufferGeometry[] = [];
  const bevel = options.bevel ?? 0;
  for (const path of data.paths) {
    const shapes = SVGLoader.createShapes(path);
    for (const shape of shapes) {
      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: options.depth,
        bevelEnabled: bevel > 0,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 2,
        curveSegments: options.curveSegments ?? 10,
      });
      geometry.translate(0, 0, -options.depth / 2);
      geometries.push(geometry);
    }
  }
  return geometries;
}

// Контуры орнамента (декартовы координаты, +Y вверх).
const PATHS = {
  // Лепесток-«перо»: основание в (0,0), острие в (0, 0.064).
  petal:
    'M 0 0 C 0.014 0.010 0.021 0.026 0.016 0.041 C 0.012 0.053 0.005 0.059 0 0.064 ' +
    'C -0.005 0.059 -0.012 0.053 -0.016 0.041 C -0.021 0.026 -0.014 0.010 0 0 Z',
  diamond: 'M 0 0.012 L 0.0085 0 L 0 -0.012 L -0.0085 0 Z',
  corner:
    'M 0 0 L 0.105 0 L 0.105 -0.008 L 0.008 -0.008 L 0.008 -0.105 L 0 -0.105 Z',
} as const;

const RAY_COUNT = 12;
const RAY_BASE_RADIUS = 0.334;

export interface OrnamentRig {
  /** Группа в локальных координатах центра кольца (0,0 — центр портала). */
  group: THREE.Group;
  goldMaterial: THREE.MeshStandardMaterial;
  blueMaterial: THREE.MeshStandardMaterial;
  /** Меши, которые «расцветают» при пробуждении (с baseRotZ/baseScale в userData). */
  popPieces: THREE.Mesh[];
  /** Кольца-ободы, которые проявляются первыми. */
  rims: THREE.Mesh[];
  /** Мягкое аддитивное свечение вокруг кольца. */
  aura: THREE.Mesh;
  auraUniforms: {
    uColor: THREE.IUniform<THREE.Color>;
    uOpacity: THREE.IUniform<number>;
  };
  /** Вспышка в момент открытия портала. */
  flash: THREE.Mesh;
  flashUniforms: {
    uColor: THREE.IUniform<THREE.Color>;
    uInColor: THREE.IUniform<THREE.Color>;
    uOpacity: THREE.IUniform<number>;
  };
  /** Яркость золота (0…2). */
  setGlow(value: number): void;
  dispose(): void;
}

/**
 * Золотое кольцо-портал и орнаменты плаката.
 * Все элементы — ExtrudeGeometry из SVG-контуров (SVGLoader) + торы-ободы.
 * PLACEHOLDER: положение и радиусы кольца заданы в config.SCENE и будут
 * сверены с финальным poster.png.
 */
export function createOrnament(): OrnamentRig {
  const group = new THREE.Group();
  group.name = 'OrnamentRing';

  const goldMaterial = new THREE.MeshStandardMaterial({
    color: 0xe0a63f,
    metalness: 0.55,
    roughness: 0.28,
    emissive: 0x8a4f0c,
    emissiveIntensity: 0.35,
    envMapIntensity: 1.25,
  });
  const blueMaterial = new THREE.MeshStandardMaterial({
    color: 0x6fb7ff,
    metalness: 0.35,
    roughness: 0.25,
    emissive: 0x1c5ea8,
    emissiveIntensity: 0.65,
    envMapIntensity: 1.1,
  });

  const disposables: Array<{ dispose(): void }> = [goldMaterial, blueMaterial];
  const track = <T extends THREE.BufferGeometry | THREE.Material>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const inner = SCENE.portalInnerRadius;
  const outer = SCENE.portalRadius;

  // Тёмная подложка под орнаментом (только полоса кольца — камеру не затемняет).
  const bandGeometry = track(new THREE.RingGeometry(inner + 0.002, outer + 0.012, 128, 1));
  const bandMaterial = track(
    new THREE.MeshBasicMaterial({
      color: 0x090a10,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const band = new THREE.Mesh(bandGeometry, bandMaterial);
  band.name = 'RingBackdrop';
  band.position.z = 0.0015;
  band.renderOrder = 6;
  group.add(band);

  // Ободы кольца.
  const rims: THREE.Mesh[] = [];
  const addTorus = (radius: number, tube: number, z: number, name: string, material = goldMaterial) => {
    const geometry = track(new THREE.TorusGeometry(radius, tube, 10, 144));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.z = z;
    mesh.renderOrder = 30;
    group.add(mesh);
    rims.push(mesh);
    return mesh;
  };
  addTorus(outer, 0.0045, 0.005, 'RimOuter');
  addTorus((outer + inner + 0.035) / 2, 0.003, 0.008, 'RimMid');
  addTorus(inner, 0.011, 0.017, 'RimInner');

  // Геометрии для повторяющихся элементов.
  const petalGeometries = extrudeSvgPath(PATHS.petal, { depth: 0.009, bevel: 0.0022 }).map(track);
  const diamondGeometries = extrudeSvgPath(PATHS.diamond, { depth: 0.008, bevel: 0.0016 }).map(track);
  const cornerGeometries = extrudeSvgPath(PATHS.corner, { depth: 0.005, bevel: 0.0014 }).map(track);
  const petalGeometry = petalGeometries[0];
  const diamondGeometry = diamondGeometries[0];
  const cornerGeometry = cornerGeometries[0];
  if (!petalGeometry || !diamondGeometry || !cornerGeometry) {
    throw new Error('Не удалось построить SVG-геометрию орнамента');
  }

  const popPieces: THREE.Mesh[] = [];

  const registerPop = (mesh: THREE.Mesh, baseRotZ: number, baseScale: THREE.Vector3, z: number) => {
    mesh.userData.baseRotZ = baseRotZ;
    mesh.userData.baseScale = baseScale.clone();
    mesh.scale.copy(baseScale);
    mesh.rotation.z = baseRotZ;
    mesh.position.z = z;
    mesh.renderOrder = 31;
    group.add(mesh);
    popPieces.push(mesh);
    return mesh;
  };

  // 12 лучей-лепестков между средним и внешним ободом.
  for (let i = 0; i < RAY_COUNT; i += 1) {
    const angle = (i / RAY_COUNT) * Math.PI * 2 + Math.PI / 2;
    const mesh = new THREE.Mesh(petalGeometry, goldMaterial);
    mesh.name = `OrnamentRay_${i}`;
    mesh.position.x = Math.cos(angle) * RAY_BASE_RADIUS;
    mesh.position.y = Math.sin(angle) * RAY_BASE_RADIUS;
    registerPop(mesh, angle - Math.PI / 2, new THREE.Vector3(0.92, 0.95, 1), 0.012);
  }

  // 12 маленьких ромбов между лепестками.
  for (let i = 0; i < RAY_COUNT; i += 1) {
    const angle = (i / RAY_COUNT) * Math.PI * 2 + Math.PI / 2 + Math.PI / RAY_COUNT;
    const mesh = new THREE.Mesh(diamondGeometry, goldMaterial);
    mesh.name = `OrnamentDiamond_${i}`;
    mesh.position.x = Math.cos(angle) * 0.363;
    mesh.position.y = Math.sin(angle) * 0.363;
    registerPop(mesh, angle - Math.PI / 2, new THREE.Vector3(1.05, 1.05, 1), 0.013);
  }

  // 8 голубых вставок у внутреннего обода.
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const geometry = track(new THREE.CircleGeometry(0.0062, 14));
    const mesh = new THREE.Mesh(geometry, blueMaterial);
    mesh.name = `OrnamentStud_${i}`;
    mesh.position.set(Math.cos(angle) * 0.3055, Math.sin(angle) * 0.3055, 0.014);
    registerPop(mesh, 0, new THREE.Vector3(1, 1, 1), 0.014);
  }

  // 4 «лотоса» по сторонам света: три лепестка веером наружу.
  const cardinalAngles = [Math.PI / 2, 0, -Math.PI / 2, Math.PI];
  for (const centerAngle of cardinalAngles) {
    const fan = [-0.44, 0, 0.44] as const;
    const scales = [0.86, 1.32, 0.86] as const;
    fan.forEach((offset, index) => {
      const angle = centerAngle + offset;
      const scale = scales[index] ?? 1;
      const mesh = new THREE.Mesh(petalGeometry, goldMaterial);
      mesh.name = `OrnamentLotus_${index}`;
      mesh.position.x = Math.cos(angle) * (outer - 0.022);
      mesh.position.y = Math.sin(angle) * (outer - 0.022);
      registerPop(mesh, angle - Math.PI / 2, new THREE.Vector3(1.15 * scale, 1.2 * scale, 1), 0.014);
    });
  }

  // Верхний навершный орнамент (над кольцом).
  const crestY = outer + 0.085;
  const crestFan = [-0.52, 0, 0.52] as const;
  const crestScales = [1.05, 1.62, 1.05] as const;
  crestFan.forEach((offset, index) => {
    const angle = Math.PI / 2 + offset;
    const scale = crestScales[index] ?? 1;
    const mesh = new THREE.Mesh(petalGeometry, goldMaterial);
    mesh.name = `CrestPetal_${index}`;
    mesh.position.set(Math.cos(angle) * (crestY - 0.03), Math.sin(angle) * (crestY - 0.03) + 0.02, 0.012);
    registerPop(mesh, angle - Math.PI / 2, new THREE.Vector3(1.0 * scale, 1.15 * scale, 1), 0.012);
  });
  const crestDiamond = new THREE.Mesh(diamondGeometry, goldMaterial);
  crestDiamond.name = 'CrestDiamond';
  crestDiamond.position.set(0, crestY + 0.078, 0.012);
  registerPop(crestDiamond, 0, new THREE.Vector3(1.9, 1.9, 1), 0.012);

  // Тонкие лучи-линии по бокам навершия.
  const lineMaterial = new THREE.MeshBasicMaterial({
    color: 0xffc86b,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  disposables.push(lineMaterial);
  for (const side of [-1, 1]) {
    const lineGeometry = track(new THREE.PlaneGeometry(0.14, 0.0026));
    const line = new THREE.Mesh(lineGeometry, lineMaterial);
    line.name = 'CrestLine';
    line.position.set(side * 0.135, crestY - 0.006, 0.01);
    line.renderOrder = 31;
    // Линии не «расцветают» масштабом от нуля — проявляются прозрачностью в таймлайне.
    line.userData.baseOpacity = 0.72;
    group.add(line);
    popPieces.push(line);
    const endGeometry = track(new THREE.CircleGeometry(0.0055, 14));
    const end = new THREE.Mesh(endGeometry, blueMaterial);
    end.name = 'CrestLineEnd';
    end.position.set(side * 0.212, crestY - 0.006, 0.011);
    end.renderOrder = 31;
    group.add(end);
    popPieces.push(end);
    end.userData.baseOpacity = 1;
  }

  // Нижний разделитель под кольцом.
  const dividerY = -(outer + 0.024);
  const dividerDiamond = new THREE.Mesh(diamondGeometry, goldMaterial);
  dividerDiamond.name = 'DividerDiamond';
  dividerDiamond.position.set(0, dividerY, 0.012);
  registerPop(dividerDiamond, 0, new THREE.Vector3(1.8, 1.8, 1), 0.012);
  for (const side of [-1, 1]) {
    const leaf = new THREE.Mesh(petalGeometry, goldMaterial);
    leaf.name = 'DividerLeaf';
    leaf.position.set(side * 0.028, dividerY, 0.012);
    // Лепестки смотрят влево-вниз и вправо-вниз.
    registerPop(
      leaf,
      side > 0 ? -Math.PI / 2 - 0.55 : -Math.PI / 2 + 0.55,
      new THREE.Vector3(0.95, 1.0, 1),
      0.012,
    );
    const lineGeometry = track(new THREE.PlaneGeometry(0.165, 0.0024));
    const line = new THREE.Mesh(lineGeometry, lineMaterial);
    line.name = 'DividerLine';
    line.position.set(side * 0.205, dividerY, 0.01);
    line.renderOrder = 31;
    line.userData.baseOpacity = 0.6;
    group.add(line);
    popPieces.push(line);
    const dotGeometry = track(new THREE.CircleGeometry(0.005, 14));
    const dot = new THREE.Mesh(dotGeometry, blueMaterial);
    dot.name = 'DividerDot';
    dot.position.set(side * 0.288, dividerY, 0.011);
    dot.renderOrder = 31;
    dot.userData.baseOpacity = 1;
    group.add(dot);
    popPieces.push(dot);
  }

  // Уголки-рамки плаката (4 шт.).
  const halfW = 0.455;
  const halfH = 0.6;
  const cornerRotations = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
  const cornerPositions: Array<[number, number]> = [
    [-halfW, halfH],
    [halfW, halfH],
    [halfW, -halfH],
    [-halfW, -halfH],
  ];
  cornerPositions.forEach(([x, y], index) => {
    const mesh = new THREE.Mesh(cornerGeometry, goldMaterial);
    mesh.name = `Corner_${index}`;
    mesh.position.set(x, y, 0.006);
    registerPop(mesh, cornerRotations[index] ?? 0, new THREE.Vector3(1, 1, 1), 0.006);
  });

  // Мягкое аддитивное свечение кольца.
  const auraUniforms = {
    uColor: { value: new THREE.Color(0xffc86b) },
    uOpacity: { value: 0 },
    uRing: { value: inner / 0.75 },
    uWidth: { value: 0.05 },
    uTime: { value: 0 },
  };
  const auraGeometry = track(new THREE.PlaneGeometry(1.5, 1.5));
  const auraMaterial = track(
    new THREE.ShaderMaterial({
      uniforms: auraUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uRing;
        uniform float uWidth;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv - 0.5;
          float d = length(p) * 2.0;
          float band = exp(-pow((d - uRing) / uWidth, 2.0));
          float halo = exp(-pow(max(d - uRing, 0.0) / 0.22, 2.0)) * 0.32;
          float inner = smoothstep(uRing + 0.02, uRing - 0.16, d) * 0.16;
          float pulse = 0.88 + 0.12 * sin(uTime * 2.2);
          float alpha = (band + halo + inner) * uOpacity * pulse;
          gl_FragColor = vec4(uColor * (0.85 + band * 0.55), alpha);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  const aura = new THREE.Mesh(auraGeometry, auraMaterial);
  aura.name = 'PortalAura';
  aura.position.z = 0.004;
  aura.renderOrder = 45;
  aura.visible = false;
  group.add(aura);

  // Вспышка открытия портала.
  const flashUniforms = {
    uColor: { value: new THREE.Color(0xffe3a6) },
    uInColor: { value: new THREE.Color(0x6fb7ff) },
    uOpacity: { value: 0 },
    uTime: { value: 0 },
  };
  const flashGeometry = track(new THREE.PlaneGeometry(1.7, 1.7));
  const flashMaterial = track(
    new THREE.ShaderMaterial({
      uniforms: flashUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform vec3 uInColor;
        uniform float uOpacity;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv - 0.5;
          float d = length(p) * 2.0;
          float ang = atan(p.y, p.x);
          float rays = 0.68 + 0.32 * pow(abs(sin(ang * 6.0 + uTime * 0.2)), 5.0);
          float glow = pow(max(0.0, 1.0 - d), 2.4) * rays;
          float ring = exp(-pow((d - ${(inner / 0.85).toFixed(4)}) / 0.035, 2.0)) * 0.55;
          vec3 col = mix(uInColor, uColor, smoothstep(0.0, 0.55, d));
          gl_FragColor = vec4(col * (glow + ring), (glow + ring) * uOpacity);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  const flash = new THREE.Mesh(flashGeometry, flashMaterial);
  flash.name = 'PortalFlash';
  flash.position.z = 0.03;
  flash.renderOrder = 46;
  flash.visible = false;
  group.add(flash);

  return {
    group,
    goldMaterial,
    blueMaterial,
    popPieces,
    rims,
    aura,
    auraUniforms: {
      uColor: auraUniforms.uColor,
      uOpacity: auraUniforms.uOpacity,
    },
    flash,
    flashUniforms: {
      uColor: flashUniforms.uColor,
      uInColor: flashUniforms.uInColor,
      uOpacity: flashUniforms.uOpacity,
    },
    setGlow(value: number) {
      goldMaterial.emissiveIntensity = value;
    },
    dispose() {
      for (const item of disposables) item.dispose();
      group.removeFromParent();
    },
  };
}
