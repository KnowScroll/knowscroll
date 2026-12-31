/// <reference types="node" />
// The test reads the app's sources from disk; Node types are scoped to this file, not the app.
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

/**
 * No screen asks for a feature by its name (feature control, D-522): it asks for its own part (`Shown`, `useShows`), and the registry says
 * whose that is. So a feature is added or taken away in the registry and not in the screens. These files work with features themselves.
 */
const MAY_KNOW_FEATURES: Readonly<Record<string, string>> = {
  'app/_layout.tsx': 'mounts the provider',
  'providers/account-access.tsx': 'reads the answer',
  'features/access/feature-parts.ts': 'the registry',
  'features/access/shown.tsx': 'the parts and tabs, from the registry',
  'features/access/screen-gate.tsx': 'the screens, from the registry',
  'features/access/coming-in-talk.tsx': 'rooms and threads have no tab: Talk says that they are coming',
  'features/access/coming/closed-screen.tsx': 'a Reel link leads to its Scroll',
  'features/access/coming/coming-words.ts': 'the words for each feature',
  'features/access-panel/': 'the panel switches the features themselves',
  'features/account/account-screen.tsx': 'the door to the panel, for admins',
};
const ASKS = /account-access'|\bFeatureName\b|\bFeatureSight|\bfeatureOf\w+|\bFEATURE_\w+/;

const client = join(__dirname, '..', '..');

it('only the listed files ask which features a person has', () => {
  const found = ['app', 'features', 'platform', 'providers', 'theme']
    .flatMap((folder) =>
      readdirSync(join(client, folder), { recursive: true, encoding: 'utf8' }).map((file) => join(folder, file)),
    )
    .filter((file) => /\.tsx?$/.test(file) && !/\.(test|fixture)\.tsx?$/.test(file))
    .filter((file) => ASKS.test(readFileSync(join(client, file), 'utf8')))
    .map((file) => file.split(sep).join('/'))
    .map((file) => Object.keys(MAY_KNOW_FEATURES).find((own) => own.endsWith('/') && file.startsWith(own)) ?? file)
    .sort();
  expect([...new Set(found)]).toEqual(Object.keys(MAY_KNOW_FEATURES).sort());
});
