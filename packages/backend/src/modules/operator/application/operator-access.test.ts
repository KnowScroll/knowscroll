import { describe, expect, it } from 'vitest';
import { operatorAddressMatcher } from '../../identity/public.js';
import { makeMayOpen } from './operator-access.js';

const operators = ['owner@example.com', '*@test.knowscroll.space'].map((entry) => {
  const matcher = operatorAddressMatcher(entry);
  if (matcher === undefined) throw new Error('fixture entry is not a pattern');
  return matcher;
});

describe('who may open the operator screens and the panel of feature control', () => {
  const addresses = new Map([
    ['owner', 'owner@example.com'],
    ['tester', 'cleo@test.knowscroll.space'],
    ['stranger', 'someone@example.com'],
    ['admin', 'admin@example.com'],
  ]);
  const isAdmin = (id: string) => Promise.resolve(id === 'admin');
  const mayOpen = makeMayOpen({ isAdmin, readAddress: (id) => Promise.resolve(addresses.get(id)), operators });

  it('opens the operator screens for an exact address, a pattern and an admin, and nobody else', async () => {
    for (const id of ['owner', 'tester', 'admin']) expect(await mayOpen(id, 'operator_screens'), id).toBe(true);
    expect(await mayOpen('stranger', 'operator_screens')).toBe(false);
  });

  it('opens the panel for an admin only: not for an operator, and not for a disposable test account', async () => {
    expect(await mayOpen('admin', 'access_panel')).toBe(true);
    for (const id of ['owner', 'tester', 'stranger']) expect(await mayOpen(id, 'access_panel'), id).toBe(false);
  });

  it('refuses an account that has no readable address, such as a deleted one', async () => {
    expect(await mayOpen('gone', 'operator_screens')).toBe(false);
  });

  it('refuses everyone but admins without reading an address when the world names no operator', async () => {
    let reads = 0;
    const world = makeMayOpen({
      isAdmin,
      readAddress: () => {
        reads += 1;
        return Promise.resolve('owner@example.com');
      },
      operators: [],
    });
    expect(await world('owner', 'operator_screens')).toBe(false);
    expect(await world('admin', 'operator_screens')).toBe(true);
    expect(reads).toBe(0);
  });

  it('fails when it cannot be known who is an admin', async () => {
    const broken = makeMayOpen({
      isAdmin: () => Promise.reject(new Error('unreadable')),
      readAddress: () => Promise.resolve('owner@example.com'),
      operators,
    });
    await expect(broken('owner', 'operator_screens')).rejects.toThrow('unreadable');
  });
});
