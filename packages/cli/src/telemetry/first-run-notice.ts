import { readConfig } from '../lib/config-file.js';

/** The contract of every field telemetry sends, linked from the notice and from `enable`. */
export const TELEMETRY_FIELDS_URL =
  'https://github.com/elbwalker/walkerOS/blob/main/packages/cli/src/telemetry/flow.json';

/**
 * One-time informational notice inviting the user to opt in to usage
 * telemetry, printed to stderr by the CLI (never by the MCP, which talks over
 * stdio). Non-blocking. Writes nothing to disk. Suppressed by the presence of
 * a config file (created by an explicit `walkeros telemetry enable` or
 * `disable`). If the user never creates a config for any other reason, the
 * notice keeps appearing. That is acceptable: the notice is informational,
 * not a prompt.
 */
export function maybePrintFirstRunNotice(): void {
  if (readConfig()) return;
  const msg =
    '\n' +
    'walkerOS can send usage telemetry to elbwalker GmbH to help improve the CLI and MCP.\n' +
    'It is off: nothing is sent and no id is stored until you run `walkeros telemetry enable`.\n' +
    `What would be sent: ${TELEMETRY_FIELDS_URL}\n\n`;
  process.stderr.write(msg);
}
