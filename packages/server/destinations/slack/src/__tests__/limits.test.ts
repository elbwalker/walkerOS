import { startFlow } from '@walkeros/collector';
import { createEvent, Level } from '@walkeros/core';
import { destinationSlack } from '..';
import type { Env } from '../types';

describe('slack limits', () => {
  it('posts a field over 2000 characters as mapped with one WARN', async () => {
    const posted: unknown[] = [];
    const warnings: Array<[string, unknown]> = [];
    const env: Env = {
      sendServer: async (_url, body) => {
        posted.push(JSON.parse(String(body)));
        return {};
      },
    };
    const { collector } = await startFlow({
      logger: {
        level: 'WARN',
        handler: (level, message, context) => {
          if (level === Level.WARN) warnings.push([message, context]);
        },
      },
      destinations: {
        slack: {
          code: destinationSlack,
          config: {
            settings: { webhookUrl: 'https://hooks.slack.com/services/x/y/z' },
          },
          env,
        },
      },
    });
    const note = 'x'.repeat(2001);

    await collector.push(createEvent({ name: 'form submit', data: { note } }));

    expect(posted).toEqual([
      expect.objectContaining({
        blocks: expect.arrayContaining([
          {
            type: 'section',
            fields: [
              { type: 'mrkdwn', text: `*note:*\n${note}`, verbatim: true },
            ],
          },
        ]),
      }),
    ]);
    expect(warnings).toEqual([
      [
        expect.stringContaining('Slack fields over 2000 characters'),
        expect.objectContaining({
          code: 'mapping',
          event: 'form submit',
          error: 'note',
        }),
      ],
    ]);

    await collector.command('shutdown');
  });
});
