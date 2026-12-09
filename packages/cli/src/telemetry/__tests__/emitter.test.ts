import { mkdirSync, rmSync, existsSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import type { SendDataValue, SendResponse } from '@walkeros/core';
import type { SendServerOptions } from '@walkeros/server-core';
import { createEmitter } from '../emitter.js';
import { writeConfig, getConfigPath } from '../../lib/config-file.js';

// Intercept the transport the API destination hands the serialized event to,
// so a "real push" assertion can read the source the collector stamped without
// opening a socket. The destination reads `sendServer` from
// `@walkeros/server-core`; the arrow defers the `mockSendServer` reference to
// call time so the const is initialized before the factory result is invoked.
const mockSendServer = jest.fn(
  (
    _url: string,
    _data?: SendDataValue,
    _options?: SendServerOptions,
  ): Promise<SendResponse> => Promise.resolve({}),
);

jest.mock('@walkeros/server-core', () => {
  const actual = jest.requireActual<typeof import('@walkeros/server-core')>(
    '@walkeros/server-core',
  );
  return {
    ...actual,
    sendServer: (
      url: string,
      data?: SendDataValue,
      options?: SendServerOptions,
    ): Promise<SendResponse> => mockSendServer(url, data, options),
  };
});

const testDir = join(tmpdir(), `emitter-test-${Date.now()}`);

describe('emitter', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    // Redirect XDG_CONFIG_HOME so getConfigDir() points to our temp dir.
    // Matches the isolation pattern in install-id.test.ts.
    process.env = { ...originalEnv, XDG_CONFIG_HOME: testDir };
    delete process.env.DO_NOT_TRACK;
    delete process.env.WALKEROS_TELEMETRY_DISABLED;
    delete process.env.WALKEROS_TELEMETRY_DEBUG;
    delete process.env.WALKEROS_APP_URL;
    mkdirSync(join(testDir, 'walkeros'), { recursive: true });
    // Ensure the config file does not exist between tests.
    const p = getConfigPath();
    if (existsSync(p)) rmSync(p, { force: true });
    mockSendServer.mockClear();
    mockSendServer.mockResolvedValue({});
  });

  afterEach(() => {
    process.env = originalEnv;
    rmSync(testDir, { recursive: true, force: true });
  });

  it('returns a no-op sender when opted out (no config written, no startFlow)', async () => {
    process.env.DO_NOT_TRACK = '1';
    const emitter = await createEmitter({
      source: { type: 'cli', platform: 'terminal' },
      packageVersion: '3.4.2',
    });
    await emitter.send('cmd invoke', {
      command: 'bundle',
      outcome: 'success',
    });
    expect(existsSync(getConfigPath())).toBe(false);
  });

  it('prints event shape to stderr in debug mode and skips network', async () => {
    process.env.WALKEROS_TELEMETRY_DEBUG = '1';
    writeConfig({ installationId: 'install-x', telemetryEnabled: true });
    const errSpy = jest
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const emitter = await createEmitter({
      source: { type: 'cli', platform: 'terminal' },
      packageVersion: '3.4.2',
    });
    await emitter.send('cmd invoke', { command: 'x', outcome: 'success' }, 42);
    const out = errSpy.mock.calls.map((c) => String(c[0])).join('');
    expect(out).toContain('"name":"cmd invoke"');
    expect(out).toContain('"timing":42');
    expect(out).toContain('"source":{"type":"cli","platform":"terminal"');
    // The emitter is its own flow: its version rides source.release under its
    // own surface key (cli), not source.version.
    expect(out).toContain('"release":{"cli":"3.4.2"}');
    expect(out).not.toContain('"version":');
    expect(out).toContain('"consent":{"telemetry":true}');
    errSpy.mockRestore();
  });

  it('swallows transport errors and never throws', async () => {
    writeConfig({ installationId: 'install-x', telemetryEnabled: true });
    process.env.WALKEROS_APP_URL = 'http://telemetry.test';
    mockSendServer.mockRejectedValueOnce(new Error('network down'));
    const emitter = await createEmitter({
      source: { type: 'cli', platform: 'terminal' },
      packageVersion: '3.4.2',
    });
    await expect(
      emitter.send('cmd invoke', { command: 'x', outcome: 'success' }),
    ).resolves.toBeUndefined();
  });

  it('sends source.release keyed by source type, without source.version', async () => {
    writeConfig({ installationId: 'install-x', telemetryEnabled: true });
    process.env.WALKEROS_APP_URL = 'http://telemetry.test';
    const emitter = await createEmitter({
      source: { type: 'cli', platform: 'terminal' },
      packageVersion: '3.4.2',
    });
    await emitter.send('cmd invoke', { command: 'x', outcome: 'success' });

    expect(mockSendServer).toHaveBeenCalledTimes(1);
    const body = mockSendServer.mock.calls[0]?.[1];
    if (typeof body !== 'string')
      throw new Error('expected a serialized event body');
    const parsed: unknown = JSON.parse(body);
    expect(parsed).toMatchObject({
      source: { type: 'cli', platform: 'terminal', release: { cli: '3.4.2' } },
    });
    expect(parsed).not.toHaveProperty('source.version');
  });

  describe('first-run notice', () => {
    function output(run: () => Promise<unknown>) {
      const errSpy = jest
        .spyOn(process.stderr, 'write')
        .mockImplementation(() => true);
      const outSpy = jest
        .spyOn(process.stdout, 'write')
        .mockImplementation(() => true);
      return run().then(() => {
        const text = [...errSpy.mock.calls, ...outSpy.mock.calls]
          .map((c) => String(c[0]))
          .join('');
        errSpy.mockRestore();
        outSpy.mockRestore();
        return text;
      });
    }

    it('prints for the CLI while telemetry is off and no config exists', async () => {
      const text = await output(() =>
        createEmitter({
          source: { type: 'cli', platform: 'terminal' },
          packageVersion: '3.4.2',
        }),
      );
      expect(text).toContain('walkeros telemetry enable');
    });

    it('prints nothing for the MCP, which talks over stdio', async () => {
      const text = await output(() =>
        createEmitter({
          source: { type: 'mcp', platform: 'server' },
          packageVersion: '3.4.2',
        }),
      );
      expect(text).toBe('');
    });
  });

  describe('reads the choice before each send', () => {
    async function enabledEmitter() {
      writeConfig({ installationId: 'install-x', telemetryEnabled: true });
      process.env.WALKEROS_APP_URL = 'http://telemetry.test';
      return createEmitter({
        source: { type: 'mcp', platform: 'server' },
        packageVersion: '3.4.2',
      });
    }

    it('sends nothing once telemetry is disabled after creation', async () => {
      const emitter = await enabledEmitter();
      writeConfig({ installationId: undefined, telemetryEnabled: false });
      await emitter.send('cmd invoke', { tool: 'x', outcome: 'success' });
      expect(mockSendServer).not.toHaveBeenCalled();
    });

    it('sends nothing when the config file no longer parses', async () => {
      const emitter = await enabledEmitter();
      writeFileSync(getConfigPath(), '{ "telemetryEnabled": true,');
      await emitter.send('cmd invoke', { tool: 'x', outcome: 'success' });
      expect(mockSendServer).not.toHaveBeenCalled();
    });

    it('sends nothing when the config file does not parse at creation', async () => {
      writeFileSync(getConfigPath(), '{ "telemetryEnabled": true,');
      process.env.WALKEROS_APP_URL = 'http://telemetry.test';
      const emitter = await createEmitter({
        source: { type: 'cli', platform: 'terminal' },
        packageVersion: '3.4.2',
      });
      await emitter.send('cmd invoke', { command: 'x', outcome: 'success' });
      expect(mockSendServer).not.toHaveBeenCalled();
    });

    it('sends nothing under the old id after disable and enable', async () => {
      const emitter = await enabledEmitter();
      writeConfig({ installationId: 'install-new', telemetryEnabled: true });
      await emitter.send('cmd invoke', { tool: 'x', outcome: 'success' });
      expect(mockSendServer).not.toHaveBeenCalled();
    });
  });

  it('passes user.session to the collector when provided (MCP case)', async () => {
    process.env.WALKEROS_TELEMETRY_DEBUG = '1';
    writeConfig({ installationId: 'install-x', telemetryEnabled: true });
    const errSpy = jest
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const emitter = await createEmitter({
      source: { type: 'mcp', platform: 'server' },
      packageVersion: '3.4.2',
      session: 'sess-xyz',
    });
    await emitter.send('mcp start', { ci: false, client: 'claude-ai' });
    const out = errSpy.mock.calls.map((c) => String(c[0])).join('');
    expect(out).toContain('"session":"sess-xyz"');
    errSpy.mockRestore();
  });

  it('still prints to stderr in debug mode even with no endpoint', async () => {
    writeConfig({ installationId: 'install-x', telemetryEnabled: true });
    process.env.WALKEROS_TELEMETRY_DEBUG = '1';
    const errSpy = jest
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const emitter = await createEmitter({
      source: { type: 'cli', platform: 'terminal' },
      packageVersion: '3.4.2',
    });
    await emitter.send('cmd invoke', { command: 'x', outcome: 'success' }, 10);
    const out = errSpy.mock.calls.map((c) => String(c[0])).join('');
    expect(out).toContain('"name":"cmd invoke"');
    errSpy.mockRestore();
  });
});
