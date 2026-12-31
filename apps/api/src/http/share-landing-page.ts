import type { z } from 'zod';
import { SHARE_PICTURE_SIZE } from '@knowscroll/backend/modules/content';
import type { DirectConversationRef, ShareableContentProjectionSchema } from '@knowscroll/contracts';

type Content = z.infer<typeof ShareableContentProjectionSchema>;

/** What a share link opens to, once the server has decided access. */
export type LandingState =
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'public'; readonly content: Content }
  | { readonly kind: 'conversation'; readonly content: Content; readonly conversation: DirectConversationRef }
  | { readonly kind: 'try_again' };

export interface LandingOptions {
  readonly signedIn: boolean;
  /** The absolute address of the picture on the page and beside the link in other apps; a Scroll made before D-533 and a Reel have none. */
  readonly picture?: string;
}

/** The exact revision a visitor of the link gets: after a correction the current one, never the one that was shared. */
export const servedRevision = (content: Content) => (content.status === 'available' ? content.target : content.current);

const escapeMap: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escape = (text: string) => text.replace(/[&<>"']/g, (character) => escapeMap[character] ?? character);

/** The client's address of a conversation: its ID and the member's own reference to open it with. */
function conversationPath(ref: DirectConversationRef): string {
  const query = `m=${ref.membershipId}&r=${String(ref.membershipRevision)}`;
  return escape(`/conversations/${ref.conversationId}?${query}`);
}

// Values of the content register in packages/design-tokens (paper, ink, ink2, accent, onAccent,
// rule, paper2, corrected, continue). The API does not depend on the client's token package.
const styles = `
:root{--paper:#FFFBF0;--paper2:#F4EDD8;--ink:#111111;--ink2:#4A463D;--accent:#2C46E8;--on-accent:#FFFBF0;--rule:#D9D1BC;--corrected-bg:#FFE9DE;--corrected-fg:#8A2C07;--continue:#FFE44D}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:34rem;margin:0 auto;padding:1rem 1rem 3rem}
.bar{display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--rule);padding:.5rem 0 .75rem;margin-bottom:2rem}
.brand{font-weight:700;letter-spacing:-.01em}
a{color:var(--accent)}
.bar a{display:inline-flex;align-items:center;min-height:40px;padding:0 1rem;border:2px solid var(--ink);border-radius:999px;color:var(--ink);text-decoration:none;font-weight:600}
.poster{position:relative;display:grid;place-items:center;aspect-ratio:1/1;max-height:22rem;margin:0 6px 1.75rem 0;background:var(--accent);border:2px solid var(--ink);border-radius:1.5rem;box-shadow:6px 6px 0 var(--ink)}
.poster svg{width:46%;height:auto}
.poster .chip{position:absolute;left:.75rem;bottom:.75rem;background:var(--paper);color:var(--ink);border:1.5px solid var(--ink);border-radius:999px;padding:.1rem .6rem;font:600 .75rem ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.04em;text-transform:uppercase}
.cover{margin:0 6px 1.75rem 0;border:2px solid var(--ink);border-radius:1.5rem;box-shadow:6px 6px 0 var(--ink);overflow:hidden;background:var(--ink);color:var(--paper)}
.cover img{display:block;width:100%;height:auto}
h1{font-size:1.65rem;line-height:1.2;letter-spacing:-.02em;margin:.25rem 0 .75rem}
.kicker{margin:0;color:var(--ink2);font-size:.9rem}
.summary{color:var(--ink2);margin:0 0 1.5rem}
.label{display:inline-block;background:var(--corrected-bg);color:var(--corrected-fg);border:2px solid var(--corrected-fg);border-radius:.5rem;padding:.1rem .5rem;font-size:.85rem;font-weight:600;margin:0 0 .75rem}
.actions{display:flex;flex-wrap:wrap;gap:.75rem;align-items:center}
.button{display:inline-flex;align-items:center;min-height:48px;padding:0 1.25rem;border:2px solid var(--ink);border-radius:999px;font-weight:600;text-decoration:none;background:var(--paper);color:var(--ink);box-shadow:0 3px 0 var(--ink)}
.button.primary{background:var(--accent);color:var(--on-accent)}
.button:focus-visible,a:focus-visible{outline:3px solid var(--ink);outline-offset:3px}
.note{color:var(--ink2);margin:1.5rem 0 0}
`;

/** The picture has the title drawn in it, so it is the heading of the page. Where it does not load, the title is read in its place. */
const cover = (address: string, title: string) =>
  `<h1 class="cover"><img src="${escape(address)}" width="${String(SHARE_PICTURE_SIZE.width)}" height="${String(SHARE_PICTURE_SIZE.height)}" alt="${escape(title)}"></h1>`;

/**
 * A drawn stand-in for the poster (H02), for a Reel and for a Scroll that has no picture: a cobalt card with its kind. The
 * page never carries the media or a person's name, so the card is the same for every link of a kind.
 */
function poster(word: string): string {
  const frame = '<rect x="2" y="2" width="92" height="68" rx="10" fill="none" stroke="#FFFBF0" stroke-width="4"/>';
  const glyph =
    word === 'Reel'
      ? '<circle cx="48" cy="36" r="16" fill="#FFFBF0"/><path d="M43 28L58 36L43 44Z" fill="#111111"/>'
      : '<path d="M20 22h40M20 36h56M20 50h28" stroke="#FFE44D" stroke-width="5" stroke-linecap="round"/>';
  return `<div class="poster" aria-hidden="true"><svg viewBox="0 0 96 72" focusable="false">${frame}${glyph}</svg><span class="chip">${word}</span></div>\n`;
}

const kindWord = (content: Content) => {
  const metadata = content.status === 'available' ? content.metadata : content.current.metadata;
  return metadata.kind === 'reel' ? 'Reel' : 'Scroll';
};
const contentPath = (content: Content) => {
  const metadata = content.status === 'available' ? content.metadata : content.current.metadata;
  return `/${metadata.kind}/${content.target.assetId}`;
};

function page(options: { title: string; meta?: string; body: string; signedIn: boolean }): string {
  const signIn = options.signedIn ? '' : '<a href="/welcome">Sign in</a>';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex, nofollow">
<title>${escape(options.title)}</title>
${options.meta ?? ''}<style>${styles}</style>
</head>
<body>
<main>
<header class="bar"><span class="brand">KnowScroll</span>${signIn}</header>
${options.body}
</main>
</body>
</html>
`;
}

function contentBody(
  content: Content,
  extra: { kicker?: string; actions: string; note?: string; picture: string | undefined },
): string {
  const current = content.status === 'available' ? content.metadata : content.current.metadata;
  const word = kindWord(content);
  const corrected =
    content.status === 'corrected'
      ? `<p class="label">Updated</p>\n<p class="kicker">This ${word} was updated after it was shared.</p>\n`
      : '';
  const kicker = extra.kicker ?? (content.status === 'available' ? word : '');
  const kickerLine = kicker ? `<p class="kicker">${escape(kicker)}</p>\n` : '';
  const head =
    extra.picture === undefined
      ? `${poster(word)}${kickerLine}<h1>${escape(current.title)}</h1>`
      : `${cover(extra.picture, current.title)}\n${kickerLine}`;
  return `<section lang="${escape(current.language)}">
${corrected}${head}
<p class="summary">${escape(current.summary)}</p>
</section>
<div class="actions">${extra.actions}</div>${extra.note ? `\n<p class="note">${extra.note}</p>` : ''}`;
}

/** A messenger draws the preview at once when it knows the size, and a screen reader gets the title in place of the picture. */
const pictureTags = (address: string, title: string): readonly string[] => [
  `<meta property="og:image" content="${escape(address)}">`,
  `<meta property="og:image:type" content="image/jpeg">`,
  `<meta property="og:image:width" content="${String(SHARE_PICTURE_SIZE.width)}">`,
  `<meta property="og:image:height" content="${String(SHARE_PICTURE_SIZE.height)}">`,
  `<meta property="og:image:alt" content="${escape(`The cover of “${title}”`)}">`,
  `<meta name="twitter:card" content="summary_large_image">`,
];

/**
 * The share landing as a small server-rendered page: it works without scripts and without the
 * app, and never contains a person's name. Only public metadata appears; an unavailable link
 * shows no title or poster and says nothing about why (stopped, expired, withdrawn or private).
 * Titles and summaries are escaped text.
 */
export function renderLanding(state: LandingState, options: LandingOptions): string {
  if (state.kind === 'try_again')
    return page({
      title: 'KnowScroll',
      signedIn: options.signedIn,
      body: `<h1>We couldn’t open this link right now</h1>
<p class="summary">Try again in a moment.</p>
<div class="actions"><a class="button" href="">Try again</a></div>`,
    });
  if (state.kind === 'unavailable')
    return page({
      title: 'KnowScroll',
      signedIn: options.signedIn,
      body: `<h1>This link is no longer available</h1>
<p class="summary">It was stopped, it has expired, or it is not available to you.</p>
<div class="actions"><a class="button primary" href="/">Go to KnowScroll</a></div>${
        options.signedIn
          ? ''
          : '\n<p class="note">If it was shared with you privately, <a href="/welcome">sign in</a> to see it.</p>'
      }`,
    });
  const word = kindWord(state.content);
  const open =
    state.content.status === 'corrected' ? `${word === 'Reel' ? 'Watch' : 'Read'} the revised ${word}` : `Open ${word}`;
  const primary = `<a class="button primary" href="${contentPath(state.content)}">${open}</a>`;
  if (state.kind === 'conversation')
    return page({
      title: 'KnowScroll',
      signedIn: options.signedIn,
      body: contentBody(state.content, {
        kicker: 'Shared in your conversation',
        picture: options.picture,
        actions: `${primary}<a class="button" href="${conversationPath(state.conversation)}">Reply in Talk</a>`,
      }),
    });
  const current = state.content.status === 'available' ? state.content.metadata : state.content.current.metadata;
  const meta = [
    `<meta property="og:site_name" content="KnowScroll">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${escape(current.title)}">`,
    `<meta property="og:description" content="${escape(current.summary.slice(0, 200))}">`,
    ...(options.picture === undefined ? [] : pictureTags(options.picture, current.title)),
  ].join('\n');
  return page({
    title: `${current.title} · KnowScroll`,
    meta: `${meta}\n`,
    signedIn: options.signedIn,
    body: contentBody(state.content, {
      picture: options.picture,
      actions: options.signedIn ? primary : `${primary}<a class="button" href="/welcome">Sign in to keep it</a>`,
    }),
  });
}
