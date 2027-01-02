// What a reviewer should see at a glance: how far the tests grow beside the code, and every new package.

const CODE = /\.([cm]?[jt]sx?|sql)$/;
const TEST = /\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)e2e\/|^tests\//;

const lines = (changes) => `+${changes.reduce((sum, { added }) => sum + added, 0)} -${changes.reduce((sum, { removed }) => sum + removed, 0)} lines`;
/** Anything npm would not accept as a name is not repeated: it would reach the log and the summary as it is. */
const named = (name) => (/^(@[a-z0-9._-]+\/)?[a-z0-9._-]+$/.test(name) ? name : 'a name npm does not allow');
const packagesOf = (manifest) => Object.keys({ ...manifest?.dependencies, ...manifest?.devDependencies });

/** One entry for each file of `git diff --numstat --no-renames -z`. */
export const readNumstat = (text) =>
  text
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const [added, removed, path] = line.split('\t');
      return { added: Number(added) || 0, removed: Number(removed) || 0, path };
    });

/**
 * @param changes the changed files, from `readNumstat`
 * @param manifests the changed `package.json` files as `{ before, after }`; a new or deleted one has only one side
 */
export function growth(changes, manifests) {
  const code = changes.filter(({ path }) => CODE.test(path));
  const tests = code.filter(({ path }) => TEST.test(path));
  const added = manifests.flatMap(({ before, after }) => {
    const known = new Set(packagesOf(before));
    return packagesOf(after).filter((name) => !known.has(name) && !name.startsWith('@knowscroll/')).map(named);
  });
  return [
    `- code without tests: ${lines(code.filter((change) => !tests.includes(change)))}`,
    `- tests: ${lines(tests)}`,
    `- new packages: ${[...new Set(added)].sort().join(', ') || 'none'}`,
  ];
}
