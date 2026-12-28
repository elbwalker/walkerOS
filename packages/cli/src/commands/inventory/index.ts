import type { Command, CommanderError } from 'commander';
import {
  addEventShape,
  compareInventory,
  emptyShapes,
  getFlowContract,
  getFlowSettings,
  isArray,
  isObject,
  isString,
  REF_CONTRACT,
  SHAPE_BOUNDS,
  tryCatch,
  type EventFacts,
  type Flow,
  type InventoryFacts,
  type KeyFact,
  type KeyFacts,
  type ResolveOptions,
  type ShapeDigest,
} from '@walkeros/core';
import {
  loadConfig,
  loadJsonConfig,
  validateFlowConfig,
} from '../../config/index.js';
import {
  createCLILogger,
  getErrorMessage,
  writeResult,
} from '../../core/index.js';
import { isValidateStep } from '../validate/validators/flow.js';

const EXIT = { ok: 0, found: 1, usage: 2 } as const;

/** What `--fail-on` can name. */
const FINDINGS: Record<EventFacts['standing'] | KeyFact, true> = {
  'planned-seen': true,
  'planned-unseen': true,
  'seen-unplanned': true,
  'types-differ': true,
  'required-absent': true,
  undeclared: true,
  untyped: true,
  integer: true,
  overflow: true,
  unjudged: true,
};

/**
 * A file is no report, so nothing is cut for its size. The other bounds keep
 * dynamic keys, such as ids, from being listed one by one.
 */
const BOUNDS = {
  ...SHAPE_BOUNDS,
  names: Infinity,
  entries: Infinity,
  bytes: Infinity,
};

export interface InventoryCommandOptions {
  file: string;
  events?: string;
  flow?: string;
  rule?: string;
  failOn?: string[];
  json?: boolean;
}

/**
 * Counts the shapes of a capture: a JSON array, or one event per line. An
 * error never carries the parser's message, which can quote the capture.
 */
function countShapes(capture: string): ShapeDigest {
  const shapes = emptyShapes();
  const parse = tryCatch((text: string): unknown => JSON.parse(text));
  const count = (event: unknown, at: string): void => {
    if (!isObject(event))
      throw new Error(`${at} of the events is not a JSON object`);
    addEventShape(shapes, event, BOUNDS);
  };

  const text = capture.trim();
  if (text.startsWith('[')) {
    const events = parse(text);
    if (!isArray(events))
      throw new Error('The events are not a valid JSON array');
    events.forEach((event, index) => count(event, `Item ${index + 1}`));
  } else {
    capture.split('\n').forEach((line, index) => {
      if (line.trim()) count(parse(line.trim()), `Line ${index + 1}`);
    });
  }
  return shapes;
}

/**
 * The contract rules a validate step of the flow as written links; an inline
 * schema links none. Another reference, whose rule has no name here, is given
 * as it is written.
 */
function linkedRules({ config }: Flow.Transformer): string[] {
  const settings = isObject(config) ? config.settings : config;
  const contract = isObject(settings) ? settings.contract : settings;
  return [contract]
    .flat()
    .filter(isString)
    .map((entry) => entry.match(REF_CONTRACT)?.[1] ?? entry);
}

/** The rule that judges: the picked one, the linked one, else `default`. */
function pickRule(
  names: string[],
  flow: Flow,
  picked?: string,
): string | undefined {
  const refuse = (why: string): never => {
    throw new Error(
      `${why}, pick one with --rule: ${names.join(', ') || 'none is defined'}`,
    );
  };
  if (picked !== undefined)
    return names.includes(picked)
      ? picked
      : refuse(`The contract has no rule "${picked}"`);

  const linked = [
    ...new Set(
      Object.values(flow.transformers ?? {})
        .filter(isValidateStep)
        .flatMap(linkedRules),
    ),
  ];
  if (linked.length > 1)
    return refuse(
      `The flow links several contract rules (${linked.join(', ')})`,
    );
  if (linked.length)
    return names.includes(linked[0])
      ? linked[0]
      : refuse(`The flow links "${linked[0]}", which names no contract rule`);
  if (!names.length) return undefined;
  return names.includes('default')
    ? 'default'
    : refuse('The flow links no contract rule and none is named default');
}

function hasFinding(facts: InventoryFacts, finding: string): boolean {
  return (
    (finding === 'overflow' && facts.overflow > 0) ||
    facts.events.some(
      ({ standing, keys }) =>
        standing === finding ||
        keys.some((key) => key.facts.some((fact) => fact === finding)),
    )
  );
}

function formatKey(key: KeyFacts, seen: number): string {
  const types = key.types.map(
    ({ type, count }) => `${type} in ${count} of ${seen}`,
  );
  return `  ${[
    key.path,
    types.join(', ') || 'not seen',
    ...(key.declared
      ? [`contract: ${[key.declared].flat().join(' or ')}`]
      : []),
    ...key.facts.map((fact) =>
      fact === 'overflow' ? `overflow in ${key.overflow} of ${seen}` : fact,
    ),
    ...(key.readBy.length ? [`read by ${key.readBy.join(', ')}`] : []),
  ].join(' | ')}`;
}

