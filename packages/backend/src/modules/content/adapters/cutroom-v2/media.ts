import { Readable } from 'node:stream';
import { localMediaStore, MediaRefusal } from '../../../../infrastructure/media-store/index.js';
import type { ByteSource, CutroomV2Media, InstallResult } from '../../application/cutroom-v2/ports.js';
import { probeReel } from '../media/reel-probe.js';

/** What went wrong with the file: never the path, never the system's own message. */
function classify(error: unknown): InstallResult {
  if (error instanceof MediaRefusal)
    return error.code === 'size'
      ? { kind: 'refused', codes: ['media_size'] }
      : { kind: 'unreadable', code: error.code };
  if (error instanceof Error && ['media_profile_refused', 'media_faststart_refused'].includes(error.message))
    return { kind: 'refused', codes: [error.message] };
  // A media file ffprobe cannot read at all is not a Reel; any other failure (a broken stream, a missing ffprobe) is
  // something that can change, and the attempt stays open.
  if (error instanceof Error && error.name === 'ZodError') return { kind: 'refused', codes: ['media_profile_refused'] };
  return { kind: 'unreadable', code: 'media_not_readable' };
}

/**
 * Copies a finished cut into this world's media store: the bytes are hashed while they are written, ffprobe must find the Reel
 * profile (9:16, H.264 and AAC, 20 to 120 seconds, streamable, 24 or 30 fps), the result is held against both, and only then is
 * the file installed under its content hash. No database is touched.
 */
export function cutroomV2Media(settings: {
  readonly mediaRoot: string;
  readonly ffprobePath?: string | undefined;
}): CutroomV2Media {
  const store = localMediaStore(settings.mediaRoot);
  return {
    async install(source: ByteSource, checks) {
      try {
        const staged = await store.stage(Readable.from(source.bytes, { objectMode: false }));
        try {
          const copied = checks.checkBytes({ sha256: staged.sha256, size: staged.size });
          if (copied.length > 0) return { kind: 'refused', codes: copied };
          const probe = await probeReel(staged.path, settings.ffprobePath);
          const profile = checks.checkProfile(probe);
          if (profile.length > 0) return { kind: 'refused', codes: profile };
          const media = await staged.commit();
          return { kind: 'installed', media: { key: media.key, sha256: media.sha256, size: media.size, probe } };
        } finally {
          await staged.discard();
        }
      } catch (error) {
        return classify(error);
      } finally {
        source.close();
      }
    },
  };
}
