import * as THREE from 'three';
import {
  STABILIZATION,
  type StabilizationPreset,
  type StabilizationTuning,
} from '../app/config';
import { clamp } from '../utils/misc';

export interface StabilizerMetrics {
  /** Имя активного пресета (или 'off'). */
  preset: StabilizationPreset;
  /** Насколько сглаженная поза отличается от сырой: смещение, единицы плаката. */
  positionOffset: number;
  /** Насколько сглаженная поза отличается от сырой: угол, градусы. */
  rotationOffsetDeg: number;
  /** Активен ли фильтр (якорь видим и пресет не off). */
  active: boolean;
}

const IDENTITY = new THREE.Matrix4();

function smoothingFactor(cutoffHz: number, dt: number): number {
  const r = 2 * Math.PI * Math.max(0.0001, cutoffHz) * dt;
  return r / (r + 1);
}

/**
 * Внешний стабилизатор позы якоря MindAR.
 *
 * MindAR фильтрует матрицу собственным one-euro (filterMinCF 0.0001,
 * filterBeta 1000), но при дрожании рук и микроколебаниях трекера этого
 * часто недостаточно. Здесь поверх сырой позы якоря работает адаптивный
 * one-euro фильтр по положению, кватерниону и масштабу:
 *   - в покое срезаются высокочастотные дрожания (низкая частота среза);
 *   - при движении частота среза растёт вместе со скоростью, поэтому
 *     задержка остаётся небольшой;
 *   - при повторном захвате или резком скачке позы фильтр мгновенно
 *     «прилипает» к сырой позе, чтобы сцена не уезжала.
 *
 * Камера MindAR не изменяется: сглаживание применяется только к дочерней
 * группе contentRoot внутри anchor.group, поэтому все AR-объекты остаются
 * детьми anchor.group.
 */
export class AnchorStabilizer {
  private presetName: StabilizationPreset = 'balanced';
  private tuning: StabilizationTuning | null = null;
  private initialized = false;
  private forceSnap = true;

  private lastTime = 0;
  private readonly smoothPos = new THREE.Vector3();
  private readonly smoothQuat = new THREE.Quaternion();
  private readonly smoothScale = new THREE.Vector3(1, 1, 1);
  private readonly prevRawPos = new THREE.Vector3();
  private readonly prevRawQuat = new THREE.Quaternion();
  private readonly prevRawScale = new THREE.Vector3(1, 1, 1);
  private readonly filteredDerivative = new THREE.Vector3();
  private filteredAngularSpeed = 0;

  private readonly rawPos = new THREE.Vector3();
  private readonly rawQuat = new THREE.Quaternion();
  private readonly rawScale = new THREE.Vector3(1, 1, 1);
  private readonly rawWorld = new THREE.Matrix4();
  private readonly smoothWorld = new THREE.Matrix4();
  private readonly inverseRaw = new THREE.Matrix4();
  private readonly deltaPos = new THREE.Vector3();

  private currentPosOffset = 0;
  private currentRotOffsetDeg = 0;
  private isActive = false;

  constructor(
    private readonly anchorGroup: THREE.Group,
    private readonly contentRoot: THREE.Group,
    preset: StabilizationPreset = STABILIZATION.defaultPreset,
  ) {
    // contentRoot позиционируется только матрицей, которую считает стабилизатор.
    this.contentRoot.matrixAutoUpdate = false;
    this.contentRoot.matrix.identity();
    this.anchorGroup.add(this.contentRoot);
    this.setPreset(preset);
  }

  get preset(): StabilizationPreset {
    return this.presetName;
  }

  get root(): THREE.Group {
    return this.contentRoot;
  }

  /** Сменить пресет на лету (из отладочного API или по URL ?stab=...). */
  setPreset(preset: StabilizationPreset): void {
    this.presetName = preset;
    this.tuning = preset === 'off' ? null : STABILIZATION.presets[preset];
    this.initialized = false;
    this.forceSnap = true;
    this.currentPosOffset = 0;
    this.currentRotOffsetDeg = 0;
    if (!this.tuning) {
      this.contentRoot.matrix.identity();
      this.isActive = false;
    }
  }

  /** Сбросить фильтр: следующий кадр начнётся с сырой позы (после LOST/повторного захвата). */
  reset(): void {
    this.initialized = false;
    this.forceSnap = true;
    this.filteredDerivative.set(0, 0, 0);
    this.filteredAngularSpeed = 0;
  }

