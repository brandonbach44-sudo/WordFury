// Metro config. The only change from Expo's default is that `.bin` files are
// bundled as assets, for the map game's run-length encoded country map
// (assets/mapgame/country-id-map.bin).
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('bin');

module.exports = config;
