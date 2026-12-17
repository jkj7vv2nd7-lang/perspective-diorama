import * as THREE from 'three';
import type { JudgmentResult, StageConfig, StagePhaseConfig } from './types';

export const TOLERANCE_ANGLE_DEG = 6.0;
export const PROXIMITY_ZONE_ANGLE_DEG = 30.0;
export const SLOW_ZONE_ANGLE_DEG = 12.0;
export const SNAP_ZONE_ANGLE_DEG = 5.0;
export const HOLD_CONFIRM_SECONDS = 0.4;
export const SNAP_DURATION_SECONDS = 0.2;
export const UP_VECTOR_MIN_DOT = 0.5;

const _worldUp = new THREE.Vector3(0, 1, 0);
const _targetViewDir = new THREE.Vector3();
const _currentViewDir = new THREE.Vector3();
const _currentUp = new THREE.Vector3();

/**
 * Convert spherical angles (azimuthDeg, pitchDeg) into a unit view direction vector
 * pointing FROM the camera TOWARD the desk target center.
 * Using unit vectors avoids all 0°/360° wrap-around discontinuities.
 */
export function anglesToViewDirection(
  azimuthDeg: number,
  pitchDeg: number,
  out: THREE.Vector3 = new THREE.Vector3()
): THREE.Vector3 {
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  const pt = THREE.MathUtils.degToRad(pitchDeg);
  const cosPt = Math.cos(pt);
  return out
    .set(-Math.sin(az) * cosPt, -Math.sin(pt), -Math.cos(az) * cosPt)
    .normalize();
}

/**
 * Convert spherical angles + distance into world-space camera position around pivot.
 */
export function anglesToCameraPosition(
  azimuthDeg: number,
  pitchDeg: number,
  distance: number,
  pivot: THREE.Vector3,
  out: THREE.Vector3 = new THREE.Vector3()
): THREE.Vector3 {
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  const pt = THREE.MathUtils.degToRad(pitchDeg);
  const cosPt = Math.cos(pt);
  return out.set(
    pivot.x + Math.sin(az) * cosPt * distance,
    pivot.y + Math.sin(pt) * distance,
    pivot.z + Math.cos(az) * cosPt * distance
  );
}

/**
 * Independent, stateless anamorphic alignment judgment function.
 * Supports multi-phase stages cleanly by accepting the active StagePhaseConfig.
 */
export function evaluateAnamorphicAlignment(
  camera: THREE.PerspectiveCamera,
  targetPivot: THREE.Vector3,
  stage: StageConfig,
  phase: StagePhaseConfig
): JudgmentResult {
  _currentViewDir.subVectors(targetPivot, camera.position);
  const currentDist = _currentViewDir.length();
  if (currentDist > 1e-6) {
    _currentViewDir.divideScalar(currentDist);
  } else {
    _currentViewDir.set(0, 0, -1);
  }

  anglesToViewDirection(phase.targetAzimuthDeg, phase.targetPitchDeg, _targetViewDir);

  const vectorDistance = _currentViewDir.distanceTo(_targetViewDir);
  const dot = THREE.MathUtils.clamp(_currentViewDir.dot(_targetViewDir), -1.0, 1.0);
  // Vector-distance chord formula avoids 0°/360° wrap-around and preserves precision near 0°
  const angleDeg = THREE.MathUtils.radToDeg(2 * Math.asin(THREE.MathUtils.clamp(vectorDistance * 0.5, 0, 1)));

  _currentUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
  const isUpValid = _currentUp.dot(_worldUp) > UP_VECTOR_MIN_DOT;

  const distanceDiff = currentDist - phase.targetDistance;
  const isDistanceValid = !stage.requireDistance || Math.abs(distanceDiff) <= stage.distanceTolerance;

  const tol = phase.toleranceDeg ?? TOLERANCE_ANGLE_DEG;
  const inProximityZone = isUpValid && angleDeg <= PROXIMITY_ZONE_ANGLE_DEG;
  const inSlowZone = isUpValid && angleDeg <= SLOW_ZONE_ANGLE_DEG;
  const inSnapZone = isUpValid && angleDeg <= SNAP_ZONE_ANGLE_DEG;
  const canSnap =
    inSnapZone && (!stage.requireDistance || Math.abs(distanceDiff) <= stage.distanceTolerance * 1.25);
  const inTolerance = isUpValid && angleDeg <= tol;
  const aligned = inTolerance && isDistanceValid;

  return {
    angleDeg,
    dot,
    vectorDistance,
    isUpValid,
    distanceDiff,
    isDistanceValid,
    inProximityZone,
    inSlowZone,
    inSnapZone,
    canSnap,
    inTolerance,
    aligned,
  };
}
