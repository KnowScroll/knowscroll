import { z } from 'zod';
import { OPERATOR_WORLDS } from '../../modules/identity/public.js';
import { checkEnvironment, combineChecks, ConfigurationError, type Environment } from './environment.js';
import { readWorkerOperatorConfig } from './processes.js';

export interface CutroomV2Config extends ReturnType<typeof readWorkerOperatorConfig> {
  readonly mediaRoot: string;
  readonly ffprobePath: string;
  /** cutroom-v2's own address: plain http on loopback. */
  readonly origin: string;
  /** The Bearer token. A credential: never log it, send it only as the `Authorization` header. */
  readonly token: string;
}

/**
 * The settings of the `cutroom2` operator commands (`dist/operator.js cutroom2 ...`, #911): the world and its database, the media
 * folder and ffprobe (as the Reel import reads them), `KS_CUTROOM_V2_URL` (plain http on loopback, like `KS_CUTROOM_ORIGIN`) and
 * `KS_CUTROOM_V2_TOKEN` (24 to 256 of letters, digits, `_` and `-`). On the server the last two are in
 * `/etc/knowscroll/secrets/cutroom-v2/knowscroll.env`. Refused outside the operator worlds. Throws one `ConfigurationError` naming
 * variables, never values.
 */
export function readCutroomV2Config(env: Environment): CutroomV2Config {
  const base = readWorkerOperatorConfig(env);
  if (!OPERATOR_WORLDS.includes(base.world))
    throw new ConfigurationError(['KS_WORLD: operator_command_refused_in_this_world']);
  const [parsed] = combineChecks(
    checkEnvironment(
      z.object({
        KS_MEDIA_ROOT: z.string().regex(/^\//),
        KS_FFPROBE_PATH: z.string().regex(/^\//).default('/usr/bin/ffprobe'),
        KS_CUTROOM_V2_URL: z
          .string()
          .url()
          .refine((value) => {
            const url = new URL(value);
            return (
              url.protocol === 'http:' &&
              ['127.0.0.1', '[::1]'].includes(url.hostname) &&
              url.pathname === '/' &&
              !url.username &&
              !url.password &&
              !url.search &&
              !url.hash
            );
          }),
        KS_CUTROOM_V2_TOKEN: z.string().regex(/^[A-Za-z0-9_-]{24,256}$/),
      }),
      Object.fromEntries(
        ['KS_MEDIA_ROOT', 'KS_FFPROBE_PATH', 'KS_CUTROOM_V2_URL', 'KS_CUTROOM_V2_TOKEN'].map((name) => [
          name,
          env[name],
        ]),
      ),
    ),
  );
  return {
    ...base,
    mediaRoot: parsed.KS_MEDIA_ROOT,
    ffprobePath: parsed.KS_FFPROBE_PATH,
    origin: parsed.KS_CUTROOM_V2_URL,
    token: parsed.KS_CUTROOM_V2_TOKEN,
  };
}
