import { startFlow } from '@walkeros/collector';
import { getEvent } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationLinkedIn } from '..';
import type { Env, Lintrk } from '../types';

describe('linkedin destination: init', () => {
  it('fails the init of a second destination with another partner id with config and keeps the first delivering', async () => {
    const calls: unknown[][] = [];
    const lintrk: Lintrk = Object.assign(
      (...args: unknown[]) => {
        calls.push(args);
      },
      { q: [] },
    );
    const env: Env = { window: { lintrk }, document: mockScriptDocument() };
    const destination = (apiKey: string) => ({
      code: { ...destinationLinkedIn, env },
      config: {
        settings: { apiKey },
        mapping: {
          form: {
            submit: {
              settings: { conversion: { map: { id: { value: 12345 } } } },
            },
          },
        },
      },
    });
    const { elb } = await startFlow({
      destinations: {
        first: destination('123456'),
        second: destination('654321'),
      },
    });

    const event = getEvent('form submit');
    const result = await elb(event);

    expect(Object.keys(result.done ?? {})).toEqual(['first']);
    expect(result.failed?.second?.reason).toMatchObject({
      code: 'config',
      message: 'linkedin already runs on this page for 123456, not 654321',
    });
    expect(env.window._linkedin_data_partner_ids).toEqual(['123456']);
    expect(calls).toEqual([
      ['track', { conversion_id: 12345, event_id: event.id }],
    ]);
  });
});
