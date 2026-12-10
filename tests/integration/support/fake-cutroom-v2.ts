import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

/**
 * A stand-in for cutroom-v2's API (KnowScroll/cutroom-v2 `docs/contract.md`, result contract `cutroom-v2.reel-result.v1`), for tests
 * only: nothing here calls an engine or a provider and nothing is paid. It has the same routes and rules as the real one: a Bearer
 * token on every route, `POST /reels` idempotent by `request_id` (200 `existing`, 409 for a different body, 202 new), a job by request
 * id or id, a result that is 404 until the job has finished, and the selected cut as `reel.mp4`.
 *
 * Two ways to fill it: tests add jobs (`addJob`, `finish`) over small ffmpeg-made 30 fps clips, and `--runs <dir>` turns every cut of a
 * folder of old runs into a finished job `<run>--cut<n>` whose result is built from that cut's own files (the old engine made no
 * request ids and no publish-ready result). Run on its own: `node --experimental-strip-types fake-cutroom-v2.ts --runs <dir> --port 8798`.
 * This file imports nothing of the repository so that it runs like that.
 */

const run = promisify(execFile);
const sha256OfText = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
/** JSON with the keys of every object in order, so two bodies that differ only in key order compare equal. */
const canonical = (value: unknown): string =>
  Array.isArray(value)
    ? `[${value.map(canonical).join(',')}]`
    : value !== null && typeof value === 'object'
      ? `{${Object.entries(value as Record<string, unknown>)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
          .join(',')}}`
      : JSON.stringify(value);

export interface FakeFact {
  readonly id: string;
  readonly text: string;
  readonly source: string;
}
export interface FakeShot {
  readonly n: number;
  readonly start_s: number;
  readonly end_s: number;
  readonly facts: readonly string[];
  readonly lines: readonly { who: string; text: string; start_s: number; end_s: number }[];
}
export interface FakeMp4 {
  readonly sha256: string;
  readonly bytes: number;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly audio_hz: number;
  readonly channels: number;
  readonly duration_s: number;
}
/** The result document of the contract, as the server sends it. */
export interface FakeResult {
  contract: string;
  id: string;
  request_id: string | null;
  status: 'done' | 'failed';
  approved: boolean;
  selected_cut: number;
  template: string;
  voice_model: string;
  cost_usd: number;
  film_s: number;
  mp4: FakeMp4;
  title: string;
  question: string;
  answer: string;
  facts: FakeFact[];
  shots: FakeShot[];
  credits: string;
  review: { summary: string; scores: Record<string, number> } | null;
  blocking_fails: string[];
}

export interface FakeJob {
  id: string;
  requestId: string | null;
  /** The sha256 of the POST body that made it (`{request, template, seconds, max_seconds, facts, research}`). */
  bodySha: string | null;
  status: 'queued' | 'running' | 'done' | 'failed';
  stage: string;
  /** The result, or a function that builds it on first use (the folder mode hashes a file only when asked). `null`: a failed job with no result. */
  result: FakeResult | (() => Promise<FakeResult>) | null;
  /** The selected cut's file. */
  mp4Path: string | null;
}

/**
 * How `POST /reels` answers: a normal 202; a job made and then the connection dropped or left hanging (no answer ever); no job and a
 * dropped connection; a 500; or a 409 as if the request id had been used with another body.
 */
export type PostMode = 'ok' | 'accept-then-drop' | 'accept-then-hang' | 'drop' | 'error' | 'conflict';

export interface FakeCutroomV2 {
  /** `http://127.0.0.1:<port>`: loopback, as the connector requires. */
  readonly url: string;
  readonly token: string;
  readonly jobs: Map<string, FakeJob>;
  /** `<METHOD> <path>` of every request that passed the token check, in order. */
  readonly calls: string[];
  /** The exact body of every `POST /reels` that arrived, whatever the server answered. */
  readonly posts: string[];
  setPostMode(mode: PostMode): void;
  /** Called with the body of each `POST /reels` before the server answers (a test reads the world's state at that moment). */
  onPost: ((body: string) => void | Promise<void>) | undefined;
  /** Adds a job. */
  addJob(job: Partial<FakeJob> & { readonly id: string }): FakeJob;
  /** Ends a job: `done` with this result, or `failed` with none (the result route answers 404). */
  finish(id: string, outcome: { readonly result: FakeResult } | { readonly failed: true }): void;
  close(): Promise<void>;
}

