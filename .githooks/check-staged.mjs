// The pre-commit checks, over what is staged (not over the working files). It reads only; it never
// rewrites a file or the index.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { secretsIn } from './secrets.mjs';

// Format and lint stay within a few seconds; a larger commit is left to CI.
const MOST_FILES_TO_LINT = 40;
const LINTED = /\.(?:[cm]?[jt]s|[jt]sx)$/;

const git = (args, options) => execFileSync('git', args, { maxBuffer: 512 * 1024 * 1024, ...options });
const lines = (args) => git(args, { encoding: 'utf8' }).split('\0').filter(Boolean);

/** Added and changed files with the content that is staged. In a merge, only what differs from both sides. */
function stagedFiles() {
  const listed = lines(['diff', '--cached', '--raw', '-z', '--no-abbrev', '--no-renames', '--diff-filter=AMT']);
  const merged = otherSideOfMerge();
  const files = [];
  for (let index = 0; index < listed.length; index += 2) {
    const [, mode, , sha] = listed[index].split(' ');
    const path = listed[index + 1];
    // Regular files only: a link or a submodule has no text to check.
    if (mode.startsWith('100') && (!merged || merged.has(path))) files.push({ path, sha });
  }
  const contents = readBlobs(files.map((file) => file.sha));
  return files.map((file, index) => ({ path: file.path, text: contents[index] }));
}

function otherSideOfMerge() {
  try {
    git(['rev-parse', '--quiet', '--verify', 'MERGE_HEAD'], { stdio: 'ignore' });
  } catch {
    return undefined;
  }
  return new Set(lines(['diff', '--cached', '--name-only', '-z', '--no-renames', 'MERGE_HEAD']));
}

/** One `git cat-file` for all blobs: "<sha> blob <size>\n<bytes>\n" for each, in the order asked. */
function readBlobs(shas) {
  if (!shas.length) return [];
  const output = git(['cat-file', '--batch'], { input: shas.join('\n') + '\n' });
  let offset = 0;
  return shas.map(() => {
    const start = output.indexOf('\n', offset) + 1;
    const size = Number(output.toString('utf8', offset, start - 1).split(' ')[2]);
    offset = start + size + 1;
    return output.toString('utf8', start, start + size);
  });
}

/** Prettier and ESLint from the workspace, or undefined when it is not installed. */
async function loadTools(root) {
  try {
    const require = createRequire(join(root, 'package.json'));
    // A CommonJS package arrives as `default` when imported by file path.
    const load = async (name) => {
      const module = await import(pathToFileURL(require.resolve(name)).href);
      return module.default ?? module;
    };
    const [prettier, eslint, typescript] = await Promise.all(['prettier', 'eslint', 'typescript-eslint'].map(load));
    return { prettier, ESLint: eslint.ESLint, typescript };
  } catch {
    return undefined;
  }
}

async function unformatted({ prettier }, root, files) {
  const found = [];
  for (const { path, text } of files) {
    const filepath = join(root, path);
    const info = await prettier.getFileInfo(filepath, { ignorePath: join(root, '.prettierignore') });
    if (info.ignored || !info.inferredParser) continue;
    const options = await prettier.resolveConfig(filepath);
    if (!(await prettier.check(text, { ...options, filepath }))) found.push(path);
  }
  return found;
}

/** The workspace's rules without the ones that need types (those take minutes and run in CI). */
async function lintProblems({ ESLint, typescript }, root, files) {
  const eslint = new ESLint({
    cwd: root,
    overrideConfig: [
      { files: ['**/*.{js,cjs,mjs,jsx,ts,cts,mts,tsx}'], ...typescript.configs.disableTypeChecked },
      // A disable comment for a rule that needs types would look unused here.
      { linterOptions: { reportUnusedDisableDirectives: 'off' } },
    ],
  });
  const problems = [];
  for (const { path, text } of files.filter((file) => LINTED.test(file.path))) {
    const filePath = join(root, path);
    if (await eslint.isPathIgnored(filePath)) continue;
    for (const result of await eslint.lintText(text, { filePath })) {
      for (const message of result.messages) {
        problems.push(path + ':' + message.line + ': ' + message.message + ' (' + (message.ruleId ?? 'parse') + ')');
      }
    }
  }
  return problems;
}

function refuse(title, entries, advice) {
  console.error('pre-commit: ' + title + '\n  ' + entries.join('\n  ') + '\n' + advice);
  process.exitCode = 1;
}

async function main() {
  const root = git(['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const files = stagedFiles();
  const secrets = files.flatMap((file) => secretsIn(file.path, file.text));
  if (secrets.length) {
    refuse('refused, this commit may hold a secret.', secrets, 'Remove it. If it was real, replace the key too.');
    return;
  }
  if (!files.length) return;
  if (files.length > MOST_FILES_TO_LINT) {
    console.error('pre-commit: ' + files.length + ' files staged, so format and lint are left to CI.');
    return;
  }
  const tools = await loadTools(root);
  if (!tools) {
    console.error('pre-commit: dependencies are not installed (pnpm install), so format and lint were not checked.');
    return;
  }
  const format = await unformatted(tools, root, files);
  if (format.length) refuse('not formatted:', format, 'Run "pnpm exec prettier --write <files>", then "git add" them.');
  const lint = await lintProblems(tools, root, files);
  if (lint.length) refuse('lint errors:', lint, 'Fix them, then "git add" the files.');
}

try {
  await main();
} catch (error) {
  // A broken check must not block work: CI runs the same rules.
  console.error('pre-commit: the check itself failed, so it was skipped: ' + error.message);
}
