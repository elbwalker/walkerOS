/**
 * CLI Telemetry Emission Test
 *
 * Spawns `dist/cli.js` with telemetry enabled. The first suite reads the debug
 * payload on stderr; the second runs the commands that report failure through
 * their exit code against a local receiver and asserts that their one
 * `cmd invoke` arrives with the real outcome before the process ends.
 *
 * Depends on a built `dist/cli.js`. Run `npm run build --workspace=packages/cli`
 * before executing this test. The test itself does not build.
 */

import { spawn, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createServer } from 'http';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { MINIMAL_FLOW } from '../fixtures/minimal-flow.js';
import { withLocalPackages } from '../helpers/local-packages.js';

const projectRoot = resolve(__dirname, '..', '..', '..');
const CLI_BIN = join(projectRoot, 'dist', 'cli.js');

const describeIfBuilt = existsSync(CLI_BIN) ? describe : describe.skip;

describeIfBuilt('CLI emits telemetry via debug mode', () => {
  it('emits cmd invoke on a simple command', () => {
    // Telemetry is opt-in by default. Seed a config with telemetryEnabled: true
    // in the isolated XDG_CONFIG_HOME so the spawned CLI runs the debug path.
    const xdgConfigHome = '/tmp/walkeros-test-' + Date.now();
    const walkerosDir = join(xdgConfigHome, 'walkeros');
    mkdirSync(walkerosDir, { recursive: true });
    writeFileSync(
      join(walkerosDir, 'config.json'),
      JSON.stringify({
        installationId: '00000000-0000-0000-0000-000000000000',
        telemetryEnabled: true,
      }),
      { mode: 0o600 },
    );

    const result = spawnSync('node', [CLI_BIN, '--version'], {
      env: {
        ...process.env,
        WALKEROS_TELEMETRY_DEBUG: '1',
        XDG_CONFIG_HOME: xdgConfigHome,
      },
      encoding: 'utf-8',
    });

    expect(result.stderr).toContain('"name":"cmd invoke"');
    expect(result.stderr).toContain(
      '"source":{"type":"cli","platform":"terminal"',
    );
  });
});

describeIfBuilt('bundle, push and validate deliver their cmd invoke', () => {
  const event = '{"name":"page view","data":{}}';
  let dir = '';
  let appUrl = '';
  let received: unknown[] = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      if (req.url === '/api/telemetry') received.push(JSON.parse(body));
      res.statusCode = 204;
      res.end();
    });
  });

  beforeAll(async () => {
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('no port');
    appUrl = `http://127.0.0.1:${address.port}`;

    dir = mkdtempSync(join(tmpdir(), 'walkeros-cli-telemetry-'));
    mkdirSync(join(dir, 'walkeros'));
    writeFileSync(
      join(dir, 'walkeros', 'config.json'),
      JSON.stringify({
        installationId: '00000000-0000-4000-8000-000000000000',
        telemetryEnabled: true,
      }),
      { mode: 0o600 },
    );
    writeFileSync(
      join(dir, 'web.json'),
      JSON.stringify(withLocalPackages(MINIMAL_FLOW)),
    );
    // A server push runs on native Node timers, so a timer it leaves keeps
    // the process alive: this flow's success proves the command ends.
    writeFileSync(
      join(dir, 'server.json'),
      JSON.stringify(
        withLocalPackages({
          version: 4,
          flows: {
            default: {
              config: { platform: 'server' },
              destinations: {
                api: {
                  package: '@walkeros/server-destination-api',
                  config: { settings: { url: `${appUrl}/events` } },
                },
              },
            },
          },
        }),
      ),
    );
  });

  afterAll(async () => {
    await new Promise((done) => server.close(done));
    rmSync(dir, { recursive: true, force: true });
  });

  function run(args: string[], url = appUrl): Promise<number | null> {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      XDG_CONFIG_HOME: dir,
      TMPDIR: dir,
      WALKEROS_APP_URL: url,
    };
    delete env.WALKEROS_TELEMETRY_DEBUG;
    delete env.WALKEROS_TELEMETRY_DISABLED;
    delete env.DO_NOT_TRACK;
    const child = spawn('node', [CLI_BIN, ...args], {
      cwd: dir,
      env,
      stdio: 'ignore',
    });
    return new Promise((done) => child.on('close', done));
  }

  it.each([
    ['validate', ['-t', 'event', event], 0, 'success'],
    ['validate', ['-t', 'event', '{"name":"pageview"}'], 1, 'error'],
    ['bundle', ['web.json', '-o', 'walker.js'], 0, 'success'],
    ['bundle', ['missing.json', '-o', 'walker.js'], 1, 'error'],
    ['push', ['web.json', '-e', event], 0, 'success'],
    ['push', ['server.json', '-e', event], 0, 'success'],
    ['push', ['missing.json', '-e', event], 1, 'error'],
  ])(
    '%s %j exits %i and sends one cmd invoke',
    async (command, args, code, outcome) => {
      received = [];

      expect(await run([command, ...args])).toBe(code);
      expect(received).toEqual([
        expect.objectContaining({
          name: 'cmd invoke',
          data: { command, outcome },
        }),
      ]);
    },
  );

  it('ends soon after the send gives up when the app never answers', async () => {
    const silent = createServer(() => {});
    await new Promise<void>((done) => silent.listen(0, '127.0.0.1', done));
    const address = silent.address();
    if (!address || typeof address === 'string') throw new Error('no port');
    const args = ['validate', '-t', 'event', event];

    let start = Date.now();
    await run(args);
    const answered = Date.now() - start;
    start = Date.now();
    await run(args, `http://127.0.0.1:${address.port}`);
    const unanswered = Date.now() - start;
    silent.closeAllConnections();
    await new Promise((done) => silent.close(done));

    // The send waits at most 1 s; the request it gave up on must not keep
    // the process alive after that.
    expect(unanswered - answered).toBeLessThan(3000);
  });
});
