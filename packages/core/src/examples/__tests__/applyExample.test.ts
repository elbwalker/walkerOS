import type { Flow } from '../../types/flow';
import { applyExample } from '../applyExample';

describe('applyExample', () => {
  const settings = { apiKey: 'key', identify: { map: { user_id: 'user.id' } } };
  const config = { include: ['globals'], before: 'redact', timeout: 500 };
  const event = { name: 'page view' };

  it.each<[string, Flow.StepExample, ReturnType<typeof applyExample>]>([
    [
      'example settings add a key',
      { in: event, settings: { region: 'EU' } },
      { settings: { ...settings, region: 'EU' }, config },
    ],
    [
      'example settings replace a key, one level deep',
      {
        in: event,
        settings: { identify: { map: { device_id: 'user.device' } } },
      },
      {
        settings: {
          apiKey: 'key',
          identify: { map: { device_id: 'user.device' } },
        },
        config,
      },
    ],
    [
      'example config before and include replace the run’s',
      { config: { before: 'hash', include: ['data'] } },
      {
        settings,
        config: { include: ['data'], before: 'hash', timeout: 500 },
      },
    ],
    [
      'a command example merges its settings too',
      {
        command: 'consent',
        in: { marketing: true },
        settings: { region: 'EU' },
      },
      { settings: { ...settings, region: 'EU' }, config },
    ],
    [
      'an init example (no in) runs on its own settings alone',
      { settings: { region: 'EU' } },
      { settings: { region: 'EU' }, config },
    ],
    [
      'an init example without settings of its own keeps the run’s',
      { config: { loadScript: true } },
      { settings, config: { ...config, loadScript: true } },
    ],
    ['no example settings or config', {}, { settings, config }],
  ])('%s', (_, example, expected) => {
    expect(applyExample(example, settings, config)).toEqual(expected);
  });

  it('gives the example settings where the run has none', () => {
    expect(applyExample({ settings: { apiKey: 'own' } })).toEqual({
      settings: { apiKey: 'own' },
      config: {},
    });
  });

  it('leaves the run’s settings and config unchanged', () => {
    const run = { settings: { apiKey: 'key' }, config: { include: ['data'] } };
    applyExample(
      { settings: { apiKey: 'other' }, config: { include: ['all'] } },
      run.settings,
      run.config,
    );
    expect(run).toEqual({
      settings: { apiKey: 'key' },
      config: { include: ['data'] },
    });
  });

  it('throws for an example config that is not an object', () => {
    expect(() => applyExample({ config: ['include'] })).toThrow(
      'the example config is not an object: ["include"]',
    );
  });
});
