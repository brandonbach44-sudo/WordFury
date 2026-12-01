// Earth and country-id textures, loaded once per app session (MAP_GAME_PLAN.md
// 4.6) and freed when the player leaves the map game.
//
// Importing @react-three/fiber/native first installs its TextureLoader
// polyfill, which uploads bundled images through expo-gl.
import '@react-three/fiber/native';
import * as THREE from 'three';

export interface GlobeTextures {
  earth: THREE.Texture;
  ids: THREE.Texture;
  space: THREE.Texture;
}

let pending: Promise<GlobeTextures> | null = null;
let loaded: GlobeTextures | null = null;

function load(moduleId: number): Promise<THREE.Texture> {
  // The native polyfill accepts a bundler module id where three expects a URL.
  return new THREE.TextureLoader().loadAsync(moduleId as unknown as string);
}

export function loadGlobeTextures(): Promise<GlobeTextures> {
  if (loaded) return Promise.resolve(loaded);
  if (pending) return pending;
  pending = Promise.all([
    load(require('../../../assets/mapgame/earth-4k.jpg')),
    load(require('../../../assets/mapgame/country-id-map.png')),
    load(require('../../../assets/mapgame/space-bg.png')),
  ])
    .then(([earth, ids, space]) => {
      // Earth: sRGB, mipmaps, trilinear, anisotropy set by the scene once the
      // renderer exists (it knows the device maximum).
      earth.colorSpace = THREE.SRGBColorSpace;
      earth.generateMipmaps = true;
      earth.minFilter = THREE.LinearMipmapLinearFilter;
      earth.magFilter = THREE.LinearFilter;
      earth.wrapS = THREE.RepeatWrapping;
      earth.needsUpdate = true;

      // Country ids: raw values, never color converted or filtered.
      ids.colorSpace = THREE.NoColorSpace;
      ids.generateMipmaps = false;
      ids.minFilter = THREE.NearestFilter;
      ids.magFilter = THREE.NearestFilter;
      ids.wrapS = THREE.RepeatWrapping;
      ids.needsUpdate = true;

      // Space background: drawn about 1:1 with screen pixels, no mipmaps.
      space.colorSpace = THREE.SRGBColorSpace;
      space.generateMipmaps = false;
      space.minFilter = THREE.LinearFilter;
      space.magFilter = THREE.LinearFilter;
      space.wrapS = THREE.ClampToEdgeWrapping;
      space.wrapT = THREE.ClampToEdgeWrapping;
      space.needsUpdate = true;

      loaded = { earth, ids, space };
      return loaded;
    })
    .catch((e) => {
      pending = null;
      throw e;
    });
  return pending;
}

export function releaseGlobeTextures(): void {
  if (loaded) {
    loaded.earth.dispose();
    loaded.ids.dispose();
    loaded.space.dispose();
  }
  loaded = null;
  pending = null;
}
