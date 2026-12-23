import * as THREE from 'three';
import { QUALITY, SCENE, type QualityTier } from '../app/config';
import { createPortalMotes, type ParticleField } from './particles';
import { mulberry32, smoothstep } from '../utils/misc';

const HORIZON = SCENE.horizonLocalY;

/** Все материалы внутри портала рисуются только там, где stencil-маска равна 1. */
const STENCIL_EQUAL: THREE.MaterialParameters = {
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: THREE.EqualStencilFunc,
  stencilFail: THREE.KeepStencilOp,
  stencilZFail: THREE.KeepStencilOp,
  stencilZPass: THREE.KeepStencilOp,
};

/**
 * Лёгкий рельеф степи (локальные координаты содержимого портала).
 * К зрителю (z > 0) земля плавно опускается в долину: так нижнюю часть окна
 * портала заполняет нормальная по масштабу трава на склоне, а не огромный
 * «пустой» грунт прямо перед камерой.
 */
function groundHeight(x: number, z: number): number {
  const valley = -0.14 * smoothstep((z + 0.05) / 1.05);
  return (
    HORIZON +
    0.014 * Math.sin(x * 3.2 + z * 1.6) +
    0.008 * Math.sin(x * 6.1 - z * 2.4) +
    valley
  );
}

export interface CityBuilding {
  mesh: THREE.Mesh;
  /** Целевая высота (для анимации роста scale.y). */
  height: number;
}

export interface InnerWorldRig {
  group: THREE.Group;
  /** Здания, которые «вырастают» при открытии портала. */
  buildings: CityBuilding[];
  /** Центральная башня с шаром (появляется целиком). */
  tower: THREE.Group;
  /** Материалы окон (общий emissive для мерцания). */
  windowMaterials: THREE.MeshStandardMaterial[];
  /** Управляемые таймлайном параметры свечения. */
  lighting: {
    cityGlow: number;
    sunGlow: number;
    streetGlow: number;
  };
  /** Материалы, которым нужна карта окружения (золото, купола). */
  envTargets: THREE.MeshStandardMaterial[];
  grass: THREE.InstancedMesh;
  grassUniforms: Record<string, THREE.IUniform>;
  /** Высота/видимость травы (0…1). */
  motes: ParticleField;
  beam: THREE.Mesh;
  beamUniforms: Record<string, THREE.IUniform>;
  stars: THREE.Points;
  update(time: number): void;
  setBladeCount(count: number): void;
  setMoteCount(count: number): void;
  /**
   * Видимость травы 0…1: 1 — трава выросла полностью, 0 — полностью убрана
   * (используется при взгляде на плакат снизу вверх). Плавно укорачивает
   * травинки от основания и отключает отрисовку при нуле.
   */
  setGrassViewScale(scale: number): void;
  dispose(): void;
}

function gradientSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uGlow: { value: 0.5 } },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uGlow;
      varying vec3 vPos;

      vec3 skyColor(float y) {
        float h = y + 0.075; // высота над линией горизонта
        vec3 cBottom = vec3(0.20, 0.14, 0.12);
        vec3 cHorizon = vec3(1.00, 0.74, 0.42);
        vec3 cLow = vec3(0.86, 0.52, 0.42);
        vec3 cMid = vec3(0.22, 0.32, 0.62);
        vec3 cHigh = vec3(0.055, 0.095, 0.25);
        vec3 cTop = vec3(0.018, 0.028, 0.085);
        vec3 col = mix(cBottom, cHorizon, smoothstep(-0.02, 0.03, h));
        col = mix(col, cLow, smoothstep(0.03, 0.10, h));
        col = mix(col, cMid, smoothstep(0.09, 0.24, h));
        col = mix(col, cHigh, smoothstep(0.22, 0.52, h));
        col = mix(col, cTop, smoothstep(0.5, 1.05, h));
        return col;
      }

      void main() {
        vec3 col = skyColor(vPos.y);
        // Тёплое зарево у горизонта, чуть пульсирующее.
        float glow = exp(-pow((vPos.y + 0.055) / 0.085, 2.0));
        col += vec3(1.0, 0.62, 0.26) * glow * (0.22 + 0.05 * uGlow + 0.02 * sin(uTime * 0.6));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
    side: THREE.DoubleSide,
    depthWrite: true,
    toneMapped: false,
    ...STENCIL_EQUAL,
  });
}

