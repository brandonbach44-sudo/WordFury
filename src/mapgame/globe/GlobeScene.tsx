// The three.js side of the globe (MAP_GAME_PLAN.md 4.2, 4.3, 4.6, 4.7).
//
// Everything here is built once and updated imperatively from the render loop.
// frameloop="demand": nothing renders unless the controller asks, so a still
// globe uses no GPU.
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
import {
  atmosphereFragment,
  atmosphereVertex,
  backgroundFragment,
  backgroundVertex,
  blitFragment,
  globeFragment,
  globeVertex,
} from './shaders';

export const ARC_POINTS = 96;
export const ARC_RADIUS = 1.003;
const ATMOSPHERE_RADIUS = 1.025;
/** Shown until the space image loads (and behind it on screen edges). */
export const SPACE_FALLBACK = '#04060c';

/** Mutable settings the screen changes; call controller.requestRender() after. */
export interface GlobeSettings {
  /**
   * Where the GL view sits on the screen, in points, so the space background
   * lines up with the full-screen RN copy behind the header.
   */
  screenWidth: number;
  screenHeight: number;
  viewX: number;
  viewY: number;
  /**
   * Render resolution cap (device pixels per point). At or above the device's
   * own ratio the scene draws straight to the screen with expo-gl's MSAA;
   * below it, it draws into an offscreen target (no MSAA) and is scaled up.
   */
  dprCap: number;
}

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
}

export function createReveal(): GlobeReveal {
  return { arcFrom: null, arcTo: null, arcProgress: 0, arcVersion: 0, highlightId: 0, highlightStrength: 0 };
}

interface Props {
  controller: GlobeController;
  settings: GlobeSettings;
  reveal: GlobeReveal;
  onReady?: () => void;
  onError?: (e: unknown) => void;
}

function fullscreenMesh(material: THREE.ShaderMaterial): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  return mesh;
}

