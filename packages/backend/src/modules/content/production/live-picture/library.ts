import { z } from 'zod';
import type { LibraryExample } from '../../domain/live-picture/request.js';
import file from '../../fixtures/live-picture-library/programs.json' with { type: 'json' };

/**
 * The example library of the live code writer (#895, D-480): programs the round-6 prototype's writer made that passed its checker and the strict
 * Sonnet judge (`fixtures/live-picture-library/programs.json`). The writer is shown the two most like the picture it is asked to draw. They are
 * examples for a request, labelled as such in the file: never stored as a picture, never served, never shown to a reader, not product content.
 * The fixture is read and checked once, when the module is first loaded.
 */

const Entry = z.strictObject({
  key: z.string().min(1).max(40),
  essay: z.string().min(1).max(200),
  kind: z.string().min(1).max(20),
  labels: z.array(z.string().min(1).max(200)).max(24),
  paragraphs: z.array(z.string().min(1).max(2_000)).max(24),
  pictureId: z.string().min(1).max(80),
  states: z.array(z.record(z.string(), z.unknown())).min(1).max(24),
  title: z.string().max(200),
  controls: z.string().max(200),
  judgeTotal: z.number().min(0).max(10),
  source: z.string().min(1).max(80),
  code: z.string().min(1).max(16_000),
});

const LibraryFile = z.strictObject({
  label: z.string().min(1),
  version: z.string().min(1),
  entries: z.array(Entry).min(1).max(40),
});

/** An example with what the tests need to run it: the picture's id and the states it went through. */
export interface LibraryEntry extends LibraryExample {
  readonly pictureId: string;
  readonly states: readonly Readonly<Record<string, unknown>>[];
  readonly title: string;
  readonly controls: string;
  readonly source: string;
}

export const LIVE_PICTURE_LIBRARY: readonly LibraryEntry[] = LibraryFile.parse(file).entries;
