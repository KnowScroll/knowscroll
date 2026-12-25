// Obvious secrets only. A pattern belongs here when a real key always matches it and nothing in this
// repository does: the test fixtures hold short, labelled fake keys, which must keep passing.

const PATTERNS = [
  ['a private key', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----[\s\S]{0,200}?[A-Za-z0-9+/]{40}/],
  ['an AWS access key', /\b(?:AKIA|ASIA)(?![0-9A-Z]{9}EXAMPLE)[0-9A-Z]{16}\b/],
  ['a GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})/],
  // Anthropic, OpenAI, OpenRouter and MiniMax keys are all longer than 60 characters.
  ['a model provider key', /\bsk-(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{57,}/],
  // The older OpenAI shape: 51 characters.
  ['a model provider key', /\bsk-(?=[A-Za-z]*\d)[A-Za-z0-9]{48}(?![A-Za-z0-9_-])/],
  ['a Slack token', /\bxox[abprs]-\d{6,}-[A-Za-z0-9-]{10,}/],
  ['a Slack app token', /\bxapp-\d+-[A-Z0-9]{8,}-\d+-[A-Za-z0-9]{20,}/],
  ['a Slack webhook address', /hooks\.slack\.com\/services\/T[A-Z0-9]{8,}\/B[A-Z0-9]{8,}\/[A-Za-z0-9]{20,}/],
  ['a Google API key', /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/],
  ['an npm token', /\bnpm_[A-Za-z0-9]{36}(?![A-Za-z0-9])/],
  ['a Stripe live key', /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}/],
  ['a webhook signing secret', /\bwhsec_[A-Za-z0-9+/]{32,}/],
  ['a GitLab token', /\bglpat-[A-Za-z0-9_-]{20,}/],
  ['a Hugging Face token', /\bhf_[A-Za-z0-9]{34,}/],
  [
    'a database address with a password',
    /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?):\/\/[^\s:/@'"`]*:([^\s@'"`/]+)@([^\s/'"`?#),]+)/,
    isRealDatabase,
  ],
];

/** Not a local or test database, and not a placeholder where the password goes. */
function isRealDatabase([, password, address]) {
  const host = address.replace(/:\d*$/, '').toLowerCase();
  const localHost =
    // A name with no dot (localhost, db, postgres) is only reachable inside one machine or network.
    !host.includes('.') ||
    /^(?:127|0)\./.test(host) ||
    /\.(?:local|localhost|internal|test|invalid|example)$/.test(host) ||
    /(?:^|\.)example\.(?:com|net|org)$/.test(host);
  const placeholder = /[$<>{}%*]|^(?:pass(?:word)?|secret|postgres|test|example|fixture|changeme|redacted|x+|\.+)$/i;
  return !localHost && !placeholder.test(password);
}

/** `.env`, `.env.local` and `prod.env` hold real values; a file that ends in `.example` shows names only. */
export function isEnvFile(path) {
  const name = path.slice(path.lastIndexOf('/') + 1);
  if (/\.(?:example|sample|template)$/.test(name)) return false;
  return name.endsWith('.env') || name.startsWith('.env.');
}

/** What looks like a secret in this file, as sentences. The secret itself is never printed. */
export function secretsIn(path, text) {
  if (isEnvFile(path)) return [path + ': an env file. Keep it out of Git; commit a ".env.example" with names only.'];
  if (text.includes('\0')) return [];
  return PATTERNS.flatMap(([what, pattern, counts = () => true]) => {
    const found = [...text.matchAll(new RegExp(pattern, 'g'))].find(counts);
    if (!found) return [];
    const line = text.slice(0, found.index).split('\n').length;
    return [path + ':' + line + ': looks like ' + what + '.'];
  });
}
