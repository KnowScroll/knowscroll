/**
 * The store-time check of a live code picture's program (#895, D-480). It is defence in depth, **not** the boundary: a
 * program runs only in a sandboxed frame with no access to the app, the reader's data or the network, whatever it says
 * (`packages/ui/src/scroll/picture/README.md`, "Live pictures"). This check refuses what an honest program has no use for,
 * so a model that reaches for the network, the page or storage is sent back to try again and a stored program never says so.
 *
 * Pure: the text goes in, reasons come out. Nothing is run.
 */

/**
 * The words a program may not use as code. They are matched as whole identifiers, outside strings and comments, so
 * `kit.layer('top')` and a label that reads "Function + event" pass while `window.top`, `fetch(...)` and `import(...)` do not.
 * The same word is also refused as the string of a computed member (`window['top']`), the one way a string reaches a name.
 */
export const FORBIDDEN_PROGRAM_WORDS = [
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'import',
  'eval',
  'Function',
  'parent',
  'top',
  'opener',
  'location',
  'cookie',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'postMessage',
  'setInterval',
] as const;

/**
 * The most characters of a program. The same number as scroll-model's `MAX_PROGRAM_CHARS` (which the delivery's schema and the
 * table's check say too: a domain file imports no other package, so a test holds the two together).
 */
const MAX_PROGRAM_CHARS = 16_000;

export type ProgramCheck = { readonly ok: true } | { readonly ok: false; readonly reasons: readonly string[] };

/**
 * What a program is made of once its comments and the insides of its strings are taken out: `code` keeps every other
 * character where it was (so a refusal can say the line), and `computedKeys` lists the strings used as `[...]` members.
 * `undefined` for text that does not end where it should (an open string, comment or template): such a program does not run.
 */
interface Lexed {
  readonly code: string;
  readonly computedKeys: readonly string[];
}

/** Characters after which a `/` starts a regular expression and not a division: the conservative set. */
const REGEX_AFTER = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', ';']);

function lex(source: string): Lexed | undefined {
  const out: string[] = [];
  const computedKeys: string[] = [];
  // Open template literals: each entry is the depth of `{` of the `${` that is open inside it.
  const templates: number[] = [];
  let braces = 0;
  let last = ''; // the last significant character of code
  let i = 0;
  const blank = (c: string): string => (c === '\n' ? '\n' : ' ');
  while (i < source.length) {
    const c = source[i] as string;
    const next = source[i + 1];
    if (c === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') {
        out.push(' ');
        i += 1;
      }
      continue;
    }
    if (c === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      if (end < 0) return undefined;
      for (; i < end + 2; i += 1) out.push(blank(source[i] as string));
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      let text = '';
      while (j < source.length && source[j] !== c) {
        if (source[j] === '\n') return undefined;
        if (source[j] === '\\') {
          text += source.slice(j, j + 2);
          j += 2;
        } else {
          text += source[j];
          j += 1;
        }
      }
      if (j >= source.length) return undefined;
      const after = source.slice(j + 1).trimStart()[0];
      if (last === '[' && after === ']') computedKeys.push(text);
      out.push(c, ' '.repeat(j - i - 1), c);
      i = j + 1;
      last = c;
      continue;
    }
    if (c === '`' || (c === '}' && templates.length > 0 && templates[templates.length - 1] === braces)) {
      // The static part of a template literal, up to its end or up to the next `${`.
      if (c === '}') {
        templates.pop();
        braces -= 1;
      }
      out.push(c === '`' ? '`' : '}');
      let j = i + 1;
      let closed = false;
      while (j < source.length) {
        const d = source[j] as string;
        if (d === '\\') {
          out.push(' ', ' ');
          j += 2;
          continue;
        }
        if (d === '`') {
          out.push('`');
          j += 1;
          closed = true;
          break;
        }
        if (d === '$' && source[j + 1] === '{') {
          out.push('$', '{');
          j += 2;
          braces += 1;
          templates.push(braces);
          closed = true;
          break;
        }
        out.push(blank(d));
        j += 1;
      }
      if (!closed) return undefined;
      i = j;
      last = '`';
      continue;
    }
    if (c === '/' && REGEX_AFTER.has(last)) {
      // A regular expression literal, on one line; anything else that looks like one is read as code (a refusal at worst).
      let j = i + 1;
      let inClass = false;
      let closed = false;
      while (j < source.length && source[j] !== '\n') {
        const d = source[j] as string;
        if (d === '\\') j += 2;
        else {
          if (d === '[') inClass = true;
          else if (d === ']') inClass = false;
          else if (d === '/' && !inClass) {
            closed = true;
            break;
          }
          j += 1;
        }
      }
      if (closed) {
        out.push('/', ' '.repeat(j - i - 1), '/');
        i = j + 1;
        last = '/';
        continue;
      }
    }
    if (c === '{') braces += 1;
    if (c === '}') braces -= 1;
    out.push(c);
    if (!/\s/u.test(c)) last = c;
    i += 1;
  }
  if (templates.length > 0) return undefined;
  return { code: out.join(''), computedKeys };
}

