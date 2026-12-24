// Obvious secrets only. A pattern belongs here when a real key always matches it and nothing in this
// repository does: the test fixtures hold short, labelled fake keys, which must keep passing.

const PATTERNS = [
  ['a private key', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----[\s\S]{0,200}?[A-Za-z0-9+/]{40}/],
  ['an AWS access key', /\b(?:AKIA|ASIA)(?![0-9A-Z]{9}EXAMPLE)[0-9A-Z]{16}\b/],
  ['a GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})/],
  // Anthropic, OpenAI, OpenRouter and MiniMax keys are all longer than 60 characters.
  ['a model provider key', /\bsk-(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{57,}/],
  ['a Slack token', /\bxox[abprs]-\d{6,}-[A-Za-z0-9-]{10,}/],
  ['a Google API key', /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/],
];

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
  return PATTERNS.flatMap(([what, pattern]) => {
    const found = pattern.exec(text);
    if (!found) return [];
    const line = text.slice(0, found.index).split('\n').length;
    return [path + ':' + line + ': looks like ' + what + '.'];
  });
}