function formatInventory(
  facts: InventoryFacts,
  rule: string | undefined,
  total: number,
): string {
  return [
    `Events: ${total}`,
    rule === undefined
      ? 'No contract rule, so nothing is judged.'
      : `Judged against the contract rule ${rule}.`,
    ...(facts.overflow
      ? [
          `Counted, not listed: ${facts.overflow} without a name, or with one longer than ${BOUNDS.keyLength} characters`,
        ]
      : []),
    ...facts.events.flatMap((event) => [
      '',
      `${event.name}: ${event.standing}, seen ${event.seen}`,
      ...event.keys.map((key) => formatKey(key, event.seen)),
      ...(event.readByCode.length
        ? [`  read in code by ${event.readByCode.join(', ')}`]
        : []),
    ]),
  ].join('\n');
}

/**
 * Compares the shapes of captured events with the flow file's contract. Exits
 * 1 when a finding of `failOn` is present, 2 when it could not run, else 0.
 */
export async function inventoryCommand(
  options: InventoryCommandOptions,
): Promise<void> {
  // The result goes to stdout, everything else to stderr, with --json too.
  const logger = createCLILogger({ stderr: true });
  const { failOn = [] } = options;

  try {
    const findings = Object.keys(FINDINGS);
    const unknown = failOn.filter((name) => !findings.includes(name));
    if (unknown.length)
      throw new Error(
        `--fail-on does not know "${unknown.join('", "')}", only ${findings.join(', ')}`,
      );
    if (!options.events)
      throw new Error(
        '--events is required: a JSON array of events, or one event per line',
      );

    const config = validateFlowConfig(await loadJsonConfig(options.file));
    const flowNames = Object.keys(config.flows);
    const flowName =
      options.flow ?? (flowNames.length === 1 ? flowNames[0] : undefined);
    if (flowName === undefined || !flowNames.includes(flowName))
      throw new Error(
        `Pick one of the flows with --flow: ${flowNames.join(', ')}`,
      );

    const warnings = new Set<string>();
    const resolve: ResolveOptions = {
      deferred: true,
      strictFlowRefs: false,
      onWarning: (message) => warnings.add(message),
    };
    const contract = getFlowContract(config, flowName, resolve) ?? {};
    const { destinations = {} } = getFlowSettings(config, flowName, resolve);
    warnings.forEach((message) => logger.warn(message));
    const rule = pickRule(
      Object.keys(contract),
      config.flows[flowName],
      options.rule,
    );

    const shapes = countShapes(
      await loadConfig<string>(options.events, { json: false }),
    );
    const facts = compareInventory(
      {
        rule: rule === undefined ? undefined : contract[rule],
        destinations: Object.fromEntries(
          Object.entries(destinations).map(([name, { config }]) => [
            name,
            isObject(config) ? config : {},
          ]),
        ),
      },
      shapes,
    );

    await writeResult(
      options.json
        ? JSON.stringify({ rule: rule ?? null, ...facts }, null, 2)
        : formatInventory(facts, rule, shapes.events),
      {},
    );

    const found = failOn.filter((name) => hasFinding(facts, name));
    if (found.length) logger.error(`Found ${found.join(', ')}`);
    else if (failOn.length && hasFinding(facts, 'overflow'))
      logger.warn(
        'Events or keys past the bounds were not compared, add overflow to --fail-on to fail on them',
      );
    process.exitCode = found.length ? EXIT.found : EXIT.ok;
  } catch (error) {
    logger.error(getErrorMessage(error));
    process.exitCode = EXIT.usage;
  }
}

export function registerInventoryCommand(
  program: Command,
  exit: (code: number) => never = (code) => process.exit(code),
): void {
  program
    .command('inventory')
    .description(
      'Compare the names, keys and types of captured events with the contract of a flow file; never shows a value',
    )
    .argument('[file]', 'flow file', './flow.json')
    .option(
      '--events <path>',
      'captured events (required): a JSON array, or one event per line',
    )
    .option('-f, --flow <name>', 'flow name for multi-flow configs')
    .option(
      '--rule <name>',
      'contract rule to judge against (default: the one a validate step links, else "default")',
    )
    .option(
      '--fail-on <names>',
      `exit 1 when one of these is present, comma-separated: ${Object.keys(FINDINGS).join(', ')}`,
      (names: string, previous: string[] = []) => [
        ...previous,
        ...names.split(',').map((name) => name.trim()),
      ],
    )
    .option('--json', 'output as JSON')
    // Commander exits 1 on a usage error, which here would read as a finding.
    .exitOverride((error: CommanderError) =>
      exit(error.exitCode === 0 ? EXIT.ok : EXIT.usage),
    )
    .action(async (file, options) => {
      await inventoryCommand({
        file,
        events: options.events,
        flow: options.flow,
        rule: options.rule,
        failOn: options.failOn,
        json: options.json,
      });
    });
}