const REQUEST_ID = /^[A-Za-z0-9._:-]{1,128}$/;

function json(response: ServerResponse, status: number, body: unknown) {
  const text = JSON.stringify(body);
  response.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) });
  response.end(text);
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks).toString('utf8');
}

/** The job as `GET /reels/<id>` answers it. */
const viewOf = (job: FakeJob) => ({
  id: job.id,
  status: job.status,
  stage: job.stage,
  created: '2026-12-10T00:00:00.000Z',
  started: null,
  finished: job.status === 'done' || job.status === 'failed' ? '2026-12-10T00:10:00.000Z' : null,
  error: null,
  cuts: [],
  report: null,
});

export async function startFakeCutroomV2(
  options: { readonly token?: string; readonly port?: number; readonly runs?: string; readonly ffprobe?: string } = {},
): Promise<FakeCutroomV2> {
  const token = options.token ?? 'fake-cutroom-v2-token-0123456789abcdef';
  const jobs = new Map<string, FakeJob>();
  const calls: string[] = [];
  const posts: string[] = [];
  let postMode: PostMode = 'ok';
  // eslint-disable-next-line prefer-const -- Assigned once the server is listening; `handle` reads it only when a request arrives.
  let fake: FakeCutroomV2;
  if (options.runs !== undefined)
    for (const job of loadTestCuts(options.runs, options.ffprobe ?? 'ffprobe')) jobs.set(job.id, job);

  const resultOf = async (job: FakeJob): Promise<FakeResult | undefined> => {
    if (job.result === null) return undefined;
    if (typeof job.result === 'function') job.result = await job.result();
    return job.result;
  };

  async function handle(request: IncomingMessage, response: ServerResponse) {
    if (request.headers.authorization !== `Bearer ${token}`) return json(response, 401, { error: 'unauthorized' });
    const url = new URL(request.url ?? '/', 'http://localhost');
    calls.push(`${request.method} ${url.pathname}`);
    const path = url.pathname;
    if (request.method === 'GET' && path === '/health') return json(response, 200, { ok: true });
    if (request.method === 'POST' && path === '/reels') {
      const text = await bodyOf(request);
      posts.push(text);
      await fake.onPost?.(text);
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(text) as Record<string, unknown>;
      } catch {
        return json(response, 400, { error: 'bad json' });
      }
      const requestId = body['request_id'];
      if (
        typeof body['request'] !== 'string' ||
        (requestId !== undefined && !(typeof requestId === 'string' && REQUEST_ID.test(requestId)))
      )
        return json(response, 400, { error: 'bad body' });
      if (postMode === 'error') return json(response, 500, { error: 'boom' });
      if (postMode === 'conflict') return json(response, 409, { error: 'request_id reused with a different body' });
      if (postMode === 'drop') return void request.socket.destroy();
      const { request_id: _ignored, ...rest } = body;
      const bodySha = sha256OfText(canonical(rest));
      const known = [...jobs.values()].find((job) => requestId !== undefined && job.requestId === requestId);
      if (known !== undefined)
        return known.bodySha === bodySha
          ? json(response, 200, { id: known.id, existing: true })
          : json(response, 409, { error: 'request_id reused with a different body' });
      const id = `job-${jobs.size + 1}-${bodySha.slice(0, 8)}`;
      jobs.set(id, {
        id,
        requestId: typeof requestId === 'string' ? requestId : null,
        bodySha,
        status: 'queued',
        stage: 'queued',
        result: null,
        mp4Path: null,
      });
      if (postMode === 'accept-then-drop') return void request.socket.destroy();
      if (postMode === 'accept-then-hang') return;
      return json(response, 202, { id });
    }
    const byRequest = /^\/reels\/by-request\/([^/]+)$/.exec(path);
    if (request.method === 'GET' && byRequest) {
      const wanted = decodeURIComponent(byRequest[1]!);
      const job = [...jobs.values()].find((candidate) => candidate.requestId === wanted);
      return job === undefined ? json(response, 404, { error: 'not found' }) : json(response, 200, viewOf(job));
    }
    const route = /^\/reels\/([^/]+)(?:\/(result|reel\.mp4))?$/.exec(path);
    if (request.method === 'GET' && route) {
      const job = jobs.get(decodeURIComponent(route[1]!));
      if (job === undefined) return json(response, 404, { error: 'not found' });
      if (route[2] === undefined) return json(response, 200, viewOf(job));
      if (route[2] === 'result') {
        if (job.status !== 'done' && job.status !== 'failed') return json(response, 404, { error: 'not finished' });
        let result: FakeResult | undefined;
        try {
          result = await resultOf(job);
        } catch (error) {
          process.stderr.write(`result of ${job.id}: ${String(error)}\n`);
          return json(response, 500, { error: 'result could not be built' });
        }
        return result === undefined ? json(response, 404, { error: 'no result' }) : json(response, 200, result);
      }
      if (job.mp4Path === null || !existsSync(job.mp4Path)) return json(response, 404, { error: 'no cut' });
      response.writeHead(200, { 'content-type': 'video/mp4', 'content-length': statSync(job.mp4Path).size });
      return void createReadStream(job.mp4Path).pipe(response);
    }
    return json(response, 404, { error: 'not found' });
  }

  const server: Server = createServer((request, response) => {
    handle(request, response).catch(() => {
      if (!response.headersSent) json(response, 500, { error: 'fake failed' });
      else response.destroy();
    });
  });
  await new Promise<void>((done) => server.listen(options.port ?? 0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  fake = {
    onPost: undefined,
    url: `http://127.0.0.1:${port}`,
    token,
    jobs,
    calls,
    posts,
    setPostMode: (mode) => {
      postMode = mode;
    },
    addJob(job) {
      const made: FakeJob = {
        requestId: null,
        bodySha: null,
        status: 'queued',
        stage: 'queued',
        result: null,
        mp4Path: null,
        ...job,
      };
      jobs.set(made.id, made);
      return made;
    },
    finish(id, outcome) {
      const job = jobs.get(id);
      if (job === undefined) throw new Error(`no job ${id}`);
      if ('failed' in outcome) {
        job.status = 'failed';
        job.stage = 'failed';
        job.result = null;
      } else {
        job.status = outcome.result.status;
        job.stage = outcome.result.status;
        job.result = outcome.result;
      }
    },
    close: () =>
      new Promise<void>((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };
  return fake;
}

/** What ffprobe says of an mp4, in the contract's terms. */
export async function measureMp4(path: string, ffprobe = 'ffprobe'): Promise<FakeMp4> {
  const { stdout } = await run(ffprobe, ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', path], {
    maxBuffer: 1_048_576,
  });
  const probe = JSON.parse(stdout) as {
    format: { duration: string };
    streams: {
      codec_type: string;
      width?: number;
      height?: number;
      avg_frame_rate?: string;
      sample_rate?: string;
      channels?: number;
    }[];
  };
  const video = probe.streams.find((stream) => stream.codec_type === 'video')!;
  const audio = probe.streams.find((stream) => stream.codec_type === 'audio')!;
  const [numerator, denominator] = (video.avg_frame_rate ?? '0/1').split('/').map(Number);
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Uint8Array);
  return {
    sha256: hash.digest('hex'),
    bytes: statSync(path).size,
    width: video.width!,
    height: video.height!,
    fps: Math.round(((numerator ?? 0) / (denominator ?? 1)) * 1000) / 1000,
    audio_hz: Number(audio.sample_rate),
    channels: audio.channels!,
    duration_s: Math.round(Number(probe.format.duration) * 1000) / 1000,
  };
}

/** A small clip with the profile of a cutroom-v2 cut (9:16, H.264, 30 fps, AAC 48 kHz stereo, faststart), made with ffmpeg. */
export async function makeClip(path: string, seconds = 21, ffmpeg = 'ffmpeg'): Promise<void> {
  await run(
    ffmpeg,
    [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      `color=c=navy:s=144x256:r=30:d=${seconds}`,
      '-f',
      'lavfi',
      '-i',
      `sine=frequency=440:sample_rate=48000:duration=${seconds}`,
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-ac',
      '2',
      '-ar',
      '48000',
      '-movflags',
      '+faststart',
      '-metadata',
      'title=KnowScroll CI fixture',
      '-shortest',
      path,
    ],
    { timeout: 60_000 },
  );
}

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));

