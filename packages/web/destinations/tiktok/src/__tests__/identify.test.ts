import { startFlow } from '@walkeros/collector';
import type { Logger, WalkerOS } from '@walkeros/core';
import { clone, getEvent, Level } from '@walkeros/core';
import { destinationTikTok } from '..';
import { examples } from '../dev';
import type { IdentifyParams } from '../types';

const person = { email: 'a@acme.com', phone: '+14135552671', uid: 'us3r' };
const identified = {
  email: 'a@acme.com',
  phone_number: '+14135552671',
  external_id: 'us3r',
};
const KEPT =
  'TikTok keeps earlier Advanced Matching values: the Pixel merges each identify';
const CROSSED = 'TikTok sends mapped values past its documented types';

describe('tiktok identify', () => {
  it.each<
    [string, WalkerOS.Properties[], IdentifyParams[], [string, string, string]]
  >([
    [
      'a second person with fewer keys',
      [person, { email: 'b@acme.com' }],
      [identified, { email: 'b@acme.com' }],
      ['identity-kept', KEPT, 'phone_number, external_id'],
    ],
    [
      'a logout',
      [person, {}],
      [identified],
      ['identity-kept', KEPT, 'email, phone_number, external_id'],
    ],
    [
      'a number id',
      [{ uid: 42 }],
      [{ external_id: 42 }],
      ['mapping', CROSSED, 'external_id'],
    ],
  ])(
    'reports %s once and sends as mapped',
    async (_, data, identifies, [code, message, keys]) => {
      const calls: IdentifyParams[] = [];
      const warnings: unknown[] = [];
      const handler: Logger.Handler = (level, text, context) => {
        if (level === Level.WARN) warnings.push([text, context]);
      };
      const env = clone(examples.env.push);
      env.window.ttq.instance = () => ({
        track: () => {},
        page: () => {},
        identify: (params) => calls.push(params),
      });
      const { elb } = await startFlow({
        logger: { level: 'WARN', handler },
        destinations: {
          tiktok: {
            code: { ...destinationTikTok, env },
            config: {
              loadScript: false,
              settings: {
                apiKey: 'k',
                identify: {
                  map: {
                    email: 'data.email',
                    phone_number: 'data.phone',
                    external_id: 'data.uid',
                  },
                },
              },
            },
          },
        },
      });

      for (const properties of data)
        expect(
          (await elb(getEvent('product view', { data: properties }))).ok,
        ).toBe(true);

      expect(calls).toEqual(identifies);
      expect(warnings).toEqual([
        [
          expect.stringContaining(message),
          expect.objectContaining({
            code,
            event: 'product view',
            mappingKey: keys,
          }),
        ],
      ]);
    },
  );
});
