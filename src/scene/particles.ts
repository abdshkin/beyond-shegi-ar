import * as THREE from 'three';
import { mulberry32 } from '../utils/misc';

export interface ParticleField {
  points: THREE.Points;
  uniforms: Record<string, THREE.IUniform>;
  /** Полный бюджет частиц (для восстановления качества). */
  maxCount: number;
  /** Ограничить число рисуемых частиц (адаптивное качество). */
  setCount(count: number): void;
  dispose(): void;
}

const VERTEX_COMMON = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uIntensity;
  uniform float uPixelSize;
  uniform float uSpeed;
  attribute vec4 aParams; // x: скорость, y: фаза, z: размер, w: цвет
  varying float vAlpha;
  varying float vMix;
`;

const FRAGMENT_COMMON = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uOpacity;
  varying float vAlpha;
  varying float vMix;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float core = smoothstep(0.5, 0.0, d);
    float glow = pow(core, 2.1);
    vec3 col = mix(uColorA, uColorB, vMix);
    float alpha = glow * vAlpha * uOpacity;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

function stencilMaskParams(): THREE.ShaderMaterialParameters {
  return {
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.EqualStencilFunc,
    stencilFail: THREE.KeepStencilOp,
    stencilZFail: THREE.KeepStencilOp,
    stencilZPass: THREE.KeepStencilOp,
  };
}

export interface SparkFieldOptions {
  count: number;
  center: { x: number; y: number; z: number };
  innerRadius: number;
  outerRadius: number;
  /** Глубина (разброс по Z) вокруг центра. */
  depth: number;
  colorA: number;
  colorB: number;
  pixelSize?: number;
  opacity?: number;
  seed?: number;
  speed?: number;
}

/**
 * Вихрь золотых и голубых искр вокруг кольца-портала.
 * Движение полностью на GPU (uTime), поэтому частицы почти ничего не стоят CPU.
 */
export function createSparkField(options: SparkFieldOptions): ParticleField {
  const rand = mulberry32(options.seed ?? 2026);
  const count = options.count;
  const positions = new Float32Array(count * 3);
  const params = new Float32Array(count * 4);

  for (let i = 0; i < count; i += 1) {
    const angle = rand() * Math.PI * 2;
    // Больше искр — у внешнего края кольца, меньше — в середине «поля».
    const r = options.innerRadius + (options.outerRadius - options.innerRadius) * Math.pow(rand(), 0.72);
    positions[i * 3] = options.center.x + Math.cos(angle) * r;
    positions[i * 3 + 1] = options.center.y + Math.sin(angle) * r * 0.94;
    positions[i * 3 + 2] = options.center.z + (rand() - 0.35) * options.depth;
    params[i * 4] = rand();
    params[i * 4 + 1] = rand();
    params[i * 4 + 2] = 0.55 + rand() * 0.9;
    // 20% — холодные голубые, остальные — золотые.
    params[i * 4 + 3] = rand() < 0.2 ? 0.72 + rand() * 0.28 : rand() * 0.35;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aParams', new THREE.BufferAttribute(params, 4));

  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uPixelRatio: { value: 1 },
    uIntensity: { value: 0 },
    uSpeed: { value: options.speed ?? 1 },
    uPixelSize: { value: options.pixelSize ?? 8.5 },
    uOpacity: { value: options.opacity ?? 0.95 },
    uColorA: { value: new THREE.Color(options.colorA) },
    uColorB: { value: new THREE.Color(options.colorB) },
    uCenter: { value: new THREE.Vector3(options.center.x, options.center.y, options.center.z) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      ${VERTEX_COMMON}
      uniform vec3 uCenter;

      void main() {
        vec2 rel = position.xy - uCenter.xy;
        float r = length(rel);
        float baseAngle = atan(rel.y, rel.x);
        float swirl = uTime * uSpeed * (0.28 + aParams.x * 0.55);
        float angle = baseAngle + swirl + aParams.y * 0.35;

        // Дыхание радиуса и лёгкие вертикальные колебания.
        float breathe = sin(uTime * 0.7 + aParams.y * 6.2831) * 0.012 * uSpeed;
        float radius = r + breathe;
        vec3 p = vec3(
          uCenter.x + cos(angle) * radius,
          uCenter.y + sin(angle) * radius * 0.94 + sin(uTime * 0.9 + aParams.y * 12.0) * 0.01,
          position.z + sin(uTime * 0.65 + aParams.y * 9.0) * 0.035
        );

        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float twinkle = 0.55 + 0.45 * sin(uTime * (1.3 + aParams.x * 2.2) + aParams.y * 24.0);
        vAlpha = twinkle * uIntensity;
        vMix = aParams.w;
        gl_PointSize = uPixelSize * aParams.z * uPixelRatio * (2.0 / max(0.6, -mvPosition.z));
      }
    `,
    fragmentShader: /* glsl */ `
      ${FRAGMENT_COMMON}
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'Sparks';
  points.frustumCulled = false;
  points.renderOrder = 50;

  return {
    points,
    uniforms,
    maxCount: count,
    setCount(next: number) {
      const value = Math.max(0, Math.min(count, Math.round(next)));
      geometry.setDrawRange(0, value);
      points.visible = value > 0;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      points.removeFromParent();
    },
  };
}

export interface PortalMotesOptions {
  count: number;
  colorA: number;
  colorB: number;
  seed?: number;
  pixelSize?: number;
}

/**
 * Тёплые и холодные огоньки внутри портала (за stencil-маской).
 * Координаты — локальные координаты содержимого портала.
 */
export function createPortalMotes(options: PortalMotesOptions): ParticleField {
  const rand = mulberry32(options.seed ?? 777);
  const count = options.count;
  const positions = new Float32Array(count * 3);
  const params = new Float32Array(count * 4);

  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (rand() - 0.5) * 0.62;
    positions[i * 3 + 1] = -0.07 + rand() * 0.36;
    positions[i * 3 + 2] = -1.9 + rand() * 1.75;
    params[i * 4] = rand();
    params[i * 4 + 1] = rand();
    params[i * 4 + 2] = 0.6 + rand() * 0.8;
    params[i * 4 + 3] = rand() < 0.45 ? 0.7 + rand() * 0.3 : rand() * 0.3;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aParams', new THREE.BufferAttribute(params, 4));

  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uPixelRatio: { value: 1 },
    uIntensity: { value: 0 },
    uSpeed: { value: 1 },
    uPixelSize: { value: options.pixelSize ?? 6.5 },
    uOpacity: { value: 0.9 },
    uColorA: { value: new THREE.Color(options.colorA) },
    uColorB: { value: new THREE.Color(options.colorB) },
    uCenter: { value: new THREE.Vector3(0, 0, 0) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      ${VERTEX_COMMON}

      void main() {
        vec3 p = position;
        float t = uTime * uSpeed * (0.35 + aParams.x * 0.5) + aParams.y * 6.2831;
        p.x += sin(t * 0.9) * 0.022;
        p.y += sin(t * 1.4 + aParams.y * 3.0) * 0.03;
        p.z += cos(t * 0.7) * 0.05;

        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float twinkle = 0.5 + 0.5 * sin(t * 3.0 + aParams.y * 18.0);
        vAlpha = twinkle * uIntensity;
        vMix = aParams.w;
        gl_PointSize = uPixelSize * aParams.z * uPixelRatio * (2.0 / max(0.8, -mvPosition.z));
      }
    `,
    fragmentShader: /* glsl */ `
      ${FRAGMENT_COMMON}
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    ...stencilMaskParams(),
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'PortalMotes';
  points.frustumCulled = false;
  points.renderOrder = 14;

  return {
    points,
    uniforms,
    maxCount: count,
    setCount(next: number) {
      const value = Math.max(0, Math.min(count, Math.round(next)));
      geometry.setDrawRange(0, value);
      points.visible = value > 0;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      points.removeFromParent();
    },
  };
}
