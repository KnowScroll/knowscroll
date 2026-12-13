import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

/** The random part of every capability: 32 bytes, base64url. */
const BODY = '[A-Za-z0-9_-]{43}';

export interface CapabilityLinks {
  /** The secret inside a pasted link, a bare secret or a fragment, or `undefined` when it is not exactly this kind of link. */
  readonly tokenFromLink: (value: string) => string | undefined;
  /** Takes the secret from the browser's current fragment and removes the fragment, valid or not, so it is never kept in history. */
  readonly takeBrowserToken: () => string | undefined;
  /** The link to give to a person: the secret only after the `#`. `undefined` for anything that is not this kind of secret. */
  readonly buildLink: (token: string) => string | undefined;
}

/**
 * The rules for a link that carries a secret (a capability), for one route and one secret prefix. The secret travels only in a
 * fragment (`#invite=<secret>`), never in a path, a query, router state or storage; the browser's fragment is removed with
 * `replaceState` as soon as it is read, whether or not it was valid; and only the exact route is accepted, so a secret placed on another
 * page is refused. Friend invitations and room links share these rules.
 */
export function capabilityLinks({
  prefix,
  route,
}: {
  readonly prefix: string;
  readonly route: string;
}): CapabilityLinks {
  const whole = new RegExp(`^${prefix}${BODY}$`);
  const inFragment = new RegExp(`#invite=(${prefix}${BODY})$`);
  const length = prefix.length + 43;
  const validToken = (value: string) => value.length === length && whole.test(value);

  function tokenFromLink(value: string): string | undefined {
    if (validToken(value)) return value;
    const match = inFragment.exec(value);
    if (!match || !value.endsWith(match[0]) || value.includes('?')) return undefined;
    if (value.startsWith('#')) return match[1];
    try {
      const url = new URL(value);
      if (!['https:', 'http:', 'knowscroll:'].includes(url.protocol) || url.username || url.password) return undefined;
      const path = url.protocol === 'knowscroll:' ? `${url.host}${url.pathname}` : url.pathname;
      return path.replace(/^\//, '') === route ? match[1] : undefined;
    } catch {
      return undefined;
    }
  }

  return {
    tokenFromLink,
    takeBrowserToken() {
      if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
      const token = tokenFromLink(window.location.hash);
      if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
      return token;
    },
    buildLink(token) {
      if (!validToken(token)) return undefined;
      const base =
        Platform.OS === 'web' && typeof window !== 'undefined'
          ? `${window.location.origin}/${route}`
          : Linking.createURL(route, { scheme: 'knowscroll' });
      return `${base.split(/[?#]/, 1)[0]}#invite=${token}`;
    },
  };
}

// Account-independent process fence only: never store a URL, a secret or a promise, and never reset on remount.
let nativeLaunchDiscarded = false;
/**
 * The OS may return the original launch URL forever. It is read once, only to be dropped: a link that opened the app is never used,
 * so no asynchronous launch callback can bind an old secret to another account, session or privacy epoch, or revive it during
 * StrictMode setup. A person who wants to use such a link pastes it. One claim covers every kind of link.
 */
export function discardInitialNativeLink(): void {
  if (Platform.OS === 'web' || nativeLaunchDiscarded) return;
  nativeLaunchDiscarded = true;
  try {
    void Linking.getInitialURL().then(
      () => undefined,
      () => undefined,
    );
  } catch {
    // The claim stays consumed even if this platform cannot read the launch URL.
  }
}
