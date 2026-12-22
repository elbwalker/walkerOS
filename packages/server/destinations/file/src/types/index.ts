import type {
  Destination as CoreDestination,
  Mapping as CoreMapping,
} from '@walkeros/core';
import type { DestinationServer } from '@walkeros/server-core';

export type Format = 'jsonl' | 'tsv' | 'csv';

export interface Settings {
  /**
   * Output filename. Either a static string or a Mapping.Value resolved
   * per event (e.g. tenant sharding via `key`, daily rotation via `$code:` fn).
   * Static filenames are validated and opened at flow startup;
   * dynamic ones at first matching event.
   */
  filename: string | CoreMapping.Value;

  /** Serialisation format. Defaults to 'jsonl'. */
  format?: Format;

  /**
   * Event paths used as columns for tsv/csv formats. Order preserved.
   * Object values are JSON-stringified into a single cell.
   * Required when format is 'tsv' or 'csv', refused with 'jsonl'.
   */
  fields?: string[];

  /**
   * Folder a mapped filename resolves in and must stay inside. Required for a
   * mapped filename: use a folder of its own, outside the flow's folder. A
   * static filename is used as given.
   */
  basePath?: string;

  /** Runtime, set by init: this instance's open files. */
  _state?: State;
}

/** The open files of one destination instance, created by its init. */
export interface State {
  /** Open streams by filename, least recently used first. */
  handles: Map<string, FileWriteStream>;
  /** Opens in progress by filename; a settled one leaves the map. */
  opening: Map<string, Promise<FileWriteStream>>;
  fs: NonNullable<Env['fs']>;
  /** Receives a stream's `error` event (a failed open or write). */
  onError?: (error: unknown) => void;
}

export type InitSettings = Partial<Settings>;

export interface Mapping {}

/**
 * Minimal write-stream interface used by the destination. Matches the
 * subset of node:fs WriteStream needed for append-only writes. Tests
 * inject a fake implementation via env.fs.
 */
export interface FileWriteStream {
  /**
   * Calls `callback` once the chunk is written, with the error if it failed
   * (node streams answer `boolean`). An injected writer may answer with a
   * promise instead.
   */
  write: (
    chunk: string,
    callback: (error?: Error | null) => void,
  ) => boolean | PromiseLike<unknown>;
  end: () => void;
  /** A stream reports a failed open or write as an `error` event. */
  on?: (event: 'error', listener: (error: Error) => void) => unknown;
}

export interface Env extends DestinationServer.Env {
  /**
   * Override the file system primitives. Tests inject a fake here so
   * disk writes are captured in memory.
   */
  fs?: {
    createWriteStream: (
      path: string,
      options: { flags: string },
    ) => FileWriteStream;
    mkdir: (path: string, options: { recursive: boolean }) => Promise<void>;
  };
}

export type Types = CoreDestination.Types<Settings, Mapping, Env, InitSettings>;

export interface Destination extends DestinationServer.Destination<Types> {
  init: DestinationServer.InitFn<Types>;
}

export type Config = {
  settings: Settings;
} & DestinationServer.Config<Types>;

export type PartialConfig = DestinationServer.PartialConfig<Types>;
export type InitFn = DestinationServer.InitFn<Types>;
export type PushFn = DestinationServer.PushFn<Types>;
