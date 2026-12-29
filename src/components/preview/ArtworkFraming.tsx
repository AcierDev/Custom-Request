"use client";

import { useLayoutEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import type { PerspectiveCamera } from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { artworkFrame, type ArtworkFrameInput } from "./artworkFrame";

type Props = Omit<ArtworkFrameInput, "width" | "height" | "fov"> & {
  center: [number, number, number];
  pivot: { current: number };
  minimumRange: { current: number };
  roomLimit: number;
  reset: number;
};

// Both live viewers use the actual canvas size, including when a device
// rotates. Capture and export own independent cameras and framing rules.
export function ArtworkFraming({
  center, pivot, minimumRange, roomLimit, reset,
  artWidth, artHeight, room, surface, controlsVisible, editorOpen, sheetOpen,
}: Props) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const controls = useThree((state) => state.controls) as OrbitControls | null;
  const { width, height } = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  const previous = useRef<{
    reset: number; artWidth: number; artHeight: number; distance: number;
    portrait: boolean; controls: OrbitControls;
  } | null>(null);

  useLayoutEffect(() => {
    if (!controls || !camera.isPerspectiveCamera || !width || !height) return;
    const frame = artworkFrame({
      width, height, artWidth, artHeight, room, fov: camera.fov,
      surface, controlsVisible, editorOpen, sheetOpen,
    });
    const prev = previous.current;
    const portrait = height > width;
    const resetView = !prev || prev.reset !== reset || prev.controls !== controls;
    const resizeArt = prev && (prev.artWidth !== artWidth || prev.artHeight !== artHeight);
    const fit = resetView || resizeArt || prev?.portrait !== portrait;
    const distance = camera.position.distanceTo(controls.target);
    // Keep a manually chosen zoom through toolbar and mobile address-bar
    // changes. Refitting a new shape or orientation always shows the piece.
    const zoom = fit || !prev ? 1 : distance / prev.distance;
    minimumRange.current = Math.max(roomLimit, frame.maxDistance);
    controls.maxDistance = minimumRange.current;
    camera.setViewOffset(width, height, frame.offsetX, frame.offsetY, width, height);
    if (resetView) {
      pivot.current = 0;
      controls.target.set(...center);
      camera.position.set(center[0], center[1], center[2] + frame.distance);
      // Flush residual damped rotation so Fit is predictable during a drag.
      const damping = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = damping;
      camera.position.set(center[0], center[1], center[2] + frame.distance);
    } else {
      camera.position.sub(controls.target).setLength(frame.distance * zoom).add(controls.target);
    }
    previous.current = { reset, artWidth, artHeight, distance: frame.distance, portrait, controls };
    controls.update();
    invalidate();
  }, [artHeight, artWidth, camera, center, controls, controlsVisible, editorOpen, height,
    invalidate, minimumRange, pivot, reset, room, roomLimit, sheetOpen, surface, width]);

  useLayoutEffect(() => () => {
    camera.clearViewOffset();
    minimumRange.current = 0;
    previous.current = null;
  }, [camera, minimumRange]);

  return null;
}
