import type { Collector } from '@walkeros/core';
import type { SessionWindowConfig } from './sessionWindow';
import type { StorageType } from '@walkeros/core';
import type { StorageEnv } from '@walkeros/web-core';
import { getId, tryCatch } from '@walkeros/core';
import { storageDelete, storageRead, storageWrite } from '@walkeros/web-core';
import { sessionWindow } from './sessionWindow';

export interface SessionStorageConfig extends SessionWindowConfig {
  deviceKey?: string;
  deviceStorage?: StorageType;
  deviceAge?: number;
  sessionKey?: string;
  sessionStorage?: StorageType;
  domain?: string; // Cookie domain to share IDs across subdomains ('cookie' storage only)
  length?: number; // Minutes after last update to consider session as expired (default: 30)
  pulse?: boolean;
}

const DEVICE_KEY = 'elbDeviceId';
const SESSION_KEY = 'elbSessionId';

export function sessionStorage(
  config: SessionStorageConfig = {},
): Collector.SessionData {
  const now = Date.now();
  const {
    length = 30, // Session length in minutes
    deviceKey = DEVICE_KEY,
    deviceStorage = 'local',
    deviceAge = 30, // Days the device ID lives after the last visit
    sessionKey = SESSION_KEY,
    sessionStorage = 'local',
    domain,
    pulse = false, // Handle the counting
  } = config;
  const storageEnv = getStorageEnv(config);
  const windowSession = sessionWindow(config); // Status based on window only
  let isStart = false;

  // Retrieve or create device ID
  const device = tryCatch((key: string, age: number, storage: StorageType) => {
    const id = String(storageRead(key, storage, storageEnv) || getId(16));
    // Written on every run, so the ID expires that long after the last visit
    storageWrite(key, id, age * 1440, storage, domain, storageEnv); // Write device ID to storage
    return id;
  })(deviceKey, deviceAge, deviceStorage);

  // Retrieve or initialize session data
  const existingSession: Collector.SessionData =
    tryCatch(
      (key: string, storage?: StorageType) => {
        const session = JSON.parse(
          String(storageRead(key, storage, storageEnv)),
        );

        // Only update session if it's not a pulse check
        if (pulse) return session;

        // Mark session as not new by default
        session.isNew = false;

        // Handle new marketing entry
        if (windowSession.marketing) {
          Object.assign(session, windowSession); // Overwrite existing session with marketing data
          isStart = true; // This is a session start
        }

        // Check if session is still active
        if (isStart || session.updated + length * 60000 < now) {
          // Session has expired
          delete session.id; // Unset session ID
          delete session.referrer; // Unset referrer
          session.start = now; // Set new session start
          session.count++; // Increase session count
          session.runs = 1; // Reset runs
          isStart = true; // It's a new session
        } else {
          // Session is still active
          session.runs++; // Increase number of runs
        }

        return session;
      },
      () => {
        // No existing session or something went wrong
        isStart = true; // Start a new session
      },
    )(sessionKey, sessionStorage) || {};

  // Default session data
  const defaultSession: Partial<Collector.SessionData> = {
    id: getId(16),
    start: now,
    isNew: true,
    count: 1,
    runs: 1,
  };

  // Merge session data
  const session = Object.assign(
    defaultSession, // Default session values
    windowSession, // Basic session data based on window
    existingSession, // (Updated) existing session
    { device }, // Device ID
    { isStart, storage: true, updated: now }, // Status of the session
    config.data, // Given data has the highest priority
  );

  // Write (updated) session to storage
  storageWrite(
    sessionKey,
    JSON.stringify(session),
    length * 2,
    sessionStorage,
    domain,
    storageEnv,
  );

  return session;
}

/** Deletes the stored device ID and session. */
export function clearSessionStorage(config: SessionStorageConfig = {}): void {
  const {
    deviceKey = DEVICE_KEY,
    deviceStorage = 'local',
    sessionKey = SESSION_KEY,
    sessionStorage = 'local',
    domain,
  } = config;
  const storageEnv = getStorageEnv(config);

  // A host-only cookie from before `domain` was set can exist next to it
  (domain ? [domain, undefined] : [undefined]).forEach((cookieDomain) => {
    storageDelete(deviceKey, deviceStorage, cookieDomain, storageEnv);
    storageDelete(sessionKey, sessionStorage, cookieDomain, storageEnv);
  });
}

function getStorageEnv(config: SessionStorageConfig): StorageEnv | undefined {
  return config.window || config.document
    ? { window: config.window, document: config.document }
    : undefined;
}
