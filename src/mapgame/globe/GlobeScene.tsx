// The three.js side of the globe (MAP_GAME_PLAN.md 4.2, 4.3, 4.6, 4.7).
//
// Everything here is built once and updated imperatively from the render loop.
// frameloop="demand": nothing renders unless the controller asks, so a still
// globe uses no GPU.
//
// The GL view is transparent: the space background is one full-screen RN
// image behind it, so there is a single background and nothing to line up.
//
// It renders at the device's own pixel ratio, straight to the screen with
// expo-gl's MSAA. A capped ratio (4.6) would need an offscreen target, and
// expo-gl cannot multisample one (no renderbufferStorageMultisample), so 2x
// would look more jagged than 3x; on device 3x was smooth.
import React, { useEffect, useMemo, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LatLng, greatCirclePoints, latLngToVec3 } from '../utils/geo';
import { FOV_Y_DEG } from './camera';
import { GlobeController } from './GlobeController';
import { GlobeTextures, loadGlobeTextures } from './textures';
import { atmosphereFragment, atmosphereVertex, globeFragment, globeVertex } from './shaders';

export const ARC_POINTS = 96;
export const ARC_RADIUS = 1.003;
/** Guess line width in points. LineSegments2 sets the material's resolution in points every frame. */
export const ARC_WIDTH_PT = 2.5;
const ATMOSPHERE_RADIUS = 1.025;

/** Mutable reveal visuals, driven by tweens in the controller. */
export interface GlobeReveal {
  arcFrom: LatLng | null;
  arcTo: LatLng | null;
  /** 0..1, how much of the arc is drawn. */
  arcProgress: number;
  /** Bump when arcFrom/arcTo change so the line geometry is rebuilt. */
  arcVersion: number;
  highlightId: number;
  highlightStrength: number;
  /** Faint lines joining each guess to its city (game over, plan 6.5 item 5). */
  pairs: { from: LatLng; to: LatLng }[];
  /** Bump when pairs change. */
  pairsVersion: number;
}

export function createReveal(): GlobeReveal {
  return {
    arcFrom: null,
    arcTo: null,
    arcProgress: 0,
    arcVersion: 0,
    highlightId: 0,
    highlightStrength: 0,
    pairs: [],
    pairsVersion: 0,
  };
}

/** Width in points and opacity of the faint game-over pair lines. */
const PAIR_WIDTH_PT = 1.5;
const PAIR_OPACITY = 0.45;

interface Props {
  controller: GlobeController;
  reveal: GlobeReveal;
  onReady?: () => void;
  onError?: (e: unknown) => void;
}

