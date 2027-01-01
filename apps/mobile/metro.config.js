const path = require('node:path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const repoRoot = path.resolve(__dirname, '../..');

// BETTERRSS_LOCAL=1 (`pnpm start:local`) swaps config.ts for config.local.ts, pointing the app at local Supabase.
// Metro reads this once at startup: restart it to switch.
const useLocalSupabase = process.env.BETTERRSS_LOCAL === '1';
const prodConfig = path.join(__dirname, 'src/lib/config.ts');
const localConfig = path.join(__dirname, 'src/lib/config.local.ts');

if (useLocalSupabase) console.log('BETTERRSS_LOCAL=1: the app will use local Supabase at port 54321.');

module.exports = mergeConfig(getDefaultConfig(__dirname), {
  watchFolders: [repoRoot],
  resolver: useLocalSupabase
    ? {
        resolveRequest(context, moduleName, platform) {
          const resolution = context.resolveRequest(context, moduleName, platform);
          // config.local.ts re-exports config.ts, so its own import must still reach the real file.
          return resolution.type === 'sourceFile' &&
            resolution.filePath === prodConfig &&
            context.originModulePath !== localConfig
            ? { type: 'sourceFile', filePath: localConfig }
            : resolution;
        },
      }
    : {},
});
