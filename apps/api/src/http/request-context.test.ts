import type { Request, Response } from 'express';
import { describe, expect, it } from 'vitest';
import { apiContract } from '@knowscroll/contracts';
import { requestContextMiddleware } from './request-context.js';

function routesOf(node: object): { method: string; path: string }[] {
  if (!('~orpc' in node)) return Object.values(node as Record<string, object>).flatMap(routesOf);
  const { route } = node['~orpc'] as { route: { method?: string; path: string } };
  return [{ method: route.method ?? 'POST', path: route.path }];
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
  it('keeps every private route of the contract out of caches', () => {
    const routes = routesOf(apiContract);
    expect(routes.length).toBeGreaterThan(190);
    const elsewhere: string[] = [];
    for (const { method, path } of routes) {
      const filled = path.replace(/\{[^}]+\}/g, 'x');
      if (cachePolicy(method, filled) !== 'private, no-store') elsewhere.push(path);
    }
    // Health is public; `/auth/` is noStoreForAuth's. A private route anywhere else would be left out.
    expect(elsewhere.filter((path) => !path.startsWith('/auth/'))).toEqual(['/health']);
  });

  it('says the same for a missing path as for a route, whatever the method, the case or a last slash', () => {
    for (const method of ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS'])
      for (const path of [
        '/v1/rooms/list',
        '/V1/ROOMS/LIST/',
        '/v1/operator/panels',
        '/v1/no/such/route',
        '/s/preview',
      ])
        expect(cachePolicy(method, path), `${method} ${path}`).toBe('private, no-store');
  });

  it('leaves health, media and what is not under a private prefix alone', () => {
    for (const path of ['/health', '/media/x', '/v1', '/v10/rooms', '/nothing'])
      expect(cachePolicy('GET', path), path).toBeUndefined();
  });
});