  /**
   * Вызывать каждый кадр до отрисовки. nowMs — общее время кадров (performance.now()).
   * Возвращает true, если якорь видим (и, значит, сцена активна).
   */
  update(nowMs: number): boolean {
    const anchor = this.anchorGroup;
    const content = this.contentRoot;

    // Якорь скрыт (маркер не найден): MindAR сам скрывает группу; сбрасываем
    // фильтр, чтобы при следующем захвате не было плавного «переезда».
    if (!anchor.visible) {
      this.initialized = false;
      this.isActive = false;
      this.currentPosOffset = 0;
      this.currentRotOffsetDeg = 0;
      return false;
    }

    const tuning = this.tuning;
    if (!tuning) {
      content.matrix.identity();
      this.isActive = false;
      this.currentPosOffset = 0;
      this.currentRotOffsetDeg = 0;
      return true;
    }

    // Сырая мировая матрица якоря: parent.matrixWorld (у MindAR это сцена,
    // обычно единичная) × anchor.matrix (её MindAR обновляет каждый кадр).
    const parent = anchor.parent;
    this.rawWorld.multiplyMatrices(parent ? parent.matrixWorld : IDENTITY, anchor.matrix);
    this.rawWorld.decompose(this.rawPos, this.rawQuat, this.rawScale);

    // Привести знак кватерниона к текущему сглаженному (кратчайший путь).
    if (this.smoothQuat.dot(this.rawQuat) < 0) {
      this.rawQuat.set(-this.rawQuat.x, -this.rawQuat.y, -this.rawQuat.z, -this.rawQuat.w);
    }

    if (!this.initialized || this.forceSnap) {
      this.snap(nowMs);
      this.applyCorrection();
      return true;
    }

    const rawDt = (nowMs - this.lastTime) / 1000;
    if (!(rawDt > 0)) {
      this.applyCorrection();
      return true;
    }
    const dt = clamp(rawDt, STABILIZATION.minDeltaSeconds, STABILIZATION.maxDeltaSeconds);
    this.lastTime = nowMs;

    const posDelta = this.rawPos.distanceTo(this.smoothPos);
    const rotDelta = 2 * Math.acos(clamp(Math.abs(this.smoothQuat.dot(this.rawQuat)), 0, 1));

    // Резкий скачок (перезахват, сбой трекера) — мгновенно принимаем новую позу.
    if (posDelta > tuning.snapDistance || rotDelta > tuning.snapAngle) {
      this.snap(nowMs);
      this.applyCorrection();
      return true;
    }

    // --- Положение ---
    this.deltaPos.subVectors(this.rawPos, this.prevRawPos).divideScalar(dt);
    const derivativeAlpha = smoothingFactor(STABILIZATION.dCutoff, dt);
    this.filteredDerivative.lerp(this.deltaPos, derivativeAlpha);
    const posCutoff =
      tuning.positionMinCutoff + tuning.positionBeta * this.filteredDerivative.length();
    const posAlpha = smoothingFactor(posCutoff, dt);
    this.smoothPos.lerp(this.rawPos, posAlpha);

    // --- Поворот (кватернион) ---
    const rawAngularSpeed =
      (2 * Math.acos(clamp(Math.abs(this.prevRawQuat.dot(this.rawQuat)), 0, 1))) / dt;
    this.filteredAngularSpeed += derivativeAlpha * (rawAngularSpeed - this.filteredAngularSpeed);
    const rotCutoff = tuning.rotationMinCutoff + tuning.rotationBeta * this.filteredAngularSpeed;
    const rotAlpha = smoothingFactor(rotCutoff, dt);
    this.smoothQuat.slerp(this.rawQuat, rotAlpha).normalize();

    // --- Масштаб ---
    const scaleAlpha = smoothingFactor(tuning.scaleMinCutoff, dt);
    this.smoothScale.lerp(this.rawScale, scaleAlpha);

    this.prevRawPos.copy(this.rawPos);
    this.prevRawQuat.copy(this.rawQuat);
    this.prevRawScale.copy(this.rawScale);

    this.applyCorrection();
    return true;
  }

  private snap(nowMs: number): void {
    this.smoothPos.copy(this.rawPos);
    this.smoothQuat.copy(this.rawQuat).normalize();
    this.smoothScale.copy(this.rawScale);
    this.prevRawPos.copy(this.rawPos);
    this.prevRawQuat.copy(this.rawQuat);
    this.prevRawScale.copy(this.rawScale);
    this.filteredDerivative.set(0, 0, 0);
    this.filteredAngularSpeed = 0;
    this.lastTime = nowMs;
    this.initialized = true;
    this.forceSnap = false;
  }

  private applyCorrection(): void {
    // world(contentRoot) = smoothWorld  =>  local = inverse(rawWorld) × smoothWorld
    this.smoothWorld.compose(this.smoothPos, this.smoothQuat, this.smoothScale);
    this.inverseRaw.copy(this.rawWorld).invert();
    this.contentRoot.matrix.multiplyMatrices(this.inverseRaw, this.smoothWorld);
    this.contentRoot.matrixWorldNeedsUpdate = true;

    this.currentPosOffset = this.rawPos.distanceTo(this.smoothPos);
    const dot = clamp(Math.abs(this.rawQuat.dot(this.smoothQuat)), 0, 1);
    this.currentRotOffsetDeg = (2 * Math.acos(dot) * 180) / Math.PI;
    this.isActive = true;
  }

  get metrics(): StabilizerMetrics {
    return {
      preset: this.presetName,
      positionOffset: this.currentPosOffset,
      rotationOffsetDeg: this.currentRotOffsetDeg,
      active: this.isActive,
    };
  }
}

/**
 * Один шаг скалярного one-euro фильтра — чистая функция для модульных проверок.
 */
export function oneEuroStep(
  value: number,
  previous: number,
  derivative: number,
  dt: number,
  minCutoff: number,
  beta: number,
  dCutoff: number = STABILIZATION.dCutoff,
): { value: number; derivative: number } {
  const rawDerivative = (value - previous) / dt;
  const aD = smoothingFactor(dCutoff, dt);
  const nextDerivative = derivative + aD * (rawDerivative - derivative);
  const cutoff = minCutoff + beta * Math.abs(nextDerivative);
  const a = smoothingFactor(cutoff, dt);
  return { value: previous + a * (value - previous), derivative: nextDerivative };
}
