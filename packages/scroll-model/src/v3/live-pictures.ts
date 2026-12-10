/**
 * Live code pictures (#895, D-480): the part of the contract the server, the operator's store and the web client share.
 *
 * A live picture is a small interactive JavaScript program a model wrote for one picture of a `scroll-document.v3`. It draws
 * the mechanism the paragraphs describe with the pen of the round-6 prototype, follows the reader's paragraphs, and can be
 * dragged or tapped. The reader's web client runs it only inside a sandboxed frame that has no access to the app, the
 * reader's data or the network (`packages/ui/src/scroll/picture/README.md`, "Live pictures"); everything here is data and
 * pure rules, and none of it ever runs a program.
 */
import { z } from '../zod.js';

/**
 * The version of the pen a program was written and checked against, and the pen the frame carries (`live-frame.js` in the
 * client's public folder says the same). A program is run only by a frame with the same version: the programs use the pen's
 * calls as they are, so a pen that moved on would run a program it was not checked against. Change it with the pen, and
 * retire or re-check every stored program.
 */
export const LIVE_PICTURE_KIT_VERSION = 'ink-sketch-r6.1';

/** The most characters of a program; the table's check says the same. */
export const LIVE_PROGRAM_MAX_CHARS = 16_000;

/** The least a client says it can run: the capability value a client puts in `ClientCapabilities.livePictures`. */
export const LIVE_PICTURES_CAPABILITY = 1;

/**
 * One program, as it travels to a client that declared the capability. `title` names the frame for assistive technology
 * and `controls` is the one line the program gave about what the reader can do; both are the program's own words.
 */
export const LivePicture = z.strictObject({
  pictureId: z.string().min(1).max(80),
  program: z.string().min(1).max(LIVE_PROGRAM_MAX_CHARS),
  kitVersion: z.string().regex(/^[a-z0-9][a-z0-9.-]{0,39}$/u),
  title: z.string().min(1).max(160).optional(),
  controls: z.string().min(1).max(160).optional(),
});
export type LivePicture = z.infer<typeof LivePicture>;

/** A document has few pictures; a response never carries more programs than this. */
export const LIVE_PICTURES_MAX = 24;
