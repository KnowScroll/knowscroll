#!/usr/bin/env node
// Waits for a pull request and says once how it ended. Start it in the background; it only reads.
//
//   node scripts/wait/cli.mjs 1133 --head "$(git rev-parse HEAD)" --until green|merged|live [--max-minutes 90]
//
// Its last line is `RESULT <WORD> #<number> <head> <detail>`; the exit codes are in verdict.mjs.
// No RESULT line means that it was killed: nothing is known.
import { parseArgs } from 'node:util';

import { lookAt } from './look.mjs';
import { untilOver } from './until-over.mjs';
import { EXIT } from './verdict.mjs';

const USAGE = 'usage: node scripts/wait/cli.mjs <pull request> --head <40-character commit> --until green|merged|live [--max-minutes 90]';

function readArguments() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      head: { type: 'string' },
      until: { type: 'string' },
      'max-minutes': { type: 'string', default: '90' },
    },
  });
  const number = Number(positionals[0]);
  const maxMinutes = Number(values['max-minutes']);
  const valid =
    positionals.length === 1 &&
    Number.isInteger(number) &&
    number > 0 &&
    /^[0-9a-f]{40}$/.test(values.head ?? '') &&
    ['green', 'merged', 'live'].includes(values.until) &&
    maxMinutes > 0;
  if (!valid) throw new Error(USAGE);
  return { number, head: values.head, until: values.until, maxMinutes };
}

let subject = '';
function finish(word, detail, code = EXIT[word]) {
  console.log(`RESULT ${word}${subject} ${detail}`);
  process.exit(code);
}

for (const [signal, code] of [['SIGHUP', 129], ['SIGINT', 130], ['SIGTERM', 143]])
  process.once(signal, () => finish('INTERRUPTED', `by ${signal}`, code));

try {
  const { number, ...ask } = readArguments();
  subject = ` #${number} ${ask.head}`;
  const { word, detail } = await untilOver(ask, {
    look: (question) => lookAt(number, question),
    now: Date.now,
    pause: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
    say: (text) => console.log(`${new Date().toISOString()} ${text}`),
  });
  finish(word, detail);
} catch (error) {
  finish('UNKNOWN', error.message);
}
