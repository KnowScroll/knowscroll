/**
 * Babel for Metro (every platform) and Jest: Expo's own preset, which Expo uses without this file, plus one
 * transform. Hermes' compiler (`hermesc`, run by the Android release build on the finished bundle) rejects a rest
 * parameter that is a pattern with a default, as in `async (...[input, options = {}]) => {}` in @orpc/client
 * ("invalid destructuring target"). babel-preset-expo's Hermes profile leaves parameters alone, so the release
 * build failed. Lowering parameters turns that into `arguments` plus an ordinary destructuring, which Hermes
 * compiles. See docs/v2/engineering/native-lane.md.
 *
 * babel-preset-expo also adds the worklets plugin Reanimated needs (D-502). On the web there is one JavaScript thread,
 * so the copy of each worklet's source that the plugin keeps for a phone's UI thread is dead weight there: for the web
 * the preset's own plugin is off and the same plugin is added with `omitNativeOnlyData`.
 *
 * @param {{ caller: <T>(read: (caller: { platform?: string } | undefined) => T) => T }} api
 */
module.exports = function babelConfig(api) {
  // Reading the caller also tells Babel to keep one cached configuration for each platform.
  const web = api.caller((caller) => caller?.platform === 'web');
  return {
    presets: [['babel-preset-expo', { web: { worklets: false, reanimated: false } }]],
    plugins: [
      '@babel/plugin-transform-parameters',
      ...(web ? [['react-native-worklets/plugin', { omitNativeOnlyData: true }]] : []),
    ],
  };
};