function buildScene() {
  const root = new THREE.Group();

  const background = fullscreenMesh(
    new THREE.ShaderMaterial({
      vertexShader: backgroundVertex,
      fragmentShader: backgroundFragment,
      uniforms: {
        uImage: { value: null },
        uHasImage: { value: 0 },
        uFallback: { value: new THREE.Color(SPACE_FALLBACK) },
        uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
        uScreen: { value: new THREE.Vector2(1, 1) },
        uImageSize: { value: new THREE.Vector2(1440, 3120) },
      },
      depthTest: false,
      depthWrite: false,
    }),
  );
  background.renderOrder = -1000;
  root.add(background);

  const globeMaterial = new THREE.ShaderMaterial({
    vertexShader: globeVertex,
    fragmentShader: globeFragment,
    uniforms: {
      uEarth: { value: null },
      uIds: { value: null },
      uHighlightId: { value: 0 },
      uHighlightStrength: { value: 0 },
      uHighlightColor: { value: new THREE.Color('#ffd23f') },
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
    linewidth: 3,
    worldUnits: false,
    transparent: true,
    opacity: 0.95,
  });
  const arc = new Line2(new LineGeometry(), arcMaterial);
  arc.visible = false;
  arc.frustumCulled = false;
  arc.renderOrder = 10;
  root.add(arc);

  // Blit pass for the capped pixel ratio.
  const blitScene = new THREE.Scene();
  const blitMaterial = new THREE.ShaderMaterial({
    vertexShader: backgroundVertex,
    fragmentShader: blitFragment,
    uniforms: { uTex: { value: null } },
    depthTest: false,
    depthWrite: false,
  });
  blitScene.add(fullscreenMesh(blitMaterial));

  return { root, background, globe, globeMaterial, atmosphere, arc, arcMaterial, blitScene, blitMaterial };
}

function GlobeScene({ controller, settings, reveal, onReady, onError }: Props) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const [textures, setTextures] = useState<GlobeTextures | null>(null);

  const objs = useMemo(buildScene, []);
  const state = useMemo(
    () => ({ rt: null as THREE.WebGLRenderTarget | null, arcVersion: -1, failed: false }),
    [],
  );

  useEffect(() => {
    controller.requestRender = () => invalidate();
    invalidate();
    return () => {
      controller.requestRender = () => {};
    };
  }, [controller, invalidate]);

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
    const bgU = (objs.background.material as THREE.ShaderMaterial).uniforms;
    bgU.uImage.value = textures.space;
    bgU.uHasImage.value = 1;
    const img = textures.space.image as { width: number; height: number };
    (bgU.uImageSize.value as THREE.Vector2).set(img.width, img.height);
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
      objs.blitMaterial.dispose();
      state.rt?.dispose();
    };
  }, [objs, state]);

  useFrame((_, delta) => {
    // A GL error must never take the app down: an uncaught error in the
    // render loop is fatal in a release build. Show it and stop drawing.
    if (state.failed) return;
    try {
      renderFrame(delta);
    } catch (e) {
      state.failed = true;
      onError?.(e);
    }
  }, 1);

  function renderFrame(delta: number) {
    const moving = controller.step(delta);
    const v = controller.view();

    // Camera from the controller.
    const c = latLngToVec3(v.lat, v.lng);
    camera.position.set(c[0] * v.dist, c[1] * v.dist, c[2] * v.dist);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    camera.fov = FOV_Y_DEG;
    camera.aspect = size.width / Math.max(1, size.height);
    camera.near = Math.max(0.002, (v.dist - 1) * 0.2);
    camera.far = v.dist + 2;
    camera.updateProjectionMatrix();

    // Background placement.
    const bgU = (objs.background.material as THREE.ShaderMaterial).uniforms;
    (bgU.uRect.value as THREE.Vector4).set(settings.viewX, settings.viewY, size.width, size.height);
    (bgU.uScreen.value as THREE.Vector2).set(
      settings.screenWidth > 0 ? settings.screenWidth : size.width,
      settings.screenHeight > 0 ? settings.screenHeight : size.height,
    );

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
    const segments = Math.floor(reveal.arcProgress * (ARC_POINTS - 1));
    objs.arc.visible = !!reveal.arcFrom && !!reveal.arcTo && segments > 0;
    if (objs.arc.visible) objs.arc.geometry.instanceCount = segments;

    // Render, at a capped pixel ratio when the device's is higher. The
    // offscreen target has no MSAA: expo-gl does not implement
    // renderbufferStorageMultisample, and three calls it for samples > 0.
    const nativeDpr = gl.getPixelRatio();
    const dpr = Math.min(settings.dprCap, nativeDpr);
    const w = Math.max(1, Math.round(size.width * dpr));
    const h = Math.max(1, Math.round(size.height * dpr));
    objs.arcMaterial.resolution.set(w, h);
    objs.arcMaterial.linewidth = 2.5 * dpr;
    if (dpr < nativeDpr - 0.01) {
      if (!state.rt) {
        state.rt = new THREE.WebGLRenderTarget(w, h, {
          samples: 0,
          colorSpace: THREE.SRGBColorSpace,
          depthBuffer: true,
        });
      } else if (state.rt.width !== w || state.rt.height !== h) {
        state.rt.setSize(w, h);
      }
      gl.setRenderTarget(state.rt);
      // The R3F native Canvas wraps gl.render to present the frame; the
      // offscreen pass must not present, so it uses the unwrapped render.
      THREE.WebGLRenderer.prototype.render.call(gl, scene, camera);
      gl.setRenderTarget(null);
      objs.blitMaterial.uniforms.uTex.value = state.rt.texture;
      gl.render(objs.blitScene, camera);
    } else {
      gl.render(scene, camera);
    }

    controller.noteFrameRendered();
    controller.emitFrame();
    if (moving) invalidate();
  }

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
      pointerEvents="none"
      camera={{ fov: FOV_Y_DEG, near: 0.01, far: 20, position: [0, 0, 3] }}
    >
      <GlobeScene {...props} />
    </Canvas>
  );
}

export const GlobeCanvasMemo = React.memo(GlobeCanvas);
