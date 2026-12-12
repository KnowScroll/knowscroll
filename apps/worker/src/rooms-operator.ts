import { parseArgs } from 'node:util';
import { ConfigurationError, readContentOperatorConfig } from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { createDatabase, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { makeCatalogue } from '@knowscroll/backend/modules/content/nest-providers';
import { libraryRoomSeeds } from '@knowscroll/backend/modules/rooms';
import { seedRooms, setRoomModerator, writeRoomCast } from '@knowscroll/backend/modules/rooms/nest-providers';
import { FEED_COMMANDS, FEED_USAGE, roomsFeedCommand } from './rooms-feed-operator.js';

type Print = (result: Record<string, unknown>) => void;

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const USAGE = `rooms seed [--dry-run] | rooms moderator --room <slug> --account <uuid> [--remove] | rooms write-cast --room <uuid> --roles explainer,skeptic[,storyteller|connector] | ${FEED_USAGE}`;

/**
 * `rooms <command>`: the operator's controls over idea rooms (D-051). `seed`, `moderator` and `write-cast` write room rows only; none
 * calls a provider, touches a personal root or writes a message.
 *
 *   rooms seed [--dry-run]                                  one room for each library system; rooms that exist stay as they are
 *   rooms moderator --room <slug> --account <uuid> [--remove]   names an account a moderator of a room, or takes the role back
 *   rooms write-cast --room <uuid> --roles explainer,skeptic[,storyteller|connector]
 *                                                           writes the residents of an engine room from fixed faces, through the
 *                                                           same check a written cast goes through, so the engine can be tried
 *                                                           before the room writer exists (v6, #964)
 *
 * A seeded room has no members, no messages and no moderator. People join it; the operator names a moderator. `write-cast` refuses
 * a library room (it keeps Nova and Halley) and a private room (it has no residents), and a room whose residents have already
 * spoken. Like the other commands here it runs in the operator worlds only (dev, stage, ci, local) and never on live.
 */
export async function roomsCommand(args: readonly string[], print: Print, logEvent: LogEvent): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...args],
      options: {
        'dry-run': { type: 'boolean', default: false },
        room: { type: 'string' },
        account: { type: 'string' },
        remove: { type: 'boolean', default: false },
        roles: { type: 'string' },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch {
    print({ result: 'usage', usage: USAGE });
    return 2;
  }
  const [command] = parsed.positionals;
  const { values } = parsed;
  const feedCommand = FEED_COMMANDS.find((candidate) => candidate === command);
  if (feedCommand !== undefined && parsed.positionals.length === 1)
    return roomsFeedCommand(feedCommand, { room: values.room, dryRun: values['dry-run'] }, print, logEvent);
  const isSeed = command === 'seed' && parsed.positionals.length === 1;
  const isModerator =
    command === 'moderator' &&
    parsed.positionals.length === 1 &&
    values.room !== undefined &&
    values.account !== undefined &&
    uuidPattern.test(values.account);
  const isWriteCast =
    command === 'write-cast' &&
    parsed.positionals.length === 1 &&
    values.room !== undefined &&
    uuidPattern.test(values.room) &&
    values.roles !== undefined;
  if (!isSeed && !isModerator && !isWriteCast) {
    print({ result: 'usage', usage: USAGE });
    return 2;
  }
  try {
    const config = readContentOperatorConfig(process.env);
    const database = createDatabase<Database>(config.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      if (isSeed) {
        const seeds = libraryRoomSeeds(await makeCatalogue(database.db).current());
        if (values['dry-run']) {
          print({ command: 'rooms seed', dryRun: true, wouldCreate: seeds.map((seed) => seed.slug) });
          return 0;
        }
        const result = await seedRooms(database.db, seeds, new Date());
        print({ command: 'rooms seed', ...result });
        return 0;
      }
      if (isWriteCast) {
        const outcome = await writeRoomCast(database.db, {
          roomId: values.room!.toLowerCase(),
          roles: values.roles!.split(',').map((role) => role.trim()),
          now: new Date(),
        });
        // Names, roles and colours of residents only: no member, no account, no message.
        print({
          command: 'rooms write-cast',
          result: outcome.kind,
          ...(outcome.kind === 'written'
            ? {
                residents: outcome.cast.map((member) => ({
                  residentId: member.residentId,
                  role: member.role,
                  name: member.name,
                })),
              }
            : {}),
          ...(outcome.kind === 'refused'
            ? { refusal: outcome.refusal, ...(outcome.index === undefined ? {} : { index: outcome.index }) }
            : {}),
        });
        return outcome.kind === 'written' ? 0 : 2;
      }
      const outcome = await setRoomModerator(database.db, {
        slug: values.room!,
        accountId: values.account!.toLowerCase(),
        moderator: !values.remove,
        now: new Date(),
      });
      print({ command: 'rooms moderator', result: outcome });
      return outcome === 'set' || outcome === 'removed' ? 0 : 2;
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode: 'rooms_command_failed', error });
    return 1;
  }
}
