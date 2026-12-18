import type { WalkerOS } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { getEvent } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationLinkedIn } from '..';
import type { Env, Lintrk } from '../types';

describe('linkedin destination: page load event id', () => {
  it.each<[WalkerOS.Event, string | undefined]>([
    [getEvent('page view'), 'f0cc5f6fec3d8eeb'],
    [getEvent('product view'), undefined],
  ])(
    'loads the Insight Tag at a first %s with the page load event id %p',
    async (event, expected) => {
      const lintrk: Lintrk = Object.assign(() => {}, { q: [] });
      const document = mockScriptDocument();
      const env: Env = { window: { lintrk }, document };
      const loaded: Array<string | undefined> = [];
      const append = document.head.appendChild.bind(document.head);
      document.head.appendChild = (script) => {
        loaded.push(env.window._linkedin_event_id);
        append(script);
      };
      const { elb } = await startFlow({
        destinations: {
          linkedin: {
            code: { ...destinationLinkedIn, env },
            config: { loadScript: true, settings: { apiKey: '123456' } },
          },
        },
      });

      await elb(event);
      await elb(getEvent('page view', { id: 'later' }));

      expect(loaded).toEqual([expected]);
    },
  );
});
