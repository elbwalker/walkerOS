import { mkdirSync, rmSync, existsSync, unlinkSync, readFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import {
  telemetryStatusCommand,
  telemetryEnableCommand,
  telemetryDisableCommand,
} from '../index.js';
import {
  readConfig,
  writeConfig,
  getConfigPath,
} from '../../../lib/config-file.js';

const testDir = join(tmpdir(), `telemetry-cmd-test-${Date.now()}`);

describe('telemetry commands', () => {
  const originalEnv = process.env;
  let stdoutSpy: jest.SpyInstance;

  beforeEach(() => {
    process.env = { ...originalEnv, XDG_CONFIG_HOME: testDir };
    mkdirSync(join(testDir, 'walkeros'), { recursive: true });
    const p = getConfigPath();
    if (existsSync(p)) unlinkSync(p);
    delete process.env.DO_NOT_TRACK;
    delete process.env.WALKEROS_TELEMETRY_DISABLED;
    stdoutSpy = jest
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);
  });

  afterEach(() => {
    process.env = originalEnv;
    rmSync(testDir, { recursive: true, force: true });
    stdoutSpy.mockRestore();
  });

  function stdoutText(): string {
    return stdoutSpy.mock.calls.map((c) => String(c[0])).join('');
  }

  describe('telemetryStatusCommand', () => {
    it('reports "not yet chosen" when no config exists', () => {
      telemetryStatusCommand();
      expect(stdoutText()).toMatch(/not yet/i);
      expect(stdoutText()).toMatch(/walkeros telemetry enable/);
    });

    it('reports "not yet chosen" when config exists but field is absent', () => {
      writeConfig({ appUrl: 'https://app.example.test' });
      telemetryStatusCommand();
      expect(stdoutText()).toMatch(/not yet/i);
    });

    it('reports "enabled" when telemetryEnabled is true', () => {
      writeConfig({ telemetryEnabled: true, installationId: 'u' });
      telemetryStatusCommand();
      expect(stdoutText()).toMatch(/enabled/i);
      expect(stdoutText()).not.toMatch(/not yet/i);
    });

    it('reports "disabled" when telemetryEnabled is false', () => {
      writeConfig({ telemetryEnabled: false });
      telemetryStatusCommand();
      expect(stdoutText()).toMatch(/disabled/i);
    });

    it('reports env override when DO_NOT_TRACK is set', () => {
      writeConfig({ telemetryEnabled: true, installationId: 'u' });
      process.env.DO_NOT_TRACK = '1';
      telemetryStatusCommand();
      expect(stdoutText()).toMatch(/DO_NOT_TRACK/);
    });
  });

  describe('telemetryEnableCommand', () => {
    it('persists telemetryEnabled=true and a fresh installation id', () => {
      telemetryEnableCommand();
      const cfg = readConfig();
      expect(cfg?.telemetryEnabled).toBe(true);
      expect(cfg?.installationId).toMatch(/[0-9a-f-]{36}/);
      expect(stdoutText()).toBe(
        'walkerOS telemetry enabled.\n\n' +
          'What is sent, per CLI command and MCP tool call:\n' +
          '  - the command or tool name, its outcome (success or error) and duration\n' +
          '  - the CLI or MCP version, your OS and OS version, Node.js version, language and time zone\n' +
          '  - the installation id below\n' +
          '  - MCP only: the client name, whether it runs in CI, and a session id per server start\n' +
          '  - on an unexpected failure: the kind of error, never its message\n' +
          'All fields: https://github.com/elbwalker/walkerOS/blob/main/packages/cli/src/telemetry/flow.json\n' +
          'Sent to: elbwalker GmbH, to see which commands and tools are used and where they fail.\n' +
          'Kept: 365 days.\n' +
          'Withdraw any time: `walkeros telemetry disable` (deletes the installation id) or DO_NOT_TRACK=1.\n\n' +
          `Installation id: ${cfg?.installationId}\n`,
      );
    });

    it('keeps an existing installation id when re-enabling', () => {
      writeConfig({ installationId: 'existing' });
      telemetryEnableCommand();
      expect(readConfig()?.installationId).toBe('existing');
    });
  });

  describe('telemetryDisableCommand', () => {
    it('persists telemetryEnabled=false', () => {
      telemetryDisableCommand();
      expect(readConfig()?.telemetryEnabled).toBe(false);
      expect(stdoutText()).toMatch(/disabled/i);
    });

    it('does not create an installation id on disable', () => {
      telemetryDisableCommand();
      expect(readConfig()?.installationId).toBeUndefined();
    });

    it('deletes the installation id on disable', () => {
      writeConfig({
        installationId: 'existing',
        telemetryEnabled: true,
        appUrl: 'https://app.example.test',
      });
      telemetryDisableCommand();
      expect(readFileSync(getConfigPath(), 'utf-8')).not.toContain(
        'installationId',
      );
      expect(readConfig()).toEqual({
        telemetryEnabled: false,
        appUrl: 'https://app.example.test',
      });
    });

    it('creates a new installation id when enabled again after disable', () => {
      writeConfig({ installationId: 'existing', telemetryEnabled: true });
      telemetryDisableCommand();
      telemetryEnableCommand();
      expect(readConfig()?.installationId).not.toBe('existing');
      expect(readConfig()?.installationId).toMatch(/[0-9a-f-]{36}/);
    });
  });
});
