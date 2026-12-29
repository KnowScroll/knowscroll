// eslint-disable-next-line @typescript-eslint/no-require-imports -- the same form as the config plugins beside it
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

/**
 * Zod brings its error texts in some fifty languages, and Metro cannot see that nobody asks for them (`z.locales`): 289 KB in the first
 * download of every page. English is not among them, because Zod imports that one by itself (`locales/en.js`).
 */
const OTHER_LANGUAGES = '../locales/index.js';
const FROM_ZOD = /[\\/]node_modules[\\/]zod[\\/]v4[\\/]/;

config.resolver.resolveRequest = (context, name, platform) =>
  name === OTHER_LANGUAGES && FROM_ZOD.test(context.originModulePath)
    ? { type: 'empty' }
    : context.resolveRequest(context, name, platform);

module.exports = config;
