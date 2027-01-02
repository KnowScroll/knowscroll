/* eslint-disable @typescript-eslint/no-require-imports -- the same form as the config plugins beside it */
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

/**
 * Metro keeps the files it has transformed for the next build. By itself it notices a change in a source, in `babel.config.js` and
 * in an `EXPO_PUBLIC_` value, but not another version of a Babel plugin, nor a change in `app.json`, which Expo writes into the
 * code. So the installed versions and `app.json` belong to the name under which Metro keeps a file.
 */
const UNSEEN_BY_METRO = ['../../node_modules/.pnpm/lock.yaml', 'app.json'];
config.cacheVersion = UNSEEN_BY_METRO.reduce(
  (hash, path) => hash.update(readFileSync(join(__dirname, path))),
  createHash('sha256'),
).digest('hex');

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
