import { ORPCError } from '@orpc/client';
import { describe, expect, it } from 'vitest';
import { problemDetails } from '@knowscroll/contracts';
import { intentRunner } from './intent-runner';

const offline = () => new Error('network');
const refusal = () =>
  new ORPCError('SHARING_UNAVAILABLE', { status: 403, data: problemDetails('SHARING_UNAVAILABLE') });

describe('running a command under its intent', () => {
  it('sends an unknown outcome again as the identical command, and a new command once it is answered', async () => {
    let counter = 0;
    const run = intentRunner(() => `command-${String(++counter)}`);
    const sent: string[] = [];
    expect(
      await run('vote', (commandId) => {
        sent.push(commandId);
        return Promise.reject(offline());
      }),
    ).toEqual({ kind: 'offline' });
    expect(
      await run('vote', (commandId) => {
        sent.push(commandId);
        return Promise.resolve('done');
      }),
    ).toEqual({ kind: 'ok', value: 'done' });
    await run('vote', (commandId) => {
      sent.push(commandId);
      return Promise.resolve('again');
    });
    expect(sent).toEqual(['command-1', 'command-1', 'command-2']);
  });

  it('retires the command on a refusal, so a retry is a fresh one', async () => {
    let counter = 0;
    const run = intentRunner(() => `command-${String(++counter)}`);
    const sent: string[] = [];
    const refuse = (commandId: string) => {
      sent.push(commandId);
      return Promise.reject(refusal());
    };
    expect(await run('vote', refuse)).toEqual({ kind: 'refused' });
    await run('vote', refuse);
    expect(sent).toEqual(['command-1', 'command-2']);
  });
});
