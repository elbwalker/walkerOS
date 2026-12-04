import { readConfig, writeTelemetryOnlyConfig } from '../../lib/config-file.js';
import { createInstallationId } from '../../telemetry/install-id.js';
import { TELEMETRY_FIELDS_URL } from '../../telemetry/first-run-notice.js';

function envOverrideReason(): string | undefined {
  if (process.env.DO_NOT_TRACK === '1' || process.env.DO_NOT_TRACK === 'true') {
    return 'DO_NOT_TRACK env var';
  }
  if (
    process.env.WALKEROS_TELEMETRY_DISABLED === '1' ||
    process.env.WALKEROS_TELEMETRY_DISABLED === 'true'
  ) {
    return 'WALKEROS_TELEMETRY_DISABLED env var';
  }
  return undefined;
}

/**
 * Report current telemetry state to stdout. Three possible outcomes:
 *
 *  - Not yet chosen: config has no `telemetryEnabled` field.
 *  - Enabled: `telemetryEnabled === true`.
 *  - Disabled: `telemetryEnabled === false`, or forced off by an env var.
 */
export function telemetryStatusCommand(): void {
  const override = envOverrideReason();
  if (override) {
    process.stdout.write(
      `walkerOS telemetry: disabled (${override})\n` +
        'Unset the env var and run `walkeros telemetry status` to see the stored choice.\n',
    );
    return;
  }

  const stored = readConfig()?.telemetryEnabled;
  if (stored === true) {
    process.stdout.write(
      'walkerOS telemetry: enabled\n' +
        'Opt out any time with `walkeros telemetry disable`.\n',
    );
    return;
  }
  if (stored === false) {
    process.stdout.write(
      'walkerOS telemetry: disabled\n' +
        'Opt in any time with `walkeros telemetry enable`.\n',
    );
    return;
  }
  process.stdout.write(
    'walkerOS telemetry: not yet chosen (default: off)\n' +
      'Opt in with `walkeros telemetry enable`, or leave off, nothing is sent until you choose.\n',
  );
}

/**
 * Persist explicit consent: `telemetryEnabled: true` plus a stable
 * installation UUID (`createInstallationId` is idempotent while enabled),
 * and say what is sent, to whom, why, for how long and how to withdraw.
 */
export function telemetryEnableCommand(): void {
  const installationId = createInstallationId();
  writeTelemetryOnlyConfig({
    installationId,
    telemetryEnabled: true,
  });
  process.stdout.write(
    'walkerOS telemetry enabled.\n\n' +
      'What is sent, per CLI command and MCP tool call:\n' +
      '  - the command or tool name, its outcome (success or error) and duration\n' +
      '  - the CLI or MCP version, your OS and OS version, Node.js version, language and time zone\n' +
      '  - the installation id below\n' +
      '  - MCP only: the client name, whether it runs in CI, and a session id per server start\n' +
      '  - on an unexpected failure: the kind of error, never its message\n' +
      `All fields: ${TELEMETRY_FIELDS_URL}\n` +
      'Sent to: elbwalker GmbH, to see which commands and tools are used and where they fail.\n' +
      'Kept: 365 days.\n' +
      'Withdraw any time: `walkeros telemetry disable` (deletes the installation id) or DO_NOT_TRACK=1.\n\n' +
      `Installation id: ${installationId}\n`,
  );
}

/**
 * Persist explicit refusal: `telemetryEnabled: false`, and delete the
 * installation UUID, so a later `enable` starts with a new one.
 */
export function telemetryDisableCommand(): void {
  writeTelemetryOnlyConfig({
    installationId: undefined,
    telemetryEnabled: false,
  });
  process.stdout.write(
    'walkerOS telemetry disabled. The installation id is deleted and nothing is sent from this machine.\n',
  );
}
