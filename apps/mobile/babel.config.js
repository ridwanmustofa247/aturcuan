const path = require('path');

// npm keeps Expo Router beside the mobile React version while Expo's Babel
// preset lives under the Expo package. Resolve both from Expo, then register
// the official Router transform explicitly so monorepo hoisting cannot hide it.
const expoDirectory = path.dirname(require.resolve('expo/package.json'));
const presetPackage = require.resolve('babel-preset-expo/package.json', {
  paths: [expoDirectory],
});
const presetDirectory = path.dirname(presetPackage);
const babelPresetExpo = require(presetDirectory);
const { expoRouterBabelPlugin } = require(
  path.join(presetDirectory, 'build', 'expo-router-plugin.js')
);

module.exports = function babelConfig(api) {
  api.cache(true);
  return {
    presets: [babelPresetExpo],
    plugins: [[expoRouterBabelPlugin, {}, 'expo-router-monorepo']],
  };
};
