import * as THREE from "three";

const WALL_TILT_LIMIT = Math.sin(Math.PI / 12);
const WALL_HOLD_MS = 350;

/** Keep the target stable through brief misses, but never treat a floor as a wall. */
export function createWallHitTracker() {
  let pose: XRPose | null = null;
  let expiresAt = 0;

  function current(now: number): XRPose | null {
    if (now > expiresAt) pose = null;
    return pose;
  }

  return {
    current,
    update(hits: readonly XRHitTestResult[], space: XRReferenceSpace | null, now: number): XRPose | null {
      if (!space) {
        pose = null;
        return null;
      }
      for (const hit of hits) {
        const candidate = hit.getPose(space);
        if (!candidate) continue;
        // +Y of the XR hit transform is its normal. A wall's normal is horizontal.
        const m = candidate.transform.matrix;
        if (Math.abs(m[5]) <= WALL_TILT_LIMIT && Math.hypot(m[4], m[6]) > 0.9) {
          pose = candidate;
          expiresAt = now + WALL_HOLD_MS;
          return pose;
        }
        pose = null;
      }
      return current(now);
    },
    reset() {
      pose = null;
    },
  };
}

/** The export is centered in metres. Align its back, not its center, to the wall. */
export function alignArtBacking(art: THREE.Group) {
  const bounds = new THREE.Box3().setFromObject(art);
  if (!bounds.isEmpty()) art.position.z -= bounds.min.z;
}

/** Rotate around world up so the artwork follows the wall even from a side angle. */
export function placeOnWall(group: THREE.Group, pose: XRPose, eye: THREE.Vector3) {
  const m = pose.transform.matrix;
  group.position.set(m[12], m[13], m[14]);
  // Some providers return the opposite normal. Keep the printed face toward us.
  const sign = (eye.x - m[12]) * m[4] + (eye.z - m[14]) * m[6] < 0 ? -1 : 1;
  group.rotation.set(0, Math.atan2(sign * m[4], sign * m[6]), 0);
}

/** Fallback for untextured walls. The user estimates distance, never artwork scale. */
export function placeAtDistance(group: THREE.Group, camera: THREE.Camera, meters: number) {
  if (!Number.isFinite(meters) || meters <= 0) return false;
  const direction = camera.getWorldDirection(new THREE.Vector3());
  camera.getWorldPosition(group.position).addScaledVector(direction, meters);
  group.rotation.set(0, Math.atan2(-direction.x, -direction.z), 0);
  return true;
}
