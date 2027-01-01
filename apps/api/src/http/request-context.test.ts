import type { Request, Response } from 'express';
import { describe, expect, it } from 'vitest';
import { apiContract } from '@knowscroll/contracts';
import { requestContextMiddleware } from './request-context.js';

/** Every route of the contract, by its top group. */
function routesOf(node: object, group?: string): { group: string; method: string; path: string }[] {
  if (!('~orpc' in node))
    return Object.entries(node as Record<string, object>).flatMap(([name, child]) => routesOf(child, group ?? name));
  const { route } = node['~orpc'] as { route: { method?: string; path: string } };
  return [{ group: group!, method: route.method ?? 'POST', path: route.path }];
}

/** The cache policy the middleware set, before anything else ran. */
function cachePolicy(method: string, path: string): string | undefined {
  const headers = new Map<string, string>();
  const response = {
    setHeader: (name: string, value: string) => headers.set(name, value),
    once: () => response,
  };
  requestContextMiddleware(() => undefined)(
    { method, path } as Request,
    response as unknown as Response,
    () => undefined,
  );
  return headers.get('cache-control');
}

describe('the cache policy chosen before a request is authenticated', () => {
  it('keeps every route of the contract but health out of caches, whatever the case or a last slash', () => {
    const routes = routesOf(apiContract);
    expect(routes.length).toBeGreaterThan(200);
    for (const { group, method, path } of routes) {
      const filled = path.replace(/\{[^}]+\}/g, 'x');
      for (const spelled of [filled, `${filled.toUpperCase()}/`])
        expect(cachePolicy(method, spelled), `${method} ${spelled}`).toBe(
          group === 'health' ? undefined : 'private, no-store',
        );
    }
  });

  it('says nothing for a path the contract does not have, or for another method', () => {
    for (const [method, path] of [
      ['POST', '/v1/rooms/nothing'],
      ['GET', '/v1/rooms/list'],
      ['GET', '/v1/content/requests/x/more'],
      ['GET', '/health'],
    ] as const)
      expect(cachePolicy(method, path), `${method} ${path}`).toBeUndefined();
  });
});