function createSkyStars(): THREE.Points {
  const rand = mulberry32(41);
  const count = 110;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (rand() - 0.5) * 3.4;
    // Звёзды только в верхней части неба, над городом.
    positions[i * 3 + 1] = 0.12 + Math.pow(rand(), 0.8) * 1.1;
    positions[i * 3 + 2] = -2.92;
    sizes[i] = 1.1 + rand() * 2.2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  const uniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: 1 },
    uOpacity: { value: 0.75 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixelRatio;
      attribute float aSize;
      varying float vTw;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        vTw = 0.55 + 0.45 * sin(uTime * (1.2 + aSize * 0.6) + position.x * 31.0);
        gl_PointSize = aSize * uPixelRatio * (2.0 / max(0.6, -mv.z));
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vTw;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.05, d) * vTw * uOpacity;
        gl_FragColor = vec4(vec3(0.82, 0.9, 1.0), a);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    ...STENCIL_EQUAL,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'PortalSkyStars';
  points.frustumCulled = false;
  points.renderOrder = 13;
  return points;
}

function createSun(): {
  group: THREE.Group;
  haloUniforms: Record<string, THREE.IUniform>;
} {
  const group = new THREE.Group();
  group.name = 'PortalSun';
  group.position.set(0.085, 0.15, -2.8);

  const discGeometry = new THREE.CircleGeometry(0.078, 48);
  const discMaterial = new THREE.MeshBasicMaterial({
    color: 0xfff7e0,
    toneMapped: false,
    ...STENCIL_EQUAL,
  });
  const disc = new THREE.Mesh(discGeometry, discMaterial);
  disc.renderOrder = 11;
  group.add(disc);

  const haloUniforms = {
    uColor: { value: new THREE.Color(0xffc15e) },
    uOpacity: { value: 0.4 },
    uTime: { value: 0 },
  };
  const haloGeometry = new THREE.PlaneGeometry(0.72, 0.72);
  const haloMaterial = new THREE.ShaderMaterial({
    uniforms: haloUniforms,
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
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float core = exp(-pow(d / 0.26, 2.0));
        float wide = exp(-pow(d / 0.62, 2.0)) * 0.45;
        float pulse = 0.92 + 0.08 * sin(uTime * 0.9);
        float a = (core + wide) * uOpacity * pulse * 0.9;
        if (a < 0.003) discard;
        gl_FragColor = vec4(uColor * (0.8 + core * 0.5), a);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    ...STENCIL_EQUAL,
  });
  const halo = new THREE.Mesh(haloGeometry, haloMaterial);
  halo.position.z = -0.02;
  halo.renderOrder = 12;
  group.add(halo);

  return { group, haloUniforms };
}

function createRidge(options: {
  z: number;
  color: number;
  amplitude: number;
  phase1: number;
  phase2: number;
  base?: number;
  sharpness?: number;
}): THREE.Mesh {
  const shape = new THREE.Shape();
  const xMin = -2.4;
  const xMax = 2.4;
  const segments = 96;
  const base = HORIZON - 0.32;
  shape.moveTo(xMin, base);
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const x = xMin + (xMax - xMin) * t;
    const edge = Math.sin(Math.min(1, Math.min(t, 1 - t) * 7) * Math.PI * 0.5);
    const peaks = Math.pow(Math.abs(Math.sin(x * 2.45 + options.phase1)), options.sharpness ?? 1.5);
    const small = 0.5 + 0.5 * Math.sin(x * 7.3 + options.phase2);
    const y = HORIZON - 0.03 + edge * options.amplitude * ((options.base ?? 0.42) + 0.5 * peaks + 0.16 * small);
    shape.lineTo(x, y);
  }
  shape.lineTo(xMax, base);
  shape.closePath();

  const geometry = new THREE.ShapeGeometry(shape, 1);
  const material = new THREE.MeshBasicMaterial({
    color: options.color,
    toneMapped: false,
    side: THREE.DoubleSide,
    ...STENCIL_EQUAL,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.z = options.z;
  mesh.renderOrder = 10;
  return mesh;
}

function createWindowTexture(seed: number, variant: 'blue' | 'mixed' | 'gold'): THREE.CanvasTexture {
  const rand = mulberry32(seed);
  const width = 96;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D недоступен для текстуры окон');

  // Тёмный фасад.
  const facade = ctx.createLinearGradient(0, 0, 0, height);
  facade.addColorStop(0, '#16213a');
  facade.addColorStop(1, '#0c1324');
  ctx.fillStyle = facade;
  ctx.fillRect(0, 0, width, height);

  const cols = 5;
  const rows = 22;
  const padX = 6;
  const cellW = (width - padX * 2) / cols;
  const cellH = (height - 16) / rows;
  const coldColors = ['#6fb7ff', '#a7d4ff', '#e4f2ff', '#4b8fe0', '#8fc7ff'];
  const warmColors = ['#ffc86b', '#ffdf9c', '#f0a83c'];

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const litChance = variant === 'blue' ? 0.62 : variant === 'mixed' ? 0.5 : 0.42;
      if (rand() > litChance) continue;
      const useWarm = variant === 'gold' ? rand() < 0.34 : variant === 'mixed' ? rand() < 0.12 : rand() < 0.05;
      const palette = useWarm ? warmColors : coldColors;
      const color = palette[Math.floor(rand() * palette.length)] ?? '#6fb7ff';
      ctx.globalAlpha = 0.55 + rand() * 0.45;
      ctx.fillStyle = color;
      ctx.fillRect(padX + col * cellW + 1.6, 8 + row * cellH + 1.8, cellW - 3.2, cellH - 3.6);
    }
  }
  ctx.globalAlpha = 1;

  // Горизонтальные межэтажные пояса.
  ctx.fillStyle = 'rgba(8, 12, 24, 0.55)';
  for (let row = 0; row <= rows; row += 1) {
    ctx.fillRect(0, 8 + row * cellH - 0.8, width, 1.4);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 2;
  return texture;
}

