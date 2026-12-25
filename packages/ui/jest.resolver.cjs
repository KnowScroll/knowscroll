/**
 * Jest has no native worklets runtime, so Reanimated ships a resolver that loads the JavaScript form of the few files
 * that need one. It finds its packages by looking for their names anywhere in a file's path. pnpm writes a package's
 * peers into its folder name (`react-native-reanimated@4.7.1_react-native-worklets@0.13.0_…`), so there it takes one
 * for the other and loads the web build on native. This shows it only the path inside the innermost `node_modules`.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Jest loads a resolver as CommonJS, and so is the one it wraps
const resolver = require('react-native-reanimated/jest/resolver');

module.exports = (request, options) => {
  const { basedir, defaultResolver } = options;
  const innermost = Math.max(0, basedir.replaceAll('\\', '/').lastIndexOf('/node_modules/'));
  return resolver(request, {
    ...options,
    basedir: basedir.slice(innermost),
    defaultResolver: (asked, given) => defaultResolver(asked, { ...given, basedir }),
  });
};
