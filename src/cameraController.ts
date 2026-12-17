import * as THREE from 'three';
import { anglesToCameraPosition, SNAP_DURATION_SECONDS } from './judgment';
import type { CameraAngles, SensitivityLevel, StageConfig, StagePhaseConfig } from './types';

export const MIN_PITCH_DEG = 10;
export const MAX_PITCH_DEG = 75;
export const GLOBAL_MIN_DISTANCE = 4.15;
export const GLOBAL_MAX_DISTANCE = 6.35;

const MAX_POINTER_DELTA_PX = 85;
const MAX_ANGULAR_VELOCITY_DEG_PER_SEC = 245;
// Fine-tuned damping for intuitive, silky-smooth orbit inertia without feeling slippery
const DAMPING_RATE = 6.2;
const RESET_DURATION_SECONDS = 0.55;
const IDLE_HINT_DELAY_SECONDS = 15.0;

const SENSITIVITY_MULTIPLIER: Record<SensitivityLevel, number> = {
  low: 0.68,
  medium: 1.0,
  high: 1.42,
};

function sanitizeDelta(val: number, limit: number): number {
  if (!Number.isFinite(val)) return 0;
  return THREE.MathUtils.clamp(val, -limit, limit);
}

function normalizeAzimuth(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return ((deg % 360) + 360) % 360;
}

export function shortestAngleDiffDeg(fromDeg: number, toDeg: number): number {
  if (!Number.isFinite(fromDeg) || !Number.isFinite(toDeg)) return 0;
  return ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
}

export interface CameraControllerCallbacks {
  onDragEnd: () => void;
  onUserInteraction: () => void;
  onDragStateChange?: (dragging: boolean) => void;
  onTap?: (clientX: number, clientY: number) => void;
  onPointerDownIntercept?: (clientX: number, clientY: number, pointerId: number) => boolean;
  onPointerMoveIntercept?: (clientX: number, clientY: number, pointerId: number) => void;
  onPointerUpIntercept?: (clientX: number, clientY: number, pointerId: number) => void;
  onPointerHover?: (clientX: number, clientY: number) => void;
}

export class OrbitCameraController {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly pivot = new THREE.Vector3(0, 1.12, 0);

  private azimuthDeg = 118;
  private pitchDeg = 26;
  private distance = 5.5;

  private velAzimuth = 0;
  private velPitch = 0;
  private velDistance = 0;

  private minDistance = 5.5;
  private maxDistance = 5.5;
  private zoomEnabled = false;

  private sensitivity: SensitivityLevel = 'medium';
  private invertRotation = false;
  private reduceMotion = false;

  private domElement: HTMLElement;
  private callbacks: CameraControllerCallbacks;
  private activePointers = new Map<number, { x: number; y: number }>();
  private primaryPointerId: number | null = null;
  private interceptedPointerId: number | null = null;
  private multiTouchGesture = false;
  private downPos = { x: 0, y: 0 };
  private downTimeMs = 0;
  private lastMoveTimeMs = 0;
  private movedDistPx = 0;
  private lastPinchDist: number | null = null;
  private dragging = false;
  private keyboardRotating = false;
  private recentDragSpeedDegPerSec = 0;
  private inputLocked = false;
  private slowZoneActive = false;

  private heldKeys = new Set<string>();
  private idleSeconds = 0;
  private idleHintActive = false;
  private titleOrbitTime = 0;

  private tween: {
    elapsed: number;
    duration: number;
    startAz: number;
    targetAz: number;
    startPt: number;
    targetPt: number;
    startDist: number;
    targetDist: number;
    easing?: 'outCubic' | 'inOutCubic';
    onComplete?: () => void;
  } | null = null;