function createGrass(mobile: boolean): {
  mesh: THREE.InstancedMesh;
  material: THREE.ShaderMaterial;
  uniforms: Record<string, THREE.IUniform>;
  maxCount: number;
  geometry: THREE.BufferGeometry;
} {
  const maxCount = mobile ? QUALITY.bladesMobile : QUALITY.bladesDesktop;
  const rand = mulberry32(303);
  // Сужающаяся к кончику травинка: прямоугольник превращаем в узкий клин.
  const bladeGeometry = new THREE.PlaneGeometry(1, 1, 1, 4);
  const bladePos = bladeGeometry.attributes.position;
  if (bladePos) {
    for (let i = 0; i < bladePos.count; i += 1) {
      const t = bladePos.getY(i) + 0.5;
      bladePos.setX(i, bladePos.getX(i) * (1 - 0.86 * t));
    }
    bladePos.needsUpdate = true;
  }
  bladeGeometry.translate(0, 0.5, 0);

  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uGrowth: { value: 0 },
    // 0…1: видимость травы (плавно убирается при взгляде снизу вверх).
    uView: { value: 1 },
    uRootColor: { value: new THREE.Color(0x2e2110) },
    uTipColor: { value: new THREE.Color(0xdfa84f) },
    uGoldColor: { value: new THREE.Color(0xffd88a) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uGrowth;
      uniform float uView;
      varying float vHeight;
      varying float vSway;
      varying vec3 vWorld;

      void main() {
        vec3 p = position;
        // Высота травинки управляется отдельно, чтобы и рост, и «уход в землю»
        // масштабировались от основания на грунте, а не от центра плаката.
        float heightScale = uGrowth * uView;
        #ifdef USE_INSTANCING
          vec3 base = instanceMatrix[3].xyz;
          vec3 world = base
            + instanceMatrix[0].xyz * p.x
            + instanceMatrix[1].xyz * (p.y * heightScale)
            + instanceMatrix[2].xyz * p.z;
        #else
          vec3 world = vec3(p.x, p.y * heightScale, p.z);
        #endif
        float sway = sin(uTime * 1.55 + world.x * 11.0 + world.z * 7.0) * 0.55
                   + sin(uTime * 2.4 + world.x * 23.0 - world.z * 5.0) * 0.25;
        float bend = uv.y * uv.y * uView;
        world.x += sway * bend * 0.05;
        world.z += sway * bend * 0.018;
        vHeight = uv.y;
        vSway = sway;
        vWorld = world;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uRootColor;
      uniform vec3 uTipColor;
      uniform vec3 uGoldColor;
      varying float vHeight;
      varying float vSway;
      varying vec3 vWorld;

      void main() {
        float t = smoothstep(0.0, 1.0, vHeight);
        vec3 col = mix(uRootColor, uTipColor, t);
        // Блики на кончиках, чуть разные у разных травинок.
        float shimmer = 0.5 + 0.5 * sin(vWorld.x * 37.0 + vWorld.z * 19.0);
        col += uGoldColor * pow(vHeight, 3.0) * (0.22 + 0.3 * shimmer);
        col *= 0.82 + 0.18 * (vSway * 0.5 + 0.5) * t;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
    side: THREE.DoubleSide,
    toneMapped: false,
    ...STENCIL_EQUAL,
  });

  const mesh = new THREE.InstancedMesh(bladeGeometry, material, maxCount);
  mesh.name = 'SteppeGrass';
  mesh.frustumCulled = false;
  mesh.renderOrder = 11;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < maxCount; i += 1) {
    // 46% — основное поле, 20% — дальний план, 34% — ближний план до камеры:
    // без ближней травы нижняя часть окна портала остаётся пустой землёй.
    const pick = rand();
    let z: number;
    let height: number;
    let spread: number;
    let width: number;
    if (pick < 0.48) {
      // Основное поле перед городом.
      z = -0.45 + rand() * 0.7;
      height = 0.045 + rand() * 0.06;
      spread = 0.15 + (Math.abs(z) + 0.35) * 0.34;
      width = 0.008 + rand() * 0.007;
    } else if (pick < 0.8) {
      // Склоны долины на переднем плане: заполняют нижнюю часть окна портала.
      z = 0.25 + rand() * 0.73;
      height = 0.036 + rand() * 0.042;
      spread = 0.35 - 0.13 * z;
      width = 0.0065 + rand() * 0.006;
    } else {
      // Дальняя степь у подножия города.
      z = -1.05 + rand() * 0.6;
      height = 0.028 + rand() * 0.036;
      spread = 0.15 + (Math.abs(z) + 0.35) * 0.34;
      width = 0.006 + rand() * 0.006;
    }
    const x = (rand() * 2 - 1) * spread;
    dummy.position.set(x, groundHeight(x, z) - 0.002, z);
    dummy.rotation.set(0, rand() * Math.PI, (rand() - 0.5) * 0.28);
    dummy.scale.set(width, height, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;

  return { mesh, material, uniforms, maxCount, geometry: bladeGeometry };
}

/** Силуэт всадника на коне (простая стилизованная форма, смотрит вправо — к городу). */
function createRider(color: number): THREE.Group {
  const group = new THREE.Group();
  const shared = new THREE.MeshBasicMaterial({
    color,
    toneMapped: false,
    side: THREE.DoubleSide,
    ...STENCIL_EQUAL,
  });

  const addShape = (shape: THREE.Shape) => {
    const geometry = new THREE.ShapeGeometry(shape, 6);
    const mesh = new THREE.Mesh(geometry, shared);
    mesh.renderOrder = 13;
    group.add(mesh);
  };

  // Конь.
  const horse = new THREE.Shape();
  horse.moveTo(-0.05, 0.034);
  horse.lineTo(-0.032, 0.046);
  horse.lineTo(-0.006, 0.043);
  horse.lineTo(0.016, 0.046);
  horse.lineTo(0.031, 0.072); // шея
  horse.lineTo(0.046, 0.064); // морда
  horse.lineTo(0.038, 0.054);
  horse.lineTo(0.03, 0.042); // грудь
  horse.lineTo(0.027, 0.03);
  horse.lineTo(0.032, 0.0); // передняя нога
  horse.lineTo(0.024, 0.0);
  horse.lineTo(0.018, 0.026);
  horse.lineTo(0.002, 0.021); // живот
  horse.lineTo(-0.009, 0.022);
  horse.lineTo(-0.005, 0.0); // задняя нога
  horse.lineTo(-0.015, 0.0);
  horse.lineTo(-0.023, 0.027);
  horse.lineTo(-0.04, 0.03);
  horse.lineTo(-0.058, 0.02); // хвост
  horse.lineTo(-0.046, 0.038);
  horse.closePath();
  addShape(horse);

  // Всадник: корпус и голова.
  const body = new THREE.Shape();
  body.moveTo(-0.008, 0.044);
  body.lineTo(-0.004, 0.068);
  body.lineTo(0.008, 0.07);
  body.lineTo(0.012, 0.058);
  body.lineTo(0.008, 0.044);
  body.closePath();
  addShape(body);

  const head = new THREE.Shape();
  head.absarc(0.004, 0.081, 0.0085, 0, Math.PI * 2, false);
  addShape(head);

  return group;
}

/**
 * Внутренний мир портала: заряженное небо, солнце, горы, степь, трава,
 * город будущего (процедурный, в духе Астаны) и два всадника на горизонте.
 * PLACEHOLDER: конкретные силуэты и пропорции — авторская процедурная сцена.
 */
export function createInnerWorld(options: { mobile: boolean }): InnerWorldRig {
  const group = new THREE.Group();
  group.name = 'InnerWorld';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const trackGeometry = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMaterial = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTexture = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // --- Небо ---
  const skyMaterial = trackMaterial(gradientSkyMaterial());
  const skyGeometry = trackGeometry(new THREE.PlaneGeometry(4.4, 3.0));
  const sky = new THREE.Mesh(skyGeometry, skyMaterial);
  sky.name = 'PortalSky';
  sky.position.set(0, 0.26, -2.98);
  sky.renderOrder = 10;
  group.add(sky);

  const stars = createSkyStars();
  geometries.push(stars.geometry);
  materials.push(stars.material as THREE.Material);
  group.add(stars);

  // --- Солнце ---
  const sun = createSun();
  group.add(sun.group);

  // --- Горы тремя слоями ---
  const ridges: THREE.Mesh[] = [
    createRidge({ z: -2.68, color: 0x4c5c93, amplitude: 0.17, phase1: 0.4, phase2: 1.2, base: 0.3, sharpness: 1.5 }),
    createRidge({ z: -2.5, color: 0x42457c, amplitude: 0.14, phase1: 1.9, phase2: 0.3, base: 0.34, sharpness: 1.7 }),
    createRidge({ z: -2.34, color: 0x4f3a5e, amplitude: 0.11, phase1: 3.1, phase2: 2.2, base: 0.38, sharpness: 1.3 }),
  ];
  for (const ridge of ridges) {
    geometries.push(ridge.geometry);
    materials.push(ridge.material as THREE.Material);
    group.add(ridge);
  }

  // --- Земля-степь ---
  // Плоскость намеренно уходит далеко к камере (z до +3), иначе лучи,
  // входящие в нижнюю часть портала, проходят под передним краем земли
  // и видят задник гор. Вся площадь вне окна портала отсекается stencil-маской.
  const groundGeometry = trackGeometry(new THREE.PlaneGeometry(6.6, 6.6, 46, 46));
  groundGeometry.rotateX(-Math.PI / 2);
  const pos = groundGeometry.attributes.position;
  if (!pos) throw new Error('У земли нет атрибута position');
  const colors = new Float32Array(pos.count * 3);
  const cNear = new THREE.Color(0x4a3622);
  const cMid = new THREE.Color(0x6a4a2b);
  const cFar = new THREE.Color(0xa26c3a);
  const tmpColor = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i) - 0.2;
    pos.setZ(i, z);
    pos.setY(i, groundHeight(x, z));
    const t = THREE.MathUtils.clamp((0.3 - z) / 2.7, 0, 1);
    if (t < 0.5) tmpColor.copy(cNear).lerp(cMid, t / 0.5);
    else tmpColor.copy(cMid).lerp(cFar, (t - 0.5) / 0.5);
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  groundGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  groundGeometry.computeVertexNormals();
  // Земля — незатейливо освещённая (unlit) плоскость с вершинными цветами:
  // так степь гарантированно остаётся тёплой и не сереет при разном свете.
  const groundMaterial = trackMaterial(
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      toneMapped: false,
      ...STENCIL_EQUAL,
    }),
  );
  const ground = new THREE.Mesh(groundGeometry, groundMaterial);
  ground.name = 'SteppeGround';
  ground.renderOrder = 10;
  group.add(ground);

  // --- Трава ---
  const grassRig = createGrass(options.mobile);
  geometries.push(grassRig.geometry);
  materials.push(grassRig.material);
  group.add(grassRig.mesh);

  // --- Город ---
  const cityGroup = new THREE.Group();
  cityGroup.name = 'FutureCity';
  // Город чуть крупнее «естественного» масштаба — так силуэт и огни читаются
  // в небольшом окне портала на экране телефона.
  cityGroup.scale.set(1.16, 1.1, 1.1);
  group.add(cityGroup);

  const windowTextures = [
    trackTexture(createWindowTexture(101, 'blue')),
    trackTexture(createWindowTexture(202, 'mixed')),
    trackTexture(createWindowTexture(303, 'gold')),
  ] as const;
  const windowMaterials = windowTextures.map((texture) =>
    trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x43506e,
        map: texture,
        emissive: 0xffffff,
        emissiveMap: texture,
        emissiveIntensity: 0.95,
        roughness: 0.55,
        metalness: 0.15,
        envMapIntensity: 0.6,
        ...STENCIL_EQUAL,
      }),
    ),
  );
  const goldMaterial = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xe6b24c,
      metalness: 0.55,
      roughness: 0.26,
      emissive: 0x8f520d,
      emissiveIntensity: 0.45,
      envMapIntensity: 1.25,
      ...STENCIL_EQUAL,
    }),
  );
  const domeMaterial = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x7fc0ff,
      metalness: 0.35,
      roughness: 0.28,
      emissive: 0x2a6bb5,
      emissiveIntensity: 0.55,
      envMapIntensity: 1.0,
      ...STENCIL_EQUAL,
    }),
  );

  // Единичные геометрии с основанием в y=0.
  const unitBox = trackGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
  const unitCylinder = trackGeometry(new THREE.CylinderGeometry(0.72, 1, 1, 10, 1).translate(0, 0.5, 0));
  const unitCone = trackGeometry(new THREE.ConeGeometry(1, 1, 6, 1).translate(0, 0.5, 0));
  const unitDome = trackGeometry(
    new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
  );
  const unitSphere = trackGeometry(new THREE.SphereGeometry(0.036, 24, 16));
  const unitTorus = trackGeometry(new THREE.TorusGeometry(0.05, 0.0055, 8, 36));
  const unitSpire = trackGeometry(new THREE.ConeGeometry(1, 1, 8, 1).translate(0, 0.5, 0));

  const buildings: CityBuilding[] = [];
  const risingRoofs: CityBuilding[] = [];

  interface BuildingSpec {
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    kind: 'box' | 'cyl';
    mat: 0 | 1 | 2;
    delay: number;
  }

  const specs: BuildingSpec[] = [
    // Левая группа
    { x: -0.36, z: -1.98, w: 0.07, d: 0.07, h: 0.17, kind: 'box', mat: 1, delay: 0.0 },
    { x: -0.29, z: -1.84, w: 0.055, d: 0.06, h: 0.235, kind: 'box', mat: 0, delay: 0.08 },
    { x: -0.238, z: -1.7, w: 0.066, d: 0.066, h: 0.135, kind: 'box', mat: 2, delay: 0.16 },
    { x: -0.178, z: -1.9, w: 0.05, d: 0.055, h: 0.205, kind: 'cyl', mat: 1, delay: 0.12 },
    { x: -0.33, z: -2.12, w: 0.08, d: 0.06, h: 0.12, kind: 'box', mat: 2, delay: 0.2 },
    // Правая группа
    { x: 0.07, z: -1.94, w: 0.055, d: 0.06, h: 0.155, kind: 'box', mat: 0, delay: 0.05 },
    { x: 0.128, z: -1.82, w: 0.06, d: 0.06, h: 0.225, kind: 'cyl', mat: 1, delay: 0.1 },
    { x: 0.19, z: -1.98, w: 0.075, d: 0.07, h: 0.135, kind: 'box', mat: 2, delay: 0.18 },
    { x: 0.24, z: -1.76, w: 0.06, d: 0.06, h: 0.19, kind: 'box', mat: 0, delay: 0.14 },
    { x: 0.31, z: -1.94, w: 0.07, d: 0.07, h: 0.16, kind: 'box', mat: 1, delay: 0.06 },
    { x: 0.375, z: -2.04, w: 0.065, d: 0.065, h: 0.115, kind: 'box', mat: 2, delay: 0.22 },
    // Дальний план
    { x: -0.26, z: -2.16, w: 0.09, d: 0.06, h: 0.105, kind: 'box', mat: 0, delay: 0.26 },
    { x: -0.09, z: -2.12, w: 0.085, d: 0.06, h: 0.115, kind: 'box', mat: 2, delay: 0.3 },
    { x: 0.165, z: -2.16, w: 0.1, d: 0.06, h: 0.1, kind: 'box', mat: 1, delay: 0.28 },
    { x: 0.32, z: -2.2, w: 0.09, d: 0.06, h: 0.12, kind: 'box', mat: 0, delay: 0.24 },
  ];

  for (const spec of specs) {
    const geometry = spec.kind === 'box' ? unitBox : unitCylinder;
    const material = windowMaterials[spec.mat];
    if (!material) continue;
    const mesh = new THREE.Mesh(geometry, material);
    const baseY = groundHeight(spec.x, spec.z) - 0.004;
    mesh.position.set(spec.x, baseY, spec.z);
    mesh.scale.set(spec.w, 0.001, spec.d);
    mesh.renderOrder = 10;
    mesh.name = 'Tower';
    cityGroup.add(mesh);
    buildings.push({ mesh, height: spec.h });
  }

  // Шатровые крыши и купола на нескольких башнях (появляются вместе с городом).
  const roofSpecs: Array<{ x: number; y: number; z: number; radius: number; h: number; delay: number; kind: 'cone' | 'dome' }> = [
    { x: -0.36, y: groundHeight(-0.36, -1.98) - 0.004 + 0.17, z: -1.98, radius: 0.052, h: 0.055, delay: 0.12, kind: 'cone' },
    { x: 0.24, y: groundHeight(0.24, -1.76) - 0.004 + 0.19, z: -1.76, radius: 0.048, h: 0.06, delay: 0.2, kind: 'cone' },
    { x: 0.07, y: groundHeight(0.07, -1.94) - 0.004 + 0.155, z: -1.94, radius: 0.04, h: 0.04, delay: 0.14, kind: 'dome' },
    { x: -0.238, y: groundHeight(-0.238, -1.7) - 0.004 + 0.135, z: -1.7, radius: 0.042, h: 0.038, delay: 0.22, kind: 'dome' },
  ];
  for (const spec of roofSpecs) {
    const isDome = spec.kind === 'dome';
    const mesh = new THREE.Mesh(isDome ? unitDome : unitCone, isDome ? domeMaterial : goldMaterial);
    mesh.position.set(spec.x, spec.y, spec.z);
    mesh.scale.set(spec.radius, 0.001, spec.radius);
    mesh.userData.targetHeight = spec.h;
    mesh.userData.riseDelay = spec.delay;
    mesh.renderOrder = 10;
    mesh.name = isDome ? 'Dome' : 'TentRoof';
    cityGroup.add(mesh);
    risingRoofs.push({ mesh, height: spec.h });
  }

  // Центральная башня с шаром (в духе Байтерека) — появляется целиком.
  const towerBaseX = -0.02;
  const towerBaseZ = -1.82;
  const towerBaseY = groundHeight(towerBaseX, towerBaseZ) - 0.004;
  const tower = new THREE.Group();
  tower.name = 'CentralTower';
  tower.position.set(towerBaseX, towerBaseY, towerBaseZ);
  tower.scale.setScalar(0.001);

  const shaft = new THREE.Mesh(unitCylinder, windowMaterials[0]);
  shaft.scale.set(0.036, 0.275, 0.036);
  shaft.renderOrder = 10;
  tower.add(shaft);

  const sphere = new THREE.Mesh(unitSphere, goldMaterial);
  sphere.position.set(0, 0.212, 0);
  sphere.renderOrder = 10;
  tower.add(sphere);

  const cradle = new THREE.Mesh(unitTorus, goldMaterial);
  cradle.position.set(0, 0.212, 0);
  cradle.rotation.x = 1.15;
  cradle.renderOrder = 10;
  tower.add(cradle);

  const cradle2 = cradle.clone();
  cradle2.rotation.set(1.15, 0, 1.1);
  tower.add(cradle2);

  const spire = new THREE.Mesh(unitSpire, goldMaterial);
  spire.position.set(0, 0.245, 0);
  spire.scale.set(0.012, 0.13, 0.012);
  spire.renderOrder = 10;
  tower.add(spire);

  cityGroup.add(tower);

  // Светящаяся линия у подножия города.
  const streetUniforms = {
    uColor: { value: new THREE.Color(0xffcf7a) },
    uOpacity: { value: 0.25 },
  };
  const streetGeometry = trackGeometry(new THREE.PlaneGeometry(0.95, 0.02));
  const streetMaterial = trackMaterial(
    new THREE.ShaderMaterial({
      uniforms: streetUniforms,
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
        varying vec2 vUv;
        void main() {
          float horizontal = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
          float vertical = exp(-pow((vUv.y - 0.5) / 0.22, 2.0));
          float a = horizontal * vertical * uOpacity;
          if (a < 0.003) discard;
          gl_FragColor = vec4(uColor, a);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      ...STENCIL_EQUAL,
    }),
  );
  const streetGlow = new THREE.Mesh(streetGeometry, streetMaterial);
  streetGlow.position.set(0, HORIZON + 0.022, -1.58);
  streetGlow.renderOrder = 15;
  cityGroup.add(streetGlow);

  // --- Вертикальный луч над центральной башней ---
  const beamUniforms = {
    uOpacity: { value: 0 },
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(0xaed8ff) },
    uWarm: { value: new THREE.Color(0xffd58a) },
  };
  const beamGeometry = trackGeometry(new THREE.PlaneGeometry(0.085, 0.42));
  beamGeometry.translate(0, 0.21, 0);
  const beamMaterial = trackMaterial(
    new THREE.ShaderMaterial({
      uniforms: beamUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform vec3 uWarm;
        uniform float uOpacity;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float vertical = pow(1.0 - vUv.y, 1.4);
          float horizontal = exp(-pow((vUv.x - 0.5) / 0.11, 2.0));
          float flicker = 0.82 + 0.18 * sin(uTime * 3.0 + vUv.y * 14.0);
          float a = vertical * horizontal * uOpacity * flicker;
          if (a < 0.003) discard;
          vec3 col = mix(uWarm, uColor, vUv.y);
          gl_FragColor = vec4(col * 1.25, a);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      ...STENCIL_EQUAL,
    }),
  );
  const beam = new THREE.Mesh(beamGeometry, beamMaterial);
  beam.name = 'TowerBeam';
  beam.position.set(towerBaseX, towerBaseY + 0.23, towerBaseZ - 0.03);
  beam.renderOrder = 15;
  group.add(beam);

  // --- Всадники на степном склоне слева ---
  const riderSpecs = [
    { x: -0.16, z: 0.16, scale: 1.0, flip: false },
    { x: -0.075, z: 0.05, scale: 0.84, flip: false },
  ];
  const riders: THREE.Group[] = [];
  for (const spec of riderSpecs) {
    const rider = createRider(0x0c1122);
    rider.position.set(spec.x, groundHeight(spec.x, spec.z) + 0.001, spec.z);
    rider.scale.set(spec.scale, spec.scale, 1);
    rider.name = 'Rider';
    group.add(rider);
    riders.push(rider);
    rider.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        geometries.push(mesh.geometry);
        if (!materials.includes(mesh.material as THREE.Material)) {
          materials.push(mesh.material as THREE.Material);
        }
      }
    });
  }

  // --- Огоньки внутри портала ---
  const motes = createPortalMotes({
    count: options.mobile ? QUALITY.motesMobile : QUALITY.motesDesktop,
    colorA: 0xffc86b,
    colorB: 0x6fb7ff,
    seed: 777,
  });
  group.add(motes.points);

  const lighting = { cityGlow: 0.95, sunGlow: 0.55, streetGlow: 0.25 };

  return {
    group,
    buildings,
    tower,
    windowMaterials,
    lighting,
    envTargets: [goldMaterial, domeMaterial],
    grass: grassRig.mesh,
    grassUniforms: grassRig.uniforms,
    motes,
    beam,
    beamUniforms,
    stars,
    update(time: number) {
      skyMaterial.uniforms.uTime!.value = time;
      const starsUniforms = stars.material instanceof THREE.ShaderMaterial ? stars.material.uniforms : null;
      if (starsUniforms?.uTime) starsUniforms.uTime.value = time;
      sun.haloUniforms.uTime!.value = time;
      sun.haloUniforms.uOpacity!.value = lighting.sunGlow;
      skyMaterial.uniforms.uGlow!.value = lighting.sunGlow;
      grassRig.uniforms.uTime!.value = time;
      beamUniforms.uTime!.value = time;
      streetUniforms.uOpacity!.value = lighting.streetGlow;
      beamUniforms.uOpacity!.value = THREE.MathUtils.clamp((lighting.cityGlow - 1.0) * 1.6, 0, 1);
      goldMaterial.emissiveIntensity = 0.4 + lighting.cityGlow * 0.22;
      domeMaterial.emissiveIntensity = 0.4 + lighting.cityGlow * 0.25;
      windowMaterials.forEach((material, index) => {
        const wave = 0.9 + 0.1 * Math.sin(time * 1.9 + index * 2.1);
        material.emissiveIntensity = lighting.cityGlow * wave;
      });
    },
    setBladeCount(count: number) {
      grassRig.mesh.count = Math.max(0, Math.min(grassRig.maxCount, Math.round(count)));
    },
    setMoteCount(count: number) {
      motes.setCount(count);
    },
    setGrassViewScale(scale: number) {
      const value = THREE.MathUtils.clamp(scale, 0, 1);
      grassRig.uniforms.uView!.value = value;
      grassRig.mesh.visible = value > 0.01;
    },
    dispose() {
      motes.dispose();
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      for (const texture of textures) texture.dispose();
      group.removeFromParent();
    },
  };
}

/** Модификатор бюджета для адаптивного качества. */
export function grassBudget(mobile: boolean, tier: QualityTier): number {
  const base = mobile ? QUALITY.bladesMobile : QUALITY.bladesDesktop;
  if (tier === 'high') return base;
  if (tier === 'medium') return Math.round(base * 0.65);
  return Math.round(base * 0.35);
}
