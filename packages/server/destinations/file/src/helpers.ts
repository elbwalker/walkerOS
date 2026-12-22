import { createWriteStream as nodeCreateWriteStream } from 'node:fs';
import { mkdir as nodeMkdir } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { getByPath, isObject, isThenable, StepError } from '@walkeros/core';
import type { Env, FileWriteStream, Format, State } from './types';

/** Open streams one instance keeps; past it the least recently used ends. */
const MAX_OPEN_FILES = 256;

/** Failures of the file system that the same name meets again on a retry. */
const PERMANENT_CODES = [
  'EISDIR',
  'ENOTDIR',
  'EROFS',
  'EACCES',
  'EPERM',
  'ENAMETOOLONG',
  'ERR_INVALID_ARG_VALUE',
];

/** The code of a failed file operation (`EACCES`, `ENOSPC`), duck-typed. */
function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error))
    return undefined;
  return typeof error.code === 'string' ? error.code : undefined;
}

/** A failed file operation as a StepError; the path stays in the cause. */
export function fileError(operation: string, error: unknown): StepError {
  const code = errorCode(error);
  return new StepError(
    `file destination: ${operation} failed${code ? ` (${code})` : ''}`,
    {
      code: 'transport',
      retryable: !(code && PERMANENT_CODES.includes(code)),
      cause: error,
    },
  );
}

/**
 * The file a mapped name opens: `name` joined to `base`, or undefined when
 * the name resolves outside `base` (or to `base` itself).
 */
export function confine(base: string, name: string): string | undefined {
  const inside = join(resolve(base), sep);
  return resolve(base, name).startsWith(inside) ? join(base, name) : undefined;
}

export function createState(
  env: Env | undefined,
  onError?: (error: unknown) => void,
): State {
  const fsOverride = env?.fs;
  const defaultFs: NonNullable<Env['fs']> = {
    createWriteStream: (path: string, options: { flags: string }) =>
      nodeCreateWriteStream(path, options),
    mkdir: async (path: string, options: { recursive: boolean }) => {
      await nodeMkdir(path, options);
    },
  };
  return {
    handles: new Map(),
    opening: new Map(),
    fs: fsOverride ?? defaultFs,
    onError,
  };
}

/**
 * Idempotent open-or-cache. Ensures the parent directory exists and
 * appends to the file via flag 'a' (creates the file if missing).
 * Used by both init() (eager static open) and push() (lazy per-event open).
 * Concurrent first calls for one name share its open.
 */
export async function ensureHandle(
  state: State,
  filename: string,
): Promise<FileWriteStream> {
  const cached = state.handles.get(filename);
  if (cached) {
    state.handles.delete(filename);
    state.handles.set(filename, cached);
    return cached;
  }
  const pending = state.opening.get(filename);
  if (pending) return pending;
  const opening = openHandle(state, filename).finally(() =>
    state.opening.delete(filename),
  );
  state.opening.set(filename, opening);
  return opening;
}

/** At MAX_OPEN_FILES a new name ends the least recently used stream. */
async function openHandle(
  state: State,
  filename: string,
): Promise<FileWriteStream> {
  await state.fs.mkdir(dirname(filename) || '.', { recursive: true });
  const [oldest] = state.handles;
  if (oldest && state.handles.size >= MAX_OPEN_FILES) {
    state.handles.delete(oldest[0]);
    oldest[1].end();
  }
  const handle = state.fs.createWriteStream(filename, {
    flags: 'a',
  });
  // An unheard `error` event would crash the process. A broken stream is
  // dropped, so the next event opens the file again.
  handle.on?.('error', (error) => {
    if (state.handles.get(filename) === handle) state.handles.delete(filename);
    state.onError?.(fileError('stream', error));
  });
  state.handles.set(filename, handle);
  return handle;
}

/**
 * Write one line and wait until it is written; a failed write throws. A
 * node stream answers through the callback; an injected writer (tests,
 * simulation) may answer with a promise instead.
 */
export function writeLine(
  handle: FileWriteStream,
  line: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const answer: unknown = handle.write(line, (error) =>
      error ? reject(error) : resolve(),
    );
    if (isThenable(answer)) answer.then(() => resolve(), reject);
  });
}

/**
 * Format a payload, the event or its mapped data, into a single output line
 * (with trailing newline). One implementation, used by push() for all three
 * formats.
 */
export function serialize(
  payload: unknown,
  format: Format,
  fields: string[] | undefined,
): string {
  if (format === 'jsonl') {
    return JSON.stringify(payload) + '\n';
  }
  if (!fields || fields.length === 0) {
    throw new Error(
      `file destination: format '${format}' requires non-empty 'fields' setting`,
    );
  }
  const cells = fields.map((path) => formatCell(getByPath(payload, path)));
  if (format === 'tsv') {
    return cells.map(tsvEscape).join('\t') + '\n';
  }
  // csv
  return cells.map(csvEscape).join(',') + '\n';
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (isObject(value) || Array.isArray(value)) return JSON.stringify(value);
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return JSON.stringify(value);
}

/** TSV escaping: backslash, tab, LF and CR as `\\`, `\t`, `\n`, `\r`. */
function tsvEscape(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\t/g, '\\t')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
}

/**
 * RFC 4180 CSV escaping: wrap in quotes if the value contains
 * comma, quote, CR, or LF; double up internal quotes.
 */
function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}