/** One cut of an old run, as a finished job `<run>--cut<n>` with a contract result built from the cut's own files. */
function jobOfCut(root: string, found: FoundCut, ffprobe: string): FakeJob {
  const { run, cut, id } = found;
  const dir = join(root, run);
  const cutDir = join(root, found.dir);
  const build = async (): Promise<FakeResult> => {
    const plan = readJson(join(cutDir, 'plan.json')) as {
      title?: string;
      template?: string;
      story: { question?: string; answer?: string; facts?: FakeFact[] };
      shots: { facts?: string[] }[];
    };
    const timeline = readJson(join(cutDir, 'timeline.json')) as {
      total: number;
      shots: { start: number; dur: number; lines?: { who: string; text: string; start: number; end: number }[] }[];
    };
    if (plan.shots.length !== timeline.shots.length)
      throw new Error('plan and timeline have a different number of shots');
    const runFile = join(dir, 'run.json');
    // The run's verdict is about its selected cuts; an earlier try (`reel-v2-attempt1`) or a loose file has none of its own.
    const record =
      id === `${run}--cut${cut}` && existsSync(runFile)
        ? (readJson(runFile) as {
            selected?: { cut?: number };
            approved?: boolean;
            totals?: { usd?: number };
            cuts?: {
              n: number;
              template?: string;
              voice_model?: string;
              gates?: { name: string; pass: boolean; mode: string }[];
              review?: { summary?: string; scores?: Record<string, number> } | null;
            }[];
          })
        : undefined;
    const summaryFile = join(dir, 'reel-summary.json');
    const summary = existsSync(summaryFile)
      ? (readJson(summaryFile) as {
          llm_usd?: number;
          speech_usd?: number;
          music_usd?: number;
          voice_model?: string;
          template?: string;
        })
      : undefined;
    const entry = record?.cuts?.find((candidate) => candidate.n === cut);
    const shots: FakeShot[] = timeline.shots.map((shot, index) => ({
      n: index + 1,
      start_s: round3(shot.start),
      end_s: round3(shot.start + shot.dur),
      facts: plan.shots[index]!.facts ?? [],
      lines: (shot.lines ?? []).map((line) => ({
        who: line.who,
        text: line.text,
        start_s: round3(shot.start + line.start),
        end_s: round3(shot.start + line.end),
      })),
    }));
    const creditsFile = join(cutDir, 'CREDITS.md');
    return {
      contract: 'cutroom-v2.reel-result.v1',
      id,
      request_id: null,
      status: 'done',
      approved: record?.approved === true && record.selected?.cut === cut,
      selected_cut: cut,
      template: entry?.template ?? plan.template ?? summary?.template ?? 'unknown',
      voice_model: entry?.voice_model ?? summary?.voice_model ?? 'unknown',
      cost_usd:
        record?.totals?.usd ??
        Math.round(((summary?.llm_usd ?? 0) + (summary?.speech_usd ?? 0) + (summary?.music_usd ?? 0)) * 10_000) /
          10_000,
      film_s: round3(timeline.total),
      mp4: await measureMp4(join(cutDir, 'reel.mp4'), ffprobe),
      title: plan.title ?? plan.story.question ?? id,
      question: plan.story.question ?? '',
      answer: plan.story.answer ?? '',
      facts: plan.story.facts ?? [],
      shots,
      credits: existsSync(creditsFile) ? readFileSync(creditsFile, 'utf8') : '',
      review:
        entry?.review?.summary === undefined
          ? null
          : { summary: entry.review.summary, scores: entry.review.scores ?? {} },
      blocking_fails: (entry?.gates ?? [])
        .filter((gate) => !gate.pass && gate.mode === 'block')
        .map((gate) => gate.name),
    };
  };
  const hasInfo = existsSync(join(cutDir, 'plan.json')) && existsSync(join(cutDir, 'timeline.json'));
  return {
    id,
    requestId: null,
    bodySha: null,
    status: 'done',
    stage: 'done',
    result: hasInfo ? build : null,
    mp4Path: join(cutDir, 'reel.mp4'),
  };
}

