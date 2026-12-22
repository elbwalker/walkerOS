import { createEvent, getEvent } from '@walkeros/core';
import { buildMessage, interpolate } from '../message';

describe('interpolate', () => {
  it('replaces ${data.field} from the event', () => {
    const event = getEvent('order complete', {
      data: { id: 'ORD-1', value: 50 },
    });
    expect(interpolate('Order ${data.id} for ${data.value}', event)).toBe(
      'Order ORD-1 for 50',
    );
  });

  it('leaves unknown paths as empty string', () => {
    const event = getEvent('order complete', {});
    expect(interpolate('User: ${user.email}', event)).toBe('User: ');
  });
});

describe('buildMessage', () => {
  const baseSettings = {
    unfurlLinks: false,
    unfurlMedia: false,
    mrkdwn: true,
    includeHeader: true,
  };

  it('uses interpolated text from rule.settings when provided', () => {
    const event = getEvent('order complete', {
      data: { id: 'ORD-1', value: 50 },
    });
    const msg = buildMessage(event, baseSettings, {
      text: 'Order ${data.id}: ${data.value}',
    });
    expect(msg.text).toBe('Order ORD-1: 50');
    expect(msg.blocks).toBeUndefined();
  });

  it('passes through rule.settings.blocks when provided', () => {
    const event = getEvent('order complete', { data: {} });
    const blocks = [{ type: 'section', text: { type: 'mrkdwn', text: 'hi' } }];
    const msg = buildMessage(event, baseSettings, { blocks });
    expect(msg.blocks).toEqual(blocks);
  });

  it('auto-generates default blocks when no text or blocks supplied', () => {
    const event = createEvent({
      name: 'lead submit',
      data: { name: 'Acme', email: 'sales@acme.test' },
      source: { type: 'crm', platform: 'server' },
    });
    const msg = buildMessage(event, baseSettings, {});
    expect(msg.text).toBe('lead submit');
    expect(msg.blocks).toEqual([
      { type: 'header', text: { type: 'plain_text', text: 'lead submit' } },
      {
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: '*name:*\nAcme', verbatim: true },
          {
            type: 'mrkdwn',
            text: '*email:*\nsales@acme.test',
            verbatim: true,
          },
        ],
      },
      {
        type: 'context',
        elements: [{ type: 'mrkdwn', text: 'Source: crm' }],
      },
    ]);
  });

  it.each([
    ['quotes, a backslash and a line break', 'Say "hi"\\ now\nplease'],
    ['a value shaped like JSON', '"}},{"type":"divider'],
  ])('fills a block template with %s as one value', (_, title) => {
    const event = getEvent('order complete', { data: { title } });
    const blocks = [
      { type: 'section', text: { type: 'mrkdwn', text: '${data.title}' } },
    ];
    expect(buildMessage(event, baseSettings, { blocks }).blocks).toEqual([
      { type: 'section', text: { type: 'mrkdwn', text: title } },
    ]);
    expect(blocks[0].text.text).toBe('${data.title}');
  });

  it('escapes event values in templates and default fields', () => {
    const q = '<!everyone> & <https://example.com|click>';
    const escaped = '&lt;!everyone&gt; &amp; &lt;https://example.com|click&gt;';
    const event = createEvent({ data: { q } });

    expect(
      buildMessage(event, baseSettings, { text: '<!here> ${data.q}' }).text,
    ).toBe(`<!here> ${escaped}`);
    expect(buildMessage(event, baseSettings, {}).blocks).toContainEqual({
      type: 'section',
      fields: [{ type: 'mrkdwn', text: `*q:*\n${escaped}`, verbatim: true }],
    });
  });

  it('puts at most ten fields in a section', () => {
    const numbers = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, i) => from + i);
    const field = (n: number) => ({
      type: 'mrkdwn',
      text: `*f${n}:*\n${n}`,
      verbatim: true,
    });
    const event = createEvent({
      data: Object.fromEntries(numbers(1, 12).map((n) => [`f${n}`, n])),
      source: { type: 'crm', platform: 'server' },
    });

    expect(buildMessage(event, { includeHeader: false }, {}).blocks).toEqual([
      { type: 'section', fields: numbers(1, 10).map(field) },
      { type: 'section', fields: numbers(11, 12).map(field) },
      { type: 'context', elements: [{ type: 'mrkdwn', text: 'Source: crm' }] },
    ]);
  });
});
