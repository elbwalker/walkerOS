import type { Transformer } from '@walkeros/core';
import { createIngest, createMockContext } from '@walkeros/core';
import { readFileSync } from 'fs';
import { join } from 'path';
import { hints } from '../hints';
import { SettingsSchema } from '../schemas/settings';
import { transformerBot } from '../transformer';
import type { BotSettings } from '../types';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The bot settings a flow-shaped hint example configures, when it shows any. */
const settingsOf = (json: string): unknown => {
  let node: unknown = JSON.parse(json);
  for (const key of ['transformers', 'bot', 'config', 'settings']) {
    if (!isRecord(node)) return undefined;
    node = node[key];
  }
  return node;
};

const jsonBlocks = Object.entries(hints).flatMap(([name, hint]) =>
  (hint.code ?? [])
    .filter((block) => block.lang === 'json')
    .map((block, index) => [`${name} block ${index}`, block.code] as const),
);

const settingsBlocks = jsonBlocks.filter(
  ([, code]) => settingsOf(code) !== undefined,
);

describe('hint examples', () => {
  it('shows bot settings somewhere', () => {
    expect(settingsBlocks.length).toBeGreaterThan(0);
  });

  // A hint is the copy-paste path into a flow config, so an example the shipped
  // schema rejects is a wrong answer handed to whoever asked for help.
  it.each(settingsBlocks)(
    '%s configures settings the schema accepts',
    (_, code) => {
      expect(SettingsSchema.safeParse(settingsOf(code))).toMatchObject({
        success: true,
      });
    },
  );
});

describe('hint settings on the default web sender', () => {
  // walkerOS's web API destination posts with fetch and a JSON Content-Type
  // unless told otherwise, so a hint that pins a context must read that
  // request as a person.
  const fetchSender = JSON.parse(
    readFileSync(
      join(__dirname, 'fixtures', 'headers', 'chrome-fetch.json'),
      'utf-8',
    ),
  ).signals;

  const botSettingsOf = (json: string): BotSettings | undefined =>
    JSON.parse(json).transformers?.bot?.config?.settings;

  const contextBlocks = settingsBlocks.filter(
    ([, code]) => botSettingsOf(code)?.context !== undefined,
  );

  it.each(contextBlocks)(
    '%s scores an unannotated default fetch as human',
    async (_, code) => {
      type Types = Transformer.Types<BotSettings>;
      const instance = await transformerBot(
        createMockContext<Types>({
          id: 'bot',
          config: { settings: botSettingsOf(code) },
        }),
      );
      const result = await instance.push(
        { name: 'page view' },
        createMockContext<Types>({
          id: 'bot',
          ingest: { ...createIngest('test'), ...fetchSender },
        }),
      );
      expect(result).toMatchObject({
        event: { user: { botScore: 0, botCategory: 'human' } },
      });
    },
  );
});

describe('hint text', () => {
  it('reports a bare config.ingest object as the error it is', () => {
    const text = hints['ingest-prerequisite'].text;
    expect(text).not.toContain('silently inert');
    expect(text).toContain('MAPPING_VALUE_NO_OPERATOR');
  });
});