const round3 = (value: number) => Math.round(value * 1000) / 1000;

/** A folder with a `reel.mp4` in it, and the job it is served as. */
interface FoundCut {
  /** The folder, relative to the runs folder (`.` is not used: a run that holds the file itself is the folder of that run). */
  readonly dir: string;
  readonly run: string;
  readonly cut: number;
  readonly id: string;
}

function findCuts(base: string): FoundCut[] {
  const found: FoundCut[] = [];
  const walk = (relative: string) => {
    const here = join(base, relative);
    const entries = readdirSync(here, { withFileTypes: true });
    if (relative !== '' && entries.some((entry) => entry.isFile() && entry.name === 'reel.mp4')) {
      const parts = relative.split('/');
      const run = parts[0]!;
      const named = /^reel-v(\d+)(-[A-Za-z0-9]+)?$/.exec(parts.at(-1)!);
      // `<run>/reel-v<n>` is cut n of the run; `reel-v<n>-attempt1` is an earlier try of it; anything else is a file of its own.
      found.push(
        parts.length === 2 && named !== null
          ? { dir: relative, run, cut: Number(named[1]), id: `${run}--cut${named[1]}${named[2] ?? ''}` }
          : { dir: relative, run, cut: 1, id: parts.join('--') },
      );
    }
    for (const entry of entries.filter((item) => item.isDirectory()).sort((x, y) => x.name.localeCompare(y.name)))
      walk(relative === '' ? entry.name : `${relative}/${entry.name}`);
  };
  walk('');
  return found;
}

