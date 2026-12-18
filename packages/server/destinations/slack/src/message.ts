import type { WalkerOS } from '@walkeros/core';
import type { Mapping, Settings, SlackBlock } from './types';

export interface BuiltMessage {
  text?: string;
  blocks?: SlackBlock[];
  /** The data keys whose default field is over MAX_FIELD_TEXT. */
  long?: string[];
}

/** Slack's limits for a section: fields, and characters per field. */
export const MAX_FIELDS = 10;
export const MAX_FIELD_TEXT = 2000;

const TOKEN_RE = /\$\{([^}]+)\}/g;

function getPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (acc && typeof acc === 'object' && key in (acc as object)) {
      return (acc as Record<string, unknown>)[key];
    }
    return undefined;
  }, obj);
}

/** A value as Slack shows it as written: its markup characters escaped. */
export function escapeText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function interpolate(template: string, event: WalkerOS.Event): string {
  return template.replace(TOKEN_RE, (_, path: string) =>
    escapeText(stringify(getPath(event, path.trim()))),
  );
}

export function buildMessage(
  event: WalkerOS.Event,
  settings: Partial<Settings>,
  rule: Partial<Mapping>,
  data?: WalkerOS.AnyObject,
): BuiltMessage {
  // 1. Custom blocks via rule
  if (rule.blocks && rule.blocks.length > 0) {
    const result: BuiltMessage = {
      blocks: interpolateBlocks(rule.blocks, event),
    };
    const text = rule.text ?? settings.text;
    if (text) result.text = interpolate(text, event);
    return result;
  }

  // 2. Custom text via rule (no blocks)
  const text = rule.text ?? settings.text;
  if (text) {
    return { text: interpolate(text, event) };
  }

  // 3. Destination-level blocks
  if (settings.blocks && settings.blocks.length > 0) {
    return { blocks: interpolateBlocks(settings.blocks, event) };
  }

  // 4. Auto-generated default blocks from the mapped data, else event data
  return {
    text: event.name,
    ...defaultBlocks(
      event,
      settings.includeHeader !== false,
      data ?? event.data ?? {},
    ),
  };
}

/** The blocks with each string filled in, so a value stays one string. */
function interpolateBlocks(
  blocks: SlackBlock[],
  event: WalkerOS.Event,
): SlackBlock[] {
  const filled = structuredClone(blocks);
  fillStrings(filled, event);
  return filled;
}

function fillStrings(node: unknown, event: WalkerOS.Event): void {
  if (typeof node !== 'object' || node === null) return;
  for (const [key, value] of Object.entries(node))
    if (typeof value === 'string')
      Reflect.set(node, key, interpolate(value, event));
    else fillStrings(value, event);
}

function defaultBlocks(
  event: WalkerOS.Event,
  includeHeader: boolean,
  data: WalkerOS.AnyObject,
): { blocks: SlackBlock[]; long: string[] } {
  const blocks: SlackBlock[] = [];

  if (includeHeader) {
    blocks.push({
      type: 'header',
      text: { type: 'plain_text', text: event.name },
    });
  }

  // verbatim: Slack shows the value, never a mention or link built from it.
  const entries = Object.entries(data).filter(
    ([, v]) => v !== undefined && v !== null,
  );
  const fields = entries.map(([key, value]) => ({
    type: 'mrkdwn' as const,
    text: `*${escapeText(key)}:*\n${escapeText(stringify(value))}`,
    verbatim: true,
  }));
  const long = entries
    .filter((_, i) => fields[i].text.length > MAX_FIELD_TEXT)
    .map(([key]) => key);

  for (let i = 0; i < fields.length; i += MAX_FIELDS)
    blocks.push({ type: 'section', fields: fields.slice(i, i + MAX_FIELDS) });

  const sourceType = event.source?.type;
  if (sourceType) {
    blocks.push({
      type: 'context',
      elements: [{ type: 'mrkdwn', text: `Source: ${escapeText(sourceType)}` }],
    });
  }

  return { blocks, long };
}

function stringify(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
