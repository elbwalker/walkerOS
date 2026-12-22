import path from 'path';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { destinationReditus } from '..';
import { examples, schemas } from '../dev';

const { settings } = examples.minimal;

describe('reditus conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationReditus, {
      profile: 'http',
      env: examples.env,
      examples: examples.step,
      schema: schemas.settings,
      settings,
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
    });
  });

  it('the quick start sends a referred sign-up as signUp does', async () => {
    const { signUp } = examples.step;
    await runExamples(
      'destination',
      destinationReditus,
      {
        quickStart: {
          in: { ...signUp.in, consent: { marketing: true } },
          out: signUp.out,
        },
      },
      { settings, config: examples.minimal.config, env: examples.env },
    );
    expect(signUp.out).toEqual([
      [
        'sendServer',
        'https://api.getreditus.com/api/v2/tracking/conversion',
        '{"affiliate_slug":"john","uid":"cus_42","gr_id":"gr_7f3a"}',
        expect.anything(),
      ],
    ]);
  });

  it('runs every example: requests, vendor answers and failures', async () => {
    await runExamples('destination', destinationReditus, examples.step, {
      settings,
      env: examples.env,
    });
  });
});
