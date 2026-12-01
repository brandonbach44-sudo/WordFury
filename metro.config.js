// Metro config, Expo's default plus two things for the map game:
//
// 1. `.bin` files are bundled as assets, for the run-length encoded country
//    map (assets/mapgame/country-id-map.bin).
// 2. A bare `three` always resolves to three's ES module build. React Three
//    Fiber's native build loads three with require(), which picks three's
//    CommonJS entry, and since three 0.186 that entry calls Node's
//    process.emitWarning() before forwarding to the ES module. React Native
//    has no process.emitWarning, so the app crashed the moment the globe
//    screen loaded. The ES module is what that entry forwards to anyway, so
//    there is still exactly one copy of three in the bundle.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('bin');

const THREE_ESM = path.join(__dirname, 'node_modules/three/build/three.module.js');
const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'three') {
    return { type: 'sourceFile', filePath: THREE_ESM };
  }
  return (defaultResolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