  private slideshowQueue: Array<{
    az: number;
    pt: number;
    dist: number;
    duration: number;
    easing?: 'outCubic' | 'inOutCubic';
  }> = [];
  private slideshowOnComplete?: () => void;

  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerUpBound: (e: PointerEvent) => void;
  private onWheelBound: (e: WheelEvent) => void;
  private onTouchMovePreventBound: (e: TouchEvent) => void;
  private onWindowBlurBound: () => void;
  private onVisibilityChangeBound: () => void;
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    callbacks: CameraControllerCallbacks
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.callbacks = callbacks;

    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerUpBound = this.handlePointerUp.bind(this);
    this.onWheelBound = this.handleWheel.bind(this);
    this.onTouchMovePreventBound = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };
    this.onWindowBlurBound = this.releaseAllInputs.bind(this);
    this.onVisibilityChangeBound = () => {
      if (document.hidden) this.releaseAllInputs();
    };
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);

    domElement.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);
    window.addEventListener('blur', this.onWindowBlurBound);
    document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    domElement.addEventListener('wheel', this.onWheelBound, { passive: false });
    domElement.addEventListener('touchmove', this.onTouchMovePreventBound, { passive: false });
  }

  public setPreferences(sensitivity: SensitivityLevel, invertRotation: boolean, reduceMotion = false): void {
    this.sensitivity = sensitivity;
    this.invertRotation = invertRotation;
    this.reduceMotion = reduceMotion;
    if (reduceMotion) {
      this.velAzimuth *= 0.2;
      this.velPitch *= 0.2;
      this.velDistance *= 0.2;
    }
  }

  public configureForStage(stage: StageConfig, preserveCamera = false): void {
    this.pivot.set(0, THREE.MathUtils.clamp(stage.pivotY, 0.4, 2.5), 0);
    this.minDistance = Math.max(GLOBAL_MIN_DISTANCE, stage.minDistance);
    this.maxDistance = Math.min(GLOBAL_MAX_DISTANCE, stage.maxDistance);
    this.zoomEnabled = stage.requireDistance && this.maxDistance - this.minDistance > 0.05;
    if (!preserveCamera) {
      this.azimuthDeg = normalizeAzimuth(stage.initialAzimuthDeg);
      this.pitchDeg = THREE.MathUtils.clamp(stage.initialPitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG);
      this.distance = THREE.MathUtils.clamp(stage.initialDistance, this.minDistance, this.maxDistance);
    }
    this.velAzimuth = 0;
    this.velPitch = 0;
    this.velDistance = 0;
    this.tween = null;
    this.idleSeconds = 0;
    this.idleHintActive = false;
    this.setDragging(false);
    this.recentDragSpeedDegPerSec = 0;
    this.applyCameraTransform();
  }

  /** Seamless camera glide from Title screen orbit straight onto the desk */
  public glideFromTitleToStage(stage: StageConfig, onComplete: () => void): void {
    this.setInputLocked(true);
    this.pivot.set(0, THREE.MathUtils.clamp(stage.pivotY, 0.4, 2.5), 0);
    this.minDistance = Math.max(GLOBAL_MIN_DISTANCE, stage.minDistance);
    this.maxDistance = Math.min(GLOBAL_MAX_DISTANCE, stage.maxDistance);
    this.zoomEnabled = stage.requireDistance && this.maxDistance - this.minDistance > 0.05;
    // Start slightly zoomed out for a cinematic approach
    this.distance = Math.min(GLOBAL_MAX_DISTANCE + 0.8, stage.initialDistance + 0.85);
    this.applyCameraTransform();
    this.startTween(
      stage.initialAzimuthDeg,
      stage.initialPitchDeg,
      stage.initialDistance,
      0.85,
      onComplete
    );
  }

  public setCollectionViewAngle(aligned: boolean, phase: StagePhaseConfig): void {
    const targetAz = aligned ? phase.targetAzimuthDeg : normalizeAzimuth(phase.targetAzimuthDeg + 68);
    const targetPt = aligned
      ? phase.targetPitchDeg
      : THREE.MathUtils.clamp(phase.targetPitchDeg + 10, MIN_PITCH_DEG, MAX_PITCH_DEG);
    this.startTween(targetAz, targetPt, phase.targetDistance, 0.65);
  }

  public setInputLocked(locked: boolean): void {
    this.inputLocked = locked;
    if (locked) {
      this.releaseAllInputs();
    }
  }

  private releaseAllInputs(): void {
    this.dragging = false;
    this.keyboardRotating = false;
    this.callbacks.onDragStateChange?.(false);
    this.activePointers.clear();
    this.primaryPointerId = null;
    if (this.interceptedPointerId !== null) {
      const id = this.interceptedPointerId;
      this.interceptedPointerId = null;
      this.callbacks.onPointerUpIntercept?.(0, 0, id);
    }
    this.multiTouchGesture = false;
    this.lastPinchDist = null;
    this.heldKeys.clear();
    this.velAzimuth = 0;
    this.velPitch = 0;
    this.velDistance = 0;
  }

  private setDragging(val: boolean): void {
    const wasRotating = this.dragging || this.keyboardRotating;
    this.dragging = val;
    const isRotating = this.dragging || this.keyboardRotating;
    if (wasRotating !== isRotating) {
      this.callbacks.onDragStateChange?.(isRotating);
    }
  }

  private setKeyboardRotating(val: boolean): void {
    const wasRotating = this.dragging || this.keyboardRotating;
    this.keyboardRotating = val;
    const isRotating = this.dragging || this.keyboardRotating;
    if (wasRotating !== isRotating) {
      this.callbacks.onDragStateChange?.(isRotating);
    }
  }

  public setSlowZone(active: boolean): void {
    this.slowZoneActive = active;
  }

  public isDragging(): boolean {
    return this.dragging;
  }

  public isDraggingFast(): boolean {
    if (this.dragging && this.recentDragSpeedDegPerSec > 18) return true;
    const inertiaSpeed = Math.hypot(this.velAzimuth, this.velPitch);
    return inertiaSpeed > 18;
  }

  public getAngularSpeedDegPerSec(): number {
    return Math.max(this.recentDragSpeedDegPerSec, Math.hypot(this.velAzimuth, this.velPitch));
  }

  public isIdleHintActive(): boolean {
    return this.idleHintActive;
  }

  public getAngles(): CameraAngles {
    return {
      azimuthDeg: this.azimuthDeg,
      pitchDeg: this.pitchDeg,
      distance: this.distance,
    };
  }

  public setAnglesImmediate(azimuthDeg: number, pitchDeg: number, distance?: number): void {
    this.tween = null;
    this.velAzimuth = 0;
    this.velPitch = 0;
    this.velDistance = 0;
    this.azimuthDeg = normalizeAzimuth(azimuthDeg);
    this.pitchDeg = THREE.MathUtils.clamp(pitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG);
    if (typeof distance === 'number' && Number.isFinite(distance)) {
      this.distance = THREE.MathUtils.clamp(distance, this.minDistance, this.maxDistance);
    }
    this.applyCameraTransform();
  }

  public nudgeAzimuth(deltaDeg: number): void {
    if (this.inputLocked || this.tween) return;
    this.callbacks.onUserInteraction();
    this.idleSeconds = 0;
    this.idleHintActive = false;
    const scale = (this.slowZoneActive ? 0.5 : 1.0) * SENSITIVITY_MULTIPLIER[this.sensitivity];
    const sign = this.invertRotation ? -1 : 1;
    this.velAzimuth = sanitizeDelta(
      this.velAzimuth + deltaDeg * sign * scale * 5.0,
      MAX_ANGULAR_VELOCITY_DEG_PER_SEC
    );
  }

  public nudgeDistance(deltaDist: number): void {
    if (this.inputLocked || this.tween || !this.zoomEnabled) return;
    this.callbacks.onUserInteraction();
    this.idleSeconds = 0;
    this.idleHintActive = false;
    this.distance = THREE.MathUtils.clamp(this.distance + deltaDist, this.minDistance, this.maxDistance);
    this.applyCameraTransform();
  }

  public resetToInitial(stage: StageConfig): void {
    if (this.inputLocked) return;
    this.callbacks.onUserInteraction();
    this.idleSeconds = 0;
    this.idleHintActive = false;
    this.velAzimuth = 0;
    this.velPitch = 0;
    this.velDistance = 0;
    this.startTween(
      stage.initialAzimuthDeg,
      stage.initialPitchDeg,
      stage.initialDistance,
      RESET_DURATION_SECONDS
    );
  }

  public snapToPhase(phase: StagePhaseConfig, onComplete: () => void): void {
    this.setInputLocked(true);
    this.idleSeconds = 0;
    this.idleHintActive = false;
    this.startTween(
      phase.targetAzimuthDeg,
      phase.targetPitchDeg,
      phase.targetDistance,
      SNAP_DURATION_SECONDS,
      onComplete
    );
  }

  public swingForInspection(onComplete?: () => void): void {
    this.slideshowQueue = [];
    this.startTween(
      normalizeAzimuth(this.azimuthDeg + 34),
      THREE.MathUtils.clamp(this.pitchDeg + 6, MIN_PITCH_DEG, MAX_PITCH_DEG),
      Math.min(this.maxDistance, this.distance + 0.25),
      0.75,
      onComplete,
      'outCubic'
    );
  }

  public animateTo(
    targetAz: number,
    targetPt: number,
    targetDist: number,
    duration: number,
    onComplete?: () => void,
    easing: 'outCubic' | 'inOutCubic' = 'inOutCubic'
  ): void {
    this.slideshowQueue = [];
    this.slideshowOnComplete = undefined;
    this.startTween(targetAz, targetPt, targetDist, duration, onComplete, easing);
  }

  public startSlideshow(
    waypoints: Array<{ az: number; pt: number; dist: number; duration: number; easing?: 'outCubic' | 'inOutCubic' }>,
    onComplete?: () => void
  ): void {
    this.slideshowQueue = waypoints.slice();
    this.slideshowOnComplete = onComplete;
    this.advanceSlideshowQueue();
  }

  public cancelAnimations(): void {
    this.tween = null;
    this.slideshowQueue = [];
    this.slideshowOnComplete = undefined;
  }

  public isAnimating(): boolean {
    return this.tween !== null || this.slideshowQueue.length > 0;
  }

  private advanceSlideshowQueue(): void {
    const next = this.slideshowQueue.shift();
    if (!next) {
      const done = this.slideshowOnComplete;
      this.slideshowOnComplete = undefined;
      if (done) done();
      return;
    }
    this.startTween(
      next.az,
      next.pt,
      next.dist,
      next.duration,
      () => this.advanceSlideshowQueue(),
      next.easing ?? 'inOutCubic'
    );
  }

  private startTween(
    targetAz: number,
    targetPt: number,
    targetDist: number,
    duration: number,
    onComplete?: () => void,
    easing: 'outCubic' | 'inOutCubic' = 'outCubic'
  ): void {
    const clampedPt = THREE.MathUtils.clamp(targetPt, MIN_PITCH_DEG, MAX_PITCH_DEG);
    const clampedDist = THREE.MathUtils.clamp(targetDist, GLOBAL_MIN_DISTANCE, GLOBAL_MAX_DISTANCE + 0.8);
    const deltaAz = shortestAngleDiffDeg(this.azimuthDeg, targetAz);
    this.tween = {
      elapsed: 0,
      duration: Math.max(0.05, duration),
      startAz: this.azimuthDeg,
      targetAz: this.azimuthDeg + deltaAz,
      startPt: this.pitchDeg,
      targetPt: clampedPt,
      startDist: this.distance,
      targetDist: clampedDist,
      easing,
      onComplete,
    };
  }

  public updateResponsiveProjection(width: number, height: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    const aspect = safeW / safeH;
    this.camera.aspect = aspect;

    const baseFovDeg = 42;
    const transitionAspect = 1.15;
    if (aspect < transitionAspect) {
      // Preserve horizontal FOV smoothly from aspect === 1.15 downward (no jump at 1.15)
      const tanHalfBase = Math.tan(THREE.MathUtils.degToRad(baseFovDeg * 0.5));
      const computedVFovDeg = THREE.MathUtils.radToDeg(
        2 * Math.atan((tanHalfBase * transitionAspect) / Math.max(0.45, aspect))
      );
      this.camera.fov = THREE.MathUtils.clamp(computedVFovDeg, baseFovDeg, 68);
    } else {
      this.camera.fov = baseFovDeg;
    }
    this.camera.updateProjectionMatrix();
  }

  public update(
    dt: number,
    stage: StageConfig,
    activePhase: StagePhaseConfig,
    allowIdleHint: boolean,
    titleAutoOrbit: boolean,
    chillAutoOrbit = false
  ): void {
    const safeDt = THREE.MathUtils.clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);

    if (titleAutoOrbit) {
      this.titleOrbitTime += safeDt;
      this.azimuthDeg = normalizeAzimuth(this.azimuthDeg + 9.5 * safeDt);
      this.pitchDeg = 27 + Math.sin(this.titleOrbitTime * 0.45) * 3.0;
      this.applyCameraTransform();
      return;
    }

    if (chillAutoOrbit && !this.tween && !this.dragging) {
      this.titleOrbitTime += safeDt;
      this.azimuthDeg = normalizeAzimuth(this.azimuthDeg + 6.5 * safeDt);
      this.pitchDeg = THREE.MathUtils.clamp(
        this.pitchDeg + Math.sin(this.titleOrbitTime * 0.35) * 0.8 * safeDt,
        MIN_PITCH_DEG + 4,
        MAX_PITCH_DEG - 8
      );
      this.applyCameraTransform();
      return;
    }

    if (this.tween) {
      this.tween.elapsed += safeDt;
      const t = THREE.MathUtils.clamp(this.tween.elapsed / this.tween.duration, 0, 1);
      const ease =
        this.tween.easing === 'inOutCubic'
          ? t < 0.5
            ? 4 * t * t * t
            : 1 - Math.pow(-2 * t + 2, 3) / 2
          : 1 - Math.pow(1 - t, 3);
      this.azimuthDeg = normalizeAzimuth(THREE.MathUtils.lerp(this.tween.startAz, this.tween.targetAz, ease));
      this.pitchDeg = THREE.MathUtils.clamp(
        THREE.MathUtils.lerp(this.tween.startPt, this.tween.targetPt, ease),
        MIN_PITCH_DEG,
        MAX_PITCH_DEG
      );
      this.distance = THREE.MathUtils.clamp(
        THREE.MathUtils.lerp(this.tween.startDist, this.tween.targetDist, ease),
        GLOBAL_MIN_DISTANCE,
        GLOBAL_MAX_DISTANCE + 1.0
      );
      this.applyCameraTransform();
      if (t >= 1) {
        const done = this.tween.onComplete;
        this.tween = null;
        if (done) done();
      }
      return;
    }

    if (!this.inputLocked) {
      this.pollKeyboard(safeDt);
      this.pollGamepad(safeDt, stage);
    }

    this.velAzimuth = sanitizeDelta(this.velAzimuth, MAX_ANGULAR_VELOCITY_DEG_PER_SEC);
    this.velPitch = sanitizeDelta(this.velPitch, MAX_ANGULAR_VELOCITY_DEG_PER_SEC);
    this.velDistance = sanitizeDelta(this.velDistance, 4.0);
    this.recentDragSpeedDegPerSec = Number.isFinite(this.recentDragSpeedDegPerSec)
      ? THREE.MathUtils.clamp(this.recentDragSpeedDegPerSec * Math.exp(-10 * safeDt), 0, MAX_ANGULAR_VELOCITY_DEG_PER_SEC * 1.5)
      : 0;

    if (!this.dragging) {
      this.azimuthDeg = normalizeAzimuth(this.azimuthDeg + this.velAzimuth * safeDt);
      this.pitchDeg = THREE.MathUtils.clamp(
        this.pitchDeg + this.velPitch * safeDt,
        MIN_PITCH_DEG,
        MAX_PITCH_DEG
      );
      if (this.zoomEnabled && Math.abs(this.velDistance) > 1e-4) {
        this.distance = THREE.MathUtils.clamp(
          this.distance + this.velDistance * safeDt,
          this.minDistance,
          this.maxDistance
        );
      }

      // Slightly stronger settle inside slow zone; much stronger damping when reduceMotion is enabled
      const baseDamping = this.slowZoneActive ? DAMPING_RATE * 1.45 : DAMPING_RATE;
      const damping = this.reduceMotion ? baseDamping * 3.8 : baseDamping;
      const decay = Math.exp(-damping * safeDt);
      this.velAzimuth *= decay;
      this.velPitch *= decay;
      this.velDistance *= decay;

      if (Math.abs(this.velAzimuth) < 0.04) this.velAzimuth = 0;
      if (Math.abs(this.velPitch) < 0.04) this.velPitch = 0;
      if (Math.abs(this.velDistance) < 0.001) this.velDistance = 0;
    }

    if (allowIdleHint && !this.dragging && this.heldKeys.size === 0 && !this.inputLocked) {
      this.idleSeconds += safeDt;
      if (this.idleSeconds >= IDLE_HINT_DELAY_SECONDS) {
        const dAz = shortestAngleDiffDeg(this.azimuthDeg, activePhase.targetAzimuthDeg);
        const dPt = activePhase.targetPitchDeg - this.pitchDeg;
        const remainingDeg = Math.hypot(dAz, dPt);
        // Subtle directional nudge only while far enough away (never auto-solves AFK)
        if (remainingDeg > 14.0) {
          this.idleHintActive = true;
          const stepAz = THREE.MathUtils.clamp(dAz * 0.14, -2.2, 2.2) * safeDt;
          const stepPt = THREE.MathUtils.clamp(dPt * 0.14, -1.2, 1.2) * safeDt;
          this.azimuthDeg = normalizeAzimuth(this.azimuthDeg + stepAz);
          this.pitchDeg = THREE.MathUtils.clamp(this.pitchDeg + stepPt, MIN_PITCH_DEG, MAX_PITCH_DEG);
        } else {
          this.idleHintActive = false;
        }
      }
    } else {
      this.idleHintActive = false;
    }

    this.applyCameraTransform();
  }

  private pollKeyboard(dt: number): void {
    if (this.heldKeys.size === 0) {
      this.setKeyboardRotating(false);
      return;
    }
    let dx = 0;
    let dy = 0;
    if (this.heldKeys.has('ArrowLeft') || this.heldKeys.has('KeyA')) dx -= 1;
    if (this.heldKeys.has('ArrowRight') || this.heldKeys.has('KeyD')) dx += 1;
    if (this.heldKeys.has('ArrowUp') || this.heldKeys.has('KeyW')) dy += 1;
    if (this.heldKeys.has('ArrowDown') || this.heldKeys.has('KeyS')) dy -= 1;

    if (dx === 0 && dy === 0) {
      this.setKeyboardRotating(false);
      return;
    }
    this.setKeyboardRotating(true);
    this.callbacks.onUserInteraction();
    this.idleSeconds = 0;
    this.idleHintActive = false;

    const sign = this.invertRotation ? -1 : 1;
    const speed = sanitizeDelta(
      (this.slowZoneActive ? 0.5 : 1.0) * SENSITIVITY_MULTIPLIER[this.sensitivity] * 56,
      MAX_ANGULAR_VELOCITY_DEG_PER_SEC
    );
    this.azimuthDeg = normalizeAzimuth(this.azimuthDeg + dx * sign * speed * dt);
    this.pitchDeg = THREE.MathUtils.clamp(
      this.pitchDeg + dy * sign * speed * 0.65 * dt,
      MIN_PITCH_DEG,
      MAX_PITCH_DEG
    );
    this.recentDragSpeedDegPerSec = Math.abs(speed);
  }

  private pollGamepad(dt: number, stage: StageConfig): void {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      const deadzone = 0.18;
      const rawX0 = sanitizeDelta(pad.axes[0] ?? 0, 1.0);
      const rawX2 = sanitizeDelta(pad.axes[2] ?? 0, 1.0);
      const rawY1 = sanitizeDelta(pad.axes[1] ?? 0, 1.0);
      const rawY3 = sanitizeDelta(pad.axes[3] ?? 0, 1.0);
      const axX = Math.abs(rawX0) > deadzone ? rawX0 : Math.abs(rawX2) > deadzone ? rawX2 : 0;
      const axY = Math.abs(rawY1) > deadzone ? rawY1 : Math.abs(rawY3) > deadzone ? rawY3 : 0;
      if (axX !== 0 || axY !== 0) {
        this.callbacks.onUserInteraction();
        this.idleSeconds = 0;
        this.idleHintActive = false;
        const sign = this.invertRotation ? -1 : 1;
        const sens = sanitizeDelta(
          (this.slowZoneActive ? 0.5 : 1.0) * SENSITIVITY_MULTIPLIER[this.sensitivity] * 85,
          MAX_ANGULAR_VELOCITY_DEG_PER_SEC
        );
        const speedAz = -axX * sign * sens;
        const speedPt = axY * sign * sens * 0.65;
        this.azimuthDeg = normalizeAzimuth(this.azimuthDeg + speedAz * dt);
        this.pitchDeg = THREE.MathUtils.clamp(
          this.pitchDeg + speedPt * dt,
          MIN_PITCH_DEG,
          MAX_PITCH_DEG
        );
        this.recentDragSpeedDegPerSec = Math.hypot(speedAz, speedPt);
      }
      if (this.zoomEnabled) {
        const lt = sanitizeDelta(pad.buttons[6]?.value ?? 0, 1.0);
        const rt = sanitizeDelta(pad.buttons[7]?.value ?? 0, 1.0);
        if (lt > 0.2 || rt > 0.2) {
          this.idleSeconds = 0;
          this.distance = THREE.MathUtils.clamp(
            this.distance + (lt - rt) * 1.4 * dt,
            this.minDistance,
            this.maxDistance
          );
        }
      }
      if (pad.buttons[3]?.pressed) {
        this.resetToInitial(stage);
      }
      break;
    }
  }

  private applyCameraTransform(): void {
    anglesToCameraPosition(
      this.azimuthDeg,
      this.pitchDeg,
      this.distance,
      this.pivot,
      this.camera.position
    );
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.pivot);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.inputLocked) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'KeyW' ||
      e.code === 'KeyA' ||
      e.code === 'KeyS' ||
      (e.code === 'KeyD' && !e.shiftKey)
    ) {
      if (e.code.startsWith('Arrow')) {
        e.preventDefault();
      }
      this.heldKeys.add(e.code);
    } else if (this.zoomEnabled && (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd')) {
      e.preventDefault();
      this.nudgeDistance(-0.22);
    } else if (this.zoomEnabled && (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract')) {
      e.preventDefault();
      this.nudgeDistance(0.22);
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.heldKeys.delete(e.code);
    if (this.heldKeys.size === 0) {
      this.setKeyboardRotating(false);
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.inputLocked) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    this.callbacks.onUserInteraction();
    this.idleSeconds = 0;
    this.idleHintActive = false;
    this.cancelAnimations();

    // While an intercepted tool/prop drag (loupe, movable prop, globe, drawer) is active,
    // ignore additional fingers so they cannot hijack camera orbit simultaneously.
    if (this.interceptedPointerId !== null) {
      return;
    }

    // Allow loupe, movable props, or globe flicks to intercept primary pointer cleanly
    if (
      this.activePointers.size === 0 &&
      this.callbacks.onPointerDownIntercept?.(e.clientX, e.clientY, e.pointerId)
    ) {
      this.interceptedPointerId = e.pointerId;
      try {
        this.domElement.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore for synthetic events
      }
      return;
    }

    try {
      this.domElement.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore for synthetic events
    }

    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Strict primary-pointer tracking: 2nd/3rd fingers never hijack or teleport rotation
    if (this.primaryPointerId === null && this.activePointers.size === 1) {
      this.primaryPointerId = e.pointerId;
      this.multiTouchGesture = false;
      this.downPos = { x: e.clientX, y: e.clientY };
      this.downTimeMs = performance.now();
      this.lastMoveTimeMs = this.downTimeMs;
      this.movedDistPx = 0;
      this.setDragging(true);
      this.velAzimuth = 0;
      this.velPitch = 0;
      this.recentDragSpeedDegPerSec = 0;
      this.lastPinchDist = null;
    } else if (this.activePointers.size >= 2) {
      this.multiTouchGesture = true;
      this.setDragging(false);
      this.velAzimuth = 0;
      this.velPitch = 0;
      this.lastPinchDist = this.activePointers.size === 2 && this.zoomEnabled ? this.computePinchDistance() : null;
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.inputLocked) return;

    if (this.interceptedPointerId === e.pointerId) {
      this.idleSeconds = 0;
      this.idleHintActive = false;
      this.callbacks.onPointerMoveIntercept?.(e.clientX, e.clientY, e.pointerId);
      return;
    }

    if (e.pointerType === 'mouse' && e.buttons === 0 && this.activePointers.has(e.pointerId)) {
      this.handlePointerUp(e);
      return;
    }
    const prev = this.activePointers.get(e.pointerId);
    if (!prev) {
      // Passive hover feedback for mouse / stylus when not dragging
      if (this.activePointers.size === 0 && !this.dragging) {
        this.callbacks.onPointerHover?.(e.clientX, e.clientY);
      }
      return;
    }

    const dx = sanitizeDelta(e.clientX - prev.x, MAX_POINTER_DELTA_PX);
    const dy = sanitizeDelta(e.clientY - prev.y, MAX_POINTER_DELTA_PX);
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    this.idleSeconds = 0;
    this.idleHintActive = false;

    if (this.activePointers.size >= 2) {
      if (this.activePointers.size === 2 && this.zoomEnabled) {
        const curDist = this.computePinchDistance();
        if (this.lastPinchDist !== null && curDist !== null) {
          const pinchDelta = sanitizeDelta(curDist - this.lastPinchDist, 45);
          this.distance = THREE.MathUtils.clamp(
            this.distance - pinchDelta * 0.0065,
            this.minDistance,
            this.maxDistance
          );
          this.applyCameraTransform();
        }
        this.lastPinchDist = curDist;
      }
      // Ignore extra fingers for rotation to prevent camera jumps
      return;
    }

    if (this.dragging && e.pointerId === this.primaryPointerId) {
      const nowMs = performance.now();
      const eventDt = THREE.MathUtils.clamp((nowMs - this.lastMoveTimeMs) / 1000, 0.004, 0.05);
      this.lastMoveTimeMs = nowMs;

      this.movedDistPx += Math.hypot(dx, dy);

      const baseDegPerPx = e.pointerType === 'touch' ? 0.42 : 0.36;
      const sensitivityScale =
        (this.slowZoneActive ? 0.5 : 1.0) * SENSITIVITY_MULTIPLIER[this.sensitivity];
      const degPerPx = baseDegPerPx * sensitivityScale;
      const sign = this.invertRotation ? -1 : 1;

      const dAz = -dx * degPerPx * sign;
      const dPt = dy * degPerPx * 0.76 * sign;

      this.azimuthDeg = normalizeAzimuth(this.azimuthDeg + dAz);
      this.pitchDeg = THREE.MathUtils.clamp(this.pitchDeg + dPt, MIN_PITCH_DEG, MAX_PITCH_DEG);

      const instVelAz = THREE.MathUtils.clamp(
        dAz / eventDt,
        -MAX_ANGULAR_VELOCITY_DEG_PER_SEC,
        MAX_ANGULAR_VELOCITY_DEG_PER_SEC
      );
      const instVelPt = THREE.MathUtils.clamp(
        dPt / eventDt,
        -MAX_ANGULAR_VELOCITY_DEG_PER_SEC,
        MAX_ANGULAR_VELOCITY_DEG_PER_SEC
      );
      const blend = 1 - Math.exp(-32 * eventDt);
      this.velAzimuth = THREE.MathUtils.lerp(this.velAzimuth, instVelAz, blend);
      this.velPitch = THREE.MathUtils.lerp(this.velPitch, instVelPt, blend);
      this.recentDragSpeedDegPerSec = Math.hypot(instVelAz, instVelPt);

      this.applyCameraTransform();
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    try {
      if (this.domElement.hasPointerCapture?.(e.pointerId)) {
        this.domElement.releasePointerCapture?.(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (this.interceptedPointerId === e.pointerId) {
      this.interceptedPointerId = null;
      this.callbacks.onPointerUpIntercept?.(e.clientX, e.clientY, e.pointerId);
      return;
    }

    if (!this.activePointers.has(e.pointerId)) return;
    this.activePointers.delete(e.pointerId);

    if (this.activePointers.size < 2) {
      this.lastPinchDist = null;
    }

    if (e.pointerId === this.primaryPointerId) {
      const wasDragging = this.dragging;
      const elapsedMs = performance.now() - this.downTimeMs;
      // Tap rule: single-finger only, <= 350ms AND <= 14px movement (forgiving on phones)
      const wasTap = !this.multiTouchGesture && this.movedDistPx <= 14 && elapsedMs <= 350;
      const tapX = this.downPos.x;
      const tapY = this.downPos.y;

      if (this.activePointers.size === 1) {
        // Seamlessly promote the remaining finger so camera never freezes
        const nextEntry = this.activePointers.entries().next().value as [number, { x: number; y: number }] | undefined;
        if (nextEntry) {
          this.primaryPointerId = nextEntry[0];
          this.downPos = { x: nextEntry[1].x, y: nextEntry[1].y };
          this.lastMoveTimeMs = performance.now();
          this.setDragging(true);
        } else {
          this.setDragging(false);
          this.primaryPointerId = null;
        }
        return;
      }

      this.setDragging(false);
      this.primaryPointerId = null;
      if (this.activePointers.size === 0) {
        this.multiTouchGesture = false;
      }

      if (wasTap && !this.inputLocked) {
        this.callbacks.onTap?.(tapX, tapY);
      } else if (wasDragging && !this.inputLocked) {
        this.callbacks.onDragEnd();
      }
    } else if (this.activePointers.size === 1 && this.primaryPointerId !== null && this.activePointers.has(this.primaryPointerId)) {
      // Second finger lifted while primary finger remains down: resume dragging cleanly
      this.lastMoveTimeMs = performance.now();
      this.setDragging(true);
    } else if (this.activePointers.size === 0) {
      this.setDragging(false);
      this.primaryPointerId = null;
      this.multiTouchGesture = false;
    }
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    if (this.inputLocked || !this.zoomEnabled) return;
    this.callbacks.onUserInteraction();
    this.idleSeconds = 0;
    this.idleHintActive = false;
    const dy = sanitizeDelta(e.deltaY, 120);
    this.distance = THREE.MathUtils.clamp(
      this.distance + dy * 0.0022,
      this.minDistance,
      this.maxDistance
    );
    this.applyCameraTransform();
  }

  private computePinchDistance(): number | null {
    const pts = Array.from(this.activePointers.values());
    if (pts.length < 2) return null;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  public dispose(): void {
    this.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerUpBound);
    window.removeEventListener('blur', this.onWindowBlurBound);
    document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    this.domElement.removeEventListener('wheel', this.onWheelBound);
    this.domElement.removeEventListener('touchmove', this.onTouchMovePreventBound);
  }
}
