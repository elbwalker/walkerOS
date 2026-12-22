/** One line of a flow file's change: added, or the unchanged code around it. */
export interface DiffLine {
  readonly code: string;
  readonly added?: true;
}

const context = (code: string): DiffLine => ({ code });
const added = (code: string): DiffLine => ({ code, added: true });

/**
 * What the agent adds in the hero demo. An ellipsis stands for config left
 * out; a test fills it in and validates the rest as a real flow.
 */
export const HERO_DIFF: readonly DiffLine[] = [
  context('"destinations": {'),
  added('  "ga4": {'),
  added('    "config": { "consent": { "analytics": true }, … }'),
  added('  },'),
  added('  "meta": {'),
  added('    "config": {'),
  added('      "consent": { "marketing": true },'),
  added('      "mapping": {'),
  added('        "order": { "complete": { "name": "Purchase" } }'),
  added('      }, …'),
  added('    }'),
  added('  },'),
  added('  "bigquery": { "config": { "settings": { … } } }'),
  context('}'),
];

/** What the agent adds in the run demo; the mapping reads the order's value and currency. */
export const RUN_DIFF: readonly DiffLine[] = [
  context('"destinations": {'),
  added('  "meta": {'),
  added('    "config": {'),
  added('      "consent": { "marketing": true },'),
  added('      "mapping": {'),
  added(
    '        "order": { "complete": { "name": "Purchase", "data": { … } } }',
  ),
  added('      }, …'),
  added('    }'),
  added('  }'),
  context('}'),
];

/** A command and what the CLI answers, shortened to the words that matter. */
export interface CliRun {
  readonly command: string;
  /** The part of the command the step is about. */
  readonly highlight?: string;
  readonly output: string;
  /** `skipped`: nothing was sent, as asked. */
  readonly result: 'ok' | 'skipped';
}

export const SIMULATE_RUNS: readonly CliRun[] = [
  {
    command: 'walkeros validate flow.json',
    output: 'All checks passed',
    result: 'ok',
  },
  {
    command:
      'walkeros push flow.json --flow server -e order.json --simulate destination.meta',
    highlight: `--consent '{"marketing":true}'`,
    output: 'mapping: order complete · Purchase · value 89.9 · EUR',
    result: 'ok',
  },
  {
    command:
      'walkeros push flow.json --flow server -e order.json --simulate destination.meta',
    highlight: `--consent '{"marketing":false}'`,
    output: 'skipped: consent (requires marketing) · no calls',
    result: 'skipped',
  },
];

export const DEPLOY_RUNS: readonly CliRun[] = [
  {
    command: 'walkeros bundle flow.json --all -o dist/',
    output: 'dist/web/walker.js · dist/server/flow.mjs',
    result: 'ok',
  },
];