/**
 * Every folder that holds a `reel.mp4`, as a finished job. A cut with `plan.json` and `timeline.json` has a result built from them;
 * one without (stills from an experiment, say) has none, as an engine that left no result would. The folder is only read.
 */
export function loadTestCuts(root: string, ffprobe = 'ffprobe'): FakeJob[] {
  const base = resolve(root);
  return findCuts(base).map((found) => jobOfCut(base, found, ffprobe));
}

// `node --experimental-strip-types fake-cutroom-v2.ts --runs <dir> --port 8798 [--token <t>]`
if (process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const argument = (name: string) => {
    const at = process.argv.indexOf(`--${name}`);
    return at === -1 ? undefined : process.argv[at + 1];
  };
  const runs = argument('runs');
  if (runs === undefined) {
    process.stderr.write('usage: serve-test-cuts --runs <dir> [--port 8798] [--token <token>] [--ffprobe <path>]\n');
    process.exit(2);
  }
  const server = await startFakeCutroomV2({
    runs,
    port: Number(argument('port') ?? 8798),
    ...(argument('token') === undefined ? {} : { token: argument('token')! }),
    ...(argument('ffprobe') === undefined ? {} : { ffprobe: argument('ffprobe')! }),
  });
  process.stdout.write(`${JSON.stringify({ url: server.url, jobs: server.jobs.size })}\n`);
}
