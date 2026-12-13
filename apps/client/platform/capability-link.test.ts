import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import { capabilityLinks, discardInitialNativeLink } from './capability-link';

jest.mock('expo-linking', () => ({
  createURL: (route: string) => `knowscroll://${route}`,
  getInitialURL: jest.fn(() => Promise.resolve(null)),
}));

const body = 'B'.repeat(43);
const rooms = capabilityLinks({ prefix: 'ksri_', route: 'rooms/join' });
const friends = capabilityLinks({ prefix: 'ksfi_', route: 'friends/invite' });
const token = `ksri_${body}`;

// Authored capability strings only. No actual link, person or room.
describe('a capability link for a route and a secret prefix', () => {
  it('accepts the exact fragment of its own route and prefix, and nothing else', () => {
    expect(rooms.tokenFromLink(token)).toBe(token);
    expect(rooms.tokenFromLink(`#invite=${token}`)).toBe(token);
    expect(rooms.tokenFromLink(`https://fixture.test/rooms/join#invite=${token}`)).toBe(token);
    expect(rooms.tokenFromLink(`knowscroll://rooms/join#invite=${token}`)).toBe(token);
    // Another route, a path or a query carrying the secret, a login in the address, extra fields and a trailing character.
    expect(rooms.tokenFromLink(`https://fixture.test/friends/invite#invite=${token}`)).toBeUndefined();
    expect(rooms.tokenFromLink(`https://fixture.test/rooms/join?invite=${token}`)).toBeUndefined();
    expect(rooms.tokenFromLink(`https://fixture.test/rooms/join/${token}`)).toBeUndefined();
    expect(rooms.tokenFromLink(`https://user:pass@fixture.test/rooms/join#invite=${token}`)).toBeUndefined();
    expect(rooms.tokenFromLink(`#invite=${token}&extra=1`)).toBeUndefined();
    expect(rooms.tokenFromLink(`#invite=${token}\n`)).toBeUndefined();
    expect(rooms.tokenFromLink(`#invite=ksri_${body.slice(1)}`)).toBeUndefined();
  });

  it('never takes the secret of another kind of link', () => {
    const friendToken = `ksfi_${body}`;
    expect(rooms.tokenFromLink(friendToken)).toBeUndefined();
    expect(rooms.tokenFromLink(`#invite=${friendToken}`)).toBeUndefined();
    expect(friends.tokenFromLink(token)).toBeUndefined();
    expect(friends.tokenFromLink(`#invite=${token}`)).toBeUndefined();
    expect(friends.tokenFromLink(`#invite=${friendToken}`)).toBe(friendToken);
  });

  it('builds a link whose secret is only in the fragment', () => {
    expect(rooms.buildLink(token)).toBe(`knowscroll://rooms/join#invite=${token}`);
    expect(rooms.buildLink(token)!.split('#')[0]).not.toContain(token);
    expect(rooms.buildLink('invalid')).toBeUndefined();
    expect(rooms.buildLink(`ksfi_${body}`)).toBeUndefined();
  });

  it('takes and scrubs a valid, an invalid and a foreign fragment from the browser, keeping none in history', () => {
    const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const previousOS = Object.getOwnPropertyDescriptor(Platform, 'OS');
    const location = { hash: `#invite=${token}`, pathname: '/rooms/join', origin: 'https://fixture.test' };
    const replaceState = jest.fn(() => {
      location.hash = '';
    });
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { location, history: { replaceState } } });
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    try {
      expect(rooms.takeBrowserToken()).toBe(token);
      expect(location.hash).toBe('');
      expect(replaceState).toHaveBeenLastCalledWith(null, '', '/rooms/join');
      // Nothing there: nothing to take and nothing to scrub.
      expect(rooms.takeBrowserToken()).toBeUndefined();
      expect(replaceState).toHaveBeenCalledTimes(1);
      location.hash = '#invite=invalid';
      expect(rooms.takeBrowserToken()).toBeUndefined();
      expect(location.hash).toBe('');
      location.hash = `#invite=ksfi_${body}`;
      expect(rooms.takeBrowserToken()).toBeUndefined();
      expect(location.hash).toBe('');
      expect(replaceState).toHaveBeenCalledTimes(3);
      // The web link points at this page's own origin.
      expect(rooms.buildLink(token)).toBe(`https://fixture.test/rooms/join#invite=${token}`);
    } finally {
      if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
      else Reflect.deleteProperty(globalThis, 'window');
      if (previousOS) Object.defineProperty(Platform, 'OS', previousOS);
    }
  });

  it('claims the native launch URL once for every kind of link, and never reads it', () => {
    expect(discardInitialNativeLink()).toBeUndefined();
    expect(discardInitialNativeLink()).toBeUndefined();
    expect(Linking.getInitialURL).toHaveBeenCalledTimes(1);
  });
});
