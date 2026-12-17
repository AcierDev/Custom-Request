import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { alignArtBacking, createWallHitTracker, placeAtDistance, placeOnWall } from "./wallPlacement.ts";

const space = {};
const hit = (pose) => ({ getPose: () => pose });
function surface(normal, position = [0, 1, -2]) {
  const rotation = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0), new THREE.Vector3(...normal).normalize(),
  );
  const matrix = new THREE.Matrix4().makeRotationFromQuaternion(rotation).setPosition(...position);
  return { transform: { matrix: new Float32Array(matrix.elements) } };
}
const floor = surface([0, 1, 0]);
const ceiling = surface([0, -1, 0]);
const wall = surface([0, 0, 1]);

test("only vertical surfaces are candidates, even when a floor is returned first", () => {
  const tracker = createWallHitTracker();
  const incline = surface([0, 1, 1]);
  assert.equal(tracker.update([hit(null), hit(floor), hit(ceiling), hit(incline)], space, 0), null);
  assert.equal(tracker.update([hit(floor), hit(wall)], space, 100), wall);
  assert.equal(tracker.update([], space, 180), wall);
  assert.equal(tracker.update([hit(floor)], space, 200), null);
  assert.equal(tracker.current(201), null);
});

test("expiry, tracking loss and re-placement all discard old targets", () => {
  const tracker = createWallHitTracker();
  assert.equal(tracker.update([hit(wall)], space, 0), wall);
  assert.equal(tracker.current(400), null);
  assert.equal(tracker.update([hit(wall)], space, 500), wall);
  assert.equal(tracker.update([], null, 510), null);
  assert.equal(tracker.update([hit(wall)], space, 520), wall);
  tracker.reset();
  assert.equal(tracker.current(525), null);
});

test("a wall viewed at an angle stays flush and faces the viewer, even with a reversed normal", () => {
  const placement = new THREE.Group();
  const art = new THREE.Group();
  art.add(new THREE.Mesh(new THREE.BoxGeometry(12, 6, 0.2)));
  art.scale.setScalar(0.1524);
  alignArtBacking(art);
  placement.add(art);
  const eye = new THREE.Vector3(-1, 1.5, 2);
  for (const direction of [1, -1]) {
    const pose = surface([direction, 0.08, 0], [-2, 1, -2]);
    const tracker = createWallHitTracker();
    assert.equal(tracker.update([hit(pose)], space, 0), pose);
    placeOnWall(placement, pose, eye);
    const bounds = new THREE.Box3().setFromObject(placement);
    assert.ok(Math.abs(bounds.min.x + 2) < 1e-6);
    assert.ok(Math.abs(bounds.max.z - bounds.min.z - 1.8288) < 1e-6);
    assert.ok(Math.abs(bounds.max.y - bounds.min.y - 0.9144) < 1e-6);
    assert.ok(placement.getWorldDirection(new THREE.Vector3()).x > 0.999);
  }
});

test("manual placement follows the camera ray while remaining upright at true size", () => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(2, 1.6, -3);
  const target = new THREE.Vector3(0, 2.1, -5);
  camera.lookAt(target);
  const placement = new THREE.Group();
  assert.equal(placeAtDistance(placement, camera, NaN), false);
  assert.equal(placeAtDistance(placement, camera, -1), false);
  assert.equal(placeAtDistance(placement, camera, target.distanceTo(camera.position)), true);
  assert.ok(placement.position.distanceTo(target) < 1e-6);
  assert.ok(Math.abs(placement.rotation.y - Math.PI / 4) < 1e-6);
  assert.equal(placement.rotation.x, 0);
  assert.equal(placement.rotation.z, 0);
  assert.deepEqual(placement.scale.toArray(), [1, 1, 1]);
});
