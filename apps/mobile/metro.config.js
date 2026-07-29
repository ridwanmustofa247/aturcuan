const { getDefaultConfig } = require('expo/metro-config');

// Keep the Expo project root at apps/mobile. The default config still detects
// npm workspaces and watches the shared contracts package from the repo root.
module.exports = getDefaultConfig(__dirname);
