/**
 * Типы для вендорной сборки MindARThree (mind-ar@1.2.5).
 * Описываем только то, что реально использует проект.
 */
declare module 'mindar-three' {
  import type { Camera, Group, Scene, WebGLRenderer, Matrix4 } from 'three';

  export interface MindARAnchor {
    group: Group;
    targetIndex: number;
    visible: boolean;
    onTargetFound?: (() => void) | null;
    onTargetLost?: (() => void) | null;
    onTargetUpdate?: (() => void) | null;
  }

  export interface MindARThreeOptions {
    container: HTMLElement;
    imageTargetSrc: string;
    maxTrack?: number;
    uiLoading?: 'yes' | 'no';
    uiScanning?: 'yes' | 'no';
    uiError?: 'yes' | 'no';
    filterMinCF?: number | null;
    filterBeta?: number | null;
    warmupTolerance?: number | null;
    missTolerance?: number | null;
    userDeviceId?: string | null;
    environmentDeviceId?: string | null;
  }

  export class MindARThree {
    constructor(options: MindARThreeOptions);
    container: HTMLElement;
    scene: Scene;
    camera: Camera;
    renderer: WebGLRenderer;
    video: HTMLVideoElement;
    anchors: MindARAnchor[];
    controller?: unknown;
    start(): Promise<void>;
    stop(): void;
    addAnchor(targetIndex: number): MindARAnchor;
    resize(): void;
    /** Внутренняя матрица цели; используем только для диагностики в ?debug=1. */
    postMatrixs?: Matrix4[];
  }
}