function buildScene() {
  const root = new THREE.Group();

  const globeMaterial = new THREE.ShaderMaterial({
    vertexShader: globeVertex,
    fragmentShader: globeFragment,
    uniforms: {
      uEarth: { value: null },
      uIds: { value: null },
      uHighlightId: { value: 0 },
      uHighlightStrength: { value: 0 },
      uHighlightColor: { value: new THREE.Color('#ffd23f') },
      uIdsSize: { value: new THREE.Vector2(4096, 2048) },
    },
  });
  const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64), globeMaterial);
  globe.visible = false;
  root.add(globe);

  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(ATMOSPHERE_RADIUS, 96, 48),
    new THREE.ShaderMaterial({
      vertexShader: atmosphereVertex,
      fragmentShader: atmosphereFragment,
      uniforms: {
        uColor: { value: new THREE.Color('#7fb8ff') },
        uIntensity: { value: 0.55 },
        uRimMax: { value: Math.sqrt(1 - 1 / (ATMOSPHERE_RADIUS * ATMOSPHERE_RADIUS)) },
      },
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  atmosphere.visible = false;
  root.add(atmosphere);

  const arcMaterial = new LineMaterial({
    color: 0xffffff,
    linewidth: ARC_WIDTH_PT,
    worldUnits: false,
    transparent: true,
    opacity: 0.95,
  });
  const arc = new Line2(new LineGeometry(), arcMaterial);
  arc.visible = false;
  arc.frustumCulled = false;
  arc.renderOrder = 10;
  root.add(arc);

  // The game-over pair lines share one material.
  const pairMaterial = new LineMaterial({
    color: 0xffffff,
    linewidth: PAIR_WIDTH_PT,
    worldUnits: false,
    transparent: true,
    opacity: PAIR_OPACITY,
    depthWrite: false,
  });
  const pairGroup = new THREE.Group();
  pairGroup.renderOrder = 9;
  root.add(pairGroup);

  return { root, globe, globeMaterial, atmosphere, arc, pairMaterial, pairGroup };
}

function GlobeScene({ controller, reveal, onReady, onError }: Props) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const [textures, setTextures] = useState<GlobeTextures | null>(null);

  const objs = useMemo(buildScene, []);
  const state = useMemo(() => ({ arcVersion: -1, pairsVersion: -1, failed: false }), []);

  useEffect(() => {
    controller.requestRender = () => invalidate();
    invalidate();
    return () => {
      controller.requestRender = () => {};
    };
  }, [controller, invalidate]);

  useEffect(() => {
    // Transparent clear, so the RN space image shows through.
    gl.setClearColor(0x000000, 0);
  }, [gl]);

  useEffect(() => {
    let alive = true;
    loadGlobeTextures()
      .then((t) => {
        if (!alive) return;
        t.earth.anisotropy = gl.capabilities.getMaxAnisotropy();
        t.earth.needsUpdate = true;
        setTextures(t);
      })
      .catch((e) => onError?.(e));
    return () => {
      alive = false;
    };
  }, [gl, onError]);

  useEffect(() => {
    if (!textures) return;
    objs.globeMaterial.uniforms.uEarth.value = textures.earth;
    objs.globeMaterial.uniforms.uIds.value = textures.ids;
    const ids = textures.ids.image as { width: number; height: number };
    (objs.globeMaterial.uniforms.uIdsSize.value as THREE.Vector2).set(ids.width, ids.height);
    objs.globe.visible = true;
    objs.atmosphere.visible = true;
    invalidate();
    onReady?.();
  }, [textures, objs, invalidate, onReady]);

  useEffect(() => {
    return () => {
      objs.root.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose?.();
      });
      objs.pairMaterial.dispose();
    };
  }, [objs]);

  useFrame(({ scene }, delta) => {
    // A GL error must never take the app down: an uncaught error in the
    // render loop is fatal in a release build. Show it and stop drawing.
    if (state.failed) return;
    try {
      const moving = controller.step(delta);
      const v = controller.view();

      // Camera from the controller.
      const c = latLngToVec3(v.lat, v.lng);
      camera.position.set(c[0] * v.dist, c[1] * v.dist, c[2] * v.dist);
      camera.up.set(0, 1, 0);
      camera.lookAt(0, 0, 0);
      // The two-finger twist: roll around the view axis after the north-up
      // lookAt (matches cameraBasis in camera.ts; tested against three.js).
      if (v.roll) camera.rotateZ(v.roll);
      camera.fov = FOV_Y_DEG;
      camera.aspect = size.width / Math.max(1, size.height);
      camera.near = Math.max(0.002, (v.dist - 1) * 0.2);
      camera.far = v.dist + 2;
      camera.updateProjectionMatrix();

      // Country highlight.
      objs.globeMaterial.uniforms.uHighlightId.value = reveal.highlightId;
      objs.globeMaterial.uniforms.uHighlightStrength.value = reveal.highlightId > 0 ? reveal.highlightStrength : 0;

      // Guess arc.
      if (reveal.arcVersion !== state.arcVersion) {
        state.arcVersion = reveal.arcVersion;
        if (reveal.arcFrom && reveal.arcTo) {
          const pts = greatCirclePoints(reveal.arcFrom, reveal.arcTo, ARC_POINTS, ARC_RADIUS);
          const flat: number[] = [];
          for (const p of pts) flat.push(p[0], p[1], p[2]);
          objs.arc.geometry.dispose();
          const geo = new LineGeometry();
          geo.setPositions(flat);
          objs.arc.geometry = geo;
        }
      }
      // Game-over pair lines.
      if (reveal.pairsVersion !== state.pairsVersion) {
        state.pairsVersion = reveal.pairsVersion;
        for (const child of [...objs.pairGroup.children]) {
          (child as Line2).geometry.dispose();
          objs.pairGroup.remove(child);
        }
        for (const pair of reveal.pairs) {
          const pts = greatCirclePoints(pair.from, pair.to, ARC_POINTS, ARC_RADIUS);
          const flat: number[] = [];
          for (const p of pts) flat.push(p[0], p[1], p[2]);
          const geo = new LineGeometry();
          geo.setPositions(flat);
          const line = new Line2(geo, objs.pairMaterial);
          line.frustumCulled = false;
          line.renderOrder = 9;
          objs.pairGroup.add(line);
        }
      }

      const segments = Math.floor(reveal.arcProgress * (ARC_POINTS - 1));
      objs.arc.visible = !!reveal.arcFrom && !!reveal.arcTo && segments > 0;
      if (objs.arc.visible) objs.arc.geometry.instanceCount = segments;

      // R3F native wraps gl.render to present the frame through expo-gl.
      gl.render(scene, camera);

      controller.noteFrameRendered();
      controller.emitFrame();
      if (moving) invalidate();
    } catch (e) {
      state.failed = true;
      onError?.(e);
    }
  }, 1);

  // eslint-disable-next-line react/no-unknown-property -- R3F primitive prop
  return <primitive object={objs.root} />;
}

interface CanvasProps extends Props {
  style?: object;
}

/** The GL view. Touches go to the GestureDetector around it, not to R3F. */
export function GlobeCanvas({ style, ...props }: CanvasProps) {
  return (
    <Canvas
      style={style}
      frameloop="demand"
      flat
      gl={{ alpha: true }}
      pointerEvents="none"
      camera={{ fov: FOV_Y_DEG, near: 0.01, far: 20, position: [0, 0, 3] }}
    >
      <GlobeScene {...props} />
    </Canvas>
  );
}

export const GlobeCanvasMemo = React.memo(GlobeCanvas);
