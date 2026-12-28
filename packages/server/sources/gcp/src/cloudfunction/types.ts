import type { WalkerOS, Source as CoreSource } from '@walkeros/core';
import type { SettingsSchema, CorsOptionsSchema } from './schemas';
import type { z } from '@walkeros/core/dev';

declare module '@walkeros/core' {
  interface SourceMap {
    cloudfunction: { type: 'cloudfunction'; platform: 'server' };
  }
}

// The Functions Framework hands the handler an Express request. These are the
// fields the source reads; the framework provides more.
export interface Request {
  method: string;
  body?: unknown;
  rawBody?: unknown;
  headers: Record<string, string | string[] | undefined>;
  get(name: string): string | undefined;
  path?: string;
  originalUrl?: string;
  url?: string;
  protocol?: string;
  ip?: string;
}

export interface Response {
  status(code: number): Response;
  json(body: unknown): Response;
  send(body?: unknown): Response;
  set(key: string, value: string): Response;
}

// Types inferred from Zod schemas
export type Settings = z.infer<typeof SettingsSchema>;
export type CorsOptions = z.infer<typeof CorsOptionsSchema>;

// InitSettings: user input (all optional)
export type InitSettings = Partial<Settings>;

export interface Mapping {
  // Custom source event mapping properties
}

// CloudFunction-specific push type
export type Push = (req: Request, res: Response) => Promise<void>;

export interface Env extends CoreSource.Env {
  req?: Request;
  res?: Response;
}

// Type bundle (must be after Settings, Mapping, Push, Env are defined)
export type Types = CoreSource.Types<
  Settings,
  Mapping,
  Push,
  Env,
  InitSettings
>;

export interface CloudFunctionSource extends Omit<
  CoreSource.Instance<Types>,
  'push'
> {
  push: Push;
}

// Convenience Config type
export type Config = CoreSource.Config<Types>;
export type PartialConfig = CoreSource.PartialConfig<Types>;

// Cloud function source doesn't follow standard Source.Init pattern due to HTTP handler interface

// `event` is a temporary alias for `name`, kept for the migration window and
// removed at the next major. `name` takes precedence when both are present.
export type EventRequest = WalkerOS.DeepPartialEvent & {
  event?: string;
};

export interface EventResponse {
  success: boolean;
  id?: string;
  error?: string;
}

export type RequestBody = EventRequest;
export type ResponseBody = EventResponse;
