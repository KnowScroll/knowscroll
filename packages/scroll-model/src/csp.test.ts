import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';

it('cold-imports every Scroll entry and parses without even probing dynamic code generation', async () => {
  // This file deliberately has no static Scroll/Zod import. Reset the module graph so this
  // catches schema-construction probes as well as compilation during the first parse.
  vi.resetModules();
  const { z } = await import('zod');
  const previous = z.config().jitless;
  z.config({ jitless: false });
  let attempts = 0;
  const refused = () => {
    attempts += 1;
    throw new EvalError('strict CSP refuses dynamic code generation');
  };
  vi.stubGlobal('Function', new Proxy(Function, { apply: refused, construct: refused }));
  try {
    const publicEntry = await import('./index.js');
    const admission = await import('./admission/index.js');
    await import('./stage/index.js');
    await import('./producer/index.js');
    await import('./internal/index.js');
    expect(z.config().jitless).toBe(true);
    for (const name of ['manchester', 'homepage', 'watch', 'longest', 'shortest']) {
      const file = new URL(`../fixtures/documents/${name}.json`, import.meta.url);
      const document: unknown = JSON.parse(readFileSync(file, 'utf8'));
      expect(publicEntry.readScroll(document).kind, name).toBe('valid');
    }
    const { MANCHESTER } = await import('./scroll/test-support/manchester.js');
    expect(admission.checkScroll(MANCHESTER).kind).toBe('valid');
    expect(publicEntry.parseCapabilities({ documentSchemas: ['scroll-document.v4'], blocks: {} })).toBeDefined();
    // Catching the exception in Zod is insufficient: a blocked probe itself violates CSP.
    expect(attempts).toBe(0);
  } finally {
    vi.unstubAllGlobals();
    z.config({ jitless: previous });
  }
});