/** A control character other than tab, newline and carriage return, or a line or paragraph separator. */
function isUnwantedControl(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  return (code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 0x2028 || code === 0x2029;
}

/**
 * The four words that name something of the page's window as well as being plain words a program uses for its own things:
 * `top` is a fine name for a bar's top edge (one program in ten calls `kit.layer('top')` `top`). They are refused where they
 * can mean the window (a bare use the program never declared, or a member of `window`, `self`, `globalThis`, `frames`,
 * `document` or `this`), and allowed where the program made the name itself. Every other word is refused wherever it stands.
 */
const WINDOW_NAMES: ReadonlySet<string> = new Set(['top', 'parent', 'opener', 'location']);
const isWindowName = (word: string): boolean => WINDOW_NAMES.has(word);

/** The things whose member `top` and the others are the window's. */
const WINDOW_OBJECTS = ['window', 'self', 'globalThis', 'frames', 'document', 'this', 'top', 'parent', 'opener'];

/** Where a whole identifier first stands in the code (outside strings and comments), or `undefined`. */
function firstWhole(code: string, word: string): number | undefined {
  const found = new RegExp(`(?<![A-Za-z0-9_$])${word}(?![A-Za-z0-9_$])`, 'u').exec(code);
  return found === null ? undefined : found.index;
}

/** Whether the program makes a name of its own (a declaration, a parameter, a catch or a destructured name). */
function declares(code: string, name: string): boolean {
  const n = name;
  return [
    new RegExp(`\\b(?:const|let|var|function|class)\\s+${n}(?![A-Za-z0-9_$])`, 'u'),
    new RegExp(`\\b(?:const|let|var)\\s*[\\[{][^=;]*(?<![A-Za-z0-9_$.])${n}(?![A-Za-z0-9_$:])`, 'u'),
    new RegExp(`\\bfunction\\s*[A-Za-z0-9_$]*\\s*\\([^)]*(?<![A-Za-z0-9_$.])${n}(?![A-Za-z0-9_$])`, 'u'),
    new RegExp(`\\([^()]*(?<![A-Za-z0-9_$.])${n}(?![A-Za-z0-9_$])[^()]*\\)\\s*=>`, 'u'),
    new RegExp(`(?<![A-Za-z0-9_$.])${n}\\s*=>`, 'u'),
    new RegExp(`\\b(?:const|let|var)\\b[^;]*?,\\s*${n}\\s*(?:=|,|;)`, 'u'),
    new RegExp(`\\bcatch\\s*\\(\\s*${n}\\s*\\)`, 'u'),
  ].some((pattern) => pattern.test(code));
}

/** Where `name` is used as the window's (see {@link WINDOW_NAMES}), or `undefined` when the program only uses its own. */
function useOfWindowName(code: string, name: string): number | undefined {
  const objects = WINDOW_OBJECTS.join('|');
  const member = new RegExp(`(?<![A-Za-z0-9_$.])(?:${objects})\\s*\\.\\s*${name}(?![A-Za-z0-9_$])`, 'u').exec(code);
  if (member !== null) return member.index;
  // `const { top } = window;` declares the name and takes the window's.
  const taken = new RegExp(
    `\\{[^}]*(?<![A-Za-z0-9_$.])${name}(?![A-Za-z0-9_$])[^}]*\\}\\s*=\\s*(?:${objects})(?![A-Za-z0-9_$])`,
    'u',
  ).exec(code);
  if (taken !== null) return taken.index;
  if (declares(code, name)) return undefined;
  // A bare use that is not a member (`x.top`) and not an object key (`{ top: 1 }`).
  const bare = new RegExp(`(?<![A-Za-z0-9_$.])${name}(?![A-Za-z0-9_$])`, 'gu');
  for (let found = bare.exec(code); found !== null; found = bare.exec(code)) {
    const before = code.slice(0, found.index).trimEnd().slice(-1);
    const after = code.slice(found.index + name.length).trimStart()[0];
    if (!((before === '{' || before === ',') && after === ':')) return found.index;
  }
  return undefined;
}

const lineOf = (text: string, index: number): number => text.slice(0, index).split('\n').length;

/**
 * Checks a program before it is stored. Refuses a program that is empty, over 16 000 characters, unreadable (an open string,
 * comment or template), written with escaped identifiers, handed a string to run (`setTimeout('…')`), written with a plain endless loop
 * (`while (true)`, `for (;;)`: the sandbox does not stop one, it would hold the reader's tab), or that uses one of
 * {@link FORBIDDEN_PROGRAM_WORDS}. Every reason is a short plain phrase, with the line of a word, that an operator or a
 * model repairing its program can act on; none quotes the program.
 */
export function checkLiveProgram(program: string): ProgramCheck {
  const reasons: string[] = [];
  if (program.trim() === '') return { ok: false, reasons: ['the program is empty'] };
  if (program.length > MAX_PROGRAM_CHARS)
    reasons.push(`the program is ${program.length} characters; at most ${MAX_PROGRAM_CHARS}`);
  if ([...program].some(isUnwantedControl)) reasons.push('the program holds a control character');
  const lexed = lex(program);
  if (lexed === undefined)
    return { ok: false, reasons: [...reasons, 'the program has an unfinished string, comment or template'] };
  const { code } = lexed;
  if (/\\u/u.test(code) || /\\x/u.test(code)) reasons.push('the program writes a name with an escape');
  if (/\bset(?:Timeout|Immediate)\s*\(\s*['"`]/u.test(code)) reasons.push('the program hands a string to setTimeout');
  // The sandbox does not stop a loop that never ends: it would hold the reader's tab. This catches the plain forms only.
  if (
    /\bwhile\s*\(\s*(?:true|1)\s*\)|\bfor\s*\(\s*;\s*;\s*\)|\bdo\s*\{[^}]*\}\s*while\s*\(\s*(?:true|1)\s*\)/u.test(code)
  )
    reasons.push('the program has a loop that never ends');
  for (const word of FORBIDDEN_PROGRAM_WORDS) {
    const used = isWindowName(word) ? useOfWindowName(code, word) : firstWhole(code, word);
    if (used !== undefined) reasons.push(`uses ${word} (line ${lineOf(code, used)})`);
    else if (lexed.computedKeys.some((key) => key.trim() === word)) reasons.push(`reaches ${word} by name`);
  }
  return reasons.length === 0 ? { ok: true } : { ok: false, reasons };
}
